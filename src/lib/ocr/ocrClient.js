// Main-thread wrapper around ocrWorker.js: spawns the worker lazily (don't
// pay model-load cost before the feature is used), resolves the absolute
// model URLs here rather than in the worker -- relative URLs inside a Worker
// resolve against the WORKER's own script location, not the page, so
// $app/paths's `base` must be turned into an absolute URL on this side.
// (onnxruntime-web's own wasm asset doesn't need this treatment -- Vite
// discovers and bundles it automatically, see ocrWorker.js.)
import { base } from '$app/paths';

const basePath = (base === '/' ? '' : base).replace(/^\//, '');

/** @param {string} relativeDir */
function absoluteUrl(relativeDir) {
	const path = basePath ? `${basePath}/${relativeDir}/` : `${relativeDir}/`;
	return new URL(path, window.location.href).href;
}

export const WORKER_LOAD_ERROR =
	"Couldn't start the photo reader. Try reloading the editor, or if that doesn't work please report a bug.";

/** @type {Worker | null} */
let worker = null;

function getWorker() {
	if (!worker) {
		worker = new Worker(new URL('./ocrWorker.js', import.meta.url), { type: 'module' });
	}
	return worker;
}

// The worker protocol has no request id (see ocrWorker.js's header comment), so two
// overlapping runOcr() calls would both attach listeners to the same shared worker
// and could resolve/reject each other's promise with the wrong result. The one
// current caller (+page.svelte's handleUpload) already awaits each page in sequence
// and disables its file input while OCR is running, so this can't happen through the
// UI today -- this guard is what makes that an enforced contract rather than an
// accident of how the current caller happens to behave.
let inFlight = false;

/**
 * Runs the full OCR pipeline on an uploaded image file. Resolves to Unicode
 * braille text (one line per detected text line, spaces inferred), the clockwise
 * turn, in degrees, applied to the photo before reading it (0 unless asked), the side
 * of the page read ('front' unless asked), the end of the page the light was taken
 * to come from ('top' unless asked), and `health`: plain numbers about the reading (cells found,
 * median cell width in pixels, page tilt in degrees, seconds, and what ran the models).
 * @param {File} file
 * @param {{confThreshold?: number, rotation?: 0|90|180|270, side?: 'front'|'back',
 *          light?: 'top'|'bottom', onProgress?: (stage: string) => void}} [opts]
 * @returns {Promise<{unicodeBraille: string, rotation: 0|90|180|270,
 *          side: 'front'|'back', light: 'top'|'bottom',
 *          health: {cells: number, cellPx: number, tiltDegrees: number, seconds: number,
 *                   backend: 'webgpu'|'wasm'}}>}
 */
export function runOcr(
	file,
	{ confThreshold = 0.15, rotation = 0, side = 'front', light = 'top', onProgress } = {}
) {
	if (inFlight) {
		return Promise.reject(
			new Error('OCR is already running; wait for it to finish before starting another.')
		);
	}
	inFlight = true;

	const w = getWorker();
	const modelsBase = absoluteUrl('models');

	return new Promise((resolve, reject) => {
		function cleanup() {
			inFlight = false;
			w.removeEventListener('message', handleMessage);
			w.removeEventListener('error', handleError);
		}
		/** @param {MessageEvent} event */
		function handleMessage(event) {
			const { type } = event.data;
			if (type === 'progress') {
				onProgress?.(event.data.stage);
			} else if (type === 'result') {
				cleanup();
				const { unicodeBraille, rotation, side, light, health } = event.data;
				resolve({ unicodeBraille, rotation, side, light, health });
			} else if (type === 'error') {
				cleanup();
				reject(new Error(event.data.message));
			}
		}
		/** @param {Event} event an ErrorEvent, or a plain Event if the script didn't load */
		function handleError(event) {
			cleanup();
			// A broken worker never answers again, so the next call needs a new one.
			w.terminate();
			worker = null;
			// A worker script that fails to load fires an event with no message. The
			// usual cause is a deploy since this page was opened: the old, hashed
			// script file is gone.
			const message = 'message' in event && typeof event.message === 'string' ? event.message : '';
			reject(new Error(message || WORKER_LOAD_ERROR));
		}

		w.addEventListener('message', handleMessage);
		w.addEventListener('error', handleError);
		w.postMessage({
			type: 'run',
			file,
			detectorUrl: `${modelsBase}cell_detector.onnx`,
			classifierUrl: `${modelsBase}cell_classifier.onnx`,
			confThreshold,
			// "?reader=cpu" in the address keeps the models off the graphics chip, to compare
			processorOnly: new URLSearchParams(window.location.search).get('reader') === 'cpu',
			rotation,
			side,
			light
		});
	});
}
