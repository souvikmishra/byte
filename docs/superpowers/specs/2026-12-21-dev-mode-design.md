# Dev mode: design (KIV-41)

Never ships. Picks come from review rounds 10–12 (`design/reviews/2026-12-2*-round-1*-dev-mode.html`). Round 12 is the reference for look and behaviour.

## Why

The owner tidies YouTube by pointing at things. Dev mode lets them hide anything on the page, see what they hid, and copy a prompt that a new session turns into a real BYTE feature.

## Goals

- Switch it on, point at things, click to hide them. Undo is always one click.
- See what was hidden and where, without reading code.
- Copy one prompt with everything a new session needs to build it.
- Room for more tools later. The first build has one: Hide elements.

## Non-goals

- Shipping to users. Builds never contain it.
- Building the real feature from a pick. The prompt hands that to a new session.
- Syncing across devices or profiles.

## Anti-goals (a failure even if it works)

- Selector text anywhere in the UI. It goes in the copied prompt only.
- A busy panel. The owner said "too much clutter, I can't really focus".
- A bite that doesn't match BYTE's mark cell for cell.
- Breaking YouTube, or BYTE's own features, while dev mode is on.

## Approaches

**Where the code lives:**
- **Chosen:** a `dev/` folder that `manifest.json` loads for unpacked use. The build drops it.
- **Ruled out:** a second extension, because it would double the setup and couldn't share BYTE's libs.
- **Ruled out:** a console script, because it's gone on reload and has no shortcut.

**Design picks, made by the owner on the review pages:**

| Round | Choice | Picked |
|---|---|---|
| 10 | Bite | A: on YouTube's play button |
| 10 | Panel | C: a bottom bar with a list |
| 11 | Tool menu | M1: a tool button whose menu opens upward |
| 12 | Map of what was hidden | N1: thin marks on the right edge |

## What it does

**On and off**
- Option-click (Alt-click) on YouTube's logo turns it on or off. (22 Dec: replaces ⌥⇧D, which didn't work in the owner's Brave; the owner asked to keep only this.)
- The on/off state is kept in `localStorage['byte-dev']`.

**The bitten logo**
- While dev mode is on, YouTube's play button is bitten, using `Mark.biteGrid` on the logo's 24-cell grid.
- The bite is a square tile as tall as the button, set at its right end. Crumbs are drawn in the button's red.
- Chomp: 110 ms. It heals when dev mode turns off. Reduced motion: no chomp.
- Done in CSS: a `clip-path` on the button's `<g>` in `<style id="byte-dev-bite">`, never changing YouTube's SVG. The crumbs are cells left unclipped. (Built this way after checking the live logo, 22 Dec; first planned as a mask and a pseudo-element.)

**The bar** (centred at the bottom, translucent)
- Left to right: BYTE's mark, the tool button ("Hide elements ⌃"), a "Picking" toggle with a small accent dot, "N hidden" (opens the list), an eye you hold to peek, Copy prompt, and ✕.
- Only Copy prompt uses the accent fill. Its fill darkens just enough for its text to reach 4.5:1; today that means violet only.
- Tooltips show the control's name and key: 450 ms before the first one, instant after that.
- One popover at a time: opening the menu closes the list.

**Tool menu (M1)**
- Built from `DEV_TOOLS` in `dev/dev-core.js`: `{ id, label, key, start, stop }`. A new tool is one entry plus its own module.
- ↑/↓ and Enter move and choose; Esc closes.
- Footer: "⌥ click the logo to leave".

**Hide elements: picking**
- Pointing at something outlines it, with a plain label: "Video card · The quiet genius of city buses · 15 like it".
- ↑/↓ moves the pick to the parent or child. A click picks.
- Esc closes, in this order: the menu, then the list, then picking.
- A pick hides only what was clicked; "All 15" is an option. If nothing tells it apart, the label says "hides all 17" first. (Changed 23 Dec by the owner: "better to be explicit in removing things rather than unknowingly removing stuff".)

