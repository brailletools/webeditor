<script>
	// @ts-nocheck
	import { tick } from 'svelte';
	import sample from '$lib/Sample Quiz.brf?raw';
	import {
		downloadText,
		downloadBlob,
		wrapLatexDocument,
		isCompleteLatexDocument,
		compileToHTML
	} from '$lib/helper.js';
	import {
		configure,
		whenReady,
		tokens,
		braille2Ascii,
		convertText,
		convertFromBinaryFormat,
		convertToBinaryFormat
	} from '@brailletools/braille-bridge';
	import { runOcr, WORKER_LOAD_ERROR } from '$lib/ocr/ocrClient.js';
	import { createSyncController } from '$lib/sync.svelte.js';
	import SyncIssues from '$lib/components/SyncIssues.svelte';
	import SettingsDialog from '$lib/components/SettingsDialog.svelte';
	import HtmlPreview from '$lib/components/HtmlPreview.svelte';
	import { isCtrlAltShortcut } from '$lib/shortcut.js';
	import FeedbackDialog from '$lib/feedback/FeedbackDialog.svelte';
	import { telemetry, bannerRule } from '$lib/feedback/index.js';
	import {
		cellsDetectedBucket,
		cellSizeBucket,
		tiltBucket,
		latencyBucket,
		retryBucket,
		togglesUsed,
		sessionLengthBucket,
		lengthBucket,
		countBucket
	} from '$lib/feedback/buckets.js';

	import { base } from '$app/paths';

	// easy-api.js prepends window.location.origin + "/" before calling importScripts,
	// so paths must NOT start with "/" or the worker gets origin + "//path" (double-slash).
	// Strip any leading slash; at the site root base is '/' so basePath becomes ''.
	const basePath = (base === '/' ? '' : base).replace(/^\//, '');
	const liblouisBase = basePath ? `${basePath}/liblouis` : 'liblouis';

	// The exact build filename/variant isn't fixed (depends on what the pinned
	// upstream commit ships) — discover it from manifest.json, written by
	// liblouis-fetch-web (@brailletools/liblouis-env-web) alongside the assets.
	const manifest = await fetch(`${liblouisBase}/manifest.json`).then((r) => r.json());
	const capi_url = `${liblouisBase}/${manifest.buildFile}`;
	const easyapi_url = `${liblouisBase}/${manifest.easyApiFile}`;
	const tables_url = manifest.tablesDir ? `${liblouisBase}/${manifest.tablesDir}/` : null;

	// Give the braille-bridge package its liblouis URLs
	configure({
		liblouisCapiUrl: capi_url,
		liblouisEasyApiUrl: easyapi_url,
		liblouisTablesUrl: tables_url
	});

	const brailleTables = [
		{ value: 'en-ueb-g2.ctb', label: 'English UEB Grade 2' },
		{ value: 'en-ueb-g1.ctb', label: 'English UEB Grade 1' },
		{ value: 'en-ueb-math.ctb', label: 'English UEB Math' }
	];

	let filename = $state('example_filename.tex');
	let selectedTable = $state(brailleTables[0].value);
	// Mirrors createSyncController()'s own default ('latex') -- kept in sync
	// via handleFormatChange() below, the same pattern selectedTable/
	// handleTableChange() already use.
	let selectedFormat = $state('latex');

	let brailleEl = $state(null);
	let secondEl = $state(null);
	let previewEl = $state();

	const formatLabels = { latex: 'LaTeX', markdown: 'Markdown', html: 'HTML preview' };
	let formatLabel = $derived(formatLabels[selectedFormat]);

	// Only used as the initial table before the first load — intentionally not
	// reactive; later table changes go through handleTableChange() -> loadText(),
	// which explicitly passes the new table.
	const sync = createSyncController({ table: selectedTable });

	// configure() (above) already constructs and initializes the liblouis Worker;
	// whenReady() resolves once that's done.
	let liblouisReady = $state(false);
	whenReady()
		.then(() => {
			liblouisReady = true;
		})
		.catch((error) => {
			console.error('[liblouis] Initialization failed', error);
		});

	// The initial document can only be built (it needs liblouis) and pushed into
	// both panes once liblouis is ready AND the textarea refs exist — whenReady()
	// can resolve before $effect has had a chance to run bind:this into the sync
	// controller, so gate the initial load on both rather than firing it from the
	// whenReady() promise directly.
	let loaded = false;
	$effect(() => {
		sync.setBrailleEl(brailleEl);
		sync.setSecondEl(secondEl);
		if (brailleEl && secondEl && liblouisReady && !loaded) {
			loaded = true;
			sync.loadText(sample);
		}
	});

	async function handleTableChange() {
		if (!brailleEl || !sync.state.ready) return;
		// Rebuild from the braille pane's current content under the new table —
		// equivalent to a fresh load, not an incremental edit.
		await sync.loadText(brailleEl.value, selectedTable);
	}

	async function handleLinesAreParagraphsChange(event) {
		if (!sync.state.ready) return;
		const checkbox = event.currentTarget;
		await sync.setLinesAreParagraphs(checkbox.checked);
		// The controller keeps the old setting if the rebuild failed -- make the
		// checkbox show what's actually in effect rather than what was clicked.
		checkbox.checked = sync.state.linesAreParagraphs;
	}

	async function handleFormatChange() {
		if (!sync.state.ready) return;
		await sync.setFormat(selectedFormat);
	}

	// Keyboard shortcut: jump the cursor to the corresponding location in the
	// other pane (braille <-> the current second-pane format), reusing the
	// same best-effort proportional mapping that already keeps the two panes'
	// cursors in sync while typing (see DualDocument.mapCursor()). Ctrl+Alt+J
	// rather than a bare accelerator key: low collision risk with both
	// browser/OS shortcuts and NVDA's own (NVDA's default modifier is Insert/
	// CapsLock, not Ctrl+Alt) -- important given this tool's documented
	// NVDA-focused audience.
	/** @param {KeyboardEvent} event @param {'braille' | 'second'} fromPane */
	function handleJumpShortcut(event, fromPane) {
		if (!isCtrlAltShortcut(event, 'j')) return;
		event.preventDefault();
		// The HTML view has no text cursor to map to, so just move between the panes.
		if (selectedFormat === 'html') {
			(fromPane === 'braille' ? previewEl : brailleEl)?.focus();
			return;
		}
		sync.jumpToOtherPane(fromPane);
	}

	const authorizedExtensions = ['.brf', '.brl', '.md', '.tex', '.docx'];

	// HTML conversion state
	let htmlLoading = $state(false);
	let htmlError = $state('');

	// Download state -- renderLatex()/renderMarkdown() are usually fast (no
	// network/wasm involved), but are still async DualDocument tree walks, so
	// they get the same disabled+aria-busy treatment as the two conversions
	// below rather than being left unprotected against a double-click.
	let latexDownloadLoading = $state(false);
	let markdownDownloadLoading = $state(false);

	// Word (.docx) download state -- goes through Pandoc, same first-use cost
	// note as pandocLoading above.
	let wordDownloadLoading = $state(false);
	let wordDownloadError = $state('');

	// Single shared aria-live announcement for whichever download conversion
	// is in progress -- a <button>'s own text changing (e.g. to "Converting…")
	// isn't reliably announced by screen readers on its own, since a button
	// isn't a live region; this mirrors the explicit role="status" pattern
	// already used for OCR/Pandoc upload progress above.
	let downloadStatusMessage = $derived(
		latexDownloadLoading
			? 'Preparing the LaTeX download…'
			: markdownDownloadLoading
				? 'Preparing the Markdown download…'
				: wordDownloadLoading
					? 'Converting to Word…'
					: htmlLoading
						? 'Converting to HTML…'
						: ''
	);

	// The sync issues list appears whenever there is something to report.

	// Photo OCR state (only used when the uploaded file(s) are images, not braille text)
	let ocrLoading = $state(false);
	let ocrError = $state('');
	let ocrStage = $state('');
	let ocrPageProgress = $state('');

	const ocrStageLabels = {
		decoding: 'Reading photo…',
		detecting: 'Finding braille cells…',
		classifying: 'Reading dot patterns…'
	};

	// The photos behind the current document, each with how it was read (clockwise turn,
	// side of the page, direction of the light) and the text that reading produced, so one
	// page can be corrected and re-read without redoing the others. Empty unless the
	// document came from OCR.
	/**
	 * @typedef {Object} OcrPage
	 * @property {File} file
	 * @property {number} rotation
	 * @property {'front'|'back'} side
	 * @property {'top'|'bottom'} light - end of the turned page the light comes from
	 * @property {string} text
	 */
	/** @type {OcrPage[]} */
	let ocrPages = $state.raw([]);
	let ocrSummary = $state('');
	// The braille pane's contents right after the last OCR load, to tell whether
	// re-reading would overwrite edits.
	let ocrLoadedBraille = '';

	function clearOcrPages() {
		ocrPages = [];
		ocrSummary = '';
	}

	/** @param {number} degrees */
	function describeRotation(degrees) {
		if (degrees === 0) return 'read as taken';
		if (degrees === 180) return 'turned upside down';
		if (degrees === 270) return 'turned 90 degrees counterclockwise';
		return 'turned 90 degrees clockwise';
	}

	// The corrections offered for each photo, as clockwise degrees added to its current turn.
	const turns = [
		{ degrees: 270, label: 'Rotate left' },
		{ degrees: 90, label: 'Rotate right' },
		{ degrees: 180, label: 'Turn upside down' }
	];

	// Each of these buttons says what pressing it will do.
	/** @param {OcrPage} page */
	const lightLabel = (page) =>
		page.light === 'top' ? 'Try light from the bottom' : 'Try light from the top';
	/** @param {OcrPage} page */
	const sideLabel = (page) =>
		page.side === 'front' ? 'Read the other side' : 'Read the front side';

	/** @param {OcrPage} page */
	function describePage(page) {
		const parts = [describeRotation(page.rotation)];
		if (page.side === 'back') parts.push('other side');
		if (page.light === 'bottom') parts.push('light from the bottom');
		return parts.join(', ');
	}

	/**
	 * @param {File} file
	 * @param {{rotation?: number, side?: 'front'|'back', light?: 'top'|'bottom'}} how
	 * @param {string} progressPrefix
	 * @returns {Promise<OcrPage>}
	 */
	async function readPhoto(file, how, progressPrefix) {
		ocrPageProgress = progressPrefix;
		const result = await runOcr(file, {
			...how,
			onProgress: (stage) => {
				ocrStage = stage;
			}
		});
		ocrReadings += 1;
		sessionReadings += 1;
		ocrAwaitingOutcome = true;
		const { health } = result;
		telemetry.log('ocr', {
			cells_detected_bucket: cellsDetectedBucket(health.cells),
			cell_size_bucket: cellSizeBucket(health.cellPx),
			tilt_bucket: tiltBucket(health.tiltDegrees),
			ocr_retry_in_session: retryBucket(ocrReadings),
			toggles_used: togglesUsed(result),
			ocr_backend: health.backend,
			latency_bucket: latencyBucket(health.seconds)
		});
		return {
			file,
			rotation: result.rotation,
			side: result.side,
			light: result.light,
			text: result.unicodeBraille
		};
	}

	/** @param {OcrPage[]} pages */
	async function loadOcrPages(pages) {
		await sync.loadText(braille2Ascii(pages.map((p) => p.text).join('\n\n')));
		if (sync.state.loadError) return false;
		ocrPages = pages;
		ocrLoadedBraille = brailleEl?.value ?? '';
		return true;
	}

	/**
	 * Reads one photo again with one thing about the reading changed.
	 * @param {number} index
	 * @param {{rotation?: number, side?: 'front'|'back', light?: 'top'|'bottom'}} change
	 * @param {HTMLButtonElement} button
	 */
	function correctPage(index, change, button) {
		const { rotation, side, light } = ocrPages[index];
		return rereadPage(index, { rotation, side, light, ...change }, button);
	}

	/**
	 * @param {number} index
	 * @param {{rotation: number, side: 'front'|'back', light: 'top'|'bottom'}} how
	 * @param {HTMLButtonElement} button
	 */
	async function rereadPage(index, how, button) {
		if (ocrLoading) return;
		if (
			brailleEl &&
			brailleEl.value !== ocrLoadedBraille &&
			!window.confirm(
				'Reading the photo again will replace the document, including your edits. Continue?'
			)
		) {
			return;
		}

		const page = ocrPages[index];
		logOutcome('rescanned');
		ocrError = '';
		ocrSummary = '';
		ocrLoading = true;
		try {
			const reread = await readPhoto(page.file, how, '');
			const pages = ocrPages.map((p, i) => (i === index ? reread : p));
			if (await loadOcrPages(pages)) {
				ocrSummary = `${page.file.name} ${describePage(reread)} and read again.`;
			}
		} catch (err) {
			ocrError = err?.message ?? 'OCR failed.';
		} finally {
			ocrLoading = false;
			ocrStage = '';
			ocrPageProgress = '';
			// The button was disabled while reading, which drops keyboard focus.
			await tick();
			button.focus();
		}
	}

	// Usage logging and the feedback invitation (see src/lib/feedback/). Only coarse categories are
	// logged, never text, photos or file names, and nothing is sent until a collector is set.
	let feedbackVisible = $state(false);
	// Shown on its own (by the rule), not asked for: closes itself if it is left alone.
	let feedbackAutomatic = $state(false);
	let ocrReadings = 0; // photo readings so far this visit
	let ocrAwaitingOutcome = false; // a photo was read and nothing has happened to it yet

	const gradeOfTable = { 'en-ueb-g1.ctb': '1', 'en-ueb-g2.ctb': '2', 'en-ueb-math.ctb': 'math' };

	/** @param {'exported_as_is'|'edited_then_exported'|'rescanned'|'abandoned'} outcome */
	function logOutcome(outcome) {
		if (!ocrAwaitingOutcome) return;
		ocrAwaitingOutcome = false;
		telemetry.log('outcome', { post_ocr_outcome: outcome });
	}

	// What the document looks like, as coarse categories: how long it is, how many paragraphs and
	// how many Nemeth equations. Nothing from the text itself.
	/** @param {'loaded'|'exported'|'edited'} when */
	function logDocument(when) {
		const nodes = sync.getDoc()?.topLevelNodes ?? [];
		const equations = nodes.filter((n) => n.token === tokens.EQUATION).length;
		if (equations > 0) sessionNemeth = true;
		telemetry.log('document', {
			doc_id: docId,
			doc_when: when,
			doc_length_bucket: lengthBucket(brailleEl?.value.length ?? 0),
			doc_paragraphs_bucket: countBucket(nodes.length - equations),
			doc_equations_bucket: countBucket(equations),
			uses_nemeth: equations > 0 ? 'yes' : 'no'
		});
	}

	// Random id of the document being worked on, so the rows about one document can be told apart
	// from another's. Made when a document is loaded; the sample document at start has one too.
	let docId = crypto.randomUUID();

	// Typing is logged as one 'edited' document event each time it pauses for 10 seconds, not for
	// every keystroke; the event holds the same coarse categories as 'loaded' and 'exported'.
	/** @type {ReturnType<typeof setTimeout> | undefined} */
	let editTimer;
	function noteEdit() {
		clearTimeout(editTimer);
		editTimer = setTimeout(() => logDocument('edited'), 10_000);
	}

	// What this visit has done, for the one summary logged when it ends.
	let sessionImports = 0;
	let sessionExports = 0;
	let sessionReadings = 0;
	let sessionNemeth = false;

	/** @param {'brf'|'tex'|'md'|'html'|'docx'|'ocr'} format */
	function logImport(format) {
		sessionImports += 1;
		docId = crypto.randomUUID(); // a new document: new random id, never derived from its name or text
		telemetry.log('import', { doc_id: docId, import_format: format });
		logDocument('loaded');
	}

	// Called once a file has been saved: log it, and now and then invite feedback.
	/** @param {'tex'|'md'|'html'|'docx'} format */
	function finishExport(format) {
		sessionExports += 1;
		telemetry.log('export', {
			doc_id: docId,
			export_format: format,
			grade: gradeOfTable[/** @type {keyof typeof gradeOfTable} */ (selectedTable)]
		});
		logOutcome(
			brailleEl && brailleEl.value !== ocrLoadedBraille ? 'edited_then_exported' : 'exported_as_is'
		);
		logDocument('exported');
	}

	// The invitation does not depend on any one action: a person may copy their result out of the
	// page and never save a file. After 3 minutes of use in all (this visit counts), a visit that
	// has lasted more than 30 seconds may show it (src/lib/feedback/banner.js). Time counts only while the
	// page is in view.
	const TICK_SECONDS = 5;

	// Once the invitation is due it waits for a clean break in what the person is doing, so it
	// never appears mid-sentence or mid-task. A break is: focus moving out of the text panes (to a
	// button or link), coming back to the tab, or 20 seconds with no typing, key or click. It also
	// waits while something is loading or a dialog is open.
	const IDLE_SECONDS = 20;
	let feedbackDue = false;
	let lastActivity = Date.now();

	function showFeedbackIfClear() {
		if (!feedbackDue) return;
		const busy =
			ocrLoading ||
			pandocLoading ||
			htmlLoading ||
			latexDownloadLoading ||
			markdownDownloadLoading ||
			wordDownloadLoading;
		if (busy || document.querySelector('dialog[open]')) return;
		feedbackDue = false;
		feedbackAutomatic = true;
		feedbackVisible = true;
		bannerRule.shown();
	}

	$effect(() => {
		const timer = setInterval(() => {
			if (document.visibilityState !== 'visible') return;
			bannerRule.addActiveSeconds(TICK_SECONDS);
			if (!feedbackVisible && !feedbackDue && bannerRule.offer()) feedbackDue = true;
			if (Date.now() - lastActivity > IDLE_SECONDS * 1000) showFeedbackIfClear();
		}, TICK_SECONDS * 1000);
		const active = () => (lastActivity = Date.now());
		const onFocusIn = (/** @type {FocusEvent} */ event) => {
			active();
			if (!(event.target instanceof HTMLTextAreaElement)) showFeedbackIfClear();
		};
		const onVisible = () => {
			if (document.visibilityState === 'visible') showFeedbackIfClear();
		};
		// Ctrl+Alt+F asks for the survey from anywhere (a modifier pair, not a bare key, so it
		// stays clear of NVDA's own commands; see handleJumpShortcut).
		const onShortcut = (/** @type {KeyboardEvent} */ event) => {
			if (!isCtrlAltShortcut(event, 'f')) return;
			if (document.querySelector('dialog[open]')) return;
			event.preventDefault();
			requestFeedback();
		};
		document.addEventListener('keydown', onShortcut);
		document.addEventListener('focusin', onFocusIn);
		document.addEventListener('visibilitychange', onVisible);
		for (const type of ['keydown', 'input', 'pointerdown']) document.addEventListener(type, active);
		return () => {
			clearInterval(timer);
			document.removeEventListener('keydown', onShortcut);
			document.removeEventListener('focusin', onFocusIn);
			document.removeEventListener('visibilitychange', onVisible);
			for (const type of ['keydown', 'input', 'pointerdown']) {
				document.removeEventListener(type, active);
			}
		};
	});

	// The person asked for the survey (Settings or Ctrl+Alt+F), so show the invitation now, and
	// leave it open until they answer. It does not count as having been offered by chance.
	function requestFeedback() {
		feedbackDue = false;
		feedbackAutomatic = false;
		feedbackVisible = true;
	}

	// "Not now", Escape, or left alone: just close. It may be offered again, later.
	function closeFeedback() {
		feedbackVisible = false;
	}

	// "Don't ask again": the invitation no longer appears by itself. Settings and Ctrl+Alt+F still open it.
	function neverAskAgain() {
		bannerRule.declineForever();
		feedbackVisible = false;
	}

	// The survey link was followed (it opens in a new tab): do not offer it again.
	function surveyOpened() {
		bannerRule.surveyOpened();
		feedbackVisible = false;
	}

	// Closing the page with a photo read and nothing done with it counts as abandoning it.
	$effect(() => {
		const onHide = () => {
			logOutcome('abandoned');
			telemetry.log('session', {
				session_length_bucket: sessionLengthBucket(bannerRule.sessionSeconds()),
				ocr_readings_bucket: countBucket(sessionReadings),
				imports_bucket: countBucket(sessionImports),
				exports_bucket: countBucket(sessionExports),
				uses_nemeth: sessionNemeth ? 'yes' : 'no'
			});
			// the page may come back from the browser's cache: start a new summary
			sessionImports = sessionExports = sessionReadings = 0;
			sessionNemeth = false;
			telemetry.flush({ ending: true });
		};
		window.addEventListener('pagehide', onHide);
		return () => window.removeEventListener('pagehide', onHide);
	});

	// Pandoc conversion state (.tex/.docx uploads only -- .md needs no Pandoc
	// step, see loadMarkdownFile() below). First use pays pandoc-wasm's ~56MB
	// lazy-load cost (see @brailletools/braille-bridge's src/pandoc.js), hence a
	// dedicated loading message distinct from the OCR one.
	let pandocLoading = $state(false);

	/** @param {File} file */
	function isBrailleTextFile(file) {
		const name = file.name.toLowerCase();
		return name.endsWith('.brf') || name.endsWith('.brl');
	}

	/** @param {File} file */
	function isMarkdownFile(file) {
		return file.name.toLowerCase().endsWith('.md');
	}

	/** @param {File} file */
	function isLatexFile(file) {
		return file.name.toLowerCase().endsWith('.tex');
	}

	/** @param {File} file */
	function isWordFile(file) {
		return file.name.toLowerCase().endsWith('.docx');
	}

	/**
	 * Filename without its last extension. A name with no extension ("README") or
	 * only a leading dot (".brf") is returned whole rather than as '' -- otherwise
	 * downloads came out named just ".tex" -- and a truly empty name falls back to
	 * 'document'.
	 * @param {string} name
	 */
	function stripExtension(name) {
		const dot = name.lastIndexOf('.');
		return (dot > 0 ? name.slice(0, dot) : name) || 'document';
	}

	/** @param {string} name @param {string} ext */
	function withExtension(name, ext) {
		return stripExtension(name) + ext;
	}

	/**
	 * Reads a text file (always as UTF-8 -- works for both BRF and BRL, and strips a
	 * BOM) and hands its content to `load`, then updates the download filename if
	 * the load succeeded. file.text() returns a real promise, so callers that
	 * `await` this actually wait for the file to be read and loaded -- the earlier
	 * FileReader-callback version returned before either happened.
	 * @param {File} file
	 * @param {(text: string) => Promise<void>} load
	 */
	async function loadTextFile(file, load) {
		await load(await file.text());
		if (!sync.state.loadError) {
			filename = stripExtension(file.name) + '.tex';
		}
	}

	/**
	 * Loads a .brf/.brl file as braille source text (the original upload path).
	 * @param {File} file
	 */
	function loadBrailleFile(file) {
		return loadTextFile(file, (text) => sync.loadText(text));
	}

	/**
	 * Loads Markdown source directly (no Pandoc needed — braille-bridge parses
	 * Markdown natively, see DualDocument.fromMarkdown()).
	 * @param {File} file
	 */
	function loadMarkdownFile(file) {
		return loadTextFile(file, (text) => sync.loadMarkdown(text));
	}

	/**
	 * Loads a .tex or .docx file as a starting document by first converting it
	 * to Markdown via Pandoc, then handing that to sync.loadMarkdown() — same
	 * entry point loadMarkdownFile() uses, so both paths get identical
	 * downstream parsing/error-surfacing.
	 * @param {File} file
	 * @param {'latex' | 'docx'} sourceFormat
	 */
	async function loadViaPandoc(file, sourceFormat) {
		pandocLoading = true;
		try {
			const markdown =
				sourceFormat === 'latex'
					? await convertText(await file.text(), 'latex', 'markdown')
					: await convertFromBinaryFormat(await file.arrayBuffer(), 'docx', 'markdown');
			await sync.loadMarkdown(markdown);
			if (!sync.state.loadError) {
				filename = stripExtension(file.name) + '.tex';
			}
		} catch (err) {
			// Conversion failed before there was any Markdown to hand to
			// loadMarkdown() -- surface it the same way a failed load normally
			// would (loadMarkdown()'s own try/catch handles failures *after*
			// this point; this covers the Pandoc step ahead of it).
			sync.setLoadError(err?.message ?? String(err));
		} finally {
			pandocLoading = false;
		}
	}

	// One input, dispatched by file extension: .brf/.brl load as braille text,
	// .md loads as Markdown directly, .tex/.docx load as Markdown via Pandoc
	// first, anything else (photos) run through OCR — the file itself already
	// says which path applies, so there's no need to ask the user to pick a
	// control. Multiple photos are treated as consecutive pages of the same
	// braille document (a physical braille page holds far less text than
	// print, so a document routinely spans several photographed pages) —
	// sorted by filename rather than selection order, since click order in the
	// OS file picker isn't guaranteed to match page order but sequential photo
	// names (IMG_3153, IMG_3154, ...) usually do.
	async function handleUpload(event) {
		const files = Array.from(event.target.files ?? []);
		event.target.value = ''; // allow re-selecting the same file(s) later
		if (!files.length || !sync.state.ready) return;

		// Clear any previous OCR status/error when starting a new upload (text or images).
		ocrError = '';
		ocrStage = '';
		ocrPageProgress = '';

		// Whatever is chosen replaces the document, so the old photos no longer apply.
		clearOcrPages();

		const textFile = files.find(isBrailleTextFile);
		if (textFile) {
			// loadText() catches its own failures and surfaces them via
			// sync.state.loadError rather than rejecting (see sync.svelte.js).
			await loadBrailleFile(textFile);
			if (!sync.state.loadError) logImport('brf');
			return;
		}

		const markdownFile = files.find(isMarkdownFile);
		if (markdownFile) {
			await loadMarkdownFile(markdownFile);
			if (!sync.state.loadError) logImport('md');
			return;
		}

		const latexFile = files.find(isLatexFile);
		if (latexFile) {
			await loadViaPandoc(latexFile, 'latex');
			if (!sync.state.loadError) logImport('tex');
			return;
		}

		const wordFile = files.find(isWordFile);
		if (wordFile) {
			await loadViaPandoc(wordFile, 'docx');
			if (!sync.state.loadError) logImport('docx');
			return;
		}

		const photos = files.sort((a, b) =>
			a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
		);

		ocrError = '';
		ocrStage = '';
		ocrPageProgress = '';
		logOutcome('rescanned'); // new photos replace ones that were read before
		ocrLoading = true;
		try {
			const pages = [];
			for (let i = 0; i < photos.length; i++) {
				const prefix = photos.length > 1 ? `Page ${i + 1} of ${photos.length}: ` : '';
				pages.push(await readPhoto(photos[i], {}, prefix));
			}
			if (await loadOcrPages(pages)) {
				ocrSummary = pages.map((p) => `${p.file.name} ${describePage(p)}.`).join(' ');
				logImport('ocr');
				filename = stripExtension(photos[0].name) + '.tex';
			}
		} catch (err) {
			ocrError = err?.message ?? 'OCR failed.';
		} finally {
			ocrLoading = false;
			ocrStage = '';
			ocrPageProgress = '';
		}
	}
</script>

<!-- Styling is done with https://tailwindcss.com/, add a css class with whatever style you want -->
<div class="flex flex-row justify-center dark:bg-gray-900">
	<div class="h-screen flex-initial w-300 m-5">
		<div
			class="p-3 border border-gray-100 rounded-lg shadow-lg dark:border-gray-700 dark:bg-gray-800"
		>
			<div class="pb-4 px-4">
				<div class="flex items-center justify-between gap-2">
					<h3 class="text-3xl dark:text-gray-100">File Upload</h3>
					<SettingsDialog
						tables={brailleTables}
						bind:selectedTable
						onTableChange={handleTableChange}
						tableDisabled={!sync.state.ready}
						loadError={sync.state.loadError}
						linesAreParagraphs={sync.state.linesAreParagraphs}
						onLinesAreParagraphsChange={handleLinesAreParagraphsChange}
						onTellUs={requestFeedback}
					/>
				</div>

				<label
					id="braille-file-label"
					for="braille-file"
					class="block mb-2 text-sm font-medium text-gray-900 dark:text-white">Upload file</label
				>
				<input
					accept={[...authorizedExtensions, 'image/*'].join(',')}
					onchange={handleUpload}
					disabled={!sync.state.ready || ocrLoading || pandocLoading}
					id="braille-file"
					name="braille-file"
					type="file"
					multiple
					aria-labelledby="braille-file-label"
					aria-busy={ocrLoading || pandocLoading}
					class="block w-96 text-sm bg-gray-50 dark:bg-gray-950 dark:text-gray-100 file:cursor-pointer cursor-pointer rounded-lg border border-gray-300 dark:border-gray-700 file:py-2 file:px-4 file:mr-4 file:bg-gray-800 dark:file:bg-gray-600 file:hover:bg-gray-700 file:text-white font-light file:font-normal disabled:opacity-50"
				/>
				{#if ocrLoading}
					<p class="mt-1 text-sm text-gray-500 dark:text-gray-300" role="status" aria-live="polite">
						{ocrPageProgress}{ocrStageLabels[ocrStage] ?? 'Running OCR…'}
					</p>
				{/if}
				{#if pandocLoading}
					<p class="mt-1 text-sm text-gray-500 dark:text-gray-300" role="status" aria-live="polite">
						Converting via Pandoc… (first use downloads a one-time ~56MB converter)
					</p>
				{/if}
				{#if ocrError}
					<p class="mt-1 text-sm text-red-500" role="alert">
						{ocrError}
						{#if ocrError === WORKER_LOAD_ERROR}
							<a
								href="https://github.com/brailletools/webeditor/issues/new"
								target="_blank"
								rel="noopener noreferrer"
								class="font-medium text-blue-600 underline dark:text-blue-500 hover:no-underline"
								>Report a bug on GitHub (opens in a new tab)</a
							>
						{/if}
					</p>
				{/if}
				<!-- Always in the DOM so that screen readers announce changes to it. -->
				<p class="mt-1 text-sm text-gray-500 dark:text-gray-300" role="status" aria-live="polite">
					{ocrSummary}
				</p>
				{#if ocrPages.length}
					<fieldset class="mt-2">
						<legend class="text-sm font-medium text-gray-900 dark:text-white">
							Photo corrections
						</legend>
						<ul>
							{#each ocrPages as page, i (i)}
								<li class="mt-1 text-sm text-gray-900 dark:text-white">
									<span>{page.file.name}: {describePage(page)}.</span>
									<span class="mt-1 flex flex-wrap gap-2">
										{#each turns as turn (turn.degrees)}
											<button
												type="button"
												onclick={(event) =>
													correctPage(
														i,
														{ rotation: (page.rotation + turn.degrees) % 360 },
														event.currentTarget
													)}
												disabled={ocrLoading || pandocLoading}
												aria-busy={ocrLoading || pandocLoading}
												aria-label="{turn.label}: {page.file.name}"
												class="cursor-pointer rounded-lg bg-gray-800 px-3 py-1 text-white hover:bg-gray-700 disabled:opacity-50 dark:bg-gray-600"
											>
												{turn.label}
											</button>
										{/each}
										<button
											type="button"
											onclick={(event) =>
												correctPage(
													i,
													{ light: page.light === 'top' ? 'bottom' : 'top' },
													event.currentTarget
												)}
											disabled={ocrLoading || pandocLoading}
											aria-busy={ocrLoading || pandocLoading}
											aria-label="{lightLabel(page)}: {page.file.name}"
											class="cursor-pointer rounded-lg bg-gray-800 px-3 py-1 text-white hover:bg-gray-700 disabled:opacity-50 dark:bg-gray-600"
										>
											{lightLabel(page)}
										</button>
										<button
											type="button"
											onclick={(event) =>
												correctPage(
													i,
													{ side: page.side === 'front' ? 'back' : 'front' },
													event.currentTarget
												)}
											disabled={ocrLoading || pandocLoading}
											aria-busy={ocrLoading || pandocLoading}
											aria-label="{sideLabel(page)}: {page.file.name}"
											aria-describedby="side-help"
											class="cursor-pointer rounded-lg bg-gray-800 px-3 py-1 text-white hover:bg-gray-700 disabled:opacity-50 dark:bg-gray-600"
										>
											{sideLabel(page)}
										</button>
									</span>
								</li>
							{/each}
						</ul>
					</fieldset>
				{/if}
			</div>
			{#if !sync.state.ready}
				<p class="px-4 text-gray-500 dark:text-gray-300" role="status" aria-live="polite">
					Initializing…
				</p>
			{/if}
			{#if sync.state.loadError}
				<p class="px-4 text-sm text-red-500" role="alert">
					Couldn't load the document: {sync.state.loadError}
				</p>
			{/if}

			<div class="flex flex-col lg:flex-row">
				<div class="p-4 flex-1 min-w-0">
					<h3 class="text-3xl dark:text-gray-100 mb-2">Braille (NABCC)</h3>
					<textarea
						id="braille-text"
						bind:this={brailleEl}
						disabled={!sync.state.ready}
						oninput={(e) => {
							sync.handleBrailleInput(e);
							noteEdit();
						}}
						onblur={sync.handleBrailleBlur}
						onkeydown={(e) => handleJumpShortcut(e, 'braille')}
						class="font-mono bg-gray-900 text-gray-100 rounded-lg p-2.5 whitespace-pre w-full h-96 resize-none overflow-y-auto disabled:opacity-50"
						placeholder="Enter NABCC braille text here or upload a file..."
						aria-label="Braille (NABCC) input, editable. Press Control+Alt+J to jump to {selectedFormat ===
						'html'
							? 'the HTML preview'
							: `the corresponding location in the ${formatLabel} pane`}."
					></textarea>
				</div>
				<div class="p-4 flex-1 min-w-0">
					<div class="flex items-center justify-between gap-2 mb-2">
						<h3 class="text-3xl dark:text-gray-100">
							{formatLabel}
						</h3>
						<div>
							<label for="second-pane-format" class="sr-only">Second pane format</label>
							<select
								id="second-pane-format"
								bind:value={selectedFormat}
								onchange={handleFormatChange}
								disabled={!sync.state.ready}
								class="text-sm bg-gray-50 dark:bg-gray-950 dark:text-gray-100 rounded-lg border border-gray-300 dark:border-gray-700 px-2 py-1 disabled:opacity-50"
							>
								<option value="latex">LaTeX</option>
								<option value="markdown">Markdown</option>
								<option value="html">HTML preview</option>
							</select>
						</div>
					</div>
					{#if selectedFormat === 'html'}
						<HtmlPreview
							latex={sync.state.previewLatex}
							bind:element={previewEl}
							onkeydown={(e) => handleJumpShortcut(e, 'second')}
						/>
					{/if}
					<!-- Stays in the page (hidden) in HTML view: the sync controller holds a reference. -->
					<textarea
						id="second-pane-output"
						data-testid="second-pane-output"
						bind:this={secondEl}
						hidden={selectedFormat === 'html'}
						disabled={!sync.state.ready}
						oninput={(e) => {
							sync.handleSecondInput(e);
							noteEdit();
						}}
						onblur={sync.handleSecondBlur}
						onkeydown={(e) => handleJumpShortcut(e, 'second')}
						class="font-mono bg-gray-900 text-gray-100 rounded-lg p-2.5 whitespace-pre w-full h-96 resize-none overflow-y-auto disabled:opacity-50"
						placeholder="{formatLabel} will appear here once the braille pane has content..."
						aria-label="{formatLabel} input, editable. Press Control+Alt+J to jump to the corresponding location in the braille pane."
					></textarea>
				</div>
			</div>

			<div class="px-4">
				<!-- Always in the DOM so that screen readers announce changes to it. -->
				<p class="sr-only" role="status" aria-live="polite">
					{#if sync.state.issues.length > 0}
						{sync.state.issues.length} sync {sync.state.issues.length === 1 ? 'issue' : 'issues'} — see
						the sync issues list below.
					{:else if sync.state.ready}
						No sync issues.
					{/if}
				</p>
				{#if sync.state.issues.length > 0}
					<SyncIssues
						issues={sync.state.issues}
						secondPaneLabel={formatLabel}
						onGoTo={(issue) => sync.focusNode(issue.pane, issue.range, issue.brailleRange)}
					/>
				{/if}
			</div>

			<div class="p-4">
				<h3 class="text-3xl dark:text-gray-100 mb-3">File Download</h3>
				<div class="flex flex-wrap gap-2">
					<div>
						<button
							id="latex-download"
							disabled={latexDownloadLoading}
							aria-busy={latexDownloadLoading}
							class="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 dark:bg-blue-800 dark:hover:bg-blue-900 disabled:opacity-50 disabled:cursor-not-allowed"
							onclick={async () => {
								latexDownloadLoading = true;
								try {
									// renderLatex(), not the .latexText getter -- the latter can be
									// stale if the most recent edit came through the Markdown pane
									// (see DualDocument's doc comments).
									const complete = wrapLatexDocument((await sync.getDoc()?.renderLatex()) ?? '', {
										title: stripExtension(filename)
									});
									if (!isCompleteLatexDocument(complete)) {
										console.warn('[download] Wrapped LaTeX document may be incomplete');
									}
									downloadText(complete, withExtension(filename, '.tex'));
									finishExport('tex');
								} finally {
									latexDownloadLoading = false;
								}
							}}
						>
							Download LaTeX (.tex)
						</button>
					</div>

					<div>
						<button
							id="markdown-download"
							disabled={markdownDownloadLoading}
							aria-busy={markdownDownloadLoading}
							class="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 dark:bg-blue-800 dark:hover:bg-blue-900 disabled:opacity-50 disabled:cursor-not-allowed"
							onclick={async () => {
								markdownDownloadLoading = true;
								try {
									const markdown = (await sync.getDoc()?.renderMarkdown()) ?? '';
									downloadText(markdown, withExtension(filename, '.md'));
									finishExport('md');
								} finally {
									markdownDownloadLoading = false;
								}
							}}
						>
							Download Markdown (.md)
						</button>
					</div>

					<div>
						<button
							id="word-download"
							disabled={wordDownloadLoading}
							aria-busy={wordDownloadLoading}
							class="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 dark:bg-blue-800 dark:hover:bg-blue-900 disabled:opacity-50 disabled:cursor-not-allowed"
							onclick={async () => {
								wordDownloadError = '';
								wordDownloadLoading = true;
								try {
									const markdown = (await sync.getDoc()?.renderMarkdown()) ?? '';
									const docxBlob = await convertToBinaryFormat(markdown, 'markdown', 'docx');
									downloadBlob(docxBlob, withExtension(filename, '.docx'));
									finishExport('docx');
								} catch (err) {
									wordDownloadError = err?.message ?? 'Word conversion failed.';
								} finally {
									wordDownloadLoading = false;
								}
							}}
						>
							{wordDownloadLoading ? 'Converting…' : 'Download Word (.docx)'}
						</button>
					</div>

					<div>
						<button
							id="html-download"
							disabled={htmlLoading}
							aria-busy={htmlLoading}
							class="px-4 py-2 bg-purple-600 text-white rounded hover:bg-purple-700 dark:bg-purple-800 dark:hover:bg-purple-900 disabled:opacity-50 disabled:cursor-not-allowed"
							onclick={async () => {
								htmlError = '';
								htmlLoading = true;
								try {
									const complete = wrapLatexDocument((await sync.getDoc()?.renderLatex()) ?? '', {
										title: stripExtension(filename)
									});
									await compileToHTML(complete);
									finishExport('html');
								} catch (err) {
									htmlError = err?.message ?? 'HTML conversion failed.';
								} finally {
									htmlLoading = false;
								}
							}}
						>
							{htmlLoading ? 'Converting…' : 'Open HTML'}
						</button>
					</div>
				</div>

				{#if downloadStatusMessage}
					<p class="mt-2 text-sm text-gray-500 dark:text-gray-300" role="status" aria-live="polite">
						{downloadStatusMessage}
					</p>
				{/if}
				{#if wordDownloadError}
					<p class="mt-2 text-sm text-red-500" role="alert">
						{wordDownloadError}
					</p>
				{/if}
				{#if htmlError}
					<p class="mt-2 text-sm text-red-500" role="alert">
						{htmlError}
					</p>
				{/if}
			</div>
			<FeedbackDialog
				open={feedbackVisible}
				onLater={closeFeedback}
				onSurvey={surveyOpened}
				onNever={neverAskAgain}
				ignoreAfterSeconds={feedbackAutomatic ? 60 : null}
			/>
			<footer class="mt-4 px-4 text-sm text-gray-500 dark:text-gray-300">
				<a
					href="https://github.com/brailletools/webeditor/issues"
					class="font-medium text-blue-600 underline dark:text-blue-500 hover:no-underline"
					>Submit a bug</a
				>
				<span aria-hidden="true"> · </span>
				<a
					href="https://github.com/brailletools"
					class="font-medium text-blue-600 underline dark:text-blue-500 hover:no-underline"
					>View on GitHub</a
				>
				<span aria-hidden="true"> · </span>
				<a
					href="{base}/resources"
					class="font-medium text-blue-600 underline dark:text-blue-500 hover:no-underline"
					>Resources</a
				>
				<p class="mt-1" data-testid="version-info">
					Web editor {__APP_VERSION__}{__APP_COMMIT__ ? ` (${__APP_COMMIT__})` : ''} · braille-bridge
					{__BRAILLE_BRIDGE_VERSION__}
				</p>
			</footer>
		</div>
	</div>
</div>
