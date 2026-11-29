// disable server side rendering on all pages
export const ssr = false;

// Writes an index.html (an empty shell, since there is no server-side rendering), so the
// home page is served with status 200. Without it, GitHub Pages answers "/" with the
// 404.html fallback and status 404.
export const prerender = true;
