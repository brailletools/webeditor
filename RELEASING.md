# Releasing webeditor

`main` only changes through pull requests. **Pushing a version tag deploys the site**
(GitHub Pages, https://brailletools.org/); merging to `main` alone does not. A release is a
version tag on a commit on `main`.

## Making a change

1. Branch from an up-to-date `main`: `git switch main && git pull && git switch -c my-change`.
2. Open a pull request. CI must pass before it can merge: `lint`, `unit`, `a11y`, and `sync`.
   Run `pnpm test:a11y` yourself after any UI change.
3. Merge the PR. This does not change the live site. Never push to `main` directly.
4. To publish what is on `main`, cut a release (below): the tag triggers **Deploy to GitHub Pages**.

## Updating a pinned dependency

CI and the deploy build exactly the versions pinned here, not your local checkouts:

- **braille-bridge, brailleocr-web and liblouis-env-web** come from npm, pinned to an exact
  version in `package.json`. Releasing one of them (pushing its tag) publishes it to npm; see that
  repo's own `RELEASING.md`. Then, in a webeditor PR:

  ```bash
  pnpm add @brailletools/braille-bridge@0.6.2 --save-exact
  pnpm add @brailletools/brailleocr-web@0.3.3 --save-exact
  pnpm add -D @brailletools/liblouis-env-web@0.1.4 --save-exact
  ```

  This updates `package.json` and `pnpm-lock.yaml`; commit both.

- **The OCR models** come from a tag of [brailletools/dataset](https://github.com/brailletools/dataset),
  named in `dataset.version` and downloaded by `scripts/fetch-models.mjs`. Make sure the tag
  exists first, then change `dataset.version` in a PR.

A weekly workflow, `check-npm-releases.yml`, opens an issue when a `package.json` pin is behind
npm's latest version. It never bumps a pin for you, so you can test the new release first.

To test unreleased braille-bridge or brailleocr changes before releasing them, use
`BRAILLE_BRIDGE_DIR=../braille-bridge pnpm dev` or `BRAILLEOCR_DIR=../brailleocr pnpm dev` (see the
README).

## Cutting a release

1. In a PR, bump `version` in `package.json` (pre-1.0: bump the minor for features, the patch for
   fixes), add that version's entry to `CHANGELOG.md`, and merge it.
2. Tag the merge commit — the tag **must equal `v` + the `package.json` version**:

   ```bash
   git switch main && git pull
   git log -1 --oneline            # confirm this is the merge commit you mean to release
   git tag v0.2.1
   git push origin v0.2.1
   ```

3. The **Release** workflow validates the tag (format `vX.Y.Z`; matches `package.json`; the commit
   is on `main`) and creates a GitHub Release with generated notes. The **Deploy to GitHub Pages**
   workflow runs on the same tag and publishes the site from it.

To roll back, open the Actions tab, pick an older successful Deploy run, and re-run it.

One-time setting: Settings → Environments → `github-pages` → Deployment branches and tags must
allow tags matching `v*`. Otherwise tag-triggered deploys are refused.

Tags are protected: `v*` tags can be created but **never moved or deleted**. If a tag turns out to
be wrong, publish the next patch version instead. (If you truly must remove one, an admin has to
temporarily disable the tag ruleset in Settings → Rules.)
