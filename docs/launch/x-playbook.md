# BYTE Launch Playbook: X (Twitter)

A practical guide for launching BYTE 1.0.0 on X from your **real personal account** (`@0xkivous`), built around the 43.6 s launch film (`design/store/film/byte-launch-1080p.mp4`).

---

## 1. Account strategy: personal account vs. new brand account

**Post from your real personal X account. Do not create a new brand account to launch.**

- **Matches the film:** Beat 10 of the launch video literally says *"I got tired of fighting YouTube. So I built BYTE."* A real builder sharing what they made performs dramatically better than a brand-new logo account.
- **Avoids cold-start throttling:** A fresh 0-follower account has no trust score and almost zero initial distribution—especially when sharing links. Your real account has history and real people who will see and reply in the first 30–60 minutes.
- **Zero upkeep overhead:** BYTE is free and open source; running a separate social handle creates dead-account maintenance later.
- *(Optional)* You can park a handle like `@byte_ext` later if you want to hold the name and point its bio back to your personal profile—just don't launch from it.

**Quick profile tune-up 10 minutes before posting:**
- Add a clean line to your bio while launch week runs: `Built BYTE — free, open-source YouTube cleanup extension`.
- Pin the launch post right after publishing so profile visitors land directly on the video.

---

## 2. Pre-flight gate (do NOT post until all 6 are true)

1. **Both stores are live and approved** (Chrome Web Store + Firefox Add-ons). Never tweet "coming soon."
2. **Store smoke test passed:** Uninstall your unpacked dev build, install BYTE from the live Chrome Web Store and Firefox AMO URLs, and verify Shorts hide, Keep playing works, and the channel bar loads.
3. **`README.md` has live install links** (no `coming soon`), and `https://buymeacoffee.com/0xkivous` resolves cleanly.
4. **GitHub Social Preview uploaded** (`design/store/github/social-preview-1280x640.png`) so the GitHub link in Reply 1 unfurls cleanly.
5. **YouTube video uploaded** and linked in Chrome Web Store (so people clicking from X see the film in slot 1 of the store page).
6. **Mobile muted check:** Upload `design/store/film/byte-launch-1080p.mp4` (43.6 s, 6.67 MB, H.264/AAC) into an X draft and preview it **on your phone with sound muted**—roughly 75% of X views happen muted on mobile. Confirm the title cards and callouts read cleanly.

---

## 3. Post architecture (why this gets reach)

- **Root post = native video + ZERO external links.** X's feed algorithm suppresses outbound links in root posts. Uploading `byte-launch-1080p.mp4` natively keeps people watching inside the feed.
- **Reply 1 (posted within 10 seconds) = install links + privacy/OSS proof.** People who finish the video immediately tap the thread for the link.
- **Reply 2 (optional, right after or 10 min later) = the "mirror" hook + screenshot.** Attach `design/store/chrome/shot-2.png` or `shot-3.png`. The channel-loop stat is the most quote-tweetable part of BYTE.

---

## 4. Ready-to-post copy

