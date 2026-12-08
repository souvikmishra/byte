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
| `film/byte-launch-1080p.mp4` | 1920 × 1080, 30 fps, 22 s, H.264 (yuv420p) + AAC 48 kHz, about 6 MB | **X**: upload the file itself with the launch post. **YouTube**: upload it to the BYTE channel; its link is what the two fields below take. **Chrome Web Store** → Store listing → **YouTube video URL** (the store takes a YouTube link, not a file). **Product Hunt** → the launch's gallery → **YouTube video** link. |
| `film/poster.png` | 1920 × 1080 PNG, RGB, no alpha | The film's end card ("Hide Shorts for YouTube, and much more.", "Free for Chrome and Firefox"). The YouTube upload's custom thumbnail, and a still for anywhere that wants an image beside the video (Product Hunt gallery, X card). |
| `readme-hide-shorts.gif` | 960 × 540, 15 fps, 7 s loop, about 0.7 MB (budget 3 MB) | The top of the repository `README.md`. The film's Hide Shorts beat (on, then off again, with its callout) as a seamless loop. |

The film: a title card ("YouTube, without BYTE"); BYTE paused (its real paused popup), a search from a watch page, and the video is gone; "Search, and your video stops."; "With BYTE"; Resume in the popup brings back the stored settings (here only Keep playing), the same search, YouTube's mini player through Home to the results; "It keeps playing."; then on Home each feature switched on in turn with a callout naming its popup row: Hide Shorts, Videos per row 4 → 5 → 6, Hide promos, Hide thumbnails (on, then straight off), Channel bar; and the end card. BYTE's own motion (order, curve and keyframes from `lib/core.js` `MOTION`) plays at 1.3 times its real length so it reads on video, and the popup's hover picture and highlight are BYTE's own. The page and popup are the round 5 review page's copies, like the shots above; the channels, videos and search results are made up, and the promo is a generic membership-style banner. YouTube's stop on Home before the results (about 1.8 s live) is shortened to 0.3 s.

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
