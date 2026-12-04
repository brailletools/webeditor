// Dedicated Worker running the whole OCR pipeline off the main thread: decode
// -> requested turn, side and light -> tiled/scale-normalized detection -> classification ->
// line/space layout -> Unicode braille text. A single request/response per upload (unlike
// liblouis's long-lived easy-api.js worker, which needs its own callId
// dispatch because liblouis's WASM API is synchronous-call-shaped) -- both
// onnxruntime-web and @brailletools/brailleocr-web are already
// Promise-based, so plain postMessage/onmessage is enough.
import * as ort from 'onnxruntime-web';
import {
	CellDetector,
	CellClassifier,
	readPage,
	layoutCellsIntoLines,
	layoutToUnicodeBraille,
	estimateSkew
} from '@brailletools/brailleocr-web';
import { decodeImageToRgbHwc } from './imageDecode.js';
import { hasWebGpu, loadModels, readWithFallback } from './backend.js';

// Loaded once, reused across every 'run' message this worker instance
// receives -- model loading has real cost, no reason to pay it per upload.
/** @type {Promise<{detector: any, classifier: any, backend: 'webgpu'|'wasm'}> | null} */
let modelsPromise = null;
/** @type {'webgpu'|'wasm'|null} */
let modelsBackend = null;
let wasmConfigured = false;

function configureWasm() {
	if (wasmConfigured) return;
	// ort.env is a singleton per resolved module -- this is the same 'ort'
	// instance CellDetector/CellClassifier import internally, so configuring
	// it here (before their first .load() call below) takes effect for them.
	// Deliberately NOT setting ort.env.wasm.wasmPaths: onnxruntime-web's own
	// bundle already resolves its wasm file via `new URL(..., import.meta.url)`,
	// which Vite statically discovers and bundles as a hashed worker asset
	// automatically (confirmed in the built output). Setting wasmPaths would
	// override that with a manually-hosted copy instead -- redundant (Vite
	// would still bundle its own copy too, unused) rather than helpful.
	// Reinforces what the bundle already auto-detects from
	// `!self.crossOriginIsolated` (GitHub Pages can't set the COOP/COEP
	// headers SharedArrayBuffer needs).
	ort.env.wasm.numThreads = 1;
	wasmConfigured = true;
}

self.onmessage = async (event) => {
	const {
		type,
		file,
		detectorUrl,
		classifierUrl,
		confThreshold,
		rotation,
		side,
		light,
		processorOnly
	} = event.data;
	if (type !== 'run') return;

	try {
		configureWasm();

		self.postMessage({ type: 'progress', stage: 'decoding' });
		const { rgb, width, height } = await decodeImageToRgbHwc(file);

		const models = (/** @type {boolean} */ useGpu) => {
			// asked for the processor after the graphics chip failed: load again. A worker
			// that has fallen back keeps the processor's models.
			if (!useGpu && modelsBackend === 'webgpu') {
				modelsPromise = null;
				modelsBackend = null;
			}
			if (!modelsPromise) {
				modelsPromise = loadModels(
					{
						createSession: (url, options) => ort.InferenceSession.create(url, options),
						Detector: CellDetector,
						Classifier: CellClassifier
					},
					{ detectorUrl, classifierUrl },
					useGpu
				).then((loaded) => ((modelsBackend = loaded.backend), loaded));
				// a failed load (a dropped connection) must not be remembered
				modelsPromise.catch(() => (modelsPromise = null));
			}
			return modelsPromise;
		};
		const useGpu = !processorOnly && (await hasWebGpu(self.navigator));

		const started = performance.now();
		const { result: page, backend } = await readWithFallback(
			models,
			({ detector, classifier }) =>
				readPage(
					detector,
					classifier,
					{ rgb, width, height },
					{
						rotation,
						side,
						light,
						confThreshold,
						onStage: (/** @type {string} */ stage) => self.postMessage({ type: 'progress', stage })
					}
				),
			useGpu
		);
		console.info(
			`photo reader: ${backend}, ${ort.env.wasm.numThreads} thread(s), ` +
				`${((performance.now() - started) / 1000).toFixed(1)} s for ${page.cells.length} cells`
		);
		const { cells } = page;
		const lines = layoutCellsIntoLines(cells);
		const unicodeBraille = layoutToUnicodeBraille(lines);

		// How the reading went, as plain numbers. The page turns them into coarse buckets before
		// anything is logged (src/lib/feedback/buckets.js); the numbers themselves stay here.
		const widths = cells
			.map((/** @type {{w: number}} */ c) => c.w)
			.sort((/** @type {number} */ a, /** @type {number} */ b) => a - b);
		const health = {
			cells: cells.length,
			cellPx: widths.length ? widths[Math.floor(widths.length / 2)] : 0,
			tiltDegrees: cells.length ? (estimateSkew(cells) * 180) / Math.PI : 0,
			seconds: (performance.now() - started) / 1000,
			backend
		};

		self.postMessage({
			type: 'result',
			unicodeBraille,
			rotation: page.rotation,
			side: page.side,
			light: page.light,
			health
		});
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		self.postMessage({ type: 'error', message });
	}
};
