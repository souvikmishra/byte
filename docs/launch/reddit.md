# Reddit launch posts (KIV-32)

One post a day, each in a community whose rules allow it, each written for that community. The tone is the same as on X and Product Hunt: the problem, then the fix, and no hype.

**Rules checked 18 Dec 2026** on each subreddit's sidebar. Rules change, so read them again just before posting.

## Where, and where not

| Subreddit | Allowed? | What its rules say | Post |
|---|---|---|---|
| r/chrome_extensions | **Yes** | "All posts should be about chrome extensions. News, announcements, talk etc." No spam, and "if you are found to be spamming across multiple subreddits, you will be reported to admins." | Fri 18 Dec, after the X post |
| r/webdev | **Saturdays only** | Rule 5: sharing a project is limited to **Showoff Saturday**, with the right flair. "Think project, not product. Focus on the technical details." No commercial promotion (BYTE is free). Rule 8 removes "LLM generated posts". | Sat 26 Dec (skipped 19 Dec) |
| r/SideProject | **Yes** | The sub is for "sharing and receiving constructive feedback on side projects". (The full rules didn't load signed out; check the sidebar before posting.) | Sun 20 Dec |
| r/opensource | **Yes, with care** | Use the **Promotional** flair. The repo needs an OSI licence (BYTE is MIT). No drive-by posts: stay and reply. "All AI-generated content is low-effort and ban worthy." | Mon 21 Dec |
| r/youtube | **No** | Rule 4: self-promotion means "a permanent ban immediately". | Never |
| r/chrome | **No** | Rule 6: "Promotion of Chrome extensions is not allowed at this time. Please try r/chrome_extensions instead." | Never |
| r/productivity | **No** | Rule 2: no advertising. | Never |
| r/nosurf | **No** | Rule 1: "NO APPS. No self promotion posts". | Never |
| r/InternetIsBeautiful | **No** | Rule 7: no extensions or downloads. | Never |
| r/browsers | **No** | It only allows introducing new browsers, not extensions. | Never |

If someone in a "No" community asks for a way to hide Shorts, answering them with a link is fine. That's a reply to a question, not a post.

## Before you post

- **Write it in your own words.** r/webdev and r/opensource remove AI-written posts, and Reddit readers spot them quickly. Use the drafts below as notes for what to say, then type it the way you'd say it.
- **Your Reddit account matters.** Many subs hide posts from new or low-karma accounts automatically. If yours is new, comment in these subs for a few days first. Never post from a fresh account made for BYTE.
- **Say you're the maker,** in the first line.
- **Stay for the first two hours** and answer every comment, including the critical ones.
- **Don't ask for upvotes**, and don't send friends to vote. That's vote brigading, and it's against Reddit's sitewide rules.
- **One sub a day,** with a different post each time. The same text in four subs in an hour reads as spam.

## Links

- Chrome Web Store: https://chromewebstore.google.com/detail/jljikojfmdggadlhhbnckfdfkofnhflg
- Firefox Add-ons: https://addons.mozilla.org/firefox/addon/byte-hide-shorts-for-youtube/
- Code: https://github.com/souvikmishra/byte
- The film: `design/store/film/byte-launch-v4-1080p60.mp4`. Upload it as a native Reddit video where a post can carry one.

## 1 · r/chrome_extensions (Fri 18 Dec): posted

A video post with the film, and this text. Or a text post with the store link and the film in the first comment.

**Title:** I made a free extension that hides Shorts and keeps your YouTube video playing while you search

```text
Hi, I'm the developer. Two things kept bugging me on YouTube: searching for something stops the video I'm watching, and Shorts slowly took over my Home page. So I built BYTE.

What it does:
- Keeps your video playing in the mini player while you search
- Hides Shorts: the shelf, the tab, and Shorts in search
- Lets you set how many videos sit in a row
- Can hide thumbnails and the promo sections
- Adds a small bar on Home that shows which channels fill your feed

It's free and open source (MIT), with no tracking. BYTE makes no requests of its own. The one thing it can do is make your browser load a channel picture from YouTube's own servers, for the channel bar. A test in CI fails if the code ever gains a network call like fetch, or a remote script. YouTube changes its page often, so the grid, the Shorts hiding and the channel bar each check themselves. If a check fails, BYTE steps back on that page instead of breaking YouTube.

Works in Chrome, Edge, Brave and Firefox.

Chrome Web Store: https://chromewebstore.google.com/detail/jljikojfmdggadlhhbnckfdfkofnhflg
Firefox Add-ons: https://addons.mozilla.org/firefox/addon/byte-hide-shorts-for-youtube/
Code: https://github.com/souvikmishra/byte

I'd love to hear what breaks for you, or what you'd want it to switch off next.
```

### Firefox update (a comment on your own post, 18 Dec)

```text
Update: BYTE is on Firefox now too: https://addons.mozilla.org/firefox/addon/byte-hide-shorts-for-youtube/
```

## 2 · r/webdev, Showoff Saturday (Sat 26 Dec; skipped 19 Dec)

Use the Showoff Saturday flair. The sub wants the build, not a pitch. Lead with how it works.

**Title:** Showoff Saturday: a YouTube extension in plain JS that steps back when YouTube changes its page

Notes for the post, to write in your own words:
- What it is, in one line: a free MV3 extension (Chrome and Firefox) that hides Shorts, keeps a video playing while you search, and shows which channels fill your feed.
- No framework, no bundler, no runtime dependencies. One content script at `document_start`, and the pure logic in `lib/core.js` so the unit tests can `require()` it.
- YouTube is a moving target. Every selector lives in one named list per feature. The grid, Shorts hiding and the channel bar each declare a health check, and a failure has to hold for a while before it counts. Then BYTE falls back to YouTube's own layout for that page visit, and tells you on the page, on the toolbar icon and in the popup. A fallback never reveals something you chose to hide.
- Motion only uses the Web Animations API, never inline styles, so BYTE's own MutationObserver doesn't see its own animations. Every phase ends on a timer rather than on `animation.finished`.
- Testing: offline Playwright specs against a fake youtube.com page served through `page.route`, plus a live suite. Running the live suite too often gets your network a Google CAPTCHA, which is why the offline harness exists.
- Ask for one specific kind of feedback, e.g. "How do you deal with a DOM that changes without notice?"
- Links: the repo first, then the store.

## 3 · r/SideProject (Sun 20 Dec, today's post)

The film works well here. Tell the maker's story: why you built it, and what you learned.

**Title:** I built a small YouTube extension for myself, and now it's out for Chrome and Firefox

```text
I got tired of two things on YouTube: a search stops whatever I'm watching, and my Home page slowly filled up with Shorts. So I built BYTE, a browser extension that fixes both and stays out of the way.

It keeps your video playing in the corner while you search, hides Shorts, and shows a small bar with which channels fill your Home feed. Mine was mostly four channels, which I hadn't noticed.

It's free, open source and has no tracking. It runs in Chrome, Edge, Brave and Firefox.

The hardest part was that YouTube changes its page without warning. The grid, the Shorts hiding and the channel bar each check that they still work. If one doesn't, BYTE steps back on that page instead of breaking YouTube.

Chrome: https://chromewebstore.google.com/detail/jljikojfmdggadlhhbnckfdfkofnhflg
Firefox: https://addons.mozilla.org/firefox/addon/byte-hide-shorts-for-youtube/
Code: https://github.com/souvikmishra/byte

Feedback welcome, especially what's confusing in the popup.
```

Before posting, check the "Mine was mostly four channels" line against your own feed, and change it if it's different.

## 4 · r/opensource (Mon 21 Dec)

Use the **Promotional** flair, and write it in your own words: this sub bans AI-written posts. Keep it about the project being open, not about installs.

Notes for the post:
- MIT licence, plain JS with no build step, so anyone can read what runs on their YouTube page in a few minutes.
- No requests of its own, and `PRIVACY.md` says so. The one exception: the channel bar can make the browser load a channel picture from YouTube's own servers. A unit test fails CI if shipped code gains a network call like `fetch`, or a remote script.
- How to contribute: YouTube renames things often, and a report from the "Report a problem" link carries only the feature, the check, the page kind, the version and the browser.
- The design files and the launch film's source are in the repo too (`design/`, `video/`).
- Ask what they'd like it to switch off next.

## Replies you'll likely need

- *"Does it work on Arc / Vivaldi / Opera?"* Any Chromium browser can install it from the Chrome Web Store. I've tested Chrome and Brave myself. (Only claim browsers you've tried.)
- *"Why not uBlock filters?"* Filters can hide the Shorts shelf. BYTE also keeps the video playing while you search, sets videos per row, and checks its grid, Shorts hiding and channel bar when YouTube changes.
- *"What data do you collect?"* None. Link `PRIVACY.md`.
- *"Firefox?"* Yes: https://addons.mozilla.org/firefox/addon/byte-hide-shorts-for-youtube/ (approved 18 Dec).
