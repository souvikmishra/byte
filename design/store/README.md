# Store images

The images uploaded to the stores and listing sites. They are rendered from the approved design reviews, so don't edit them by hand: change the review page, then regenerate.

All of them are PNG, 24-bit RGB with **no alpha channel** (the stores reject alpha), at exactly the sizes below, in the default **lime** accent.

| File | Size | Where it goes |
|---|---|---|
| `chrome/shot-1.png` … `shot-5.png` | 1280 × 800 | Chrome Web Store → Store listing → **Screenshots**, in order 1 to 5. Firefox Add-ons → Edit listing → **Screenshots** reuses the same five files. |
| `chrome/light/shot-1.png` … `shot-5.png` | 1280 × 800 | The same five shots with YouTube in light mode. Upload these instead of the dark ones if you prefer; don't mix the two sets. |
| `chrome/tile-440x280.png` | 440 × 280 | Chrome Web Store → Store listing → **Small promo tile**. |
| `chrome/marquee-1400x560.png` | 1400 × 560 | Chrome Web Store → Store listing → **Marquee promo tile** (optional; used if the store features BYTE). |
| `github/social-preview-1280x640.png` | 1280 × 640 | GitHub repository → Settings → General → **Social preview** → Upload an image. |
| `producthunt/thumbnail-240x240.png` | 240 × 240 | Product Hunt → the launch's **Thumbnail**. |
| `producthunt/gallery-1-1270x760.png` … `gallery-4-1270x760.png` | 1270 × 760 | Product Hunt → the launch's **Gallery**, in order. Shots 1–4 (dark), re-placed for Product Hunt's size: the laptop, popup and before–after label move 10px left and 20px up by whole pixels; the caption column re-centres. |

The store icon (128 × 128) isn't here: it is `icons/icon128.png`, generated from `lib/mark.js` by `node scripts/generate-icons.js`.

## What each one is

- **Shots 1–5:** the laptop style (style 3) with the logo in the top-left corner (logo 1), from `../reviews/2026-12-08-round-5-store-images.html`. Shot 1 is the before–after split. The copy on each shot is the copy in that page.
- **Small promo tile:** tile T1 from `../reviews/2026-12-08-round-6-promo-tile-type.html`: the logo at 48px, and "Hide Shorts / for YouTube" on ink.
- **Marquee:** marquee 1A from the round 5 page: the logo at 96px, the store line, and the popup.
- **GitHub social preview:** the marquee's own pieces (logo, line, popup), re-placed for 1280 × 640, with the whole popup showing.
- **Product Hunt thumbnail:** the logo's 24-cell mark at 144px (6px a cell) on ink.

Every logo is `logoSVG` / `logoMarkSVG` from `lib/mark.js` at a height that is a multiple of 24, placed on whole pixels, so it stays sharp. The thumbnail calls `lib/mark.js` directly. The other images take the logo from the review pages, which embed its geometry as the `<symbol id="logo">` and `<symbol id="mark24">` in rounds 5 and 6 (plus `REF_LOGO_48` in round 5). `npm test` fails when those differ from `lib/mark.js`.

The popup in the shots, marquee and social preview is the review pages' own copy (`popupHTML` and the `.pp` styles in rounds 5 and 6), drawn from `popup/` as built in December 2026. It isn't the live `popup/popup.html`, so a popup change doesn't reach these images by itself.

## Launch film and README GIF

