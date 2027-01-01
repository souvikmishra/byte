# BYTE privacy policy

_Last updated: 2 January 2027_

**Short version: BYTE collects nothing. What it learns stays in your browser. The one thing it tells YouTube is what you ask it to, with Curate.**

BYTE has no servers, no accounts, no analytics and no ads. It never sends anything about you, your browsing or your YouTube activity to us or to any third party. The only one it ever talks to is YouTube, and only for Curate, below.

## What BYTE reads

BYTE runs only on youtube.com. To do its job it reads the YouTube page you have open: which items are Shorts or promos, how the video grid is laid out, and which channel each video on your Home or Subscriptions feed comes from (for the channel bar and the popup's feed summary). For the channel bar's pictures it reads the channel-photo addresses that are already in the YouTube page you're on (in the page's own feed data and its card images). If the bar shows a photo YouTube hasn't loaded yet (for a card further down the feed), your browser loads it from the address in YouTube's page (YouTube's own image servers), just as it would when you scroll to that card. It keeps those addresses only in the open YouTube page's memory (they stay while you move between YouTube pages in that tab) and never saves them: closing or reloading the tab clears them.

Some features also read what the video cards on the page say: Calm titles reads titles; List view reads lengths, views, ages and how far you've watched; Sort reads channels, lengths, views and ages. When you open Tools in the channel bar, BYTE reads all of these to draw the feed's map and Curate's groups. None of it is saved, apart from the feed summary below.

## What Curate tells YouTube

When you remove videos with Curate, BYTE waits 8 seconds in case you undo. Then it presses "Not interested" or "Don't recommend channel" in YouTube's own menu on those cards, as you would by hand. YouTube gets that as your feedback, under your YouTube account and Google's privacy policy. BYTE does this only for what you chose to remove, and never on its own. "Tell now" is you skipping the wait.

Firefox lists this as "website activity" when you install or update BYTE. It means only what this section describes.

A video can be made by several channels, and YouTube's menu there has a button for one of them. If you pick another one, BYTE looks for that button where YouTube does show it. After the wait, it loads that channel's page and up to four of its videos' pages from youtube.com, as your browser would if you opened them, signed in as you are. YouTube can see that those pages were loaded; no video is played. BYTE reads only what it needs from them, keeps nothing, and YouTube's own code then sends the choice. If BYTE finds no button, it sends nothing and says so. BYTE never reads your login or your cookies.

## What BYTE stores, and where

BYTE saves a few things in your browser's own extension storage, on your device only:

- your settings (which features are on, videos per row, colour and theme)
- how many Shorts it has hidden
- a summary of the last Home or Subscriptions feed it saw: channel names and how many videos each had. It is replaced each time, and it is what the popup's "what your feed is made of" view shows.
- for the current browser session only: which tabs show the grey "paused on this page" icon

None of this is sent anywhere. Removing BYTE deletes all of it.

## Links you choose to open

The popup's "Suggest a feature" and "Report a problem" links, and the "Report" link in BYTE's on-page notice, open a page on GitHub in a new tab. The report links pre-fill the issue with the BYTE feature, the check that failed, the kind of page (for example "home"), BYTE's version and your browser family (for example "Chrome"). They never include addresses, video or channel names, or anything about you. Those pre-filled fields are part of the link, so GitHub receives them when the link opens, under GitHub's own privacy policy. No issue is created unless you choose to submit it.

## Permissions

- **Storage**: to save the settings and counts above on your device.
- **Access to youtube.com**: to change how YouTube looks, and for what Curate tells YouTube. BYTE asks for no access to any other site.

## Changes and contact

If this policy ever changes, the new version will be here, with the date above. Questions: open an issue at https://github.com/souvikmishra/byte/issues.