Pick **one** root post variant below (Variant A is recommended because it mirrors the film's ending).

### Root post — Variant A (Founder story, recommended)
Attach: `design/store/film/byte-launch-1080p.mp4` (native upload, no link in this post)

```text
Every time I search something mid-video on YouTube, it kills what I was watching.
And my Home feed is half Shorts and the same 4 channels on repeat.

So I built BYTE.

Free, open source, zero tracking — links below.
```

### Root post — Variant B (Pain-point first)
Attach: `design/store/film/byte-launch-1080p.mp4`

```text
YouTube kills your video the moment you search for something.
And "Show fewer Shorts" never actually sticks.

I got tired of fighting YouTube, so I built BYTE — a tiny free extension for Chrome & Firefox.

Links in the reply ↓
```

### Root post — Variant C (Minimal — let the film carry it)
Attach: `design/store/film/byte-launch-1080p.mp4`

```text
I got tired of fighting YouTube, so I built BYTE.

• Keep playing in the corner when you search or browse
• Hide Shorts (for real)
• Fit more videos per row
• See which channels fill your feed

Free & open source. Links below ↓
```

### Reply 1 (post immediately after root — within 10 seconds)
```text
Get BYTE free:

Chrome / Brave / Edge: https://chromewebstore.google.com/detail/jljikojfmdggadlhhbnckfdfkofnhflg
Firefox: https://addons.mozilla.org/firefox/addon/byte-hide-shorts-for-youtube/
Source code (MIT): https://github.com/souvikmishra/byte

No servers, no accounts, no analytics. Only asks for access to youtube.com — nothing leaves your browser.
```

### Reply 2 (the "feed mirror" curiosity hook)
Attach: `design/store/chrome/shot-2.png` (or `design/store/chrome/shot-3.png`)

```text
My favorite part isn't even hiding Shorts.

BYTE puts a quiet bar at the top of your feed showing how many channels actually make up your Home page.

Turns out most feeds are a loop of 3–4 channels. Curious what yours looks like.
```

---

## 5. Launch day execution

- **Best window:** Tuesday–Thursday, **9:00–11:00 AM ET / 6:30–8:30 PM IST** (overlaps active US morning and Europe/India evening feeds).
- **First 60 minutes matter most:**
  1. Publish Root → immediately post Reply 1 → post Reply 2 → **Pin** Root to your profile.
  2. Share the X post link directly with 5–10 friends who already tried BYTE during soft launch (never ask for fake upvotes or copy-paste comments—genuine replies like *"installed on Brave, 4 channels were 62% of my feed"* drive real discovery).
  3. Stay online for the first **2 hours** and reply thoughtfully to every question, bug note, or quote-tweet. Early back-and-forth replies strongly boost distribution on X.
- **Handling common replies:**
  - *"Does it work on Brave / Arc / Edge / Vivaldi?"* → Yes! Any Chromium browser installs straight from the Chrome Web Store link.
  - *"Is it safe / what data do you collect?"* → Zero. Open-source MIT, plain JS with no build step, and an automated test fails CI if any network call is ever added. Link `PRIVACY.md`.
  - *"YouTube changes its DOM all the time — won't this break?"* → Built self-healing health checks: if YouTube breaks a feature, BYTE steps back on that page instead of breaking YouTube, and gives a one-click privacy-safe report.

---

## 6. Two-week follow-up cadence (don't stop at one tweet)

- **Day 3–4 (Engineering / craft post):** Share one sharp behind-the-scenes detail—developers and makers share these heavily:
  - *Idea 1:* "How BYTE checks if YouTube broke its own DOM and gracefully pauses just that feature instead of wrecking your page" (include `design/screenshots/popup/broken-channel-bar.png`).
  - *Idea 2:* "Zero frameworks, zero bundler, zero network requests—how a 100% plain-JS Chrome + Firefox MV3 extension tests itself."
- **Day 7–10 (Momentum quote-tweet):** Quote-tweet your Day 1 launch post with a real update (e.g., *"v1.0.1 is live based on feedback from the first [N] people who tried BYTE..."* or a genuine surprise you saw from early users).
- **Compounding channels (spread across Days 2–5, not all at once):** Show HN, relevant subreddits (checking each sub's self-promotion rules first), Product Hunt, and AlternativeTo.

---

## 7. How to know it's working (without tracking users)

BYTE never tracks anyone—use platform-side funnels to judge what is working and what to fix:

| Surface | Metric to watch | What it tells you |
|---|---|---|
| **X Analytics** | 3-second views & video completion rate | Whether the opening hook + film keep attention |
| **X Analytics** | **Bookmarks** & link clicks on Reply 1 | Highest-intent signal for desktop extensions (people bookmark on mobile to install on laptop later!) |
| **GitHub Insights → Traffic** | Referrers from `t.co` + unique visitors + stars | Direct X → GitHub conversion |
| **Chrome Web Store Dashboard** | Impressions → Store Page Views → Installs | If Views are high but Installs are low (<15–20%), tighten the store screenshots/first 2 lines |
| **Firefox AMO Developer Hub** | Daily downloads & active daily users | Firefox adoption and retention |
| **GitHub Issues** | Incoming health-check reports / feature requests | Real-world YouTube DOM edge cases to ship in `v1.0.1` |
