# BYTE design system

Everything BYTE looks like, in one place. This folder is dev-only (`web-ext-config.cjs` ignores it), so nothing here ships in the extension. The code is the source of truth: each asset below is generated from it, so it can't drift.

| What | Where | Source of truth | Regenerate |
|---|---|---|---|
| Mark and wordmark | `brand/` | `lib/mark.js` | `node scripts/generate-icons.js` |
| Extension icons (16/32/48/128 PNG) | `../icons/` | `lib/mark.js` | `node scripts/generate-icons.js` |
| UI icons (compare, external, pause, play) | `ui-icons/` (sources in `ui-icons/source/`) | `../icons.yaml` (draw-icons DNA) | draw-icons skill: `node <skill>/scripts/icons.js build` |
| Popup screenshots | `screenshots/popup/` | `popup/` | `npm run screenshots` |
| On-page channel bar screenshots | `screenshots/page/` | `content.js` + live YouTube | `npm run screenshots:page` |

`npm test` fails if the committed icons or brand SVGs differ from what `lib/mark.js` draws.

## Brand

- **Name:** BYTE, short for **B**etter **Y**ou**T**ube **E**xperience. Never "YouTube" in the name, no YouTube red, and no play-button shapes.
- **Mark:** a rounded tile with a large bite out of its top-right corner and two crumbs. It has no letter and is drawn on a pixel grid with no anti-aliasing. The parameters are fixed in `ByteMark.MARK_PARAMS`: `size 13.2 · pos 0.52 · teeth 5 · tooth 0.18 · smooth 0 · crumbs 2 · csize 2.5 · round 2.6 · grid 32`.
  - The same parameters apply at every size: a 16 grid at 16px, a 32 grid from 32px up.
  - The store icon (128px) is the mark at 96px, centred, with 16px of transparent padding.
- **Wordmark:** "BYTE" in 6×8 pixel caps with 2px stems. The E gets the same bite, scaled by 0.5, which eats most of it.

| Mark (lime) | Cobalt | Tangerine | Violet | Wordmark |
|---|---|---|---|---|
| ![](brand/mark-lime.svg) | ![](brand/mark-cobalt.svg) | ![](brand/mark-tangerine.svg) | ![](brand/mark-violet.svg) | ![](brand/wordmark-ink.svg) |

## Colour

There are four accents, in `ByteCore.PALETTES`. **Lime is the default** for every install and for the store. The toolbar icon follows the chosen accent.

| id | accent | text on accent |
|---|---|---|
| lime | `#C6F135` | `#141414` |
| cobalt | `#3D5AFE` | `#FFFFFF` |
| tangerine | `#FF7A1A` | `#1A1208` |
| violet | `#8B5CF6` | `#FFFFFF` |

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

**Avatars:** YouTube only fills a channel's picture for cards near the screen, so BYTE remembers each picture the first time it sees it (`Core.rememberAvatars`, one map per page session, never overwritten) and fills it in for channels whose card has none (`Core.mergeAvatars`). A channel with no picture yet gets a monogram: its initials on a colour from a name hash (`Core.monogram`). Photos replace monograms as they turn up.

| Light, collapsed | Light, expanded | Dark, collapsed | Dark, expanded |
|---|---|---|---|
| ![](screenshots/page/bar-light-collapsed.png) | ![](screenshots/page/bar-light-expanded.png) | ![](screenshots/page/bar-dark-collapsed.png) | ![](screenshots/page/bar-dark-expanded.png) |

## Subscriptions headers

