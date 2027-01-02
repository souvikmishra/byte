# BYTE design system

Everything BYTE looks like, in one place. This folder is dev-only (`web-ext-config.cjs` ignores it), so nothing here ships in the extension. The code is the source of truth: each asset below is generated from it, so it can't drift.

| What | Where | Source of truth | Regenerate |
|---|---|---|---|
| Logo, mark and wordmark | `brand/` | `lib/mark.js` | `node scripts/generate-icons.js` |
| Extension icons (16/32/48/128 PNG) | `../icons/` | `lib/mark.js` | `node scripts/generate-icons.js` |
| UI icons (compare, external, pause, play) | `ui-icons/` (sources in `ui-icons/source/`) | `../icons.yaml` (draw-icons DNA) | draw-icons skill: `node <skill>/scripts/icons.js build` |
| Popup screenshots | `screenshots/popup/` | `popup/` | `npm run screenshots` |
| On-page channel bar screenshots | `screenshots/page/` | `content.js` + live YouTube | `npm run screenshots:page` |
| Store images (Chrome Web Store, Firefox Add-ons, GitHub, Product Hunt) | `store/` | `store/captures/` (the real extension), laid out as picked in `reviews/2027-01-02-round-42-store-images.html`, and `reviews/2026-12-08-round-6-promo-tile-type.html` (tile T1), with `lib/mark.js` | `npm run store-assets` |

`npm test` fails if the committed icons or brand SVGs differ from what `lib/mark.js` draws.

## Brand

- **Name:** BYTE, short for **B**etter **Y**ou**T**ube **E**xperience. Never "YouTube" in the brand name, no YouTube red, and no play-button shapes. The store title is "BYTE: Hide Shorts for YouTube": "YouTube" only ever after "for".
- **Logo:** the popup's header, exactly: the mark on its **24-cell grid** at 24px, an 8px gap, and the wordmark 24px tall (`ByteMark.LOGO`, drawn by `logoSVG`). Anywhere BYTE's logo appears outside the extension (store images, tiles, README, launch posts), use `brand/logo-<accent>-on-dark.svg` or `-on-light.svg` and scale it. Never re-draw it or re-sample the mark at another grid: a 32-cell mark bites differently, and it isn't the logo. A unit test keeps `LOGO` equal to the popup's sizes.
- **Mark:** a rounded tile with a large bite out of its top-right corner and two crumbs. It has no letter and is drawn on a pixel grid with no anti-aliasing. The parameters are fixed in `ByteMark.MARK_PARAMS`: `size 13.2 · pos 0.52 · teeth 5 · tooth 0.18 · smooth 0 · crumbs 2 · csize 2.5 · round 2.6 · grid 32`.
  - The toolbar icons sample the same parameters per size (a 16 grid at 16px, 32 from 32px up) so they stay pixel-crisp; that is the only place the mark is re-sampled.
  - The store icon (128px) is the logo's 24-cell mark at 4px a cell (96px), centred, with 16px of transparent padding. `brand/mark-<accent>.svg` is the same 24-cell mark.
- **Wordmark:** "BYTE" in 6×8 pixel caps with 2px stems. The E gets the same bite, scaled by 0.5, which eats most of it.

| Logo (lime, on light) | Mark (lime) | Cobalt | Tangerine | Violet | Wordmark |
|---|---|---|---|---|---|
| ![](brand/logo-lime-on-light.svg) | ![](brand/mark-lime.svg) | ![](brand/mark-cobalt.svg) | ![](brand/mark-tangerine.svg) | ![](brand/mark-violet.svg) | ![](brand/wordmark-ink.svg) |

## Colour

There are twelve accents, in `ByteCore.PALETTES`, picked from a list in the popup's Colour row. **Lime is the default** for every install and for the store. The toolbar icon follows the chosen accent.

| id | accent | text on accent |
|---|---|---|
| lime | `#C6F135` | `#141414` |
| cobalt | `#3D5AFE` | `#FFFFFF` |
| tangerine | `#FF7A1A` | `#1A1208` |
| violet | `#8B5CF6` | `#FFFFFF` |
| sky | `#38BDF8` | `#0B1720` |
| mint | `#2DD4A7` | `#0C1A15` |
| forest | `#12834F` | `#FFFFFF` |
| sunflower | `#FFC93C` | `#1A1405` |
| bubblegum | `#FF6FB5` | `#1F0A14` |
| magenta | `#C026D3` | `#FFFFFF` |
| lilac | `#C4B5FD` | `#17122B` |
| cocoa | `#A0643C` | `#FFFFFF` |

