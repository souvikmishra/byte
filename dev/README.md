# Dev mode

For whoever works on BYTE. It never ships: `manifest.json` loads it from the unpacked folder, and `scripts/build-zips.cjs` drops it from every store build (a unit test checks).

**⌥⇧D** (Alt+Shift+D) on YouTube turns it on and off. So does **Option-click (Alt-click) on YouTube's logo**, for when another app takes the shortcut. YouTube's logo is bitten while it's on.

- **Point and click** to hide something. ↑ / ↓ picks the thing around it or inside it.
- **"N hidden"** opens the list: options (⋯), show again (↺), click a name to go there.
- **Hold the eye** to see everything you hid.
- **Marks on the right edge** show where things were. Click one to go there, drag to scroll.
- **Copy prompt** copies every page's picks, for a new session to build into BYTE.

Picks are kept per kind of page in this browser's `localStorage` (`byte-dev`, `byte-dev-picks`). After a reload they're still hidden, with picking off.

## Code

- `dev-core.js`: pure logic (names, selectors, trimmed HTML, the prompt, `DEV_TOOLS`). Tests: `test/unit/dev.test.js`.
- `dev.js`: the page side, in a closed shadow root. Tests: `npx playwright test dev-offline`.

A new tool is an entry in `DEV_TOOLS` with `start` and `stop`, plus its own module. If something shows up under an odd name, add its tag to `NAMES`.
