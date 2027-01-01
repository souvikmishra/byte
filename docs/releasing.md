# Releasing BYTE

How to ship a version to the Chrome Web Store and Firefox Add-ons (AMO). The store text lives in `docs/store/listing.md`, the images in `design/store/`.

## Every release

1. **Bump** `manifest.json` `version` (patch for fixes, minor for features) and add the release entry to `CHANGELOG.md` in a commit on the release branch. Each store rejects a version it has already seen.
2. **Merge** the work, bump included, to `main` through a PR (GitHub Actions CI runs `npm test`, `npm run lint`, offline Playwright specs, and the zip allowlist check automatically; Greptile and CodeRabbit review the head commit). Merge or squash, never rebase-merge, because rebased commits lose their signatures. Then `git checkout main && git pull`, and check `git status` is clean and `manifest.json` has the new version: steps 3, 4 and 6 use this commit.
3. **Check** on `main`:
   - `npm test`: all pass
   - `npm run lint`: 0 errors, 0 warnings, 0 notices (lints the staged Firefox target with `--warnings-as-errors`)
   - `npm run e2e` once (live YouTube; mind the rate limit)
   - the manual list in AGENTS.md ("Also by hand before a release")
4. **Build**: `npm run build` writes two clean store zips into `web-ext-artifacts/`: `byte-<version>-chrome.zip` (drops `background.scripts` & `browser_specific_settings`) and `byte-<version>-firefox.zip` (drops `background.service_worker`). Each holds only `manifest.json`, `background.js`, `content.js`, `lib/`, `popup/`, `icons/` and `LICENSE`.
5. **Store text**, if `docs/store/listing.md` or `PRIVACY.md` changed: the workflow sends only the package, so update both dashboards by hand before the tag: the description, the privacy answers and, on Firefox, the privacy policy. In Chrome, save the draft but don't submit it: the tag submits text and package together, and an item in review has to be cancelled before it can change.
6. **Tag** the merged commit that holds the bump (the one the zips were built from): `git tag -s v<version> -m "BYTE <version>" && git push origin v<version>`.
7. **Automated CI/CD (`.github/workflows/release.yml`):** pushing a `v*.*.*` tag automatically runs `npm test`, `npm run lint`, the offline Playwright suite, verifies the tag matches `manifest.json`, builds & allowlist-checks both target zips, publishes the **GitHub Release** with `byte-<version>-chrome.zip`, `byte-<version>-firefox.zip`, and `SHA256SUMS.txt`, and submits each target to Chrome Web Store (API v2) and Firefox AMO when the store secrets below are configured. Reviewer notes belong to one Firefox version, so add them once this has uploaded it: AMO Developer Hub → BYTE → the new version → Notes to reviewer, from `docs/store/listing.md`.
8. **First-time manual upload (`v1.0.0` only):** both stores require creating the initial listing manually once before API submissions can run:
   - **Chrome**: [Developer Dashboard](https://chrome.google.com/webstore/devconsole) → New item → Upload `web-ext-artifacts/byte-1.0.0-chrome.zip`. Fill in `docs/store/listing.md`, upload `design/store/chrome/` images, paste the YouTube video URL, then Submit for review. Copy the newly assigned Item ID into GitHub secret `CWS_EXTENSION_ID`.
   - **Firefox**: [AMO Developer Hub](https://addons.mozilla.org/developers/) → Submit a New Add-on → Upload `web-ext-artifacts/byte-1.0.0-firefox.zip`. Compatibility: **Firefox (desktop) only**, not Android. Source code question: **No**. Fill in `docs/store/listing.md` + screenshots.

## Automated store publishing secrets (one-time setup after v1.0.0)

Add these under GitHub **Settings → Secrets and variables → Actions** so every `v*.*.*` tag submits automatically to both stores (if omitted, the workflow skips that store cleanly and still publishes the GitHub Release):

- **Chrome Web Store (Publish API v2, `scripts/publish-cws.mjs`):**
  - `CWS_PUBLISHER_ID` — Developer Dashboard → Account → Publisher ID
  - `CWS_EXTENSION_ID` — 32-character item ID assigned on your first upload
  - `CWS_CLIENT_ID`, `CWS_CLIENT_SECRET`, `CWS_REFRESH_TOKEN` — Google Cloud OAuth2 credentials with scope `https://www.googleapis.com/auth/chromewebstore` (enable the Chrome Web Store API in Google Cloud Console)
  - *(Optional repo variable)* `CWS_PUBLISH_TYPE`: `DEFAULT_PUBLISH` (default) or `STAGED_PUBLISH`
- **Firefox Add-ons (AMO, `web-ext sign --channel=listed`):**
  - `AMO_JWT_ISSUER` — AMO Developer Hub → Tools → Manage API Keys
  - `AMO_JWT_SECRET` — AMO Developer Hub → Tools → Manage API Keys

## Store review: what to expect

- Chrome review usually takes 1–3 days. It can take longer for a first submission, or after a permission changes. Adding a permission makes Chrome **disable BYTE for existing users until they accept it**, so avoid adding any (AGENTS.md: never without asking).
- AMO signs the upload automatically within minutes, and a human may review it later. A data-collection declaration (`data_collection_permissions`) is required. BYTE declares `websiteActivity` since 1.1.0, because Curate passes the user's choice to YouTube, and must keep the key in every version. Firefox asks existing users to accept any data type a new version adds, so avoid adding more.
- If a reviewer rejects it, the email names the policy. Typical causes: a vague single-purpose statement, a permission without a justification, or the word "YouTube" placed so it looks like an official product. The answers in `docs/store/listing.md` are written to avoid these.

## Things that are permanent

- The Firefox add-on id `byte@byte-extension` (in `manifest.json`): it can never change once listed.
- The Chrome item id, assigned on first upload. Store links use it.
- `data_collection_permissions` must stay in every later version.
