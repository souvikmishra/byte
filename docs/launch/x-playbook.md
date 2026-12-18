# BYTE Launch Playbook: X (Twitter)

A practical guide for launching BYTE 1.0.0 on X from your **real personal account** (`@0xkivous`), built around the launch film: the 18.4 s Cinetic re-make, approved 18 Dec (`design/store/film/byte-launch-v4-1080p60.mp4`).

---

## 1. Account strategy: personal account vs. new brand account

**Post from your real personal X account. Do not create a new brand account to launch.**

- **Matches the post:** the root post is in the first person ("So I built BYTE"). A real builder sharing what they made performs dramatically better than a brand-new logo account.
- **Avoids cold-start throttling:** A fresh 0-follower account has no trust score and almost zero initial distribution—especially when sharing links. Your real account has history and real people who will see and reply in the first 30–60 minutes.
- **Zero upkeep overhead:** BYTE is free and open source; running a separate social handle creates dead-account maintenance later.
- *(Optional)* You can park a handle like `@byte_ext` later if you want to hold the name and point its bio back to your personal profile—just don't launch from it.

**Quick profile tune-up 10 minutes before posting:**
- Add a clean line to your bio while launch week runs: `Built BYTE — free, open-source YouTube cleanup extension`.
- Pin the launch post right after publishing so profile visitors land directly on the video.

---

## 2. Pre-flight gate (do NOT post until all of these are true)

Decided 18 Dec 2026 (KIV-15, KIV-31): **launch with Chrome only.** The Chrome Web Store link also covers Brave and Edge. Firefox is still in review, so it gets its own follow-up post when it goes live (KIV-14).

1. **The Chrome listing is live**, and installing from it works: Shorts hidden, Keep playing works, the channel bar loads.
2. **The film plays well muted on your phone.** Upload it to an X draft and preview it. Use `design/store/film/byte-launch-v4-1080p60.mp4` (approved 18 Dec; 60 fps, 18.4 s). Its end card says "For Chrome, Edge and Brave. Firefox coming soon.", which matches Reply 1.
3. **The share link unfurls.** Paste `https://souvikmishra.github.io/byte/` into the composer and wait for the preview card.
4. **X goes first** (moved 18 Dec: posting Friday 18 Dec, the evening before Product Hunt). Reply 1 has no Product Hunt link, and the Product Hunt reply goes under the root post on Saturday, once that launch is live (from 1:31 PM IST).
5. **You've checked the YouTube fact in Reply 2.** On your phone, check that YouTube's own Shorts limit (the 0-minute setting) exists as described. It's from 9to5Google and Engadget, April 2026. (As posted on 18 Dec, Reply 2 has no Send feedback line, so the in-app feedback step is no longer needed.)

---

## 3. Post architecture

- **The root post is a native video with no link and no tag.** People watch inside the feed. Whether X still penalises links is disputed, so the link goes in a reply either way.
- **Reply 1 (within a minute):** the install link and the code.
- **Saturday reply:** the Product Hunt link, once that launch is live.
- **Reply 2: the only YouTube tag, written as credit plus feedback.** @TeamYouTube is a support queue that tells people to switch extensions off, and @YouTube only broadcasts. A tag in the root post that says "I fixed your site" reads as a complaint. A thank-you with a feature request is the version someone at YouTube might actually share.
- **Reply 3 (optional, an hour later):** the channel-bar hook with a screenshot.

---

## 4. Ready-to-post copy

Soft and honest: the problem, then the fix. No hype words, no dashes.

### Root post
Attach the film (native upload). No link, no tag.

```text
YouTube stops your video the moment you search for something else. And Shorts slowly took over my Home page.

So I built BYTE. It keeps your video playing in the corner while you search, hides Shorts, and shows which channels keep filling your feed.

Free, open source, no tracking.
```

### Reply 1 (right after the root)
```text
Get it here (Chrome, Brave, Edge): https://souvikmishra.github.io/byte/
Code: https://github.com/souvikmishra/byte

Firefox is in review.
```

### Reply 2 (the YouTube credit, a few minutes later)
```text
Credit where due: @YouTube's option to turn Shorts off on mobile was a good change. BYTE is my take on it for desktop, plus keeping a video playing while you search.
```

### Firefox reply (posted after Firefox Add-ons approved BYTE, 18 Dec)
Posted X can't be edited, so the news goes in the thread, under Reply 2.

```text
Update: BYTE is on Firefox now too.

https://addons.mozilla.org/firefox/addon/byte-hide-shorts-for-youtube/
```

### Product Hunt reply (Saturday, after 1:31 PM IST)
Reply under the root post, so everyone who saw the film sees it.

```text
BYTE is on Product Hunt today: <PH launch link>

If you've tried it, I'd love to hear what worked and what didn't, there or here.
```

### Reply 3 (optional, about an hour later)
Attach `design/store/chrome/shot-2.png` (or `shot-3.png`).

```text
The part I didn't expect to like most: a quiet bar at the top of Home that shows which channels fill your feed.

Mine was <N> channels taking up <X>% of it. Curious what yours looks like.
```
Fill in `<N>` and `<X>` from your own popup on your Home feed, so the line is true.

---

## 5. Launch day execution

- **When:** **Friday 18 Dec, about 8 PM IST (9:30 AM ET)**, when US mornings are awake (moved from Saturday on 18 Dec). Product Hunt follows on Saturday at 1:31 PM IST and gets its own reply under the root post.
- **First 60 minutes matter most:**
  1. Publish the root post, then Reply 1 straight away, then Reply 2 a few minutes later. **Pin** the root post to your profile.
  2. Share the X post link directly with 5–10 friends who already tried BYTE during soft launch (never ask for fake upvotes or copy-paste comments—genuine replies like *"installed on Brave, 4 channels were 62% of my feed"* drive real discovery).
  3. Stay online for the first **2 hours** and reply thoughtfully to every question, bug note, or quote-tweet. Early back-and-forth replies strongly boost distribution on X.
- **Handling common replies:**
  - *"Does it work on Brave / Arc / Edge / Vivaldi?"* → Yes! Any Chromium browser installs straight from the Chrome Web Store link.
  - *"Is it safe / what data do you collect?"* → None. Open-source MIT, plain JS with no build step. BYTE makes no requests of its own; the channel bar can make your browser load a channel picture from YouTube's own servers. An automated test fails CI if the code gains a network call like `fetch`. Link `PRIVACY.md`.
  - *"YouTube changes its DOM all the time — won't this break?"* → The grid, Shorts hiding and the channel bar have health checks: if YouTube breaks one, BYTE steps back on that page instead of breaking YouTube, and gives a one-click privacy-safe report.

---

## 6. Two-week follow-up cadence (don't stop at one tweet)

- **Day 3–4 (Engineering / craft post):** Share one sharp behind-the-scenes detail—developers and makers share these heavily:
  - *Idea 1:* "How BYTE checks if YouTube broke its own DOM and gracefully pauses just that feature instead of wrecking your page" (include `design/screenshots/popup/broken-channel-bar.png`).
  - *Idea 2:* "Zero frameworks, zero bundler, no network calls of its own—how a 100% plain-JS Chrome + Firefox MV3 extension tests itself."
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
