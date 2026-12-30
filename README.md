# webeditor

A website for working with braille documents: type braille, or upload
a braille file, and view it alongside the same document as LaTeX or
Markdown — editing either side updates the other. Download the result
as LaTeX, Markdown, or Word, or open an HTML preview. It supports math
in Nemeth format. Try it at https://brailletools.org/

## What it does

- **Two live-synced panes.** The braille pane is the source of truth; the second pane shows
  LaTeX or Markdown (switch with the format selector). Edits in either pane update the other at
  paragraph/equation granularity, and anything that can't be synced is listed, with the reason,
  under "sync issues" below the panes, with a link to jump to it.
- **Upload** `.brf` / `.brl` (braille), `.md`, `.tex` and `.docx` (converted through Pandoc,
  in your browser), or **photos of embossed braille pages** (read with OCR, entirely client-side). Photograph pages
  with the top of the page at the top. A sideways or upside-down photo reads as
  nonsense: use the **Rotate left**, **Rotate right** or **Turn upside down** button that appears
  for each photo to turn it and read it again. **Try light from the bottom** helps when the
  light came from the bottom end of the page. A double-sided page is read from the front, the side
  facing the camera; **Read the other side** reads the back from the same photo.
- **HTML preview** — switch the second pane to a read-only rendered view (math as MathML).
- **Download** LaTeX, Markdown, or Word, or **Open HTML** for a preview in a new tab.
- **Settings & Instructions** — choose the braille table (the liblouis table used to translate
  between braille and text), read how to photograph pages and set up NVDA with a braille display, and
  turn these on:
  - **Treat each braille line as a paragraph** — off, a blank line starts a new paragraph and a single
    line break is just a wrapped line (right for hard-wrapped BRFs). Turn it on for files where every
    line is its own paragraph.
  - **Show sync issues even when there are none** — keeps the sync issues list on screen; it
    appears by itself when something is still out of sync after you pause typing.

### Math that can't be translated

If part of a Nemeth expression isn't understood, the LaTeX or Markdown side
marks it:

- `[?156]`: a braille cell that wasn't understood, shown where it occurs by its dot numbers (a
  character that isn't braille shows its code, such as `[?U+0001]`).
- `[?]` after the math: something else is wrong, such as a fraction that isn't closed.

You can still edit the rest of an expression holding a cell mark such as `[?156]`: the cell is
kept in the braille. With a `[?]` or `[?U+...]` mark, correct the braille instead; edits on the
LaTeX or Markdown side don't change it while the mark remains.

Everything runs in the browser; nothing you upload is sent to a server.

### Accessible PDFs

