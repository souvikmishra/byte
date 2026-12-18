# BYTE launch film

A [Remotion](https://www.remotion.dev) project that makes BYTE's 44-second launch film, its poster, and the README GIF. Dev-only: it has its own `package.json`, and `web-ext-config.cjs` keeps the whole folder out of the extension zip.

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

## The film (43.6 s, 1309 frames)

| Beat | Time | What happens |
|---|---|---|
| 1 | 0.00–1.40 | Card: "You're baking along with a tutorial." The music fades in. |
| 2 | 1.40–10.35 | The sourdough tutorial plays; YouTube's subtitle "Now add 3 cups of flour." (1.6 s), then the film's callout "But your scale only does grams." above it (1.6 s, the rest dimmed); the camera moves to the search box and the query is typed at 10 keys a second (keys 6.65–10.05, Enter 10.35). No BYTE toolbar icon in act 1 (beats 2–3). |
| 3 | 10.35–14.47 | The results load and the video is gone; a dashed lime outline marks the empty corner ("Sourdough 101, stopped at 14:30"); callout "You only searched." (2.0 s). |
| 4 | 14.47–15.47 | Card: "Every single time." |
| 5 | 15.47–16.37 | Card: "With BYTE" |
| 6 | 16.37–24.43 | The popup on the watch page: Keep playing on. The cursor clicks the search box (the popup closes), a cut to beat 2's close-up, the same query pasted, Enter, the camera pulls back, and the video moves into YouTube's mini player in the bottom-right corner, marked by a white hairline; callout "Keep playing / Keeps going in the corner." (2.2 s). |
| 7 | 24.43–29.83 | Side by side on ink: act 1's frame frozen and dimmed ("Without BYTE / stopped at 14:30"), then 0.6 s later beat 6's frame, live ("With BYTE / still playing · 14:31"), its clock climbing once a second with a soft tick (14:31 → 14:35), then holding 0.8 s. |
| 8 | 29.83–33.49 | Home, the popup already open: Hide Shorts on, the shelf leaves; callout "Hide Shorts / Shorts, gone." |
| 9 | 33.49–36.83 | Videos per row 4 → 5 (one + click); callout "Videos per row / Fit more on screen." (1.8 s). |
| 10 | 36.83–39.63 | Maker card: "I got tired of fighting YouTube." then, at 1.5 s, "So I built BYTE." |
| 11 | 39.63–43.63 | End card: logo, "Hide Shorts for YouTube, and much more.", the + Hide promos / Channel bar / Hide thumbnails chips, "Get it free for Chrome and Firefox"; all in by 1.4 s. The music fades out over the last 1.5 s. |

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

## Film v4 (Cinetic, 18.4 s at 60 fps)

`src/v4/Film.tsx` (composition `ByteFilmV4`) is the launch film re-made with Cinetic Studio. It came from design review round 8: opening C and lo-fi music. The old `ByteFilm` stays as the fallback. Its one idea is that the video never stops: the sourdough tutorial keeps playing while BYTE changes the page around it. There is no laptop (`<Stage bare>`); the page fills the frame under a band that holds the one line of words.

The music is "Lo-Fi Chillhop" by AtlasAudio (`loFiChillhop` in the manifest). It runs at 75 BPM, so a beat lasts 0.8 s. Film 0 sits on its first downbeat, and every cut lands on a beat.

| Time | What |
|---|---|
| 0.0 | The camera starts tight on the Shorts shelf. "Shorts, gone." The shelf leaves as the camera pulls back. "More on every row." The grid goes from 4 to 5 a row. |
| 4.8 | Tight on the search box over the tutorial. Enter, and the video flies into the corner. "Search, and it keeps playing." |
| 8.0 | Home, with the video still in the corner. The channel bar arrives and unfolds, then the camera pushes in until its names can be read. "See which channels fill your feed." |
| 12.0 | The BYTE logo, "Free and open source.", "For Chrome, Edge and Brave. Firefox coming soon." and the share link. The page sinks into ink and the corner video keeps playing. A pointer comes in and closes the mini player on a beat (15.2 s), then the card holds still for 2.5 s. |

To render and master it:

```bash
# In a clean checkout, prepare what the render reads (npm run render does these itself; this direct render doesn't):
npm run sounds              # downloads the Pixabay music and effects into public/pixabay/
node scripts/prep-fx.mjs    # cuts the effects into public/pixabay/fx/
npm run gen                 # builds src/gen/page.json, which src/Stage.tsx imports
npx remotion render src/index.ts ByteFilmV4 out/v4/raw.mp4 --codec h264 --crf 16 --audio-bitrate 320k --color-space bt709
# Two-pass loudnorm to -14.5 LUFS integrated (true peak -1.5 dB), then tag the colour as BT.709 without re-encoding:
ffmpeg -i out/v4/raw.mp4 -af loudnorm=I=-14.5:TP=-1.5:LRA=11:print_format=json -f null -   # pass 1: read the measured_* values
ffmpeg -i out/v4/raw.mp4 -c:v copy -af loudnorm=...measured values...,aresample=48000 -c:a aac -b:a 256k out/v4/film.mp4
ffmpeg -i out/v4/film.mp4 -map 0 -c copy -shortest -bsf:v h264_metadata=colour_primaries=1:transfer_characteristics=1:matrix_coefficients=1 -movflags +faststart ../design/store/film/byte-launch-v4-1080p60.mp4
```

Checks on the 18 Dec master:
- 1104 frames at 60 fps, 18.4 s (the end card was lengthened after the owner's review, for the pointer and the line about browsers).
- BT.709 primaries, transfer and matrix.
- −15.1 LUFS integrated, −1.5 dBFS true peak.
- Cinetic's pace review (`tempo.py`). A first cut at 20.8 s had three still passages. Each section was shortened by whole beats rather than given filler. The still passages that remain are the reading windows and the end card.

## Design review round 7

`src/r7/` holds the scenes (a watch page, the search, its results, the stopped player; the film uses them with its v3 data) and the `R7` composition: three caption treatments on the same moments. `node scripts/review7.cjs` renders its stills and clips into `out/r7/` and writes `design/reviews/2026-12-08-round-7-film-captions.html` with them embedded (`node scripts/review7.cjs page` rewrites the page only).

## Sounds

Every sound is a recording from Pixabay, in `public/pixabay/` (**git-ignored, never committed**). `sounds/manifest.json` (committed) lists each one: title, author, page, CDN address, licence, file name, trims, typing strikes, and the film's choices (`music`, `typing`, `mix`). The Pixabay Content License forbids redistributing the files as they are, and this repo is public, so only the manifest is in git; mixing them into the rendered film is allowed (a derivative work). None is registered with YouTube Content ID (the film goes to YouTube).

```sh
npm run sounds              # node scripts/fetch-sounds.mjs (--force to download again)
node scripts/prep-fx.mjs    # cuts the effects and typing strikes into public/pixabay/fx/
```

`render.cjs` fetches whatever is missing first. Pixabay's pages answer 403 to scripts, but the CDN files download with a browser User-Agent and a pixabay.com Referer, no login.

`prep-fx.mjs` cuts each clip, folds it to mono, takes off rumble (80 Hz high-pass) and adds short fades; nothing is limited. Effects are matched on their loudest 50 ms (-24 dBFS). A typing recording is levelled as a whole (its median letter to -24 dBFS, each strike within ±3 dB of that), and every strike is cut so its click sits exactly 4 ms into the clip.

**What plays:**

- **Music:** "Lo-Fi Chillhop" (AtlasAudio), ducked 3 dB at the three busiest moments (the typing, the second search, the grid change), fading out alone over the last 1.5 s.
- **Typing:** "Computer keyboard typing" (MatthewVakaliuk73627), the "Low and soft" option: 10 letter strikes (two of them, pitched down, also serve as the space bar and one as Enter), never the same strike twice in a row. Each key sound starts on the frame its letter appears (`onLetterFrame` in `Film.tsx`), so its click lands 4 ms after the letter. The pasted query in beat 6 gets only Enter.
- **Clicks and switches:** "Mouse Click" (Universfield).
- **Popup open and close:** "soft_pop" (mikeaveloo).
- **The mini player landing, Shorts leaving, the grid regrouping:** "Soft luxury air whoosh #5" (Sdanezis), placed so its peak meets the motion.
- **The comparison clock:** "clock tick" (freesound_community), one soft tick on each second from 14:32 to 14:35.

Per-sound levels are in `mix.levels` (dB, set by ear on the review page); the base volumes are in `Film.tsx` (`SFX`, `KEY_VOL`, `MUSIC_BED`).

**The mix** (`scripts/loudness.cjs` `mixPremium`, plain Node, so it needs no particular ffmpeg build): `scripts/stems.cjs` renders three stems (the effects without the mini player whoosh, the whoosh alone, the music). One small shared room (a 0.3 s decaying noise tail, 16 dB under the dry effects) goes under every effect; the whoosh drifts from the centre to the right as the video flies to the corner; the music loses its sub rumble (35 Hz) and 2 dB of its top (8 kHz shelf). Then one fixed gain (`mix.gainDb`) and a lookahead peak limiter at -1.5 dBFS, which touches only the four loudest clicks (about 1.5 dB). There is no bus compressor and no loudness normalising: the film's peaks are single clicks about 30 dB over its average, so either would only squash them. The film measures about -30 LUFS with a true peak of -1.2 dBTP.

## Credits

`remotion.config.ts`, `tsconfig.json` and `src/index.ts` come from Every's Remotion launch-video starter (MIT).
