# BYTE launch film

A [Remotion](https://www.remotion.dev) project that makes BYTE's 36-second launch film, its poster, and the README GIF. Dev-only: it has its own `package.json`, and `web-ext-config.cjs` keeps the whole folder out of the extension zip.

## Setup

```sh
cd video
npm install
```

## Preview

```sh
npm run studio
```

Opens Remotion Studio in the browser with three compositions: `ByteFilm` (the film), `HideShortsLoop` (the GIF's source) and `R7` (the round 7 review). Edits to `src/` reload live.

For audit stills without the Studio, `node scripts/stills.cjs <dir> <composition> name=seconds ...` writes JPEGs to `out/<dir>/`.

## Render

```sh
npm run render          # everything below
npm run render:film     # design/store/film/byte-launch-1080p.mp4
npm run render:poster   # design/store/film/poster.png
npm run render:gif      # design/store/readme-hide-shorts.gif
```

From the repo root, `npm run film` does the same as `npm run render`. Rendering takes about a minute on an M-series Mac.

`scripts/render.cjs` uses only Remotion and the ffmpeg that comes with it (`npx remotion ffmpeg`):

- **Film:** H.264 at CRF 18, yuv420p tagged BT.709, AAC 48 kHz. The audio is padded and both streams are cut at exactly the film's length, read from the `ByteFilm` composition (`npx remotion compositions`).
- **Poster:** the last frame (the end card), saved as RGB with no alpha, like the other store images.
- **GIF:** `HideShortsLoop` scaled to 960 wide at 15 fps, with one `palettegen` palette for the whole loop. The script stops if the GIF is over 3 MB.

Intermediate files go to `out/`, which is git-ignored. Where each output is uploaded is in `design/store/README.md`.

## The film (36.4 s, 1092 frames)

| Beat | Time | What happens |
|---|---|---|
| 1 | 0.00–1.40 | Card: "You're halfway through a tutorial." |
| 2 | 1.40–6.52 | The sourdough tutorial plays; the camera moves to the search box and the query is typed (keys from 3.60). No BYTE toolbar icon in act 1 (beats 2–3). |
| 3 | 6.52–10.67 | The results load and the video is gone; a dashed lime outline marks the empty corner ("Sourdough 101, stopped at 14:30"); callout "You only searched." (2.0 s). |
| 4 | 10.67–11.67 | Card: "Every single time." |
| 5 | 11.67–12.57 | Card: "With BYTE" |
| 6 | 12.57–20.60 | The popup on the watch page: Keep playing on. The cursor clicks the search box (the popup closes), a cut to beat 2's close-up, the same query pasted, Enter (1.5 s after the switch), the camera pulls back, and the video moves into YouTube's mini player in the bottom-right corner, marked by a white hairline; callout "Keep playing / Keeps going in the corner." (2.2 s). |
| 7 | 20.60–22.60 | Side by side on ink: act 1's frame frozen and dimmed ("Without BYTE / stopped at 14:30"), then 0.6 s later beat 6's frame, live ("With BYTE / still playing · 14:32", the time ticking). |
| 8 | 22.60–26.25 | Home, the popup already open: Hide Shorts on, the shelf leaves; callout "Hide Shorts / Shorts, gone." |
| 9 | 26.25–29.60 | Videos per row 4 → 5 (one + click); callout "Videos per row / Fit more on screen." (1.8 s). |
| 10 | 29.60–32.40 | Maker card: "I got tired of fighting YouTube." then, at 1.5 s, "So I built BYTE." |
| 11 | 32.40–36.40 | End card: logo, "Hide Shorts for YouTube, and much more.", the + Hide promos / Channel bar / Hide thumbnails chips (laid out together, faded in 0.12 s apart), "Get it free for Chrome and Firefox"; all in by 1.4 s. |

Frame rules the timings keep: one change at a time; the camera moves only between actions; the area outside the focus is blurred and dimmed, never the popup's header (the logo stays full accent and near-white); the cursor shows only while it acts, and after a popup click it drifts off the row and hides, so the hover outline is gone before the page changes; a callout comes after its change ends and holds 1.3 s or more. The stored settings start all off with Videos per row at 4. The dashed outline and chip on the empty corner, the white hairline on the mini player and the dim are film annotations, not BYTE UI (BYTE's own hover outline is dashed lime on the page, and never on the mini player).

The toolbar icon in the browser bar is the shipped one (`Mark.markSVG`: 16 cells at 16px, 32 cells at 32px, as `icons/icon16.png` and `icon32.png`), drawn on the canvas at the size nearest its 16 CSS px at the camera's scale (16, 32, 64… px, whole pixels a cell) and on whole pixels. In the laptop shots (0.76x) that is 16px.

## How it's built

- `scripts/build-page.cjs` runs first, before `studio` and every render. It builds the YouTube page and the BYTE popup from the approved store-images review page, `design/reviews/2026-12-08-round-5-store-images.html`. It runs that page's own generator functions and CSS (the "loop" feed: 48 videos, 20 channels), and takes the logo from `lib/mark.js`. Its output is `src/gen/page.json`, which is git-ignored.
- `src/film/Film.tsx` is the film: the beat 7 comparison (`Compare`: act 1's Stage under `Freeze`, beat 6's under a `Sequence` with a negative offset so it plays on), its cut list (`SEGMENTS`, the film's length is their sum) and the timeline of each scene, in seconds (`LOCAL` exports each scene's key times). Change timings here. It also holds `HideShortsLoop`, the Hide Shorts beat (beat 8) as a 7 s loop that ends on its first frame.
- `src/film/parts.tsx` has the type and the film's annotations: title cards (`Card`), `MakerCard`, `SpotCallout` (a callout beside the focus, with a leader line ending in a lime dot), `GhostSlot` (the dashed lime outline of the empty corner, with its chip, or a white `hairline`), the end card with its "+ much more" chips (`END_CHIPS`) and call to action, and the popup's extra faces: paused, "Nothing to hide here", "Keep playing is on" on the watch page, the watch page header.
- `src/r7/Scenes.tsx` draws the watch page, the search box (blue border while focused), the results and the mini player. `scripts/build-page.cjs` adds the film's own data to `page.json` (`v3`: the sourdough tutorial, its up-next list, three flour results, the Shorts shelf and the mini player); `MiniFly` moves the playing video from the player into the mini player.
- `src/film/picture.ts` redraws the popup's hover picture frame by frame: `popup/wireframe.js`'s markup and preview loop (outline at 450 ms, change at 1150 ms, restart at 3200 ms, restart on a setting change), with `popup.css`'s transitions computed, because the film turns CSS transitions off.
- `src/script.ts` has the shared layouts (laptop framings, the popup's place at 2x), row positions and the `Script` type.
- `src/Stage.tsx` draws the laptop, the page, the popup, the cursor and sounds from a script. It measures the real grid layouts (4, 5 and 6 per row, and without thumbnails or the promo shelf: `promo: false` in a script) so each FLIP lands where the page would, and draws BYTE's real hover highlight (`Core.HIGHLIGHT_SELECTORS`: a dashed outline, nothing revealed). `Spotlight` keeps a script's focus (`spot`: one or more page or canvas rects) sharp and blurs and dims the rest; a change of focus cross-fades in 0.3 s and keeps shared holes open. `Ghosts` draws `ghost` annotations above it, and `ToolbarIcon` the browser bar's BYTE icon (`ext: false` in a script hides it). `<Stage panel>` draws a scene small inside another (beat 7's comparison: no sounds, the dim without its blur).
- BYTE's motion uses the durations and curve in `lib/core.js` `MOTION`, played at 1.3x length (`SLOW` in `script.ts`) so it reads on video.
- The popup is shown at exactly 2x, so its 24px logo lands on a 48px grid. The end card logo is `logoSVG(96)`, on whole pixels.

## Design review round 7

`src/r7/` holds the scenes (a watch page, the search, its results, the stopped player; the film uses them with its v3 data) and the `R7` composition: three caption treatments on the same moments. `node scripts/review7.cjs` renders its stills and clips into `out/r7/` and writes `design/reviews/2026-12-08-round-7-film-captions.html` with them embedded (`node scripts/review7.cjs page` rewrites the page only).

## Sounds

`public/sfx/` holds five WAVs from [sensory-ui](https://github.com/shadcn-labs/sensory-ui)'s `soft` pack (MIT, see `public/sfx/LICENSE-sensory-ui.txt`). Each one is the pack's Web Audio synth, rendered offline at 48 kHz.

To remake them:

```sh
git clone https://github.com/shadcn-labs/sensory-ui /tmp/sensory-ui
git -C /tmp/sensory-ui checkout d82a67d34d5ab6e86eabf1a196d4ed55e6f3eebb
node scripts/render-sfx.mjs /tmp/sensory-ui
```

This needs `npm install` in both `video/` (for esbuild) and the repo root (for Playwright), whichever browser runs it. For the browser, either run `npx playwright install chromium` at the root, or set `CHROME_PATH=<a Chromium or headless shell>` (Remotion's is under `node_modules/.remotion/`). Role names after the path (e.g. `interaction.subtle`) write only those files; all six still render, so the seeded stream matches a full run. A re-render sounds the same and has the same peaks, but isn't byte-identical: Chromium varies the inaudible tail from run to run. Times in film seconds:

| Time | Beat | Sound | Volume |
|---|---|---|---|
| 3.60–6.22 | 2: the search typed, one click per key | `interaction.subtle` (the pack's keyboard click) | 0.45–0.7, pitch 0.95–1.08 |
| 6.52 | 2: Enter | `interaction.tap` | 0.6 |
| 14.12 | 6: Keep playing on | `interaction.toggle` | 0.5 |
| 15.62 | 6: Enter (the query is pasted, so no key clicks) | `interaction.tap` | 0.6 |
| 16.52 | 6: the video moves into the mini player | `overlay.open` | 0.3 |
| 23.70 | 8: Hide Shorts on | `interaction.toggle` | 0.5 |
| 27.00 | 9: Videos per row + | `interaction.tap` | 0.8 |
| 32.50 | 11: end card | `notification.success` | 0.22 |

The beat 7 comparison is silent (its two scenes are drawn with `panel`).

Typing is 13 characters a second with a seeded jitter, and each key's volume and pitch (`toneFrequency`) come from the same seeded random stream, so every render is identical.

## Credits

`remotion.config.ts`, `tsconfig.json` and `src/index.ts` come from Every's Remotion launch-video starter (MIT).
