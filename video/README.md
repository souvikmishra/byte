# BYTE launch film

A [Remotion](https://www.remotion.dev) project that makes BYTE's 22-second launch film, its poster, and the README GIF. Dev-only: it has its own `package.json`, and `web-ext-config.cjs` keeps the whole folder out of the extension zip.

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

## How it's built

- `scripts/build-page.cjs` runs first, before `studio` and every render. It builds the YouTube page and the BYTE popup from the approved store-images review page, `design/reviews/2026-12-08-round-5-store-images.html`. It runs that page's own generator functions and CSS (the "loop" feed: 48 videos, 20 channels), and takes the logo from `lib/mark.js`. Its output is `src/gen/page.json`, which is git-ignored.
- `src/film/Film.tsx` is the film: its cut list (`SEGMENTS`, the film's length is their sum) and the timeline of each scene, in seconds. Change timings here. It also holds `HideShortsLoop`, the Hide Shorts beat as a 7 s loop.
- `src/film/parts.tsx` has the type (title cards, the callout with its leader line to the popup row, the end card) and the popup's extra faces: paused, "Keep playing is on" on the watch page, the watch page header.
- `src/film/picture.ts` redraws the popup's hover picture frame by frame: `popup/wireframe.js`'s markup and preview loop (outline at 450 ms, change at 1150 ms, restart at 3200 ms, restart on a setting change), with `popup.css`'s transitions computed, because the film turns CSS transitions off.
- `src/script.ts` has the shared layouts (laptop framings, the popup's place at 2x), row positions and the `Script` type.
- `src/Stage.tsx` draws the laptop, the page, the popup, the cursor and sounds from a script. It measures the real grid layouts (4, 5 and 6 per row, and without thumbnails) so each FLIP lands where the page would, and draws BYTE's real hover highlight (`Core.HIGHLIGHT_SELECTORS`: a dashed outline, nothing revealed).
- BYTE's motion uses the durations and curve in `lib/core.js` `MOTION`, played at 1.3x length (`SLOW` in `script.ts`) so it reads on video.
- The popup is shown at exactly 2x, so its 24px logo lands on a 48px grid. The end card logo is `logoSVG(96)`, on whole pixels.

## Design review round 7

`src/r7/` holds the storyboard v2 scenes (a watch page, the search, its results, the stopped player) and the `R7` composition: three caption treatments on the same moments. `node scripts/review7.cjs` renders its stills and clips into `out/r7/` and writes `design/reviews/2026-12-08-round-7-film-captions.html` with them embedded (`node scripts/review7.cjs page` rewrites the page only).

## Sounds

`public/sfx/` holds four WAVs from [sensory-ui](https://github.com/shadcn-labs/sensory-ui)'s `soft` pack (MIT, see `public/sfx/LICENSE-sensory-ui.txt`). Each one is the pack's Web Audio synth, rendered offline at 48 kHz.

To remake them:

```sh
git clone https://github.com/shadcn-labs/sensory-ui /tmp/sensory-ui
git -C /tmp/sensory-ui checkout d82a67d34d5ab6e86eabf1a196d4ed55e6f3eebb
node scripts/render-sfx.mjs /tmp/sensory-ui
```

This needs the repo root's dev dependencies (`npm install` there, for Playwright's Chromium). A re-render sounds the same and has the same peaks, but isn't byte-identical: Chromium varies the inaudible tail from run to run. The film uses at most one sound per beat (times in film seconds):

| Time | Beat | Sound | Volume |
|---|---|---|---|
| 6.30 | Resume (pause button) | `interaction.toggle` | 0.5 |
| 8.20 | the mini player appears | `overlay.open` | 0.3 |
| 11.65 | Hide Shorts on | `interaction.toggle` | 0.5 |
| 13.25, 13.75 | Videos per row, each + click | `interaction.tap` | 0.8 |
| 16.25 | Hide thumbnails on | `interaction.toggle` | 0.5 |
| 17.90 | Channel bar on | `interaction.toggle` | 0.5 |
| 19.50 | end card | `notification.success` | 0.22 |

Hide promos on and Hide thumbnails off are silent.

## Credits

`remotion.config.ts`, `tsconfig.json` and `src/index.ts` come from Every's Remotion launch-video starter (MIT).
