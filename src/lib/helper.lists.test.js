// @vitest-environment jsdom
// @ts-nocheck
import { describe, test, expect } from 'vitest';
import { latexToHtml, wrapLatexDocument } from './helper.js';

// With the real latex.js: lists must rely on the browser's own bullets and numbers.
describe('latexToHtml lists', () => {
	test('writes one marker per item, with the text on the same line', () => {
		const html = latexToHtml(
			wrapLatexDocument(
				'\\begin{enumerate}\n\\item one\n\\begin{itemize}\n\\item nested\n\\end{itemize}\n\\item second\n\\end{enumerate}'
			)
		);
		const root = new DOMParser().parseFromString(html, 'text/html').body;

		expect(root.textContent).not.toMatch(/•|1\.|2\./);
		expect(root.querySelectorAll('li > p')).toHaveLength(0);
		expect(root.querySelectorAll('ol > li')).toHaveLength(2);
		expect(root.querySelector('ol > li > ul > li').textContent.trim()).toBe('nested');
		expect(root.querySelector('ol > li').textContent.trim()).toMatch(/^one/);
	});
});