Colour is the frosting, not the cake. Accents appear only where they mean something: the "loop" channels in the popup chart; on the page only the share strip's loop slices, the loop names' underline, the thin ring on loop channels' avatars in the unfolded list, and the notice's mark; switches that are on, the compare summary strip, and the icon.

**Neutral tokens** are in `popup/popup.css` `:root`. Each is written once as `light-dark(light, dark)`. The popup follows the OS unless the Theme setting (`byte_theme`: system / light / dark) forces a scheme.

| token | light | dark | used for |
|---|---|---|---|
| `--paper` | `#ffffff` | `#161618` | background |
| `--ink` | `#18181b` | `#f4f4f5` | primary text |
| `--ink2` | `#52525b` | `#a1a1aa` | secondary text |
| `--ink3` | `#a1a1aa` | `#71717a` | tertiary text, hints |
| `--line` | `#e4e4e7` | `#2a2a2e` | dividers, borders |
| `--wash` | `#f4f4f5` | `#202024` | the window, hover rows |
| `--bar` / `--off` | `#d4d4d8` | `#3a3a40` | grey chart bars, switches that are off |
| `--b1`…`--b3` | `#e4e4e7`…`#c4c4c9` | `#2a2a2e`…`#44444c` | wireframe greys |

## Channel bar (on YouTube)

One button row that unfolds, and never grows past one line: "N channels · M videos", a **share strip**, and the callout, then a chevron. The strip is flexible (it takes the width the other two leave) and has one slice per repeat channel, sized by videos (up to 24), plus one quiet slice for everything else. Loop channels' slices wear the accent; the others alternate greys. The only accent on the bar is the strip's loop slices, the loop names' underline and, unfolded, the ring around loop channels' avatars in the list; on light YouTube it is darkened with `color-mix` so lime stays visible. Everything else uses YouTube's own `--yt-sys-color-baseline--*` variables, with dark fallbacks, so it matches both themes.

**The loop rule:** only channels with at least 2 videos can be in a loop. If at most 10 of them together fill at least 50% of the feed, those are "the loop"; otherwise the feed is "Varied feed" and nothing gets the accent. The popup chart shows the top 24 bars and "+N more".

**The callout** (`Core.calloutParts`) says which it is, in plain words:
- Loop: one name ("Kurzgesagt fills half your feed"; "two thirds of" from 2/3, "three quarters of" from 3/4; `shareWords` in `lib/core.js`), two names ("A and B fill ..."), or two names and "N more"; when two names don't fit `CALLOUT_NAME_BUDGET` (24 characters) it is one name and "+N". Names are shortened to 28 characters.
- Varied: "Most from X". No repeats at all: "One video per channel".

**Counts are on hover**, not on the row: every strip slice, name, "N more" and share phrase carries a `data-byte-tip` read by one shared tooltip, placed below its target and clamped inside the bar (`Core.tipPosition`). The toggle button's accessible name carries the same information, so nothing is hover-only.

**Unfolded**, the bar shows a ranked list of the repeat channels (rank, avatar, name, count), then one line "+N channels with one video each" with its own chevron: a second toggle that unfolds those names as a names-only list. It folds back on navigation.

**Avatars:** YouTube only fills a channel's picture for cards near the screen, so BYTE remembers each picture the first time it sees it (`Core.rememberAvatars`, one map per page session, never overwritten) and fills it in for channels whose card has none (`Core.mergeAvatars`). On a full page load BYTE also reads, once, the feed data YouTube embeds in the page (`ytInitialData`), which names the pictures of cards not filled in yet (`Core.avatarsFromInitialData`), so most of the first screen's channels have their photo from the start. A channel with no picture yet gets a monogram: its initials on a colour from a name hash (`Core.monogram`). Photos replace monograms as they turn up.

