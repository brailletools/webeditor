// Privacy-preserving usage log (UW HSD exempt study STUDY00027193).
//
// What leaves the browser: a random browser id, a visit number, an event name and a few fields
// whose values are drawn from the fixed lists in EVENTS below. Anything else is dropped before
// sending. No document text, photo, file name, address or exact number is ever sent, and the id
// is never put in the survey link. The person can turn logging off and reset the id in Settings.
//
// Events are collected and sent together: after a pause of a few seconds, when the tab is hidden,
// and when the page is closed (the caller asks for flush()). Nothing is sent while no collector
// address is set (see config.js).

export const STORAGE_KEY = 'brailletools-usage-log';

const BUCKETS = {
	cells: ['0', '1-20', '21-200', '200+'],
	cellSize: ['<15px', '15-45px', '>45px'],
	tilt: ['<2°', '2-8°', '>8°'],
	latency: ['<1s', '1-5s', '5-15s', '15s+'],
	retries: ['1', '2', '3+'],
	length: ['0', '1-200', '201-2000', '2001-20000', '20000+'],
	count: ['0', '1-5', '6-20', '21+'],
	sessionLength: ['<1m', '1-5m', '5-15m', '15-60m', '60m+']
};
/** A random id made in the browser for one document; never derived from its name or text. */
const UUID = 'uuid';
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const FORMATS = ['brf', 'tex', 'md', 'html', 'docx', 'ocr'];

/** Every event and field that may be logged, with the only values each field may take. */
export const EVENTS = {
	ocr: {
		cells_detected_bucket: BUCKETS.cells,
		cell_size_bucket: BUCKETS.cellSize,
		tilt_bucket: BUCKETS.tilt,
		ocr_retry_in_session: BUCKETS.retries,
		toggles_used: { subsetOf: ['rotated', 'flipped_side', 'inverted_light'] },
		ocr_backend: ['webgpu', 'wasm'],
		latency_bucket: BUCKETS.latency
	},
	// One summary when a visit ends: how long the page was in view, and how much was done.
	session: {
		session_length_bucket: BUCKETS.sessionLength,
		ocr_readings_bucket: BUCKETS.count,
		imports_bucket: BUCKETS.count,
		exports_bucket: BUCKETS.count,
		uses_nemeth: ['yes', 'no']
	},
	outcome: {
		post_ocr_outcome: ['exported_as_is', 'edited_then_exported', 'rescanned', 'abandoned']
	},
	import: { doc_id: UUID, import_format: FORMATS },
	// What the document looks like, when it is loaded, when it is saved, and after typing pauses. Equations are
	// Nemeth math; paragraphs are everything else.
	document: {
		doc_id: UUID,
		doc_when: ['loaded', 'exported', 'edited'],
		doc_length_bucket: BUCKETS.length,
		doc_paragraphs_bucket: BUCKETS.count,
		doc_equations_bucket: BUCKETS.count,
		uses_nemeth: ['yes', 'no']
	},
	export: { doc_id: UUID, export_format: FORMATS, grade: ['1', '2', 'math'] }
};

/**
 * Keeps only the fields an event allows, with allowed values. Returns null if the event is
 * unknown or nothing valid is left.
 * @param {string} event
 * @param {Record<string, unknown>} fields
 */
export function cleanEvent(event, fields) {
	const schema = /** @type {Record<string, any>} */ (EVENTS)[event];
	if (!schema) return null;
	/** @type {Record<string, string | string[]>} */
	const out = {};
	for (const [name, allowed] of Object.entries(schema)) {
		const value = fields[name];
		if (allowed === UUID) {
			if (typeof value === 'string' && UUID_PATTERN.test(value)) out[name] = value;
		} else if (Array.isArray(allowed)) {
			if (typeof value === 'string' && allowed.includes(value)) out[name] = value;
		} else if (Array.isArray(value) && value.every((x) => allowed.subsetOf.includes(x))) {
			out[name] = [...new Set(value)].sort();
		}
	}
	return Object.keys(out).length ? out : null;
}