On the Subscriptions feed BYTE marks YouTube's own picks shelf ("Most relevant · picked by YouTube", using whatever title the shelf has) and where your newest videos start ("Latest · newest first"), with plain section headers (`byte_sub_headers`, on by default; the popup row is "Subscriptions headers"). It is additive: the picks shelf gets `data-byte-headers`; BYTE's header sits inside the shelf's own header row, right before YouTube's title (not above the shelf, so YouTube's buttons and "Show more" stay where they are), and "Latest" is a full-width row before the first newer video (`.byte-sub-lower`). YouTube's own shelf title is hidden by CSS only while the attribute is there. Turning the setting off removes BYTE's nodes and the attribute and leaves everything else as it was. Placement (`findSubPlacement`) only trusts the first shown shelf in the feed with no shown video before it (rows that aren't laid out, such as Short cards BYTE hides, don't count); if it can't find one it does nothing. If YouTube keeps dropping BYTE's nodes, BYTE stops after 20 re-insertions (`Core.SUB_HEADERS_MAX_REINSERTS`) and leaves YouTube's header alone until the next page visit.

## When YouTube changes

YouTube changes its page without notice, so each DOM feature declares a health check in `Core.HEALTH_CHECKS` (today: Subscriptions headers, videos per row, Hide Shorts, channel bar). A check only reads the page. It does not run while a page is navigating, during motion, or in a hidden tab (suspicions start over when the tab is hidden), and a failure must hold for 1.5s (`HEALTH.CONFIRM_MS`) before it counts, because YouTube renders in steps. A confirmed failure puts that feature back to YouTube's own layout for that page visit only (the setting is not changed), and says so in four places.

| Feature | Check | Runs on | Fails when | Falls back to |
|---|---|---|---|---|
| Subscriptions headers | `header-placed` | Subscriptions | a shown picks shelf is at the top of the feed (at most one row of shown videos before it; hidden rows don't count) but BYTE's header isn't in its header row and visible | headers off for this page |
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
| ![](screenshots/popup/broken-subheaders.png) |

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
  - Web Animations only, never inline styles. A new change while one runs settles the first (commit, then cancel) and glides on.

## Principles

- Show, don't tell: little text, plain language, previews of what each setting does.
- Every setting is a real off-switch, and off means off.
- State is visible at a glance: the mirror stat, the channel bar, the paused state.
- The popup follows the tab: on Home and Subscriptions it mirrors the feed (chart and loop stat); on a channel page it shows that channel's share of the last feed (from local feed memory); on a watch page a hint; on search and other pages a receipt of what BYTE hid. Off YouTube it falls back to a plain message.
- Motion explains change; delight is saved for rare moments.
- Polish everywhere. Don't look like a dense settings dump, and don't look affiliated with YouTube.

## Start on Subscriptions

The first row in the popup. A fresh visit to `youtube.com/` takes a signed-in user to their subscriptions; reloads, the logo and other pages are left alone. Its hover preview is a wireframe whose sidebar highlight moves to Subscriptions (`hover-start-subs.png`).

## Popup screenshots

These are made with sample data (a stubbed Home feed), not a real account.

| At rest | Dark | Hover: Hide Shorts | Hold to compare | Paused |
|---|---|---|---|---|
| ![](screenshots/popup/rest-light.png) | ![](screenshots/popup/rest-dark.png) | ![](screenshots/popup/hover-shorts.png) | ![](screenshots/popup/compare-held-light.png) | ![](screenshots/popup/paused-light.png) |

All 26 states, including every hover preview, each accent, the forced themes and the fallbacks, are in [`screenshots/popup/`](screenshots/popup/). The four on-page bar shots in [`screenshots/page/`](screenshots/page/) are real captures of live YouTube (signed out, `/podcasts`), so their numbers change between runs.

## Design reviews

Each round of design options is one self-contained HTML page in [`reviews/`](reviews/). Open it in a browser: every version runs inside a working copy of YouTube (with theme and accent switches), so choices can be made before anything is built.

- [Round 1, 5 Dec 2026: the channel bar (four ways) and Most relevant on Subscriptions (three ways)](reviews/2026-12-05-round-1-channel-bar-and-subscriptions.html)
- [Round 2, 6 Dec 2026: the share strip with A1's list (label and one-video options), and Subscriptions headers that step back when YouTube changes (three ways to tell you)](reviews/2026-12-06-round-2-share-strip-and-headers.html)
- [Round 3, 6 Dec 2026: the toggle without a circle (three ways), a callout that says loop or varied (three ways), the one-video toggle fixed, and calmer "something broke" signals for the toolbar icon and the popup (three each)](reviews/2026-12-06-round-3-toggle-callout-signals.html)
