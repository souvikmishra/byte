# Changelog

All notable changes to BYTE are documented here. This project follows [Semantic Versioning](https://semver.org/).

## [1.1.0] - 2027-01-02

### Added
- **List view:** Your feed as a clean list, one video per row under a header: title, channel, length, views and age. Point at a row for its picture. Videos you started show how much is left. It takes the place of Hide thumbnails, and is on if you had that on. Videos per row waits while the list is on and keeps your number.
- **Calm titles:** Turns "THIS CHANGED EVERYTHING!!! 😱" into "This Changed Everything!". Works in the grid and the list, for English titles, and leaves a title alone when it isn't sure. Point at a title for YouTube's own.
- **Sort:** A menu in the channel bar puts the videos on the page in the order you want: newest, oldest, shortest, longest, most viewed, or by channel. A dot shows when it isn't YouTube's order. Videos that load later wait below until you sort them in: the dot turns red and a short note tells you.
- **Tools, with Analyze feed:** A Tools button in the channel bar. Analyze feed loads your whole feed without scrolling, one block for each video, in a steady stream, with Stop right there. You can close the menu: it keeps going, and the Tools icon shows it. Then the blocks become a map of your feed, with up to eight ways to light it: what's out of sight, half-watched, short, hidden, huge or old videos, channels that show up once, and your top three. Each is a little map: point to look, click to keep it, then hand those videos to Curate. Point at a block to see the video, click to go there. What YouTube's cards don't say (or don't say in English) is left out.
- **Curate:** The second tool, on Home. Point at a video and choose: "Not interested" takes that one video, "Don't recommend channel" takes everything from its channel. They're YouTube's own two choices, each with its own icon, and every video says which one it got. A video made by several channels has a button for each. YouTube's own menu only knows one of them; for the others BYTE looks for YouTube's button on that channel's pages, and says so if it can't find it, and then the channel stays. Click a channel in the bar to pick the whole channel, or start with a group from Analyze feed's map. Review them, then hold the button to remove them: they leave your feed at once, with 8 seconds to undo on a round clock that waits while you point at it. Don't want to wait? Tell now. In the way? Close it, and BYTE goes on without it. Then BYTE tells YouTube through the menu on each card, and says what it told it. You stay subscribed; a channel's name in the review opens its page if you want to change that. Stop brings back everything YouTube hasn't been told yet, and so does leaving the page. If YouTube doesn't take one, it comes back and BYTE says so.
- **Hide promos:** Also hides YouTube's "2 months of ad-free holiday videos" banner and YouTube Playables shelves on Home. Other banners, regular video shelves, and the dedicated `/playables` page stay visible. If that banner or a Playables card still gets through on Home, BYTE says so on the page.
- **More colours:** Eight new ones (Sky, Mint, Forest, Sunflower, Bubblegum, Magenta, Lilac, Cocoa), making twelve. The popup's Colour row is now a list with every colour's name.

### Changed
- **Channel bar:** Stays under YouTube's header while you scroll, so Sort, Tools and your channels are always in reach. It sits on the header's own glass, as one piece.
- **Channel bar:** Point at a channel with one video for two buttons: open the channel, or go to its video in your feed.
- **Channel bar:** The open list no longer numbers the channels. They're still in order, most videos first. The row and the buttons in it react to the pointer at once.
- **Smoother everywhere:** The channel bar opens and closes more smoothly, and turns round if you change your mind. Analyze feed's blocks arrive in your colour again and settle into the map. In Curate, choices, removed videos and undo fade instead of jumping, also in a feed of 1,000 videos. BYTE does less work while you just watch or scroll.
- **Firefox:** Firefox now says that BYTE shares "website activity", and asks you to accept that when you update. That is Curate telling YouTube what you chose to remove. Nothing is sent to us.

### Fixed
- **Videos per row:** On channel pages, some videos sat slightly out of line with the ones above and below at certain numbers per row. YouTube had renamed the markers BYTE uses to even them out.

## [1.0.1] - 2026-12-20

A fix release.

### Fixed
- **Loading skeletons:** At any number of videos per row, the loading cards now finish the last row next to your videos, then add one full row, instead of starting a new row and leaving a gap that looked like a skipped row. YouTube had also renamed its skeleton markup, which had stopped BYTE's earlier adjustment from working.

### Changed
- **Videos per row:** Now goes up to 15. The + button stops there, and a higher number saved earlier counts as 15.
- **Hold to compare:** No more green banner sliding over the picture. A small "Without BYTE" / "With BYTE" label now sits beside the button, which stays shown pressed while you hold, so nothing covers either label. What BYTE changes on the page is still announced to screen readers.

## [1.0.0] - 2026-12-15

First public release for Chrome (and Chromium browsers: Brave, Edge) and Firefox (desktop MV3).

### Added
- **Hide Shorts:** Hides Shorts shelves, cards, and navigation tabs across Home, Subscriptions, and Search.
- **Videos per row:** Configurable rich-grid density on YouTube feeds with smooth FLIP layout motion.
- **Hide promos:** Removes YouTube Memberships, Premium, and promotional shelves.
- **Keep playing:** Automatically moves the active watch-page video into YouTube's mini player when searching or browsing to list pages.
- **Channel bar & feed mirror:** On-page channel breakdown bar (with share strip, loop callout, avatars, and expandable channel list) plus the popup's feed summary mirror.
- **Hide thumbnails:** Optional titles-only mode for calmer browsing.
- **Popup controls:** Hold to compare (instant before/after peek), Pause everything toggle, 4 accent colours (Lime, Cobalt, Tangerine, Violet) with live toolbar icon tinting, and System/Light/Dark popup themes.
- **Self-healing health checks:** Automatically detects when YouTube layout changes break a feature, steps back cleanly on that page without revealing hidden Shorts, and offers a privacy-safe one-click report.
- **Privacy by design:** Zero servers, zero analytics, zero tracking, `storage` + `youtube.com` permissions only, and Firefox `data_collection_permissions: ["none"]`.