| Light, collapsed | Light, expanded | Dark, collapsed | Dark, expanded |
|---|---|---|---|
| ![](screenshots/page/bar-light-collapsed.png) | ![](screenshots/page/bar-light-expanded.png) | ![](screenshots/page/bar-dark-collapsed.png) | ![](screenshots/page/bar-dark-expanded.png) |

## When YouTube changes

YouTube changes its page without notice, so each DOM feature declares a health check in `Core.HEALTH_CHECKS` (today: videos per row, Hide Shorts, channel bar). A check only reads the page. It does not run while a page is navigating, during motion, or in a hidden tab (suspicions start over when the tab is hidden), and a failure must hold for 1.5s (`HEALTH.CONFIRM_MS`) before it counts, because YouTube renders in steps. A confirmed failure puts that feature back to YouTube's own layout for that page visit only (the setting is not changed), and says so in four places.

| Feature | Check | Runs on | Fails when | Falls back to |
|---|---|---|---|---|
| Videos per row | `row-count` | Home, Subscriptions | the grid doesn't show the columns asked for | YouTube's own grid |
| Hide Shorts | `shorts-visible` | Home, Subscriptions, search | Shorts links are still visible after the CSS has been in | **keeps hiding** what it can; never reveals |
| Channel bar | `grid-found` | Home, Subscriptions | the page has video cards but the bar found no grid | bar off for this page |

A fallback never reveals content BYTE hid: Shorts failing means "some got through", not "Shorts are back".

How it is surfaced:
- **Notice:** one calm line on the page, once per feature per page, naming what stepped back, with a "Turn off ..." action where there is something to turn off and a "Report" link.
- **Toolbar icon:** the outline tile (the mark drawn as an outline, `ByteMark.markOutlinePixels`), on that tab only, with the tooltip naming the feature. A page load or a healthy page brings the accent tile back.
- **Popup:** the feature's row gets a second line ("Paused on this page"; for Shorts, "Some got through on this page").
- **Footer:** while anything failed, "Suggest a feature" becomes "Report a problem on this page", a prefilled GitHub issue. It holds five fields only: feature, failed check, page kind, BYTE version, browser family. Never a URL, video id, channel name or title, and each field is checked against what it can be.

| Popup, a feature paused |
|---|
| ![](screenshots/popup/broken-channel-bar.png) |

## Type, spacing, motion

