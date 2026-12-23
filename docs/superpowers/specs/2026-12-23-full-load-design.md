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
