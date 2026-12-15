# Contributing to BYTE

Thanks for wanting to help make YouTube calmer and cleaner.

## Principles

BYTE is intentionally small and strict:

- **Plain JavaScript, no build step, no runtime dependencies.** Every shipped file in `manifest.json`, `background.js`, `content.js`, `lib/`, and `popup/` runs as-is in Chrome and Firefox MV3.
- **Zero network requests, zero tracking.** A unit test (`test/unit/extension-files.test.js`) fails if shipped code introduces `fetch`, `XMLHttpRequest`, `sendBeacon`, or remote scripts/stylesheets.
- **No new browser permissions** (`storage` and `*://*.youtube.com/*` only). Adding permissions triggers browser re-consent warnings and disables BYTE for existing users until accepted.
- **Fail safe against YouTube changes.** Keep DOM selectors grouped in `lib/core.js`, never break YouTube's own controls, and add health checks for new DOM features.

See [AGENTS.md](AGENTS.md) for the full architecture, wiring patterns, motion rules, and health-check conventions.

## Local setup

```sh
git clone https://github.com/souvikmishra/byte.git
cd byte
npm install
npx playwright install chromium
```

Load the extension directly from the repo root:
- **Chrome / Brave / Edge:** `chrome://extensions` → Developer mode → **Load unpacked** → select this folder.
- **Firefox:** `about:debugging` → **This Firefox** → **Load Temporary Add-on** → select `manifest.json`.

## Running checks

Prefer the offline suite while iterating:

```sh
npm test                                                                          # fast unit & cross-file checks
npm run lint                                                                      # web-ext lint (0 errors expected)
npx playwright test popup-mirror popup-storage-order content-offline health-offline # offline popup & page specs
npm run build                                                                     # store zip in web-ext-artifacts/
```

`npm run e2e` runs against live `youtube.com`. Use it sparingly—repeated full runs can trigger YouTube rate limits/CAPTCHAs on your network.

## Opening a pull request

1. Put new pure logic in `lib/core.js` with unit tests in `test/unit/`.
2. If you change `lib/mark.js`, regenerate icons and brand SVGs with `node scripts/generate-icons.js`.
3. Keep PRs focused on one concern and verify `npm test`, `npm run lint`, and the offline Playwright specs pass.
