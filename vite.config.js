import tailwindcss from '@tailwindcss/vite';
import devtoolsJson from 'vite-plugin-devtools-json';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

/** @param {string | URL} path relative to this file, or absolute */
const versionOf = (path) =>
	JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8')).version;

// braille-bridge and brailleocr normally come from npm (the exact versions in package.json).
// To try unreleased changes, point an environment variable at a local checkout:
//   BRAILLE_BRIDGE_DIR=../braille-bridge pnpm dev
//   BRAILLEOCR_DIR=../brailleocr pnpm dev
// Imports of that package then resolve to the checkout's source, and edits there show up
// live. package.json and the lockfile are untouched.
const localCheckouts = [
	{ pkg: '@brailletools/braille-bridge', env: 'BRAILLE_BRIDGE_DIR', root: '.' },
	{ pkg: '@brailletools/brailleocr-web', env: 'BRAILLEOCR_DIR', root: 'js' }
]
	.filter(({ env }) => process.env[env])
	.map(({ pkg, env, root }) => ({ pkg, dir: resolve(process.env[env] ?? '', root) }));
for (const { pkg, dir } of localCheckouts) console.log(`Using local ${pkg} from ${dir}`);
const localBridge = localCheckouts.find(({ pkg }) => pkg === '@brailletools/braille-bridge');

export default defineConfig({
	// Shown in the page footer, so anyone can tell which release the site is running.
	// braille-bridge's is read from the package that actually gets built: the installed
	// one, or the local checkout when BRAILLE_BRIDGE_DIR is set.
	define: {
		__APP_VERSION__: JSON.stringify(versionOf('./package.json')),
		__APP_COMMIT__: JSON.stringify((process.env.GITHUB_SHA ?? '').slice(0, 7)),
		__BRAILLE_BRIDGE_VERSION__: JSON.stringify(
			localBridge
				? `${versionOf(pathToFileURL(resolve(localBridge.dir, 'package.json')))}-local`
				: versionOf('./node_modules/@brailletools/braille-bridge/package.json')
		)
	},
	resolve: {
		// One copy of onnxruntime-web for the app and brailleocr, even when brailleocr's source
		// comes from a local checkout with its own node_modules: settings made on ort.env in
		// src/lib/ocr must reach the models brailleocr loads.
		dedupe: ['onnxruntime-web'],
		alias: Object.fromEntries(
			localCheckouts.map(({ pkg, dir }) => [pkg, resolve(dir, 'src/index.js')])
		)
	},
	server: localCheckouts.length
		? { fs: { allow: ['.', ...localCheckouts.map(({ dir }) => dir)] } }
		: {},
	plugins: [tailwindcss(), sveltekit(), devtoolsJson()],
	// pandoc-wasm's browser entry does a bare `import('./pandoc.wasm')` — per
	// its own README's Vite guidance, this makes Vite treat *.wasm as a static
	// asset (returning a URL on import) instead of trying to parse it as JS.
	assetsInclude: ['**/*.wasm'],
	// Exclude latex.js and html2pdf from pre-optimization due to dynamic requires
	// They will be loaded dynamically at runtime instead. onnxruntime-web is
	// excluded too: pre-bundling rewrites its internal `new URL(..., import.meta.url)`
	// wasm reference to point inside .vite/deps/, where the wasm file was never
	// copied (dev-server-only 404, not reproduced by `vite build`). pandoc-wasm
	// is excluded for the same class of reason: its browser entry does its own
	// `await import('./pandoc.wasm')` internally (see braille-bridge's src/pandoc.js's doc
	// comment) and is only ever imported dynamically at runtime, on first
	// actual use — never eagerly, given its ~56MB wasm binary.
	optimizeDeps: {
		exclude: ['latex.js', 'html2pdf.js', 'onnxruntime-web', 'pandoc-wasm']
	},
	// pandoc-wasm's browser entry (src/index.browser.js) uses top-level await
	// to fetch/instantiate its wasm binary — Vite/esbuild's default production
	// target (~ES2020: chrome87/edge88/firefox78/safari14) predates top-level
	// await support and fails the build outright. This app already assumes a
	// modern browser for its other WASM/Worker-heavy features (liblouis,
	// onnxruntime-web), so raising the target is a fit, not a compromise.
	build: {
		target: 'es2022'
	}
});
