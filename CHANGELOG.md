# Changelog

All notable changes to the web editor. A version's entry is written in the pull request that
bumps `version` in `package.json` (see `RELEASING.md`); the tag `vX.Y.Z` then deploys it.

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