| File | Format | Where it goes |
|---|---|---|
| `film/byte-launch-1080p.mp4` | 1920 × 1080, 30 fps, 43.6 s, H.264 (yuv420p) + AAC 48 kHz, about 6.7 MB | **X**: upload the file itself with the launch post. **YouTube**: upload it to the BYTE channel; its link is what the two fields below take. **Chrome Web Store** → Store listing → **YouTube video URL** (the store takes a YouTube link, not a file). **Product Hunt** → the launch's gallery → **YouTube video** link. |
| `film/poster.png` | 1920 × 1080 PNG, RGB, no alpha | The film's end card ("Hide Shorts for YouTube, and much more.", "Free for Chrome and Firefox"). The YouTube upload's custom thumbnail, and a still for anywhere that wants an image beside the video (Product Hunt gallery, X card). |
| `film/byte-launch-v4-1080p60.mp4` | 1920 × 1080, 60 fps, 18.4 s, H.264 (yuv420p, BT.709) + AAC 48 kHz, −15.1 LUFS, about 8.3 MB | Film v4 (Cinetic, round 8 picks). It's meant to replace `byte-launch-1080p.mp4` everywhere above once approved; the old film stays as the fallback until then. Music: "Lo-Fi Chillhop" by AtlasAudio (Pixabay Content License; no Content ID note on its page). |
| `film/poster-v4.png` | 1920 × 1080 PNG | Film v4's end card (the BYTE logo, "Free and open source.", "For Chrome, Edge and Brave. Firefox coming soon.", the share link, the corner video). Update the Firefox wording when the AMO listing is live. The thumbnail for a YouTube upload of v4. |
| `readme-hide-shorts.gif` | 960 × 540, 15 fps, 7 s loop, about 1.0 MB (budget 3 MB) | The top of the repository `README.md`. The film's Hide Shorts beat (on, then off again, with its callout) as a seamless loop. |

The film: "You're halfway through a tutorial."; a sourdough tutorial plays, a search from the watch page, and on the results the video is gone (a dashed lime outline marks the empty corner); "Every single time."; "With BYTE"; Keep playing switched on in the popup, the same search, and the video keeps playing in YouTube's mini player in the bottom-right corner; the two side by side ("Without BYTE, stopped at 14:30" / "With BYTE, still playing"); then on Home Hide Shorts and Videos per row 4 → 5, each with a callout naming its popup row; the maker card ("I got tired of fighting YouTube. So I built BYTE."); and the end card with "+ Hide promos", "+ Channel bar", "+ Hide thumbnails" and "Get it free for Chrome and Firefox". BYTE's own motion (order, curve and keyframes from `lib/core.js` `MOTION`) plays at 1.3 times its real length so it reads on video, and the popup's hover picture and highlight are BYTE's own. The page and popup are the round 5 review page's copies, like the shots above; the channels, videos and search results are made up. The outlines, the chip and the dimming around each focus are film annotations, not BYTE UI. Beat timings are in `video/README.md`.

They are made by the Remotion project in `video/` (dev-only, its own `package.json`), not by `npm run store-assets`:

```sh
npm --prefix video install   # once
npm run film                 # all three; `npm --prefix video run render:film` (or :poster, :gif) for one
```

See `video/README.md` for previewing and editing the film.

## Regenerate

```sh
npm run store-assets
```

`scripts/store-assets.js` opens the two review pages in Playwright's Chromium through their address options (dark or light, lime, logo 1, shot N), shows one canvas at 1:1, screenshots exactly that element at device scale 1, and re-encodes it as RGB. It stops with an error if a size is off, a pixel isn't opaque, a logo sits at a fractional position, or a page logs an error or makes a network request. The review pages aren't changed.

The type is the system font, so run it on macOS to match the reviews. Run it again after changing the review pages, the popup, or `lib/mark.js`, after these steps:

- **`lib/mark.js` changed:** run `node scripts/generate-icons.js`, then replace the two `<symbol>`s' contents in both review pages with the new `Mark.logoSVG(24, …)` and `Mark.logoMarkSVG(24, …)` groups (keep the `style="fill:var(--logo-mark)"` / `var(--logo-word)` on each `<g>` in place of `fill`), and `REF_LOGO_48` in round 5 with `Mark.logoSVG(48, …)`, its two `fill` values replaced by `__MARK_HEX__` and `__WORD_HEX__`. `npm test` passes once they match.
- **The popup changed visibly:** update `popupHTML` and the `.pp` styles in both review pages to match (compare with `npm run screenshots`).

This folder is dev-only: `design/` is excluded from the extension zip.

## `site/`: pictures for byte.avgweb.dev

`npm run site-assets` (`scripts/site-assets.js`) renders them: the same feed before and after BYTE in dark and light, a still from launch film v4, and a link card in the portfolio's style. It needs `ffmpeg` and `cwebp`. The page itself lives in the portfolio repo.

`npm run playground` (`scripts/build-playground.js`) builds `playground.html`, the "try it here" window: BYTE's real `popup/` and `content.js` running on a made-up YouTube page from `design/playground/`, in one file. Run it again after changing `lib/`, `content.js` or `popup/`, and copy the result to the portfolio.
