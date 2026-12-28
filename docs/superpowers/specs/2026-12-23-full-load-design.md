# Full load (KIV-7)

**Why:** see and act on the whole Home feed without scrolling to the end. Curate (KIV-3) builds on it.

**Picked by the owner:** round 14, version C. "Load all" in the channel bar; progress and Stop in the bar; a pill at the bottom of the screen while the bar is scrolled out of view.

**Claude's call, not confirmed by the owner:** pause at every 1,000 videos with "Keep loading" (`Core.FULL_LOAD.STEP`).

**The owner's motion notes after trying it (23 Dec 2026):** while loading, the button becomes a round stop-recording icon; on scroll the circle travels to the bottom of the screen; at the end it has a finished animation and the bar grows naturally as it goes; the open channel list must not jump while videos load.

## How it loads
| Approach | Verdict |
|---|---|
| Pin YouTube's load-more element into the viewport with CSS | Picked. The page doesn't move and YouTube does its own loading. |
| Scroll to the bottom repeatedly | Moves the page under the user. |
| Call YouTube's feed API | Needs page internals and tokens; breaks easily. |

Measured live, signed out, 23 Dec 2026: 30 to 210 videos in 2.2 s; about 2,900 in 39 s at 43-57 fps, with memory 341 MB at 870 videos and about 1 GB at 2,874.

## When it ends
Stop, the end of the feed, 1,000 more videos, 12 s with nothing new in a visible tab, a navigation, a feed YouTube swapped (filter chips), or the channel bar being turned off. Holding Compare turns the bar off, so it also ends a load.

## Not in this version
Loading by itself on page open, and a setting for the pause.

## Tools and the map (25 Dec 2026)
Rounds 16 to 22 moved "Load all" into a Tools menu in the bar, as "Analyze feed". The owner picked the menu (round 16 A, 17 A1), the feed map (round 20 B), and said to build it. Rules they gave: no layout shift that isn't explicit, the list reacts at once and only the preview animates, one-line titles whose point is highlighted, video names never cut, the bar and Tools share one height and shape, and never a false statement.

- The map reads the cards on the page each time it opens. No new permission, no stored data.
- "Curate these" on the map hands the chosen group to Curate.

**28 Dec 2026 (KIV-110):** the row of names under the map became little maps (round 37 A). The owner: a click on one must stay, whatever you point at after it, and Curate's own card loses its little maps. Its groups are still on the map and in the dock.

## Loading in the card (25 Dec 2026)
Round 25 A replaced the round Stop button, its flight and the bottom pill. The owner: "the demo playing, and then the CTA for analyzing feed inside the card itself"; while loading, pointing at the card shows the button to stop.

- Blocks pop in as videos arrive, then "That's all 241", then the same blocks become the map.
- The menu can be closed; loading goes on and the Tools tiles show it.
- After a stop the button stays in sight, as Play.

## Curate (KIV-3, 25 Dec 2026)
Built from round 22. The owner: "the Round 22 check screen is the one to build", and Curate is something to come back to again and again. Anything can be picked: a video, a channel (one-video channels too), a group.

**27 Dec 2026 (KIV-104):** the owner found it unclear what happens to a channel and what to a video. Round 36, version A: both of YouTube's choices, by name, on the card you point at. This replaces round 22's check screen and its "See less" / "Don't suggest".

**Flow.** Tools → Curate → pick on the page → review (a box per choice) → Remove → 8 seconds to undo → YouTube is told → done.

**Undo is real.** YouTube is told nothing for 8 seconds after Remove. One clock drives both the line on screen and the sending; pointing at the dock stops it, so what the user sees is what happens. After it, Undo is not offered. Leaving the page inside the 8 seconds sends nothing.

**What YouTube is asked.** Home's card menu, signed in, has "Not interested" (one press per video) and "Don't recommend channel" (one press per channel). BYTE uses the same two names everywhere. **No Unsubscribe**, which round 22 showed: the menu doesn't have it, and it would need a visit to each channel.

**Checked live, 25 Dec 2026**, signed in, with the press itself disabled: picking, the dust, the held time (8.04 s), both entries found by name, the menu never visible. **Not checked:** what YouTube does with the card after a real press, and Firefox.
