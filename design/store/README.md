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

Every logo is `logoSVG` / `logoMarkSVG` from `lib/mark.js` at a height that is a multiple of 24, placed on whole pixels, so it stays sharp.

## Regenerate

```sh
npm run store-assets
```

`scripts/store-assets.js` opens the two review pages in Playwright's Chromium through their address options (dark or light, lime, logo 1, shot N), shows one canvas at 1:1, screenshots exactly that element at device scale 1, and re-encodes it as RGB. It stops with an error if a size is off, a pixel isn't opaque, a logo sits at a fractional position, or a page logs an error or makes a network request. The review pages aren't changed.

The type is the system font, so run it on macOS to match the reviews. Run it again after changing the review pages, the popup, or `lib/mark.js`. This folder is dev-only: `design/` is excluded from the extension zip.
