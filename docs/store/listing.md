# Store listing: BYTE 1.3.0

Copy-paste source for the Chrome Web Store and Firefox Add-ons forms. **Draft for the owner's review.** Store fields don't render Markdown: paste the text inside each block as is. Bullets use "•".

---

## Shared

**Name** (comes from `manifest.json`, can't be typed in the form):
```
BYTE: Hide Shorts for YouTube
```

**Short description / summary** (Chrome: from `manifest.json`, ≤132 chars. Firefox: paste it, ≤250):
```
Hide Shorts, pick how many videos fit per row, and see which channels fill your feed. Nothing you do leaves your browser.
```

**Long description** (both stores):
```
YouTube without the Shorts, and with a mirror.

Your feed turns into a loop: the same few channels, with Shorts in between. You can't change the algorithm, but you can change what your browser shows you. BYTE removes what you said no to, and shows you what your feed is doing.

WHAT IT DOES
• Hide Shorts: the Shorts shelf and the Shorts tab disappear. A real off-switch, not "show me less".
• Videos per row: fit more videos on each row.
• Hide promos: Memberships, Premium and music banners go away.
• Keep playing: search or browse, and the video keeps going in the corner.
• Channel bar: see which channels fill your feed, right on the page.
• Hide thumbnails: just titles, if you'd rather not be pulled in by pictures.

THE POPUP
• See what your feed is made of: which channels take up your Home feed.
• Hold Compare to see YouTube without BYTE for a moment.
• Pause turns everything off at once.
• Pick a colour, light or dark.

PRIVATE BY DESIGN
BYTE has no servers, no accounts, no analytics and no ads. Your settings stay in your browser. It only asks for access to youtube.com.

WHEN YOUTUBE CHANGES
YouTube changes its pages often. If a BYTE feature stops fitting a page, BYTE steps back on that page instead of breaking it, and tells you, with a one-click report.

Free and open source (MIT): https://github.com/souvikmishra/byte
Ideas and problems: https://github.com/souvikmishra/byte/issues

BYTE is not affiliated with or endorsed by YouTube or Google.
```

**Links**
- Homepage: `https://github.com/souvikmishra/byte`
- Support: `https://github.com/souvikmishra/byte/issues`
- Privacy policy: `https://github.com/souvikmishra/byte/blob/main/PRIVACY.md` (this only works after `release-prep` is merged to `main`)

---

## Chrome Web Store

### Store listing tab
- **Category**: Lifestyle → **Well-being**. That's where people look for Shorts and doom-scrolling fixes. The other option is Make Chrome Yours → Functionality & UI.
- **Language**: English.
- **Images** (rendered by `npm run store-assets`; see `design/store/README.md`):
  - Store icon 128×128: `icons/icon128.png`.
  - Screenshots 1280×800, in order: `design/store/chrome/shot-1.png` … `shot-5.png` (YouTube dark). The same five with YouTube light: `design/store/chrome/light/shot-1.png` … `shot-5.png`. Upload one set, not a mix.
  - Small promo tile 440×280: `design/store/chrome/tile-440x280.png`.
  - Marquee promo tile 1400×560 (optional): `design/store/chrome/marquee-1400x560.png`.
- **YouTube video** (optional): the product film, if we make one.

### Privacy practices tab

**Single purpose description:**
```
BYTE changes how YouTube's pages look (hiding Shorts and promotional banners, setting how many videos fit per row) and shows which channels make up the user's feed, all on youtube.com.
```

**Permission justification: storage:**
```
Saves the user's settings (which features are on, videos per row, colour) and a count of hidden Shorts on the user's device. Nothing is sent anywhere.
```

**Host permission justification (`*://*.youtube.com/*`):**
```
BYTE's only job is to change YouTube's pages: it hides Shorts and promotional shelves, sets the video grid, and reads which channel each video in the feed comes from to show the channel bar. It runs on youtube.com only and requests no other site.
```

**Are you using remote code?** No, I am not using remote code. (All code ships in the package. There are no external scripts and no `eval`.)

**Data usage: what user data do you collect?** Tick **nothing**. BYTE reads the YouTube page in the browser, and that data never leaves the device. Chrome counts data as "collected" only when it is sent off the device. If a reviewer asks, give that answer.

**Certify** all three: not sold to third parties; not used for purposes unrelated to the single purpose; not used for creditworthiness or lending.

**Privacy policy URL:** the PRIVACY.md link above.

### Distribution tab
- **Visibility**: Public.
- **Regions**: All regions.

### Account (one-time)
- **Trader status**: **Non-trader**. BYTE is free and you aren't selling anything, so no address or phone number goes on the listing.
- **Publisher name**: your name, or something like "BYTE". This is your call; it shows under the title.
- Turn on 2-step verification and verify the contact email. Chrome blocks publishing until both are done.

---

## Firefox Add-ons (AMO)

- **Upload**: the same zip (`npm run build`). **Compatible with**: Firefox only (untick Android; BYTE targets desktop YouTube).
- **Source code question**: **No**. Nothing is minified, bundled or generated by a tool.
- **Where**: "On this site" (listed).
- **Categories**: Photos, Music & Videos; Appearance.
- **Summary**: the short description above.
- **Description**: the long description above.
- **Screenshots**: the same five as Chrome, in order: `design/store/chrome/shot-1.png` … `shot-5.png` (or the light set in `design/store/chrome/light/`). AMO has no promo tiles; the icon comes from the manifest.
- **Support email**: optional. Leave it blank to keep your email off the page; the support site is enough.
- **Support site**: the issues link.
- **Licence**: MIT.
- **Privacy policy**: optional on AMO. Paste the text of PRIVACY.md so it's on the page.
- **Notes to reviewer**:
```
Plain JavaScript, no build step, no minification: the uploaded files are the source (https://github.com/souvikmishra/byte). The extension makes no network requests; data_collection_permissions is "none". It only runs on youtube.com. background.service_worker is for Chrome; Firefox uses background.scripts (same files).
```

---

## Wording rules (both stores reject listings that break them)

- "YouTube" appears only as "for YouTube" or when describing the site. Never "YouTube BYTE" or anything that reads as an official product.
- No YouTube logo, no YouTube red, and no real creators' thumbnails, names or faces in images.
- No claims we can't keep ("blocks all ads", "works forever").
- Don't mention other extensions by name.
