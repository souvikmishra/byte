# BYTE

A Chrome + Firefox (MV3) extension that cleans up YouTube: it hides Shorts, sets grid density, can hide thumbnails and promo sections, and shows a channel-insight bar. It's plain JS with no build step and no dependencies at runtime.

## Layout
- `manifest.json`: MV3 manifest. The `browser_specific_settings.gecko` section is for Firefox; keep both browsers working.
- `content.js`: everything that runs on the page. One IIFE, injected at `document_start` on `*.youtube.com`, after `lib/core.js` and `lib/mark.js`.
- `lib/core.js`: pure logic (selector lists, settings defaults, CSS builders) shared by `content.js`, the popup, `background.js` and the unit tests.
- `lib/mark.js`: bite-mark and bitten-E wordmark geometry, and the logo (`LOGO`, `logoSVG`: the popup header, the only logo used outside the extension); shared by `content.js` (the notice's mark), the popup, `background.js` and the icon generator. Ships.
- `background.js`: service worker; sets storage defaults on install, paints the toolbar icon in the chosen accent (`chrome.action.setIcon`), and sets the per-tab outline icon while a health check failed on that tab (`HEALTH` messages from `content.js`). Loads `lib/core.js` + `lib/mark.js` (`importScripts` in Chrome, `background.scripts` in Firefox).
- `dev/`: dev mode (Option-click YouTube's logo: hide things by pointing, copy a prompt to build it). **Never ships**: the manifest loads it for unpacked use and `scripts/build-zips.cjs` drops it. See `dev/README.md`.
- `popup/`: the toolbar popup (`popup.html/.css/.js`); `popup/wireframe.js` draws its lo-fi YouTube picture and loads before `popup.js`.
- `design/`: the design system, dev-only (ignored by web-ext). `design/README.md` indexes it: brand rules, palettes and tokens, `brand/` (mark and wordmark SVGs), `ui-icons/` (the popup's pixel icons; DNA in the root `icons.yaml`, draw-icons skill), `screenshots/popup/` and `screenshots/page/`. Put new design assets here, not elsewhere.
- `scripts/generate-icons.js`: regenerates `icons/*.png` and `design/brand/*.svg` from `lib/mark.js`; Node stdlib only. `npm test` checks the committed files match.
- `scripts/screenshot-popup.js` (`npm run screenshots`): re-shoots `design/screenshots/popup/` with a stubbed `chrome` and sample data. Re-run it after visible popup changes.
- `scripts/screenshot-page.js` (`npm run screenshots:page`): shoots the on-page channel bar (`#byte-insight`) in YouTube light/dark, collapsed/expanded, into `design/screenshots/page/`. Hits **live YouTube** (`/podcasts`) once per theme, so run it sparingly.
- `scripts/diagnose-miniplayer.js`: console diagnostic for mini player problems in a real profile.
- `site/`: the share page, https://souvikmishra.github.io/byte/ (dev-only). It carries the preview card, because the Chrome Web Store's own tags sit too far down its page for WhatsApp, then forwards laptops to their store by script. Phones and tablets can't install BYTE, so they stay on the page and can send themselves the link. Offline spec: `share-page`. `.github/workflows/pages.yml` publishes it from `main` and copies in the card image and icon.
- `docs/`: task specs. Read the relevant one before starting a task.
- `test/unit/`, `test/e2e/`, `package.json`, `playwright.config.js`, `web-ext-config.cjs`: dev-only tooling.

## How features are wired (follow this pattern)
- Each setting has a `byte_*` key in `chrome.storage.local`, an install default in `background.js`, a field in `Core.readSettings`/`Core.effectiveState`, and is applied in `content.js` `applyAll(trigger)`, which re-runs on `storage.onChanged` (and on `yt-navigate-finish`). The popup control only writes storage; there are no `SET_*` messages. Two exceptions, both popup to page: a long-lived port named `'byte-popup'` (`COMPARE` / `HIGHLIGHT`; when the popup disconnects the page is restored), and a `GET_STATUS` message to the active tab that answers `{ sessionBlocked, page, channelCounts, hidden, channel }` (`page` from `Core.pageKind`; `channelCounts` only on home/subscriptions; `hidden` = `{ shorts, promos }`: distinct Shorts videos (`Core.countHiddenShorts`) and promo shelves, only for what the committed state hides; `channel` = the `/@handle` on a channel page, else null).
- Keys: `byte_theme` (popup only: system/light/dark), `byte_count` (Shorts hidden total). `byte_feed_memory` is **not a setting**: the content script writes the last measured home/subscriptions feed (`{ source, at, total, counts }`, at most every 10s, plus once on `yt-navigate-start` when leaving the feed) for the popup's channel share. At `yt-navigate-start` `location` already names the next page but the old page is still the active one (checked live), so the leave write reads the page element seen at the last tick. It and `byte_count` change on their own, so `storage.onChanged` excludes both from re-apply.
- `applyAll(trigger)`: `'init'`, `'navigate'`, `'compare'` and `'instant'` apply at once; only `'storage'` (a toggle in the popup) may animate, and not under `prefers-reduced-motion` or in a hidden tab (`Core.motionMode`). It settles any running motion, diffs `state` against the target (`Core.diffState`), then either runs `transition()` or calls `commitState(target)`. `state` is the **committed** state: the observer, counters and `GET_STATUS` read it, never the in-flight target.
- Motion rules (durations in `Core.MOTION`): Web Animations API only (animations have id `byte-motion`), never inline styles or attributes, so the observer sees nothing. Never await `animation.finished` (cancel rejects it, and the e2e fixture fails on the console error); every phase ends on a timer. Settle = commit the state, then cancel the animations, in the same task. Any failure commits instantly. One mover per transaction: when the grid FLIPs, content inside it only fades.
- Visual changes go in a `<style id="byte-…">` that is added or removed (see `applyPromoStyle`). Prefer CSS over changing the DOM.
- One debounced `MutationObserver` (120ms) runs `countNewElements`, `updateInsightBar`, `syncGhostCards`, `injectDurations` and `rememberFeed`. They share one memoized channel walk (`getChannels`), taken only on a page with a rich grid (`updateInsightBar`) or on home/subscriptions when the feed memory is due (`rememberFeed`). Anything that writes to the DOM from the observer **must skip writes that change nothing**, or it re-triggers itself (see the `insightKey` check).
- Load-more skeletons (`syncGhostCards`, `Core.ghostPlan`/`buildGhostCSS`, KIV-11): with the grid on, the skeletons finish the last row, then add one full row. BYTE puts its own block of copies of YouTube's skeleton card inside the load-more element (`#ghost-cards`) and pulls that element up by the last row's measured height; YouTube's own skeleton list is only hidden. Never add elements to `#contents` (YouTube splices cards by child index) or to YouTube's skeleton list (a reactive list keyed by index), and keep the load-more element's box (YouTube loads the next batch when it comes into view). A ResizeObserver on a last-row card re-measures on resize. Offline spec: `skeletons-offline`; signed-out pages have no skeletons, so the live check is by hand on a signed-in Home.
- YouTube is a single-page app: handle `yt-navigate-finish`, not page loads.
- Content scripts run in an isolated world. DOM events are shared with the page, so `.click()` on YouTube's own buttons works, but page JS variables can't be reached.

## Health checks (when YouTube changes)
- New DOM features declare a check in `Core.HEALTH_CHECKS` (page kinds, `decide`, `fallback`, row note); current checks: `grid`, `shorts`, `promos` (Home only: a banner listed in `Core.PROMO_BANNER_TITLES` is showing), `channelBar`. Checks only read the page.
- They are skipped while navigating, during motion, and in hidden tabs. A failure must hold `Core.HEALTH.CONFIRM_MS` before it counts.
- A confirmed failure falls back to YouTube's layout for that page visit only (`pageHealth` masks the state through `Core.applyHealth`; the stored setting is untouched). A fallback must never reveal hidden content: Shorts or promos failing keeps hiding. It is then surfaced: the on-page notice, the per-tab outline icon (`background.js` + `lib/mark.js`), the popup row subtitle, and the footer "Report a problem" link. Report URLs carry only feature, check, page kind, version and browser family (`Core.reportURL`): no URLs, ids, names or titles.
- New DOM feature: add its entry to `HEALTH_CHECKS` (+ `HEALTH_MEASURES` in `content.js`, notice copy in `Core.NOTICE_COPY`), and an offline spec in `health-offline`.
- Debug flag for manual checks: on youtube.com run `localStorage.setItem('byte-debug-break', 'channelBar')` (or a comma list, e.g. `grid,shorts`) and reload; those checks then fail without measuring, so you see the notice, the grey icon on that tab only, "Paused on this page" and the footer link. A forced check still fires only where it would run: on its page kinds, with its setting on (e.g. `channelBar` only on Home and Subscriptions with Channel bar on). `localStorage.removeItem('byte-debug-break')` and reload to return to normal.

## Round 3 notes
- Avatar memory: YouTube only loads a channel's picture for cards near the screen, so the channel bar remembers each picture once seen (`Core.rememberAvatars` / `mergeAvatars`, one in-page `Map` keyed by normalized `/@handle`, never overwritten or shrunk) and shows a monogram until one turns up. It is also seeded **once per full page load** from the page's embedded feed data (`<script>var ytInitialData = {…}</script>`, readable from the content script's DOM): on the first bar render with cards, `seedAvatarsFromInitialData()` runs `Core.avatarsFromInitialData` (pairs each `decoratedAvatarViewModel` / `channelThumbnailWithLinkRenderer` / `videoOwnerRenderer` picture with the `canonicalBaseUrl` `/@handle` inside it; size and node caps; `{}` on anything unexpected) and `Core.seedAvatars`, after the walk so pictures already on cards win. A flag stops it re-reading on SPA navigations (the script then describes the first page, which is stale but harmless); channels loaded later by scrolling still fill in from the DOM. If YouTube renames those keys, the bar falls back to DOM pictures and monograms; check a live page's script before guessing (fixture: `test/unit/fixtures/ytinitialdata-sample.json`).

## Design review process
Visual changes get an HTML review page with variants in `design/reviews/` (named `YYYY-MM-DD-round-N-…html`, self-contained, each variant in a working copy of YouTube with theme and accent switches) before building. Pick, then build; list the page in `design/README.md` "Design reviews".

## YouTube is a moving target
YouTube changes its DOM and class names (`ytd-*`, `ytm-*`, `yt*ViewModel*`) without notice. Treat every selector as fragile:
- Keep selectors in one named list per feature, not scattered through the code.
- Every feature fails safe: if a selector is missing, do nothing, and never break YouTube's own behavior.
- When a selector stops matching, check the live DOM before guessing.

## Feedback loop
Setup once: `npm install && npx playwright install chromium`. Dev-only; nothing from `node_modules`, `test/` or the config files ships (`web-ext-config.cjs` lists what lint/build ignore).

- `npm test`: `node --test` unit tests in `test/unit/` (fast, offline). Covers `lib/core.js` (settings defaults, selector lists, grid CSS, escaping) and cross-file checks (install defaults in `background.js` match `readSettings({})`, manifest load order, permissions unchanged).
- `npm run lint`: lints the staged Firefox build with `web-ext lint --warnings-as-errors` (`scripts/build-zips.cjs --lint`). Expected: **0 errors, 0 warnings, 0 notices**. Needs Node ≥ 24.15 (or Node 22): Node 24.14.x crashes web-ext with SIGBUS (bug in Node's CJS lexer, nodejs/node#62213), and `prelint` stops with a message instead.
- Offline specs (no YouTube, no network, no rate limit: run them freely and prefer them while iterating):
  - Popup: `popup-mirror`, `popup-storage-order` and `popup-colours` load `popup.html` on `file://` with a stubbed `chrome`.
  - Page: `content-offline`, `promos-offline`, `health-offline`, `skeletons-offline` and `dev-offline` (dev mode) use the harness in `test/e2e/offline.js`: `lib/core.js` + `lib/mark.js` + `content.js` on a fake `https://www.youtube.com/` page (answered by `page.route`), `chrome` stubbed, SPA navigations simulated the way YouTube orders them. Page fragments are in `test/e2e/fragments/` (e.g. `subscriptions.html`, `home-continuation.html`).
- `npm run e2e`: Playwright loads this folder as an unpacked extension in Playwright's Chromium (branded Chrome ignores `--load-extension`) and runs against **live youtube.com**. `HEADED=1 npm run e2e` to watch. Narrow with `npx playwright test popup` or `-g "<title>"`. `E2E_BROWSER_PATH="/Applications/Brave Browser.app/Contents/MacOS/Brave Browser" npm run e2e` runs the suite in Brave (fresh profile, Shields on). On failure, `test-results/` has a trace (`npx playwright show-trace …`) and a screenshot.

Pure logic lives in `lib/core.js`: a plain script that `manifest.json` loads before `content.js` (shared content-script world, global `ByteCore`) and that tests `require()`. Put new pure logic there, not in the IIFE.

Writing e2e tests (`test/e2e/`):
- Use the fixtures in `fixtures.js`: each test gets a fresh profile with the extension, and **fails if the extension throws or logs `console.error` in the YouTube tab** (collected via CDP, since content-script errors are invisible to `pageerror`). After a passing test it also **fails if a health check failed on the YouTube tab** (a `[data-byte-notice]` on the page, or `GET_STATUS` `health` not `[]`): on live YouTube that is a false positive. A spec that forces a failure on purpose opts out with `test.use({ healthGuard: false })`; the debug flag opts out by itself.
- Put YouTube selectors and flows in `youtube.js`. Wait on conditions (`expect(...)`, `expect.poll`), never `waitForTimeout`.
- `extension.setStorage()`/`getStorage()` open a tab, which changes the active tab. Use them before navigating. During a popup flow, use `extension.storageIn(popup)`. `popup.js` messages the *active* tab, so `extension.openPopup(page)` brings `page` back to the front.
- Signed-out fresh profiles get an **empty home feed**; test grid/thumbnail features on a channel's `/videos` tab and Shorts on search (`cat`).
- Ads: `waitForVideoPlaying()` clicks Skip and waits out unskippable ads. Consent: a `SOCS` cookie is preset and `handleConsent()` clicks through if a consent page still appears.
- **Rate limits:** many runs in a short time make Google serve an "unusual traffic" CAPTCHA to the whole network (the user's own browsing included). `gotoYouTube()` then fails with a clear message. Stop for 30–60 minutes; prefer running single specs (`npx playwright test miniplayer -g "..."`) over repeated full runs.
- Pair "X is hidden" tests with a control that shows X with the feature off, so a test can't pass because YouTube stopped rendering X.
- Mini player: current players have **no mini player button**; the feature presses YouTube's `i` shortcut (a script-dispatched keydown works), and turning the mini player on makes YouTube navigate to `/` first. "On" is `ytd-app[miniplayer-is-active]`. `playerVideo()`/`expectStillPlaying()` read the video id and time through the player API on `#movie_player`.
- `motion.spec.js` samples `document.getAnimations()` (id `byte-motion`) per frame. It is live.
- Channel-bar tests use `CHANNEL_GRID_PAGE` (`/podcasts`, a signed-out multi-channel rich grid); `/@YouTube/videos` cards have no per-card channel links.
- A popup opened as a tab is itself the active tab; `popup.js` handles that by connecting to the next tab brought to front.
- Not automatable here (check by hand): fullscreen (Playwright's Chromium refuses the Fullscreen API), real ads (`ad-showing` is simulated), Firefox.
- Also by hand before a release: the mirror stat on a real signed-in Home feed, toolbar icon colour for each accent, light and dark popup, hold to compare (including a click outside mid-hold), pause across tabs, Firefox load via `about:debugging`.

When something works in tests but not in a real browser profile, have the user paste `scripts/diagnose-miniplayer.js` into the YouTube tab's console and send back `copy(byteReport())`: environment, where clicks land, whether the extension intercepted them, navigations and video state over time.

Manual check is still worth doing for UI changes: `chrome://extensions` → Developer mode → Load unpacked → this folder → reload after each change. The popup can be previewed by itself through `.claude/launch.json` (`npx serve . -l 7821`).

## Rules
- Plain JS, no frameworks, no bundler. Keep `content.js` fast: it runs on every YouTube page.
- Never add permissions or host permissions without asking.
- Bump `manifest.json` `version` for user-visible changes.
- Small commits on your branch, one concern each. Don't push or open PRs unless asked.
- Before saying something works: run the checks that exist, and spell out which manual checks you did and which you didn't.
