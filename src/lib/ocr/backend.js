// Chooses what runs the two OCR models: the graphics chip (WebGPU) where the browser offers
// it, otherwise WebAssembly on the processor.

/**
 * Whether this browser can run models on the graphics chip. A browser may have
 * navigator.gpu and still offer no adapter (blocked or unsupported hardware).
 * @param {object} nav - the browser's navigator
 */
export async function hasWebGpu(nav) {
	// the type checker's Navigator does not declare `gpu` yet
	const { gpu } = /** @type {{gpu?: {requestAdapter: () => Promise<unknown>}}} */ (nav);
	try {
		return Boolean(await gpu?.requestAdapter());
	} catch {
		return false;
	}
}

/**
 * Loads both models on the graphics chip if asked and possible, else on WebAssembly.
 * @template D, C
 * @param {object} deps
 * @param {(url: string, options: {executionProviders: string[]}) => Promise<unknown>} deps.createSession
 * @param {new (session: any) => D} deps.Detector
 * @param {new (session: any) => C} deps.Classifier
 * @param {{detectorUrl: string, classifierUrl: string}} urls
 * @param {boolean} useGpu
 * @returns {Promise<{detector: D, classifier: C, backend: 'webgpu'|'wasm'}>}
 */
export async function loadModels(
	{ createSession, Detector, Classifier },
	{ detectorUrl, classifierUrl },
	useGpu
) {
	const load = async (/** @type {'webgpu'|'wasm'} */ backend) => {
		const options = { executionProviders: [backend] };
		// one after the other: the runtime does not allow two sessions to be set up at once
		// on the graphics chip
		const detector = new Detector(await createSession(detectorUrl, options));
		const classifier = new Classifier(await createSession(classifierUrl, options));
		return { detector, classifier, backend };
	};
	if (useGpu) {
		try {
			return await load('webgpu');
		} catch (error) {
			console.warn('photo reader: the graphics chip could not be used', error);
		}
	}
	return load('wasm');
}

/**
 * Runs `read` with the loaded models. If it fails on the graphics chip (a lost device, too
 * little memory, an unsupported step), loads the models again on WebAssembly and tries once
 * more.
 * @template M, R
 * @param {(useGpu: boolean) => Promise<M & {backend: string}>} models - loads, and remembers
 * @param {(m: M & {backend: string}) => Promise<R>} read
 * @param {boolean} useGpu
 */
export async function readWithFallback(models, read, useGpu) {
	const first = await models(useGpu);
	try {
		return { result: await read(first), backend: first.backend };
	} catch (error) {
		if (first.backend !== 'webgpu') throw error;
		console.warn('photo reader: failed on the graphics chip, trying the processor', error);
		const second = await models(false);
		return { result: await read(second), backend: second.backend };
	}
}