/**
 * @typedef {Object} Deps
 * @property {Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null} storage
 * @property {(body: string, ending: boolean) => void} send posts one JSON batch (`ending`: the
 *   page is closing, so use a way that survives that); failures must be swallowed
 * @property {(fn: () => void, ms: number) => unknown} [schedule] runs fn after ms (setTimeout)
 * @property {(handle: unknown) => void} [cancel] cancels what schedule returned (clearTimeout)
 * @property {number} [pauseMs] how long without a new event counts as a pause
 * @property {string | null} endpoint where events go; null keeps logging off
 * @property {() => string} newId
 * @property {boolean} [optedOutByBrowser] the browser asks not to be tracked
 */

/** @param {Deps} deps */
export function createTelemetry({
	storage,
	send,
	endpoint,
	newId,
	optedOutByBrowser = false,
	schedule = (fn, ms) => setTimeout(fn, ms),
	cancel = (handle) => clearTimeout(/** @type {any} */ (handle)),
	pauseMs = 5000
}) {
	/** @type {{enabled: boolean, id: string, visits: number}} */
	let state = { enabled: true, id: '', visits: 0 };
	let session = 0;
	/** @type {{event: string, fields: Record<string, string | string[]>}[]} */
	let queue = [];
	/** @type {unknown} */
	let timer = null;

	function load() {
		try {
			const saved = JSON.parse(storage?.getItem(STORAGE_KEY) ?? 'null');
			if (saved && typeof saved.id === 'string') {
				state = {
					enabled: saved.enabled !== false,
					id: saved.id,
					visits: Number.isInteger(saved.visits) ? saved.visits : 0
				};
			}
		} catch {
			// unreadable storage: start fresh
		}
	}
	function save() {
		try {
			storage?.setItem(STORAGE_KEY, JSON.stringify(state));
		} catch {
			// storage blocked: the settings last for this visit only
		}
	}

	load();
	if (!state.id) state.id = newId();
	// A browser that asks not to be tracked is never logged, whatever the saved setting.
	const active = () => state.enabled && !optedOutByBrowser;
	if (active()) state.visits += 1;
	session = state.visits;
	save();

	function dropQueue() {
		queue = [];
		if (timer !== null) cancel(timer);
		timer = null;
	}

	/** @param {boolean} ending */
	function flush(ending) {
		if (timer !== null) cancel(timer);
		timer = null;
		if (!queue.length || !active() || !endpoint) return;
		const events = queue;
		queue = [];
		try {
			send(JSON.stringify({ v: 1, id: state.id, visit: session, events }), ending);
		} catch {
			// logging never gets in the way of the editor
		}
	}

	return {
		/** Whether events would be logged (the setting, and the browser's own request). */
		isEnabled: active,
		/** Whether the person has turned logging on in Settings. */
		isSettingOn: () => state.enabled,
		browserAsksNotToTrack: optedOutByBrowser,
		/** Logging only reaches anyone once a collector address is set. */
		isSending: () => active() && Boolean(endpoint),
		/** @param {boolean} on */
		setEnabled(on) {
			state.enabled = on;
			if (!on) dropQueue();
			save();
		},
		/** A new random id, and the visit count starts again. Nothing links it to the old one. */
		resetId() {
			dropQueue(); // events waiting under the old id are not sent
			state = { ...state, id: newId(), visits: active() ? 1 : 0 };
			session = state.visits;
			save();
		},
		/**
		 * @param {string} event
		 * @param {Record<string, unknown>} fields
		 */
		log(event, fields) {
			if (!active() || !endpoint) return false;
			const clean = cleanEvent(event, fields);
			if (!clean) return false;
			queue.push({ event, fields: clean });
			// a pause of a few seconds ends the batch
			if (timer !== null) cancel(timer);
			timer = schedule(() => flush(false), pauseMs);
			return true;
		},
		/**
		 * Sends what is waiting, now. Call it when the tab is hidden, and with `ending` when the
		 * page is closing.
		 * @param {{ending?: boolean}} [options]
		 */
		flush({ ending = false } = {}) {
			flush(ending);
		}
	};
}