- **Type:** the system UI font (`-apple-system`, Inter, Segoe UI, Roboto). The wordmark is the only pixel type.
- **Size:** the popup is 320px wide. Rows have equal heights, and controls sit on one right edge.
- **UI icons:** pixel art on a 16 grid with 2px strokes (matching the wordmark's stems), drawn in `currentColor`. Show them **only at 16px**.
- **Motion:** `--ease: cubic-bezier(.2, .8, .2, 1)`.
  - Switches snap (`--snap`, 150ms).
  - A colour change re-tints smoothly (`--tint`, 350ms), the one moment of delight.
  - Hover previews loop: outline the part (450ms), change it (1150ms), restart (3200ms).
  - `prefers-reduced-motion` shows end states without animating.
- **Page motion** (`Core.MOTION`): only a toggle the user flips in the popup animates. Compare, page load and in-app navigation never do, and `prefers-reduced-motion` makes everything instant.
  - Durations: hide 200ms, show 260ms, grid FLIP 300ms, channel bar unfold 280ms, fold 200ms, same easing curve as the popup.
  - Full-width rows (shelves, sections) fade with a 4px lift; cards fade and scale from .96.
  - The grid FLIPs with a uniform scale of up to 1.5x; a card that would scale more fades in instead.
  - Sort glides: videos that leave fade where they were (110ms), those that stay move to their new places (380ms), new ones come in from the side they were on (28px, 300ms, each line a little later). Grid to list: the new layout is there at once and settles in from the top.
  - Web Animations only, never inline styles. A new change while one runs settles the first (commit, then cancel) and glides on.

## Principles

- Show, don't tell: little text, plain language, previews of what each setting does.
- Every setting is a real off-switch, and off means off.
- State is visible at a glance: the mirror stat, the channel bar, the paused state.
- The popup follows the tab: on Home and Subscriptions it mirrors the feed (chart and loop stat); on a channel page it shows that channel's share of the last feed (from local feed memory); on a watch page a hint; on search and other pages a receipt of what BYTE hid. Off YouTube it falls back to a plain message.
- Motion explains change; delight is saved for rare moments.
- Polish everywhere. Don't look like a dense settings dump, and don't look affiliated with YouTube.

## Popup screenshots

These are made with sample data (a stubbed Home feed), not a real account.

| At rest | Dark | Hover: Hide Shorts | Hold to compare | Paused |
|---|---|---|---|---|
| ![](screenshots/popup/rest-light.png) | ![](screenshots/popup/rest-dark.png) | ![](screenshots/popup/hover-shorts.png) | ![](screenshots/popup/compare-held-light.png) | ![](screenshots/popup/paused-light.png) |

All 30 states, including every hover preview, each accent, the forced themes and the fallbacks, are in [`screenshots/popup/`](screenshots/popup/). The four on-page bar shots in [`screenshots/page/`](screenshots/page/) are real captures of live YouTube (signed out, `/podcasts`), so their numbers change between runs.

## Design reviews

Each round of design options is one self-contained HTML page in [`reviews/`](reviews/). Open it in a browser: every version runs inside a working copy of YouTube (with theme and accent switches), so choices can be made before anything is built.

- [Round 1, 5 Dec 2026: the channel bar (four ways) and Most relevant on Subscriptions (three ways)](reviews/2026-12-05-round-1-channel-bar-and-subscriptions.html)
- [Round 2, 6 Dec 2026: the share strip with A1's list (label and one-video options), and Subscriptions headers that step back when YouTube changes (three ways to tell you)](reviews/2026-12-06-round-2-share-strip-and-headers.html)
- [Round 3, 6 Dec 2026: the toggle without a circle (three ways), a callout that says loop or varied (three ways), the one-video toggle fixed, and calmer "something broke" signals for the toolbar icon and the popup (three each)](reviews/2026-12-06-round-3-toggle-callout-signals.html)
- [Round 4, 7 Dec 2026: the store images: three screenshot styles (captioned window, full-bleed, laptop) for the five 1280 × 800 shots, and the 440 × 280 promo tile with its 1400 × 560 marquee (three ways)](reviews/2026-12-07-round-4-store-images.html)
- [Round 5, 8 Dec 2026: the picked laptop shots with BYTE's logo (three placements), and the ink tile and its marquee rebuilt with the popup's logo (two ways)](reviews/2026-12-08-round-5-store-images.html)
- [Round 6, 8 Dec 2026: six type layouts for the 440 × 280 promo tile, each at 2×, 1× and 0.5×, with the decided shot and marquee for context](reviews/2026-12-08-round-6-promo-tile-type.html)
- [Round 7, 8 Dec 2026: the launch film's words, three ways (a caption column, full-screen title cards, callouts beside the switch), each on the Keep playing contrast, a feature toggle and the end card, at 1920 wide and at phone size](reviews/2026-12-08-round-7-film-captions.html)
- [Store page preview, 15 Dec 2026: interactive Chrome Web Store, Firefox Add-ons (AMO), and YouTube/GitHub social card previews with final copy, Dark/Light screenshot switcher, and publisher toggle](reviews/2026-12-15-store-page-preview.html)
- [Round 8, 18 Dec 2026: launch film v4 directed with Cinetic Studio: three openings as 6 s proofs at 60 fps (outcome first, the interrupted search, the Shorts close-up), the words rehearsed on their own, and two CC BY tracks under the same picture](reviews/2026-12-18-round-8-cinetic-film.html)
- [Round 9, 20 Dec 2026: the compare label the green banner covered: a first pass (a label on the picture, the banner naming it, the picture making room), then the owner's version, no banner and a label on the button's line (the button stays pressed, or fades)](reviews/2026-12-20-round-9-compare-caption.html)
- [Round 10, 20 Dec 2026: dev mode (never shipped): three bites out of YouTube's logo, cut with `lib/mark.js`'s own bite (the play button, the last letter, a big chomp off the end), and three picks panels (a corner card, a side sheet, a bottom bar with a tray), each working on a copy of Home, plus the prompt it copies](reviews/2026-12-20-round-10-dev-mode.html)
- [Round 11, 21 Dec 2026: dev mode (never shipped): the play button bite made from the mark's own cells (`biteGrid`, shared with `markGrid`) and shown next to the mark at the same cell size, and three tool menus for the bottom bar (a tool button with a menu, tool icons in the bar, a menu first)](reviews/2026-12-21-round-11-dev-mode.html)
- [Round 12, 21 Dec 2026: dev mode (never shipped): the M1 bar made calmer (the accent only on Copy prompt, names and keys in tooltips), a list of picks with names and no selectors (point at one to see what you hid, click to go there), and three maps of what you hid (marks on the edge, a VS Code-style minimap, marks that open into the minimap)](reviews/2026-12-21-round-12-dev-mode.html)
- [Round 13, 23 Dec 2026: more colours (KIV-52): the popup's Colour row as a dropdown, as a list, swatches, or swatches plus your own colour, with eight new colours](reviews/2026-12-23-round-13-more-colours.html)
- [Round 14, 23 Dec 2026: load the whole feed (KIV-7): progress in the channel bar, in a pill at the bottom, or in the bar until you scroll past it](reviews/2026-12-23-round-14-full-load.html)
- [Round 15, 23 Dec 2026: Hide promos also hides the "2 months of ad-free holiday videos" banner on Home (KIV-64), and the notice if it gets through](reviews/2026-12-23-round-15-holiday-banner.html)
- [Round 16, 23 Dec 2026: tools in the channel bar (KIV-7, KIV-3): Analyze feed (was Load all) and Curate in a Tools menu, inside the open bar, or as icons, each explained by a small moving picture](reviews/2026-12-23-round-16-bar-tools.html)
- [Round 17, 23 Dec 2026: the Tools button (KIV-7): round 16’s A picked; three looks for its button](reviews/2026-12-23-round-17-tools-button.html)
- [Round 18, 23 Dec 2026: analyze, then curate (KIV-7, KIV-3): round 17’s A1 picked; one flow, with the finished Analyze feed ticked and showing what it found](reviews/2026-12-23-round-18-analyze-then-curate.html)
- [Round 19, 24 Dec 2026: a menu that stays still (KIV-7, KIV-3): the Tools menu fixed on the right, one preview on its left that changes size; new facts about the feed, quick starts for Curate](reviews/2026-12-24-round-19-still-menu.html)
- [Round 20, 24 Dec 2026: little stories, and what removing does (KIV-7, KIV-3): three ways to tell what the feed says (stories, a map, four finds), and Curate to the end: pick, what it will do, removing, undo](reviews/2026-12-24-round-20-stories-and-consequences.html)
- [Round 21, 24 Dec 2026: the map, and an undo that always works (KIV-7, KIV-3): round 20’s B picked, with 15 ways to light the map; a new Check sheet; removed videos go at once, and YouTube is told 8 seconds later](reviews/2026-12-24-round-21-map-and-undo.html)
- [Round 22, 25 Dec 2026: curate your way (KIV-7, KIV-3): eight map views with one-line titles, names that never get cut, a list that answers at once; Curate shows everything you can pick, and lets you see less, stop suggestions or unsubscribe; an Undo clock that really waits](reviews/2026-12-25-round-22-curate-your-way.html)
- [Round 23, 25 Dec 2026: List view in place of Hide thumbnails (KIV-68), four ways (Byline, Ledger, Reading column, Quiet still), and calm titles (KIV-69) in two styles, with the popup rows](reviews/2026-12-25-round-23-list-view.html)
- [Round 24, 25 Dec 2026: Ledger picked for List view (KIV-68); the picture three ways or none, watched marks four ways, and the loading rows](reviews/2026-12-25-round-24-ledger-pictures-and-watched.html)
- [Round 25, 25 Dec 2026: sorting the list (KIV-80), by column names or from a menu in the channel bar; picture in the row and time left picked (KIV-68)](reviews/2026-12-25-round-25-sorting.html)
- [Round 26, 25 Dec 2026: sorting the normal grid (KIV-80): names above the grid, names in the channel bar, or a menu; column names picked for the list](reviews/2026-12-25-round-26-sorting-the-grid.html)
- [Round 27, 25 Dec 2026: one Sort menu for grid and list with a dot when sorted (KIV-80); three ways for the videos to move, and how sorting works with the other settings](reviews/2026-12-25-round-27-sort-menu-and-motion.html)
- [Round 25, 25 Dec 2026: the feed loads in its card (KIV-7): play and stop in the Analyze card, the map’s blocks arrive as the videos load, then become the map; three ways for them to arrive. Rounds 23 and 24 are the list view’s](reviews/2026-12-25-round-25-loading-in-the-card.html)
- [Round 29, 25 Dec 2026: BYTE's page at byte.avgweb.dev (KIV-94): three banners (the film, the popup, before and after), two home page tiles and two link cards](reviews/2026-12-25-round-29-byte-page.html)
- [Round 31, 25 Dec 2026: try BYTE on byte.avgweb.dev (KIV-94): a playground with BYTE's real popup on a made-up feed, three places for the install button, three logos for the home page tile, the corrected link card](reviews/2026-12-25-round-31-byte-playground.html)
- [Round 32, 25 Dec 2026: the logo on the portfolio's wide BYTE tile (KIV-94): six new versions next to the five from rounds 29 and 31, each viewable on the home page](reviews/2026-12-25-round-32-tile-logo.html)
- [Round 33, 25 Dec 2026: the top of byte.avgweb.dev (KIV-96): three headers (big words, big logo, big window) with one smooth arrival, and the playground opening with BYTE already on](reviews/2026-12-25-round-33-byte-header.html)
- [Round 34, 25 Dec 2026: byte.avgweb.dev built from BYTE's own parts (KIV-96), after round 33 was turned down: hold to compare as the whole page, a feed whose Shorts you bite (picked), and the popup as the page](reviews/2026-12-25-round-34-built-from-byte.html)
- [Round 35, 27 Dec 2026: new videos waiting in a sorted feed, as a count or a colour (KIV-80); Curate with only two kinds of thing, videos and channels, three ways to pick them, and what happens to each said on every screen (KIV-104). Tried first on people new to BYTE (stand-ins: agents who saw only the screens)](reviews/2026-12-27-round-35-clear-sort-and-curate.html) Picked: Sort B (built).
- [Round 36, 27 Dec 2026: Curate around YouTube's two choices by name, "Not interested" and "Don't recommend channel", each with its own icon and colour on every screen; both on the card, or choose first (KIV-104). Picked: A, both on the card](reviews/2026-12-27-round-36-two-named-choices.html)
- [Round 37, 28 Dec 2026: the part under the feed map (KIV-110): little maps, one at a time, or a list with numbers. Picked: A, little maps; a click stays](reviews/2026-12-28-round-37-under-the-map.html)
- [Round 38, 28 Dec 2026: Curate's card in Tools, wide, with both choices as one set (KIV-115): side by side, two lines, or on a video](reviews/2026-12-28-round-38-curate-card.html). Picked: **A**, side by side
- [Round 39, 28 Dec 2026: several channels on one video (KIV-118), and what the panel does after you remove (KIV-120)](reviews/2026-12-28-round-39-several-channels-and-the-last-card.html). Picked: 1A (one box, a button per channel) and 2B (the round clock)
- [Round 40, 28 Dec 2026: a calm row for each channel in Curate's review (KIV-126): one line each, more when you ask, or pictures](reviews/2026-12-28-round-40-a-calm-row-for-each-channel.html). Picked: **A**, one line each
- [Round 41, 29 Dec 2026: UX flow polish across Curate, Analyze, and the Channel bar (bottom-scrim card overlay, partial Analyze map with visible Stop, discovery vs cleanup lens CTAs, List view Review rows, and aligned Sort/Tools surfaces)](reviews/2026-12-29-round-41-ux-flow-polish.html)
- [Round 42, 2 Jan 2027: store images for 1.1.0 (KIV-204): five screenshots in three layouts and two wide banners, made from the real extension](reviews/2027-01-02-round-42-store-images.html). Picked: **B**, big page, and banner **1**
- [Round 43, 2 Jan 2027: BYTE's page on a phone (KIV-206): a new top, and the features as one live feed that changes as you scroll, cards to swipe, or one at a time](reviews/2027-01-02-round-43-byte-page-on-a-phone.html). Picked: A, one live feed that changes as you scroll
