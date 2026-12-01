// Bundled with the app (not loaded from a CDN), so the HTML view needs no third-party server.
import { HtmlGenerator, parse } from 'latex.js';

/**
 * Saves a text string as a file with the specified filename.
 * @param {*} text
 * @param {*} filename
 */
export function downloadText(text, filename) {
	const isTex = typeof filename === 'string' && filename.toLowerCase().endsWith('.tex');
	const mime = isTex ? 'application/x-tex' : 'text/plain';
	const blob = new Blob([text], { type: mime });
	const url = URL.createObjectURL(blob);
	const a = document.createElement('a');
	a.href = url;
	a.download = filename;
	document.body.appendChild(a);
	a.click();
	document.body.removeChild(a);
	URL.revokeObjectURL(url);
}

// The complete-document template lives in braille-bridge (shared with its CLI's
// --full-doc) -- it requests a tagged PDF/UA-2 PDF; see src/latexDocument.js there
// for what it emits and why. Re-exported so callers keep importing it from here.
export { wrapLatexDocument } from '@brailletools/braille-bridge';

/**
 * Wraps LaTeX body content for browser-based rendering with latex.js.
 * Uses a minimal document structure without packages that require Node.js.
 * @param {string} content - LaTeX body content
 * @returns {string} - Simplified LaTeX document compatible with latex.js
 */
export function wrapLatexDocumentForBrowser(content) {
	const body = (content ?? '').trim();
	const safeBody = body.startsWith('Error') ? `% ${body}` : body;
	return [
		'\\documentclass{article}',
		'\\begin{document}',
		safeBody || '% Empty document',
		'\\end{document}',
		''
	].join('\n');
}

/**
 * Validates whether a string appears to be a complete LaTeX document.
 * Checks for documentclass and document environment markers.
 * @param {string} text
 * @returns {boolean}
 */
export function isCompleteLatexDocument(text) {
	const hasDocClass = /\\documentclass\{[^}]+\}/.test(text);
	const hasBegin = /\\begin\{document\}/.test(text);
	const hasEnd = /\\end\{document\}/.test(text);
	return hasDocClass && hasBegin && hasEnd;
}

/**
 * Triggers a browser download for an arbitrary Blob.
 * @param {Blob} blob
 * @param {string} filename
 */
export function downloadBlob(blob, filename) {
	const url = URL.createObjectURL(blob);
	const a = document.createElement('a');
	a.href = url;
	a.download = filename;
	document.body.appendChild(a);
	a.click();
	document.body.removeChild(a);
	URL.revokeObjectURL(url);
}

// Attributes that make the browser fetch or run something on their own.
const LOADING_ATTRIBUTES = new Set([
	'src',
	'srcset',
	'srcdoc',
	'poster',
	'background',
	'data',
	'ping',
	'action',
	'formaction'
]);
// Inline CSS that can fetch something. Backslashes are rejected too, since CSS escapes
// can spell `url` in ways a pattern won't recognise.
const LOADING_CSS = /url|image|@import|\\/i;

/**
 * Strips anything that could run script or contact another server from converted HTML.
 * The source document is user-supplied (e.g. an uploaded file), and the result is
 * inserted into this page. Ordinary inline styles are kept (the converter uses them for
 * layout), as are web links, which only load if the reader follows them.
 * @param {DocumentFragment} root
 */
