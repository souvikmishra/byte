# Store listing: BYTE 1.0.0

Copy-paste source for the Chrome Web Store and Firefox Add-ons forms. Store fields don't render Markdown: paste the text inside each block as is. Bullets use "•".

To preview how both store pages look with the final assets and copy, open `design/reviews/2026-12-15-store-page-preview.html` in a browser.

---

## Field-by-field quick map

### Chrome Web Store

| Form field | Required? | Limit / format | Value to enter |
|---|---|---|---|
| Name | Auto (`manifest.json`) | ≤75 chars | `BYTE: Hide Shorts for YouTube` (29 chars) |
| Summary (short description) | Auto (`manifest.json`) | ≤132 chars | `Hide Shorts, pick how many videos fit per row, and see which channels fill your feed. No account, no servers, no tracking.` (122 chars) |
| Detailed description | Required | ≤16,000 chars, plain text | Long description block below (~1,530 chars) |
| Category | Required | Dropdown | `Lifestyle` → `Well-being` |
| Language | Required | Dropdown | `English` |
| Store icon | Required | 128×128 PNG | `icons/icon128.png` |
| Screenshots (1–5) | Required (≥1) | 1280×800 PNG, RGB, no alpha | **Dark set (chosen):** `design/store/chrome/shot-1.png` … `shot-5.png` |
| YouTube video URL | Optional (recommended) | Public/Unlisted YouTube URL | URL of uploaded `design/store/film/byte-launch-1080p.mp4` (see YouTube section below) |
| Small promo tile | Recommended | 440×280 PNG, RGB, no alpha | `design/store/chrome/tile-440x280.png` |
| Marquee promo tile | Optional | 1400×560 PNG, RGB, no alpha | `design/store/chrome/marquee-1400x560.png` |
| Homepage URL | Optional (recommended) | URL | `https://github.com/souvikmishra/byte` |
| Support URL | Optional (recommended) | URL | `https://github.com/souvikmishra/byte/issues` |
| Privacy policy URL | Required | URL | `https://github.com/souvikmishra/byte/blob/main/PRIVACY.md` |
| Single purpose | Required | ≤1,000 chars | Single purpose block below |
| Permission justifications | Required | Plain text | `storage` and `*://*.youtube.com/*` blocks below |
| Remote code | Required | Radio | `No, I am not using remote code` |
| Data usage + certifications | Required | Checkboxes | Tick **nothing** for data collected; tick all 3 certifications |
| Trader status | Required (Account) | Radio | `Non-trader` |
| Publisher name | Required (Account) | Text | `0xkivous` |
| Contact email | Required (Account), **public** | Email | The dedicated BYTE address, never a personal one |

### Firefox Add-ons (AMO)

| Form field | Required? | Limit / format | Value to enter |
|---|---|---|---|
| Upload package | Required | `.zip` | `web-ext-artifacts/byte-1.0.0-firefox.zip` (`npm run build`) |
| Compatibility | Required | Checkboxes | **Firefox (desktop) only** — untick Firefox for Android |
| Source code submission | Required | Radio | **No** (plain JS, nothing minified or bundled) |
| Name | Auto (`manifest.json`) | ≤50 chars | `BYTE: Hide Shorts for YouTube` |
| Summary | Required | ≤250 chars | Short description block below (122 chars) |
| Description | Required | Plain text / basic HTML | Long description block below |
| Categories | Required (up to 2) | Dropdown | `Photos, Music & Videos`; `Appearance` |
| Screenshots | Recommended | 1280×800 PNG | `design/store/chrome/shot-1.png` … `shot-5.png` (Dark set) |
| Support site | Optional (recommended) | URL | `https://github.com/souvikmishra/byte/issues` |
| Support email | Optional | Email | Leave blank (keeps personal email off the public listing) |
| Homepage | Optional | URL | `https://github.com/souvikmishra/byte` |
| License | Required | Dropdown | `MIT License` |
| Privacy policy | Optional (recommended) | Text | Paste `PRIVACY.md` |
| Notes to reviewer | Recommended | Plain text | Reviewer notes block below |

---

## Shared

