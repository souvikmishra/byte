# BYTE public launch: plan

## Context
BYTE is finished enough to ship, but it has never been released. You want to go from "loaded unpacked in my Brave" to "anyone can install it from the stores", and then have people find it, without being active on social media. The audience is still non-technical friends who want Shorts gone and some control, so the copy stays plain and short.

**Decided in this conversation**
- **Launch shape:** friends first (1–2 weeks of soft launch, first ratings, fixes), then one prepared public push.
- **Version:** ship **1.3.0** once its open checks pass. The feed UI amendments come later as 1.4, which also gives you an update to announce.
- **Money:** free forever, with an optional tip link. You declare **non-trader** on Chrome, so no public address.
- **Store name:** **"BYTE: Hide Shorts for YouTube"**.
- **Permission:** remove `tabs` if the popup still works without it, to get rid of the "Read your browsing history" install warning.

**My calls** (you can veto any of them)
- **Stores:** Chrome Web Store, which also covers Brave and Edge users, plus Firefox Add-ons (AMO). Edge's own store waits until after launch.
- **Licence:** MIT.
- **Privacy policy:** `PRIVACY.md` in the repo, linked from both stores.
- **Store images:** shot on BYTE's offline fake YouTube page with made-up channels and placeholder thumbnails. No real creators' content and no YouTube logo or red.
- **Posting:** I draft every post and reply. **You** post them. I never post on your behalf.

**Split of work.** I write code, docs, copy and images. You do anything that needs your login, money or identity: store accounts, the $5 Chrome fee, uploads, posting, and answering people.

---

## Phase 0: Finish 1.3.0 (branch `feed-mirror-motion`, 64 unpushed commits)
1. Close the open items from my notes:
   - The "Get more with a membership" shelf still shows. I need your console check (`#byte-promo-style` present?), then a fix or "leave it".
   - A signed-in live check through your Orca browser.
   - The manual list in AGENTS.md "Also by hand before a release":
     - the mirror stat on a real Home feed
     - toolbar icon for each colour
     - light and dark popup
     - hold to compare, plus a click outside mid-hold
     - pause across tabs
     - Firefox load via `about:debugging`
2. Run `npm test`, `npm run lint` and the full `npm run e2e` once (rate limits).
3. Push and open PR 3, using `pr-shepherd` per your CLAUDE.md. CodeRabbit needs `@coderabbitai review`. You merge with a merge or squash commit, never a rebase.

## Phase 1: Release prep in code (new branch `release-prep`, small signed commits)
| Change | Files |
|---|---|
| Remove `tabs`. The popup reads `tab.url` only for YouTube tabs (`popup/popup.js:449` `isYouTube(tab.url)`), and the `*://*.youtube.com/*` host permission already allows that. `background.js` uses only `tabs.onUpdated/onRemoved`, which don't need it. Update the permission assertion. | `manifest.json`, `test/unit/extension-files.test.js:142` |
| Firefox data declaration: `"data_collection_permissions": { "required": ["none"] }` under `gecko`. If the linter asks for it, raise `strict_min_version` to 140. Update the AGENTS.md lint line (2 known warnings, not 3). | `manifest.json`, `AGENTS.md` |
| Name and description. Manifest `name` becomes the store title: "BYTE: Hide Shorts for YouTube". `description` (≤132 chars) is plain and benefit-first. `action.default_title` stays "BYTE". | `manifest.json` |
| `npm run build` runs `web-ext build`, which makes the upload zip. Ignore `web-ext-artifacts/` in `web-ext-config.cjs` and `.gitignore`. | `package.json`, `web-ext-config.cjs` |
| `LICENSE` (MIT), `PRIVACY.md`, `README.md` (what it does, a GIF, install links once live, "Suggest a feature", tip link). | new files at repo root (not shipped; add to `ignoreFiles`) |
| `docs/releasing.md`: how to ship an update (bump version, `npm run build`, upload to both dashboards, what reviewers ask). | new |

**PRIVACY.md** says what's true today: BYTE has no servers, no analytics and no network requests. Settings and counts live in the browser's `storage.local` and never leave it. The "Report a problem" link opens a GitHub issue that you fill in yourself, and it carries only feature, check, page kind, version and browser (`Core.reportURL`, `lib/core.js:1061`). A unit test will check that shipped files make no `fetch`/XHR/beacon calls, so the policy stays true.

Gecko id `byte@byte-extension` is permanent once published, so this is the last chance to change it.

## Phase 2: Store text (`docs/store/listing.md`, for your review)
I draft all of it and you edit it. Plain language, few words. Hide thumbnails gets only a passing mention.
- **Chrome:**
  - short description
  - long description (what it does, the "mirror" idea, open source, privacy)
  - category
  - **single-purpose statement:** "Cleans up YouTube's layout and shows what your feed is made of"
  - **permission justifications:** `storage`, the youtube.com host permission
  - **data usage answers:** collects nothing, then tick the three certifications
  - homepage URL (repo), support URL (issues)
- **Firefox:**
  - summary (≤250 chars), description, 2 categories
  - support site, licence (MIT), privacy policy
  - **reviewer notes:** no minified code, so no source upload is needed