function removeActiveContent(root) {
	root
		.querySelectorAll('script, style, iframe, object, embed, link, meta, base, form')
		.forEach((node) => node.remove());
	root.querySelectorAll('*').forEach((node) => {
		for (const { name, value } of Array.from(node.attributes)) {
			const isHref = name === 'href' || name === 'xlink:href';
			// An href anywhere but <a> (e.g. SVG <image>/<use>) loads its target.
			const safeLink = node.localName === 'a' && /^(https?:|mailto:|#)/i.test(value.trim());
			if (
				name.startsWith('on') ||
				LOADING_ATTRIBUTES.has(name) ||
				(isHref && !safeLink) ||
				(name === 'style' && LOADING_CSS.test(value))
			) {
				node.removeAttribute(name);
			}
		}
	});
}

/**
 * latex.js writes each list item's bullet or number as text, followed by a paragraph, and
 * relies on its own stylesheet to place them. Without it the browser adds a second marker and
 * puts the text on a later line, so the written marker is dropped and the paragraph unwrapped.
 * @param {DocumentFragment} root
 */
function useNativeListMarkers(root) {
	root.querySelectorAll('ul.list > li, ol.list > li').forEach((item) => {
		item.querySelector(':scope > .itemlabel')?.remove();
		const first = item.firstElementChild;
		if (first?.localName === 'p') first.replaceWith(...first.childNodes);
	});
}

/**
 * Converts a complete LaTeX document to an HTML body fragment (math as MathML) with
 * latex.js. All processing happens in the browser—no external API calls.
 * @param {string} latexContent - Complete LaTeX document (e.g. from wrapLatexDocument())
 * @returns {string}
 * @throws {Error} if conversion fails
 */
export function latexToHtml(latexContent) {
	// Extract just the document body for browser rendering
	// latex.js can't handle some packages, so strip them out
	const bodyMatch = latexContent.match(/\\begin\{document\}([\s\S]*?)\\end\{document\}/);
	const bodyContent = bodyMatch ? bodyMatch[1].trim() : latexContent;
	const browserLatex = wrapLatexDocumentForBrowser(bodyContent);

	// Create a new HtmlGenerator and use it to parse and generate HTML
	// latex.js API: create generator, then parse with it
	const generator = new HtmlGenerator({ hyphenate: false });
	parse(browserLatex, { generator });

	// The parse returns a DOM node tree - we need to serialize it to HTML
	// The generator's htmlDocument() method returns the full document
	const htmlDoc = generator.htmlDocument();

	// Get the body innerHTML, but remove any duplicate content or source code annotations
	let html = htmlDoc.body.innerHTML;

	// latex.js/KaTeX emits both visual HTML and MathML. Replace each KaTeX block
	// with only its MathML subtree so exported HTML is MathML-only.
	// A <template>'s content is inert: nothing in it loads or runs while we clean it up.
	const template = document.createElement('template');
	template.innerHTML = html;
	const htmlContainer = template.content;

	const katexNodes = htmlContainer.querySelectorAll('.katex');
	katexNodes.forEach((katexNode) => {
		const mathmlNode = katexNode.querySelector('.katex-mathml');
		if (!mathmlNode) {
			return;
		}

		const fragment = document.createDocumentFragment();
		Array.from(mathmlNode.childNodes).forEach((child) => {
			fragment.appendChild(child.cloneNode(true));
		});
		katexNode.replaceWith(fragment);
	});

	// Also remove any pre elements that contain source code (they'll have the LaTeX source)
	const preElements = htmlContainer.querySelectorAll('pre');
	preElements.forEach((pre) => {
		const text = pre.textContent || pre.innerText || '';
		// If the pre contains LaTeX commands, it's probably the source code
		if (text.includes('\\') || text.includes('documentclass')) {
			pre.remove();
		}
	});

	useNativeListMarkers(htmlContainer);

	removeActiveContent(htmlContainer);

	html = template.innerHTML;

	return html;
}

/**
 * Converts a complete LaTeX document to HTML using latex.js and opens it in a new tab.
 * All processing happens in the browser—no external API calls.
 * @param {string} latexContent - Complete LaTeX document (e.g. from wrapLatexDocument())
 * @returns {Promise<void>}
 * @throws {Error} if conversion fails
 */
export async function compileToHTML(latexContent) {
	try {
		const html = latexToHtml(latexContent);

		// Wrap in a complete HTML document
		const fullHtml = `<!DOCTYPE html>
<html lang="en">
<head>
	<meta charset="UTF-8">
	<meta name="viewport" content="width=device-width, initial-scale=1.0">
	<title>LaTeX to HTML</title>
	<style>
		body {
			font-family: serif;
			line-height: 1.5;
			max-width: 800px;
			margin: 0 auto;
			padding: 20px;
			background-color: #fff;
			color: #000;
		}
		code { background: #f5f5f5; padding: 2px 6px; border-radius: 3px; }
		pre { background: #f5f5f5; padding: 10px; border-radius: 3px; overflow-x: auto; }
		table { border-collapse: collapse; width: 100%; }
		td, th { border: 1px solid #ddd; padding: 8px; text-align: left; }
		th { background-color: #f5f5f5; }
	</style>
</head>
<body>
	${html}
</body>
</html>`;

		// Open in a new tab
		const blob = new Blob([fullHtml], { type: 'text/html' });
		const url = URL.createObjectURL(blob);

		// Attempt to open a new tab/window. This may be blocked by popup blockers.
		const newWindow = window.open('', '_blank');

		// Function to safely revoke the object URL
		const revokeUrl = () => {
			try {
				URL.revokeObjectURL(url);
			} catch {
				// Ignore errors during revoke
			}
		};

		if (newWindow) {
			// Navigate the newly opened window to the Blob URL
			newWindow.location.href = url;

			// Revoke the URL once the new page has loaded
			const onLoad = () => {
				revokeUrl();
				newWindow.removeEventListener('load', onLoad);
			};
			newWindow.addEventListener('load', onLoad);

			// Fallback: ensure revocation even if 'load' doesn't fire as expected
			setTimeout(revokeUrl, 60000);
		} else {
			// Popup was blocked; fall back to navigating the current window
			window.location.href = url;
			// Revoke the URL after a delay to allow navigation to complete
			setTimeout(revokeUrl, 60000);
		}
	} catch (err) {
		console.error('HTML conversion error:', err);
		throw new Error(
			`HTML conversion failed: ${err instanceof Error ? err.message : 'Unknown error'}`
		);
	}
}