**Hide elements: the list**
- Header: "Hidden on Home 3", with Undo all on the right.
- One line per pick: its name, then its kind, e.g. "Breaking news · Shelf" or "Video cards · all 15".
- A tag shows only when Ship as isn't "Ask me".
- ⋯ opens the options: all or one, Ship as, Name, Note. ↺ undoes that pick.
- Clicking a name scrolls to the hidden thing, shows it in place for about 1.7 s, then folds it away.
- Empty: "Nothing hidden yet", with "Start picking" when you're not picking.
- Ship as: Ask me (the default), Always hidden, With Hide promos, With Hide Shorts, or New switch… (which takes a name).

**Pointing at a pick** (a row or a mark) shows a preview card.
- The card is built from a snapshot taken at pick time: pictures, title, subtitle and size.
- It is never a clone of YouTube's element, because cloning would re-run YouTube's code.

**The map (N1)**
- Thin marks on the right edge, between the top bar and the bottom.
- A hidden thing is a line at the spot where it folded away. A shown thing is a band.
- Marks are grouped by pick and by position. While you point at a pick, its marks light up and the rest dim.
- Dragging the strip scrolls the page. Clicking a mark goes to that pick.

**Hiding and peeking**
- One `<style id="byte-dev-hide">` sets `display: none !important` on every pick's selector.
- A pick being shown (going to it, or "It in place") wins: the other rules get `:not(…)`.
- Holding the eye removes the style, and letting go puts it back.

**Copy prompt**
- Markdown for a new session. For each pick:
  - the page and its path;
  - Ship as;
  - the selector dev mode used;
  - how many elements it matched;
  - the note;
  - the trimmed HTML, about 3 KB at most.
- It ends with the AGENTS.md rules: check the live DOM, keep one selector list, fail safe, use a CSS style, an offline spec with a control, a health check, and a review page for visible changes.
- Round 12's `buildPrompt` is the template.

## Code and build

- New files:
  - `dev/dev-core.js`: pure. Selectors, trimming, the prompt, `DEV_TOOLS`, the list model. `require()`-able for tests.
  - `dev/dev.js`: the page side.
  - `dev/README.md`.
- `manifest.json` loads `dev/dev-core.js` and `dev/dev.js` after `content.js`.
- `lib/mark.js` gets `biteGrid(N, params)`, and `markGrid` is rebuilt on top of it. This ships, and the mark must not change.
- Stripped from builds:
  - `scripts/build-zips.cjs` `targetManifest` drops every `dev/` path, and `dev` stays out of `SHIP_ENTRIES`;
  - `web-ext-config.cjs` ignores `dev/`;
  - a unit test fails if a staged manifest or file mentions `dev/`.
- The UI lives in one closed shadow root on a host element under `<html>`. It's never placed inside `ytd-app` or `#contents`.
- Motion uses the Web Animations API only, ends on timers, and is off under reduced motion, as AGENTS.md says.

## Tests

- **`test/unit/dev.test.js`:**
  - selectors for "all" and "this one";
  - HTML trimming stays under its cap;
  - prompt contents, and no selector text in the list model's labels;
  - the `DEV_TOOLS` menu model.
- **`lib/mark.js`:**
  - `markGrid` output is unchanged for 16, 24 and 32 cells;
  - the bite's cleared cells equal the mark's.
- **`test/e2e/dev-offline.spec.js`:**
  - Option-click bites the logo and shows the bar;
  - a pick hides the element and lists it;
  - pointing shows the preview;
  - a mark goes to the pick;
  - undo restores it;
  - the prompt holds the selector;
  - Option-click again heals the logo and removes everything.
- **Build:** `npm run build`, then `unzip -l` shows no `dev/`.

## My calls (the owner can overrule)

1. **Pointing shows a preview card, not the thing in place.** It was round 12's default, and the owner didn't object.
2. **Picks are kept per page kind** (Home, Watch, …) in `localStorage`. They survive reloads and SPA navigations. A Home pick doesn't hide anything on Watch.
3. **"Only this one" matches by content, not position,** for example a video id or a shelf's title. YouTube reuses cards, so a positional match would hide the wrong video after scrolling.

## Left to the builder

- **The real logo's element and viewBox,** checked on a live page before drawing the mask.
- **BYTE's health checks must not fail because dev mode hid something.** For example, hiding every card would trip the `grid` check. Checks could skip what `byte-dev-hide` hides, or pause while dev mode has picks.
- **Where the bar sits next to YouTube's mini player and BYTE's notice.**
- **The exact limits for trimming the HTML.**