- **Name-safety pass:** "for YouTube" only as a suffix, and no claim of affiliation.

## Phase 3: Images (a subagent builds them; you upload)
1. Following your design-review process, I write `design/reviews/2026-12-XX-store-assets.html` with 2–3 screenshot styles (for example a captioned browser frame vs. full-bleed page with the popup floating). You pick one.
2. A subagent writes `scripts/store-assets.js` (dev-only, Playwright, like `scripts/screenshot-popup.js`). It renders from the offline harness (`test/e2e/offline.js`, `test/e2e/fragments/`) plus the stubbed-`chrome` popup, and outputs to `design/store/`:
   - **Chrome:** 5 screenshots at 1280×800 (24-bit PNG, no transparency), a small promo tile at 440×280 and a marquee at 1400×560.
   - **Firefox:** screenshots reusing the 1280×800 set.
   - **GitHub:** a 1280×640 social preview and a README GIF.
   - **Product Hunt:** a 240×240 thumbnail and 1270×760 gallery images.
3. **Shot list:**
   1. Shorts gone (before/after)
   2. channel bar showing a looping feed
   3. popup with the feed mirror
   4. videos per row
   5. hide promos and mini player
4. Optional: a 20–30s product film for X, PH and the store's YouTube-video field (`filming-software` skill).

## Phase 4: Accounts and submission (you do this; I walk you through it live)
1. **Chrome:**
   - Register at the Chrome Web Store Developer Dashboard ($5 one-time, 2-step verification on).
   - Verify a contact email.
   - Declare **non-trader**.
   - Set the publisher name.
2. **Firefox:** create a Mozilla account with 2FA, then open the AMO Developer Hub.
3. **Tip link:** set up Ko-fi or Buy Me a Coffee (minutes). GitHub Sponsors is optional and needs bank and tax setup.
4. **Upload and publish:**
   - Upload the zip from `npm run build`, fill in the listing from `docs/store/listing.md`, add the images and submit.
   - Use Chrome's "publish after approval" option. Review takes from a day to a couple of weeks.
   - On Firefox, choose "On this site" (listed).
5. If a reviewer rejects it, send me the email and I'll prepare the fix and the reply.

## Phase 5: Friends soft launch (1–2 weeks)
- I write `docs/launch/friends.md`:
  - a short message you send on WhatsApp/DM, with one install link per browser and a 3-line "what to try"
  - a gentle ask: "if it helps, a rating would mean a lot"
- Feedback comes back as replies to you, or as GitHub issues for those who can. I triage it and ship fixes as 1.3.x through PRs (`docs/releasing.md`).
- **Goal before going public:** a handful of ratings on Chrome, no open breakages, and two or three quotes you're allowed to use.

## Phase 6: Public push (one prepared day, Tue–Thu)
I draft everything in `docs/launch/`, and you post and reply. It's built for someone who isn't active online: posts that read as your own story ("my feed became a loop, so I built a mirror"), not ads.
- **Show HN** (open source, no tracking; HN responds well to that). Morning US time. Stay around for ~2 hours to answer; I'll draft replies as comments come in.
- **Reddit:** one tailored post each in a few subreddits whose rules allow it. Candidates are r/chrome_extensions, r/firefox, r/nosurf, r/digitalminimalism and r/youtube. I check each sub's self-promotion rules first. Posts are spread over 2–3 days, not all at once.
- **Product Hunt:** schedule the launch, with a tagline (≤60 chars), a description, a maker's first comment and the gallery. Ask friends to look *after* it goes live; don't ask for upvotes, because PH penalises vote rings.
- **X:** one post with the film or GIF and the links. One is enough.
- **Passive discovery** that keeps working after the day: an AlternativeTo listing (as an alternative to Unhook and DF Tube), and GitHub repo topics, description and the social preview image.
- **Measure** with store dashboard installs and ratings plus GitHub stars. BYTE itself never tracks anyone; that's part of the pitch.

## Verification
- `npm test`: all pass, including the updated permission assertion and the new no-network check.
- `npm run lint`: 0 errors; only the 2 known warnings remain and `MISSING_DATA_COLLECTION_PERMISSIONS` is gone.
- Offline popup specs (`npx playwright test popup-mirror popup-storage-order`) and one live `popup` spec run: the popup still detects YouTube tabs without `tabs`.
- `npm run build`, then install that zip:
  - **Chrome/Brave:** drag it into `chrome://extensions`. The permission list shows only youtube.com access.
  - **Firefox:** load it from `about:debugging`. It loads, and the content script and popup work.
- Asset check: `sips -g pixelWidth -g pixelHeight -g hasAlpha design/store/*/*.png design/store/chrome/light/*.png` matches every required size, with no transparency (`npm run store-assets` also stops on a wrong size or a non-opaque pixel).
- **Manual:** your Phase 0 checklist, plus a final click-through on the installed **store** builds (not unpacked) in Brave and Firefox before the friends' messages go out.

## Order and rough timing
Phase 0 (blocked on you; days) → 1 and 2 in parallel (~1 session) → 3 (review page, your pick, build; ~1–2 sessions) → 4 (you, ~1 hour, then waiting on store review) → 5 (1–2 weeks) → 6 (one day plus follow-up).
