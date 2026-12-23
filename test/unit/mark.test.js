'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const ByteMark = require('../../lib/mark.js');

const GOLDEN_16 = [".#..............","##..............","###......###....","###......###....","###......###....",
  "###.............","###.............","#####......###..","#####......###..","#####......###..","######..........",
  "#########.......","#########.......","##############..","###############.",".##############."];

test('16px mark matches the tuner', () => assert.deepEqual(ByteMark.markGrid(16), GOLDEN_16));
test('32px mark matches the tuner', () => {
  const sha = crypto.createHash('sha256').update(ByteMark.markGrid(32).join('\n')).digest('hex');
  assert.equal(sha.slice(0, 16), 'aa97d0f7e33116c2');
});
test('24px mark (the logo) is unchanged', () => {
  const sha = crypto.createHash('sha256').update(ByteMark.markGrid(24).join('\n')).digest('hex');
  assert.equal(sha.slice(0, 16), '16aae942de3a6a4c');
});
test('biteGrid: the cells the mark is missing, and its crumbs', () => {
  for (const N of [16, 24, 32]) {
    const bite = ByteMark.biteGrid(N), mark = ByteMark.markGrid(N);
    assert.equal(bite.length, N);
    let eaten = 0, crumbs = 0, corners = 0;
    bite.forEach((row, y) => [...row].forEach((c, x) => {
      if (c === 'x') { eaten++; assert.equal(mark[y][x], '.', `bitten ${x},${y}`); }
      else if (c === 'c') { crumbs++; assert.equal(mark[y][x], '#', `crumb ${x},${y}`); }
      else if (mark[y][x] === '.') corners++; // the tile's own rounded corners
    }));
    assert.ok(eaten > N * N / 3 && crumbs > 0, `N=${N}: a real bite`);
    assert.ok(corners < N, `N=${N}: only corner cells are missing without a bite`);
  }
});
test('bitten E keeps only its bottom-left', () => {
  // E glyph cells that survive the bite, from the tuner:
  // rows 0-3 empty; row4 "#....."; row5 "#....."; row6 "##...."; row7 "######"
  const eCells = ByteMark.wordmarkRects().rects.filter(r => r.x >= 21 && r.w === 1 && r.h === 1);
  assert.equal(eCells.length, 1 + 1 + 2 + 6);
});
test('store icon has 16px transparent padding', () => {
  const px = ByteMark.storeIconPixels('#C6F135');
  for (const [x, y] of [[0, 0], [15, 64], [64, 15], [112, 64], [64, 112]]) assert.equal(px[(y * 128 + x) * 4 + 3], 0);
});
test('markPixels(16) alpha equals the 16 grid', () => {
  const px = ByteMark.markPixels(16, '#C6F135');
  GOLDEN_16.forEach((row, y) => [...row].forEach((c, x) => assert.equal(px[(y * 16 + x) * 4 + 3], c === '#' ? 255 : 0)));
});
test('SVG output is crisp, scriptless, and validates the colour', () => {
  for (const svg of [ByteMark.markSVG(32, '#3D5AFE'), ByteMark.wordmarkSVG(24, '#3D5AFE')]) {
    assert.match(svg, /^<svg [^>]*shape-rendering="crispEdges"/);
    assert.match(svg, /viewBox="/);
    assert.match(svg, /fill="#3D5AFE"/);
    assert.doesNotMatch(svg, /script/i);
  }
  const bad = ByteMark.markSVG(16, '"><script>alert(1)</script>');
  assert.match(bad, /fill="#C6F135"/);
  assert.doesNotMatch(bad, /script/i);
  assert.match(ByteMark.wordmarkSVG(24, '#abc'), /fill="#aabbcc"/);
});

// Icon 2 (round 3): the outline tile for a tab where a feature stepped back.
const isLit = (rows, x, y) => y >= 0 && y < rows.length && x >= 0 && x < rows.length && rows[y][x] === '#';
test('outline mark at 16: a lit cell stays only where one of its four neighbours is clear', () => {
  const out = ByteMark.markOutlineGrid(16);
  assert.equal(out.length, 16);
  GOLDEN_16.forEach((row, y) => [...row].forEach((c, x) => {
    const edge = c === '#' && !(isLit(GOLDEN_16, x - 1, y) && isLit(GOLDEN_16, x + 1, y) && isLit(GOLDEN_16, x, y - 1) && isLit(GOLDEN_16, x, y + 1));
    assert.equal(out[y][x], edge ? '#' : '.', `cell ${x},${y}`);
  }));
  // The tile's middle is hollow.
  assert.equal(out[13][6], '.');
});
test('outline mark at 32: a 2-cell line inside the 32 mark, hollow inside', () => {
  const full = ByteMark.markGrid(32);
  const out = ByteMark.markOutlineGrid(32);
  let lit = 0;
  out.forEach((row, y) => [...row].forEach((c, x) => { if (c === '#') { lit++; assert.equal(full[y][x], '#', `cell ${x},${y} inside the mark`); } }));
  assert.ok(lit > 0);
  // The bottom edge is two cells thick; the third row up is clear (inside the tile).
  assert.deepEqual([out[31][12], out[30][12], out[29][12]], ['#', '#', '.']);
});
test('markOutlinePixels: the outline grid in one ink, transparent elsewhere', () => {
  const px = ByteMark.markOutlinePixels(16, ByteMark.OUTLINE_HEX);
  const rgb = [1, 3, 5].map(i => parseInt(ByteMark.OUTLINE_HEX.slice(i, i + 2), 16));
  ByteMark.markOutlineGrid(16).forEach((row, y) => [...row].forEach((c, x) => {
    const i = (y * 16 + x) * 4;
    assert.equal(px[i + 3], c === '#' ? 255 : 0);
    if (c === '#') assert.deepEqual([px[i], px[i + 1], px[i + 2]], rgb);
  }));
  assert.equal(ByteMark.markOutlinePixels(32, '#000000').length, 32 * 32 * 4);
  // Monochrome: a neutral grey, not an accent.
  const [r, g, b] = rgb;
  assert.ok(Math.max(r, g, b) - Math.min(r, g, b) <= 12, 'neutral');
});
