// Types for the parts of latex.js this app uses. It ships none, and without this svelte-check
// infers them from the minified bundle, which overflows its stack.
declare module 'latex.js' {
	export class HtmlGenerator {
		constructor(options?: { hyphenate?: boolean });
		htmlDocument(): Document;
	}
	export function parse(source: string, options: { generator: HtmlGenerator }): unknown;
}
