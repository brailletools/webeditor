# Changelog

All notable changes to the web editor. A version's entry is written in the pull request that
bumps `version` in `package.json` (see `RELEASING.md`); the tag `vX.Y.Z` then deploys it.

## Unreleased

### Changed

- Development only: the dev server and the Playwright tests no longer send usage events to the
  real collector. To test logging locally, see `src/lib/feedback/collector/README.md`.

## 0.9.1

### Changed

- The feedback invitation is now a dialog like Settings, easy to see and closed with Escape. It
  closes itself after a minute if it is left alone (when it appeared by itself). Closing it without
  opening the survey no longer stops it for good: it only waits at least 14 days before the next
  offer. It stops once the survey has been opened, or when "Don't ask again" is chosen in the dialog (Settings and Ctrl+Alt+F still open it).

- Editing is now logged too: each time typing pauses for 10 seconds, one `document` row with
  `doc_when` = `edited` and the usual coarse categories (length, paragraphs, equations, Nemeth).
  **The collector must be updated** (paste `Code.js` again and deploy a new version), or it drops these rows.

- Rows about one document share a random `doc_id` (made in the browser when a document is loaded;
  never derived from its name or text), so a load, its edits and its export can be linked.
  The collector must be updated for this too (see above).

### Fixed

- Ctrl+Alt+F (and Ctrl+Alt+J) did not work on a Mac keyboard, where Option+letter types a symbol.
  They now match the typed letter (plus the Option+letter symbol on macOS), so the shortcuts work across keyboard layouts.
- The Do Not Track / Global Privacy Control note in Settings had a typo and was unclear.

## 0.9.0

### Added

- **Anonymous usage logging**, on by default. Each browser gets a
  random ID and a visit number. Only categories are logged. Log covers photo reading
  (cell count, cell size and tilt buckets, retries, speed), imports,
  exports, etc. Users can turn logging off. Browsers with Do Not Track or
  Global Privacy Control block logging.
- **Feedback invitation:** An (optional) feedback survey may appear at a quiet moment.

### Changed

- The sync issues list now appears only when there are issues. The "Show sync issues even when
  there are none" setting is removed.
- **Deploys now happen when a version tag is pushed**, not when `main` changes. The workflow
  checks the tag is `vX.Y.Z`, matches `package.json`, and is on `main`. See `RELEASING.md`.

## 0.8.0

Earlier releases are described in their GitHub Releases.