The downloaded `.tex` is set up to compile to a **tagged PDF (PDF/UA-2)** — the structure, language, document title and MathML-tagged math that screen readers need. The title comes from the file name. Compile it with `pdflatex` or `lualatex` from **TeX Live / MiKTeX 2025 or later** (older versions don't understand the tagging commands). This produces the tags but doesn't validate them; check the PDF with [veraPDF](https://verapdf.org/) or PAC before claiming conformance. Details and one `lualatex` limitation are in [braille-bridge's README](https://github.com/brailletools/braille-bridge#wraplatexdocumentbody--title-author-lang-accessible-).

## Developing

Uses Node 20 and [pnpm](https://pnpm.io/) 10. The braille ⟷ LaTeX/Markdown conversion comes
from npm ([`@brailletools/braille-bridge`](https://www.npmjs.com/package/@brailletools/braille-bridge)).
The OCR code isn't on npm yet, so check out [brailleocr](https://github.com/brailletools/brailleocr)
next to this repo:

```
braille/
├── webeditor/      ← this repo
└── brailleocr/     ← https://github.com/brailletools/brailleocr
```

```bash
pnpm install
pnpm dev                # fetches liblouis + the OCR models, then starts Vite
pnpm dev -- --open      # ...and opens the app in a browser tab
```

If you change brailleocr, re-run `pnpm install` and clear `node_modules/.vite` — pnpm copies
`file:` dependencies, so the app won't see the change otherwise.

### Working on braille-bridge at the same time

To try unreleased braille-bridge changes, check it out next to this repo and point the app at it:

```bash
BRAILLE_BRIDGE_DIR=../braille-bridge pnpm dev
```

The app then uses that checkout's source, and your edits show up live. `package.json` and the
lockfile don't change, so there's nothing to undo; the page footer shows the braille-bridge version
with `-local` on the end. The same variable works for `pnpm test:unit`, `pnpm build` and the
Playwright tests. Release braille-bridge before merging a webeditor change that depends on it.

### Pinned versions

CI and the deploy build exactly these versions:

| Pinned in              | Package or repository                                                                            | Purpose                             |
| ---------------------- | ------------------------------------------------------------------------------------------------ | ----------------------------------- |
| `package.json` (exact) | [`@brailletools/braille-bridge`](https://www.npmjs.com/package/@brailletools/braille-bridge)     | braille ⟷ LaTeX/Markdown conversion |
| `package.json` (exact) | [`@brailletools/liblouis-env-web`](https://www.npmjs.com/package/@brailletools/liblouis-env-web) | the liblouis browser build          |
| `brailleocr.version`   | [brailleocr](https://github.com/brailletools/brailleocr) (CI clones this tag)                    | photo OCR                           |
| `dataset.version`      | [dataset](https://github.com/brailletools/dataset)                                               | OCR model weights                   |

To pick up a new release, change the pin in a pull request — see [RELEASING.md](RELEASING.md).

### Checks

```bash
pnpm lint                                # Prettier + ESLint
pnpm check                               # Svelte type check
pnpm test:unit                           # Vitest
pnpm exec playwright install chromium    # once
pnpm test:a11y                           # axe-core accessibility checks (see CLAUDE.md)
pnpm test:sync                           # bidirectional sync, in a real browser
pnpm test:format                         # second-pane formats and uploads
```

Run `pnpm test:a11y` after any UI change — this tool's audience includes screen-reader users, so
treat a failure as a real bug.

## Building

```bash
pnpm build      # static site in build/
pnpm preview
```

## Contributing and releases

Changes go through pull requests that must pass CI; `main` deploys to GitHub Pages when a PR is
merged, and releases are version tags on `main`. See [RELEASING.md](RELEASING.md).

## Dependencies & Credits

This project uses the following open-source libraries:

### [braille-bridge](https://github.com/brailletools/braille-bridge)

The braille ⟷ LaTeX/Markdown conversion (including its own Nemeth math parser) and the
live-sync document model.

- **License**: BSD-3-Clause

### [brailleocr](https://github.com/brailletools/brailleocr) and [onnxruntime-web](https://github.com/microsoft/onnxruntime)

Reads photos of embossed braille pages, running ONNX models in the browser.

- **License**: BSD-3-Clause (brailleocr), MIT (onnxruntime-web)

### [liblouis](https://github.com/liblouis/liblouis)

Provides Braille translation tables and conversion logic for various languages and Braille grades.

- **License**: LGPL v2.1+
- **Usage**: Translates between Braille and text, supports Grade 1, Grade 2, and UEB; the
  [JavaScript binding](https://github.com/liblouis/liblouis.js) (compiled to WebAssembly) runs it
  in the browser

### [pandoc-wasm](https://github.com/pandoc/pandoc-wasm)

[Pandoc](https://pandoc.org/) compiled to WebAssembly.

- **License**: GPL-2.0-or-later
- **Usage**: Converts uploaded `.tex` / `.docx` files to Markdown, and Markdown to Word

### [latex.js](https://github.com/michael-brade/LaTeX.js)

A JavaScript LaTeX parser that generates HTML from LaTeX source code, enabling client-side rendering.

- **License**: MIT
- **Usage**: Converts LaTeX to HTML for the HTML preview; bundled with the site, not loaded from a CDN