**Name** (comes from `manifest.json`, can't be typed in the form):
```
BYTE: Hide Shorts for YouTube
```

**Short description / summary** (Chrome: from `manifest.json`, ≤132 chars. Firefox: paste it, ≤250):
```
Hide Shorts, pick how many videos fit per row, and see which channels fill your feed. No account, no servers, no tracking.
```

**Long description** (both stores):
```
YouTube without the Shorts, and with a mirror.

Your feed turns into a loop: the same few channels, with Shorts in between. You can't change the algorithm, but you can change what your browser shows you. BYTE removes what you said no to, and shows you what your feed is doing.

WHAT IT DOES
• Hide Shorts: the Shorts shelf and the Shorts tab disappear. A real off-switch, not "show me less".
• List view: your feed as a clean list, one video per row, without the pictures.
• Videos per row: fit more videos on each row.
• Calm titles: no more SHOUTING!!! in titles.
• Hide promos: Memberships, Premium and music banners go away.
• Keep playing: search or browse, and the video keeps going in the corner.
• Channel bar: see which channels fill your feed, right on the page.

THE POPUP
• See what your feed is made of: which channels take up your Home feed.
• Hold Compare to see YouTube without BYTE for a moment.
• Pause turns everything off at once.
• Pick a colour, light or dark.

PRIVATE BY DESIGN
BYTE has no servers, no accounts, no analytics and no ads. Your settings stay in your browser. It only asks for access to youtube.com, and YouTube is the only one it ever talks to: with Curate, to pass on what you chose.

WHEN YOUTUBE CHANGES
YouTube changes its pages often. If a BYTE feature stops fitting a page, BYTE steps back on that page instead of breaking it, and tells you, with a one-click report.

Free and open source (MIT): https://github.com/souvikmishra/byte
Ideas and problems: https://github.com/souvikmishra/byte/issues

BYTE is not affiliated with or endorsed by YouTube or Google.
```

**Links**
- Homepage: `https://github.com/souvikmishra/byte`
- Support: `https://github.com/souvikmishra/byte/issues`
- Privacy policy: `https://github.com/souvikmishra/byte/blob/main/PRIVACY.md`

---

## Chrome Web Store

### Store listing tab
- **Category**: Lifestyle → **Well-being**. That's where people look for Shorts and doom-scrolling fixes. The other option is Make Chrome Yours → Functionality & UI.
- **Language**: English.
- **Images** (rendered by `npm run store-assets`; see `design/store/README.md`):
  - Store icon 128×128: `icons/icon128.png`.
  - Screenshots 1280×800, in order: **Dark set (chosen):** `design/store/chrome/shot-1.png` … `shot-5.png`. (Light set exists in `design/store/chrome/light/` for reference; don't mix the two sets.)
  - Small promo tile 440×280: `design/store/chrome/tile-440x280.png`.
  - Marquee promo tile 1400×560 (optional): `design/store/chrome/marquee-1400x560.png`.
- **YouTube video** (recommended): upload `design/store/film/byte-launch-1080p.mp4` to YouTube first (see section below) and paste its URL here. Chrome Web Store puts the video in slot 1 of the carousel.

### Privacy practices tab

**Single purpose description:**
```
BYTE changes how YouTube's pages look (hiding Shorts and promotional banners, setting how many videos fit per row) and shows which channels make up the user's feed, all on youtube.com.
```

**Permission justification: storage:**
```
Saves the user's settings (which features are on, videos per row, colour) and a count of hidden Shorts on the user's device. None of it is sent anywhere.
```

**Host permission justification (`*://*.youtube.com/*`):**
```
BYTE's only job is to change YouTube's pages: it hides Shorts and promotional shelves, sets the video grid, and reads which channel each video in the feed comes from to show the channel bar. When the user removes videos or channels with the Curate tool, it passes that choice on to YouTube (YouTube's own "Not interested" and "Don't recommend channel"); for a channel YouTube's menu has no button for, it first loads that channel's page and up to four of its videos' pages from youtube.com. It runs on youtube.com only and requests no other site.
```

**Are you using remote code?** No, I am not using remote code. (All code ships in the package. There are no external scripts and no `eval`.)

**Data usage: what user data do you collect?** Tick **nothing**. Nothing goes to us or to any third party. BYTE reads the YouTube page in the browser. The only thing that leaves the device goes to YouTube itself, because the user asked for it: Curate's "Not interested" and "Don't recommend channel", and, for a channel YouTube's menu has no button for, plain loads of that channel's pages. If a reviewer asks, give that answer. **Check both stores' definitions of "collected" again before the first release with Curate** (Firefox too: `data_collection_permissions` is "none").

**Certify** all three: not sold to third parties; not used for purposes unrelated to the single purpose; not used for creditworthiness or lending.

**Privacy policy URL:** the PRIVACY.md link above.

### Distribution tab
- **Visibility**: Public.
- **Regions**: All regions.

### Account (one-time)
- **Trader status**: **Non-trader**. BYTE is free and you aren't selling anything, so no address or phone number goes on the listing.
- **Publisher name**: `0xkivous` (shows directly under the title and ties the listing directly to your X handle and Buy Me a Coffee).
- **Contact email**: shown in full on the public listing. It is separate from the login email, so use a dedicated BYTE address that forwards to your own inbox, and reply from that address. Chrome sends its own notices to the login email, which can't be changed and isn't shown.
- Turn on 2-step verification and verify the contact email. Chrome blocks publishing until both are done.

---

## Firefox Add-ons (AMO)

- **Upload**: `web-ext-artifacts/byte-1.0.0-firefox.zip` (`npm run build`, Firefox-specific manifest). **Compatible with**: Firefox only (untick Android; BYTE targets desktop YouTube).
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
Plain JavaScript, no build step, no minification: the uploaded files are the source (https://github.com/souvikmishra/byte). data_collection_permissions is "none": nothing is sent to us or to any third party. The extension talks only to youtube.com, and only for the Curate tool: after the user removes a channel that YouTube's card menu has no button for, content.js (loadPage, the only fetch) loads that channel's page and up to four of its watch pages, same origin, to find YouTube's own "Don't recommend channel" token, and lib/page.js (world MAIN) hands that token to YouTube's own page code, which sends it. lib/page.js also reads the channel names of a video made by several channels. It only runs on youtube.com. background.service_worker is for Chrome; Firefox uses background.scripts (same files).
```

---

## Wording rules (both stores reject listings that break them)

- "YouTube" appears only as "for YouTube" or when describing the site. Never "YouTube BYTE" or anything that reads as an official product.
- No YouTube logo, no YouTube red, and no real creators' thumbnails, names or faces in images.
- No claims we can't keep ("blocks all ads", "works forever").
- Don't mention other extensions by name.

---

## YouTube upload (for the Chrome Web Store video slot)

Chrome Web Store embeds demo videos via a YouTube URL rather than a direct file upload. Upload `design/store/film/byte-launch-1080p.mp4` (43.6 s, 1080p, no Content ID music) before submitting Chrome.

- **Visibility:** Public (or Unlisted — both work in the Chrome Web Store embed; Public also lets people find it on YouTube).
- **Custom thumbnail:** `design/store/film/poster.png` (1920×1080).
- **Title:**
```
BYTE: Hide Shorts for YouTube (Free & Open Source)
```
- **Description:**
```
YouTube without the Shorts, and with a mirror.

BYTE is a free, open-source browser extension for Chrome, Brave, Edge, and Firefox:
• Keep playing: search or browse and your video keeps playing in the corner.
• Hide Shorts: the Shorts shelf and tab disappear — a real off-switch.
• Videos per row: fit more videos on screen.
• Hide promos, Channel bar, and Hide thumbnails.

Zero servers, zero analytics, zero tracking.

Chrome / Brave / Edge: https://chromewebstore.google.com/detail/jljikojfmdggadlhhbnckfdfkofnhflg
Firefox: https://addons.mozilla.org/firefox/addon/byte-hide-shorts-for-youtube/
Source code (MIT): https://github.com/souvikmishra/byte
```
- **Made for kids:** No.
- **Category:** Science & Technology.
