# BYTE on Farcaster (KIV-39)

The same soft tone as X and Reddit: the problem first, then the fix. No tokens, no hype. A cast goes to one channel, so BYTE gets two different casts in two channels, a day apart.

## What we checked (20 Dec 2026)

No Farcaster MCP is connected here, and none turned up on Product Hunt's MCP directory or Firecrawl's provider catalogue. Neynar has a Farcaster API, but it needs an API key, and reading channel pages was enough. These checks came from Farcaster's own pages:

- **Cast length:** 320 bytes for a normal cast. Some apps and Pro accounts allow longer casts, but every draft here fits in 320, so it works for any account.
- **Embeds:** up to 2 per cast (Farcaster docs, "Create casts"). Use one for the film and one for the link.
- **Video:** casts in /dev carry uploaded videos, so the film can go up as a native video.
- **Account:** an account needs storage, which the docs list at about $7 a year. The app tells you at sign-up if you have to pay.

Channels:

| Channel | Followers | Last activity seen | Fit |
|---|---|---|---|
| /dev | 183K (475 members) | posts from 14 h and 5 days ago; people share their own projects there | **Main cast** |
| /opensource | 1K (34 members) | 16 days ago; FOSS projects posted with GitHub links | **Second cast, a day later** |
| /buildinpublic | 615 | 9 months ago | Skip: quiet |
| /youtube | 134 | 1 year ago | Skip: quiet |

Not checked: whether a non-member's cast shows in a channel's main feed. If the app asks you to join, or your cast doesn't appear in the channel, follow the channel and post again. If it still doesn't appear, post it on your own profile.

## Cast 1 · /dev, with the film (304 bytes)

Attach `design/store/film/byte-launch-v4-1080p60.mp4` as the video. The link in the text becomes the second embed.

```text
Two small things bugged me on YouTube: searching from a video stops the video, and Shorts slowly took over my Home page.

So I built BYTE, a free, open-source browser extension. Your video keeps playing in the corner while you search, and Shorts are gone.

Chrome and Firefox: souvikmishra.github.io/byte
```

### Reply to your own cast (263 bytes)

Post it right after, as a reply, so the details sit under the cast.

```text
It also lets you pick how many videos fit in a row, and adds a small bar that shows which channels fill your Home feed. Mine was mostly the same few.

No account, no tracking. MIT, plain JS: github.com/souvikmishra/byte

What would you switch off on YouTube next?
```

## Cast 2 · /opensource, the next day (296 bytes)

No video here: the GitHub link is the embed.

```text
BYTE: an MIT-licensed browser extension that cleans up YouTube. It hides Shorts, keeps your video playing while you search, and shows which channels fill your feed.

Plain JS with no build step and no tracking, so you can read everything it does. Chrome and Firefox.

github.com/souvikmishra/byte
```

## How to post

**Status:** Cast 1 was posted in /dev on 23 Dec. What's left: the reply under it (step 5), staying for replies (step 6) and Cast 2 (step 7).

1. Open the Farcaster app (formerly Warpcast) or farcaster.xyz, and sign in or create an account.
2. Follow /dev and /opensource.
3. Tap **Cast**, then choose the channel (/dev) in the composer.
4. Paste Cast 1, attach the film, and check the link preview appears. Post it.
5. Open your cast and reply with the reply text.
6. Stay for an hour or two and answer replies. Farcaster rewards conversation more than reach.
7. The next day, post Cast 2 in /opensource.

Timing is a guess: Farcaster leans US, so evening IST (morning in the US) is likely best.

## Replies you'll likely need

The same answers as Reddit (`reddit.md`, "Replies you'll likely need"), in short:

- **"Data?"** BYTE collects nothing and makes no requests of its own. The channel bar can make your browser load a channel picture from YouTube's own servers, and the report links you choose to open send GitHub a few pre-filled fields (feature, check, page kind, version, browser). Link `PRIVACY.md`.
- **"Will it break when YouTube changes?"** The grid, Shorts hiding and the channel bar check themselves. If a check fails, BYTE steps back on that page instead of breaking YouTube.
- **"Safari?"** Not yet. It runs in Chrome, Edge, Brave and Firefox.
