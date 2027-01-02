'use strict';
// Builds design/store/site/playground.html, the "try it here" window on byte.avgweb.dev:
// BYTE's real popup and content script on a made-up YouTube page (design/playground/), in one file.
// Re-run it after changing lib/, content.js, popup/ or design/playground/.
// Usage: npm run playground   (dev-only; Node stdlib only)
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
// Functions as replacements, so "$&" in the code stays as it is.
const fill = (html, parts) => Object.entries(parts).reduce((s, [k, v]) => s.replace(`__${k}__`, () => v), html);
// A comment that says </script> would end the inline script.
const js = f => read(f).replace(/<\/script/gi, '<\\/script');

const lib = { CORE: js('lib/core.js'), MARK: js('lib/mark.js') };
const swap = (html, from, to) => {
  if (!html.includes(from)) throw new Error(`The source changed: ${from} not found`);
  return html.replace(from, () => to);
};
// The videos are made up, so their pictures are too: nothing is asked of YouTube.
const content = swap(js('content.js'), '`https://i.ytimg.com/vi/${id}/mqdefault.jpg`', 'madeUpPicture(id)');
const page = fill(read('design/playground/page.html'), {
  ...lib, TITLES: js('lib/titles.js'), FEED: js('design/playground/feed.js'), PAGE: js('design/playground/page.js'), CONTENT: content,
});

// "System" in the popup's Theme row follows the page around the playground.
const scheme = ':root[data-site=light]:not([data-theme]){color-scheme:light}:root[data-site=dark]:not([data-theme]){color-scheme:dark}';
let popup = read('popup/popup.html');
popup = swap(popup, '<html lang="en"', '<html lang="en" data-site="__SCHEME__"');
popup = swap(popup, '<link rel="stylesheet" href="popup.css" />', `<style>${read('popup/popup.css')}\n${scheme}html,body{width:100%;min-width:0}</style><script>window.chrome = parent.bytePlayground.chromeFor('popup');</script>`);
for (const [src, file] of [['../lib/core.js', 'lib/core.js'], ['../lib/mark.js', 'lib/mark.js'], ['wireframe.js', 'popup/wireframe.js'], ['popup.js', 'popup/popup.js']]) {
  popup = swap(popup, `<script src="${src}"></script>`, `<script>${js(file)}</script>`);
}

const out = fill(read('design/playground/window.html'), {
  ...lib,
  FRAMES: JSON.stringify({ page, popup }).replace(/</g, '\\u003c'),
  VERSION: JSON.parse(read('manifest.json')).version,
  WINDOW: js('design/playground/window.js').replace('__TOUR__', () => js('design/playground/tour.js').replace("'use strict';\n", '')),
});
const file = path.join(ROOT, 'design', 'store', 'site', 'playground.html');
fs.writeFileSync(file, out);
console.log(path.relative(ROOT, file), Math.round(out.length / 1024), 'KB');
