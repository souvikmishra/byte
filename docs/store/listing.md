# Store listing: BYTE 1.1.0

Copy-paste source for the Chrome Web Store and Firefox Add-ons forms. Store fields don't render Markdown: paste the text inside each block as is. Bullets use "•".

`design/reviews/2026-12-15-store-page-preview.html` shows how both store pages looked for 1.0.0, with that version's text; this file is the current text.

---

## Field-by-field quick map

### Chrome Web Store

| Form field | Required? | Limit / format | Value to enter |
|---|---|---|---|
| Name | Auto (`manifest.json`) | ≤75 chars | `BYTE: Hide Shorts for YouTube` (29 chars) |
| Summary (short description) | Auto (`manifest.json`) | ≤132 chars | `Hide Shorts, pick how many videos fit per row, and see which channels fill your feed. No account, no servers, no tracking.` (122 chars) |
| Detailed description | Required | ≤16,000 chars, plain text | Long description block below (~2,490 chars) |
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
| Upload package | Required | `.zip` | `web-ext-artifacts/byte-1.1.0-firefox.zip` (`npm run build`) |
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
• List view: your feed as a clean list, one video per row. Point at a row for its picture.
• Sort: newest, oldest, shortest, longest or most viewed first, or by channel.
• Videos per row: fit more videos on each row.
• Calm titles: no more SHOUTING!!! in English titles.
• Hide promos: Memberships, Premium and music banners go away, and so do Playables.
• Keep playing: search or browse, and the video keeps going in the corner.
• Channel bar: see which channels fill your feed, right on the page.

TOOLS, IN THE CHANNEL BAR
• Analyze feed: loads your feed without scrolling and turns it into a map, one block for each video. See what you left half-watched, what's old, what's short, and which channels take up the most room.
• Curate, on Home: pick the videos and channels you don't want, check them, then hold the button to remove them. You have 8 seconds to undo. Then BYTE tells YouTube "Not interested" or "Don't recommend channel" for you, the same two choices as in YouTube's own menu. You stay subscribed.

THE POPUP
• See what your feed is made of: which channels take up your Home feed.
• Hold Compare to see YouTube without BYTE for a moment.
• Pause turns everything off at once.
• Pick a colour, light or dark.

PRIVATE BY DESIGN
BYTE has no servers, no accounts, no analytics and no ads. Your settings stay in your browser. It only asks for access to youtube.com, and nothing is ever sent to us.

Curate is the one tool that tells YouTube something: "Not interested" or "Don't recommend channel", under your YouTube account, and only for what you chose to remove. If YouTube's menu has no button for a channel you picked, BYTE looks for one on that channel's page and up to four of its videos' pages.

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
BYTE gives the user control over their YouTube feed, all on youtube.com. It changes how the feed looks (hiding Shorts and promotional banners, grid or list, order, calmer titles), shows which channels and videos make it up, and lets the user remove the ones they don't want, passing that choice on to YouTube.
```

**Permission justification: storage:**
```
Saves the user's settings (which features are on, videos per row, colour), a count of hidden Shorts, and a summary of the last feed (channel names and how many videos each had, for the popup) on the user's device. None of it is sent anywhere.
```

**Host permission justification (`*://*.youtube.com/*`):**
```
BYTE's only job is to change YouTube's pages: it hides Shorts and promotional shelves, shows the feed as a grid or a list, and reads what the video cards say (channel, title, length, views, age, how much was watched) to show the channel bar, sort the feed and draw its map. When the user removes videos or channels with the Curate tool, it passes that choice on to YouTube (YouTube's own "Not interested" and "Don't recommend channel"); for a channel YouTube's menu has no button for, it first loads that channel's page and up to four of its videos' pages from youtube.com. It runs on youtube.com only and requests no other site.
```

**Are you using remote code?** No, I am not using remote code. (All code ships in the package. There are no external scripts and no `eval`.)

**Data usage: what user data do you collect?** Tick **nothing**. Nothing goes to us or to any third party. BYTE reads the YouTube page in the browser. The only thing that leaves the device goes to YouTube itself, because the user asked for it: Curate's "Not interested" and "Don't recommend channel", and, for a channel YouTube's menu has no button for, plain loads of that channel's pages. If a reviewer asks, give that answer.

Both stores' definitions, read again on 2 January 2027 for the first release with Curate:
- **Chrome** ([user data FAQ](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq), questions 2 and 3): reading a page's content counts as "handling" it and must be disclosed even when nothing leaves the device. PRIVACY.md does that. The checkboxes ask what is *collected*, and BYTE collects nothing, so they stay unticked (owner's decision, 2 January 2027). If a reviewer asks for **Website content**, tick it and resubmit.
- **Firefox** ([add-on policies](https://extensionworkshop.com/documentation/publish/add-on-policies/), section 6): "transmission" is any data handled outside the add-on or the local browser, and the manifest must state it accurately. Curate passes the user's choice to YouTube, so the manifest declares `websiteActivity` (owner's decision, 2 January 2027). Reading the page stays in the browser and isn't declared.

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

- **Upload**: `web-ext-artifacts/byte-1.1.0-firefox.zip` (`npm run build`, Firefox-specific manifest). **Compatible with**: Firefox only (untick Android; BYTE targets desktop YouTube).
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
Plain JavaScript, no build step, no minification: the uploaded files are the source (https://github.com/souvikmishra/byte). data_collection_permissions is "websiteActivity", for one thing: the Curate tool passes the user's own choice ("Not interested" or "Don't recommend channel") to YouTube, after the user confirms it. Nothing is sent to us or to anyone else. It talks only to youtube.com, and only for Curate: it clicks those entries in YouTube's own card menu. After the user removes a channel that YouTube's card menu has no button for, content.js (loadPage, the only fetch) loads that channel's page and up to four of its watch pages, same origin, to find YouTube's own "Don't recommend channel" token, and lib/page.js (world MAIN) hands that token to YouTube's own page code, which sends it. lib/page.js also reads the channel names of a video made by several channels. It only runs on youtube.com. To test: Hide Shorts, List view and Calm titles are in the popup. Sort and Tools (Analyze feed, Curate) are in the channel bar above the videos; Curate needs a signed-in Home feed, and confirming a removal there changes that account's YouTube recommendations. background.service_worker is for Chrome; Firefox uses background.scripts (same files).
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
