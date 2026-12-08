'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const Mark = require('../../lib/mark.js');
const Core = require('../../lib/core.js');

const ACCENT = Core.paletteFor('lime').accent;
const ICONS = path.join(__dirname, '..', '..', 'icons');

function readPng(file) {
  const buf = fs.readFileSync(file);
  assert.equal(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  let pos = 8, ihdr = null;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('latin1', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') ihdr = data;
    if (type === 'IDAT') idat.push(data);
    pos += 12 + len;
  }
  assert.equal(idat.length, 1, 'one IDAT');
  assert.equal(ihdr[8], 8, 'bit depth 8');
  assert.equal(ihdr[9], 6, 'color type RGBA');
  const width = ihdr.readUInt32BE(0), height = ihdr.readUInt32BE(4);
  const raw = zlib.inflateSync(idat[0]);
  const stride = width * 4 + 1;
  assert.equal(raw.length, stride * height);
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    assert.equal(raw[y * stride], 0, 'filter type 0');
    rgba.set(raw.subarray(y * stride + 1, (y + 1) * stride), y * width * 4);
  }
  return { width, height, rgba };
}

test('committed icons match lib/mark.js', () => {
  for (const size of [16, 32, 48, 128]) {
    const png = readPng(path.join(ICONS, `icon${size}.png`));
    assert.equal(png.width, size);
    assert.equal(png.height, size);
    const want = size === 128 ? Mark.storeIconPixels(ACCENT) : Mark.markPixels(size, ACCENT);
    assert.deepEqual(Array.from(png.rgba), Array.from(want), `icon${size}.png`);
  }
});

test('committed brand SVGs match lib/mark.js', () => {
  const { brandAssets } = require('../../scripts/generate-icons.js');
  const dir = path.join(__dirname, '..', '..', 'design', 'brand');
  const expected = brandAssets();
  assert.deepEqual(fs.readdirSync(dir).filter(f => f.endsWith('.svg')).sort(), Object.keys(expected).sort());
  for (const [name, svg] of Object.entries(expected)) assert.equal(fs.readFileSync(path.join(dir, name), 'utf8'), svg, name);
});

// The logo (brand files, store images, store icon) is the popup's header:
// if the popup's mark size, wordmark size or gap changes, Mark.LOGO follows.
test('Mark.LOGO is the popup header (mark 24px on a 24-cell grid, 8px gap, wordmark 24px)', () => {
  const root = path.join(__dirname, '..', '..');
  const js = fs.readFileSync(path.join(root, 'popup', 'popup.js'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'popup', 'popup.css'), 'utf8');
  assert.equal(+js.match(/const MARK_PX = (\d+)/)[1], Mark.LOGO.mark);
  assert.equal(+js.match(/const WORDMARK_PX = (\d+)/)[1], Mark.LOGO.word);
  assert.equal(Mark.gridSizeFor(Mark.LOGO.mark), Mark.LOGO.grid);
  assert.equal(+css.match(/\.brand \{[^}]*gap: (\d+)px/)[1], Mark.LOGO.gap);
  assert.match(Mark.logoSVG(24, '#C6F135', '#18181B'), /viewBox="0 0 86 24"/);
});

// The store images are rendered from design review pages that embed the logo
// as <symbol>s (#logo, #mark24) recoloured by CSS, plus round 5's proof-row
// reference (REF_LOGO_48). Their geometry must be lib/mark.js's current
// output, or the store images keep an old logo after lib/mark.js changes.
test('logos embedded in the store-image review pages match lib/mark.js', () => {
  const reviews = path.join(__dirname, '..', '..', 'design', 'reviews');
  // [{ transform, rects }] per <g>; a <svg> with no <g> is one group.
  const groups = svg => {
    const gs = [...svg.matchAll(/<g\b([^>]*)>(.*?)<\/g>/g)];
    if (!gs.length) return [{ transform: '', rects: svg.match(/<svg\b[^>]*>(.*?)<\/svg>/)[1] }];
    return gs.map(m => ({ transform: (m[1].match(/transform="([^"]*)"/) || [])[1] || '', rects: m[2] }));
  };
  const logo = groups(Mark.logoSVG(24, ACCENT, '#18181B'));
  const mark = groups(Mark.logoMarkSVG(24, ACCENT));
  for (const file of ['2026-12-08-round-5-store-images.html', '2026-12-08-round-6-promo-tile-type.html']) {
    const html = fs.readFileSync(path.join(reviews, file), 'utf8');
    const symbol = id => html.match(new RegExp(`<symbol id="${id}" viewBox="([^"]*)">(.*?)</symbol>`));
    const s = symbol('logo'), m = symbol('mark24');
    assert.ok(s && m, `${file}: #logo and #mark24 symbols`);
    assert.equal(s[1], Mark.logoSVG(24, ACCENT, '#18181B').match(/viewBox="([^"]*)"/)[1], `${file}: #logo viewBox`);
    assert.deepEqual(groups(s[2]), logo, `${file}: #logo`);
    assert.equal(m[1], `0 0 ${Mark.LOGO.grid} ${Mark.LOGO.grid}`, `${file}: #mark24 viewBox`);
    assert.deepEqual(groups(m[2]), mark, `${file}: #mark24`);
  }
  const round5 = fs.readFileSync(path.join(reviews, '2026-12-08-round-5-store-images.html'), 'utf8');
  const ref = round5.match(/const REF_LOGO_48 = `([^`]*)`/)[1];
  assert.equal(ref.replace('__MARK_HEX__', ACCENT).replace('__WORD_HEX__', '#18181B'), Mark.logoSVG(48, ACCENT, '#18181B'), 'round 5 REF_LOGO_48');
});
