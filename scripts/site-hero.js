'use strict';
// The parts of byte.avgweb.dev's first screen that come from BYTE, written to
// design/store/site/hero/ and copied by hand into the portfolio repo:
//   shorts/N.svg  the playground's made-up Shorts pictures
//   bite.json     the mark's own bite cells, one string per row ('x' is bitten)
// Usage: npm run site-hero   (dev-only, Node stdlib only)
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Mark = require('../lib/mark.js');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'design', 'store', 'site', 'hero');
const context = vm.createContext({ ByteCore: require('../lib/core.js') });
const feed = fs.readFileSync(path.join(ROOT, 'design', 'playground', 'feed.js'), 'utf8');
const shorts = vm.runInContext(`${feed};SHORTS`, context);

fs.mkdirSync(path.join(OUT, 'shorts'), { recursive: true });
shorts.forEach((short, i) => {
  const svg = decodeURIComponent(/utf8,(.*?)'\)/s.exec(short.thumb)[1]);
  fs.writeFileSync(path.join(OUT, 'shorts', `${i + 1}.svg`), `${svg}\n`);
  console.log(i + 1, short.title, svg.length);
});
fs.writeFileSync(path.join(OUT, 'bite.json'), `${JSON.stringify(Mark.biteGrid(24), null, 2)}\n`);
