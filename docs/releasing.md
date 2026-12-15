# Releasing BYTE

How to ship a version to the Chrome Web Store and Firefox Add-ons (AMO). The store text lives in `docs/store/listing.md`, the images in `design/store/`.

## Every release

1. **Bump** `manifest.json` `version` (patch for fixes, minor for features) and add the release entry to `CHANGELOG.md` in a commit on the release branch. Each store rejects a version it has already seen.
2. **Merge** the work, bump included, to `main` through a PR (GitHub Actions CI runs `npm test`, `npm run lint`, offline Playwright specs, and the zip allowlist check automatically; Greptile and CodeRabbit review the head commit). Merge or squash, never rebase-merge, because rebased commits lose their signatures. Then `git checkout main && git pull`, and check `git status` is clean and `manifest.json` has the new version: steps 3–5 use this commit.
3. **Check** on `main`:
   - `npm test`: all pass
   - `npm run lint`: 0 errors and the 3 known warnings listed in AGENTS.md
   - `npm run e2e` once (live YouTube; mind the rate limit)
   - the manual list in AGENTS.md ("Also by hand before a release")
4. **Build**: `npm run build` writes `web-ext-artifacts/byte-<version>.zip`. The same zip goes to both stores. It should hold only `manifest.json`, `background.js`, `content.js`, `lib/`, `popup/`, `icons/` and `LICENSE`: check with `unzip -l`.
5. **Tag** the merged commit that holds the bump (the one the zip was built from): `git tag -s v<version> -m "BYTE <version>" && git push origin v<version>`.
6. **Upload**:
   - **Chrome**: [Developer Dashboard](https://chrome.google.com/webstore/devconsole) → BYTE → Package → Upload new package. Update the store listing if features changed, then Submit for review. Leave "publish automatically after approval" on unless the release should wait for a launch day.
   - **Firefox**: [AMO Developer Hub](https://addons.mozilla.org/developers/) → BYTE → Upload New Version. Compatibility: **Firefox (desktop) only**, not Android. The source code question is **No**: nothing is minified or bundled. Add release notes in plain words.
7. **Announce** to users if it's user-visible: a line in the store's "What's new", and a GitHub release from the tag (`gh release create v<version> web-ext-artifacts/byte-<version>.zip`) with plain-language release notes copied from `CHANGELOG.md`.

## Store review: what to expect

- Chrome review usually takes 1–3 days. It can take longer for a first submission, or after a permission changes. Adding a permission makes Chrome **disable BYTE for existing users until they accept it**, so avoid adding any (AGENTS.md: never without asking).
- AMO signs the upload automatically within minutes, and a human may review it later. A data-collection declaration (`data_collection_permissions`) is required. BYTE declares `none` and must keep the key in every version.
- If a reviewer rejects it, the email names the policy. Typical causes: a vague single-purpose statement, a permission without a justification, or the word "YouTube" placed so it looks like an official product. The answers in `docs/store/listing.md` are written to avoid these.

## Things that are permanent

- The Firefox add-on id `byte@byte-extension` (in `manifest.json`): it can never change once listed.
- The Chrome item id, assigned on first upload. Store links use it.
- `data_collection_permissions` must stay in every later version.
