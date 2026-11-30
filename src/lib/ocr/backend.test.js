import { afterEach, describe, expect, it, vi } from 'vitest';
import { hasWebGpu, loadModels, readWithFallback } from './backend.js';

class Model {
	/** @param {unknown} session */
	constructor(session) {
		this.session = session;
	}
}
const urls = { detectorUrl: 'd', classifierUrl: 'c' };
/** @typedef {{executionProviders: string[]}} Options */
const deps = (
	/** @type {(url: string, options: Options) => Promise<unknown>} */ createSession
) => ({ createSession, Detector: Model, Classifier: Model });

afterEach(() => vi.restoreAllMocks());
describe('hasWebGpu', () => {
	it('needs an adapter, not only navigator.gpu', async () => {
		expect(await hasWebGpu({})).toBe(false);
		expect(await hasWebGpu({ gpu: { requestAdapter: async () => null } })).toBe(false);
		expect(await hasWebGpu({ gpu: { requestAdapter: async () => Promise.reject(1) } })).toBe(false);
		expect(await hasWebGpu({ gpu: { requestAdapter: async () => ({}) } })).toBe(true);
	});
});

describe('loadModels', () => {
	it('uses the graphics chip when asked, the processor otherwise', async () => {
		const create = vi.fn(
			async (/** @type {string} */ url, /** @type {Options} */ options) =>
				`${url}:${options.executionProviders}`
		);
		expect((await loadModels(deps(create), urls, true)).backend).toBe('webgpu');
		const cpu = await loadModels(deps(create), urls, false);
		expect(cpu.backend).toBe('wasm');
		expect(cpu.detector.session).toBe('d:wasm');
		expect(cpu.classifier.session).toBe('c:wasm');
	});

	it('falls back when a model cannot be set up on the graphics chip', async () => {
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		const create = async (/** @type {string} */ url, /** @type {Options} */ options) => {
			if (options.executionProviders[0] === 'webgpu' && url === 'c') throw new Error('no');
			return url;
		};
		expect((await loadModels(deps(create), urls, true)).backend).toBe('wasm');
	});
});

describe('readWithFallback', () => {
	const models = vi.fn(async (/** @type {boolean} */ useGpu) => ({
		backend: useGpu ? 'webgpu' : 'wasm'
	}));

	it('tries again on the processor when reading fails on the graphics chip', async () => {
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		const read = async (/** @type {{backend: string}} */ m) => {
			if (m.backend === 'webgpu') throw new Error('device lost');
			return 'ok';
		};
		expect(await readWithFallback(models, read, true)).toEqual({ result: 'ok', backend: 'wasm' });
	});

	it('passes on a failure on the processor', async () => {
		const read = async () => Promise.reject(new Error('bad photo'));
		await expect(readWithFallback(models, read, false)).rejects.toThrow('bad photo');
	});
});
