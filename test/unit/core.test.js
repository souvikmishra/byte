'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Core = require('../../lib/core.js');

test('readSettings defaults', () => {
  assert.deepEqual(Core.readSettings({}), { hideShorts: true, paused: false, channelBar: true, accent: 'lime', theme: 'system',
    gridColumns: 3, hideThumbs: false, hidePromos: true, miniplayer: true });
  assert.deepEqual(Core.readSettings(undefined), Core.readSettings({}));
});

test('readSettings: stored values win over defaults', () => {
  const s = Core.readSettings({
    [Core.STORAGE.HIDE_SHORTS]: false,
    [Core.STORAGE.PAUSED]: true,
    [Core.STORAGE.CHANNEL_BAR]: false,
    [Core.STORAGE.ACCENT]: 'violet',
    [Core.STORAGE.THEME]: 'dark',
    [Core.STORAGE.GRID]: 6,
    [Core.STORAGE.HIDE_THUMBS]: true,
    [Core.STORAGE.HIDE_PROMOS]: false,
    [Core.STORAGE.MINIPLAYER]: false,
  });
  assert.deepEqual(s, { hideShorts: false, paused: true, channelBar: false, accent: 'violet', theme: 'dark',
    gridColumns: 6, hideThumbs: true, hidePromos: false, miniplayer: false });
});

test('readSettings ignores corrupt values', () => {
  const s = Core.readSettings({ byte_accent: 'pink', byte_theme: 'neon', byte_grid_columns: 'x', byte_enabled: false });
  assert.equal(s.accent, 'lime'); assert.equal(s.theme, 'system'); assert.equal(s.gridColumns, 3); assert.equal(s.hideShorts, true);
});

test('readSettings: only an explicit false turns default-on settings off', () => {
  for (const v of [undefined, null, 0, '', 'false', true]) {
    const s = Core.readSettings({ [Core.STORAGE.HIDE_SHORTS]: v, [Core.STORAGE.HIDE_PROMOS]: v, [Core.STORAGE.CHANNEL_BAR]: v });
    assert.equal(s.hideShorts, true, `hideShorts with ${JSON.stringify(v)}`);
    assert.equal(s.hidePromos, true, `hidePromos with ${JSON.stringify(v)}`);
    assert.equal(s.channelBar, true, `channelBar with ${JSON.stringify(v)}`);
  }
});

test('readSettings: only an explicit true turns paused on', () => {
  for (const v of [undefined, null, 1, 'true', false]) {
    assert.equal(Core.readSettings({ [Core.STORAGE.PAUSED]: v }).paused, false, JSON.stringify(v));
  }
});

test('paletteFor falls back to lime', () => assert.equal(Core.paletteFor('nope').accent, '#C6F135'));

test('PALETTES holds the four accents', () => {
  assert.deepEqual(Core.PALETTES.map(p => [p.id, p.name, p.accent, p.onAccent]), [
    ['lime', 'Lime', '#C6F135', '#141414'],
    ['cobalt', 'Cobalt', '#3D5AFE', '#FFFFFF'],
    ['tangerine', 'Tangerine', '#FF7A1A', '#1A1208'],
    ['violet', 'Violet', '#8B5CF6', '#FFFFFF'],
  ]);
  assert.equal(Core.DEFAULT_ACCENT, 'lime');
  assert.equal(Core.paletteFor('cobalt').accent, '#3D5AFE');
});

test('effectiveState: paused turns everything off, including the mini player', () => {
  const e = Core.effectiveState(Core.readSettings({ byte_paused: true }));
  assert.deepEqual(e, { hideShorts: false, hidePromos: false, hideThumbs: false, channelBar: false, gridColumns: null, miniplayer: false });
});

test('effectiveState: comparing turns visuals off but keeps the mini player', () => {
  const e = Core.effectiveState(Core.readSettings({}), { comparing: true });
  assert.equal(e.hideShorts, false); assert.equal(e.gridColumns, null); assert.equal(e.miniplayer, true);
});

test('effectiveState: switches are independent', () => {
  const e = Core.effectiveState(Core.readSettings({ byte_hide_shorts: false }));
  assert.equal(e.hideShorts, false); assert.equal(e.hidePromos, true); assert.equal(e.channelBar, true);
  assert.equal(e.gridColumns, 3);
});

test('readSettings: only an explicit true turns hide-thumbnails on', () => {
  for (const v of [undefined, null, 1, 'true', false]) {
    assert.equal(Core.readSettings({ [Core.STORAGE.HIDE_THUMBS]: v }).hideThumbs, false, JSON.stringify(v));
  }
});

test('readSettings: grid columns must be an integer >= GRID_MIN', () => {
  for (const v of [null, 0, 2, 3.5, 'x', NaN]) assert.equal(Core.readSettings({ [Core.STORAGE.GRID]: v }).gridColumns, Core.GRID_MIN, String(v));
  assert.equal(Core.readSettings({ [Core.STORAGE.GRID]: 7 }).gridColumns, 7);
});

test('storage keys are unique and namespaced', () => {
  const keys = Object.values(Core.STORAGE);
  assert.equal(new Set(keys).size, keys.length);
  for (const k of keys) assert.match(k, /^byte_[a-z_]+$/);
});

for (const [name, list] of [['SHORTS_SELECTORS', Core.SHORTS_SELECTORS], ['PROMO_SELECTORS', Core.PROMO_SELECTORS]]) {
  test(`${name}: non-empty, trimmed, unique`, () => {
    assert.ok(list.length > 0);
    assert.equal(new Set(list).size, list.length, 'duplicate selector');
    for (const sel of list) {
      assert.equal(typeof sel, 'string');
      assert.equal(sel, sel.trim());
      assert.ok(sel.length > 0);
    }
  });

  test(`${name}: each entry is one selector (no top-level comma)`, () => {
    // countNewElements() runs each entry on its own, and a top-level comma
    // would hide two things under one counter entry. Commas inside :has(...)
    // are fine.
    for (const sel of list) {
      let depth = 0;
      for (const ch of sel) {
        if (ch === '(' || ch === '[') depth++;
        else if (ch === ')' || ch === ']') depth--;
        else if (ch === ',' && depth === 0) assert.fail(`top-level comma in ${sel}`);
        assert.ok(depth >= 0, `unbalanced brackets in ${sel}`);
      }
      assert.equal(depth, 0, `unbalanced brackets in ${sel}`);
    }
  });
}

test('generic shelf containers are only hidden when they hold Shorts', () => {
  // These tags also wrap regular videos; a bare entry would hide them too.
  const generic = ['grid-shelf-view-model', 'ytd-rich-shelf-renderer', 'ytd-rich-section-renderer'];
  for (const sel of Core.SHORTS_SELECTORS) {
    const tag = sel.match(/^[a-z-]+/)?.[0];
    if (generic.includes(tag)) assert.match(sel, /^[a-z-]+:has\(/, sel);
  }
  assert.ok(Core.SHORTS_SELECTORS.some(s => s.startsWith('grid-shelf-view-model:has(')));
});

test('promo selectors stay out of the Shorts list (they are not counted as blocked)', () => {
  for (const sel of Core.PROMO_SELECTORS) assert.ok(!Core.SHORTS_SELECTORS.includes(sel), sel);
});

test('the Shorts selector list is frozen', () => {
  assert.ok(Object.isFrozen(Core.SHORTS_SELECTORS));
  assert.ok(Object.isFrozen(Core.PROMO_SELECTORS));
  assert.ok(Object.isFrozen(Core.STORAGE));
});

test('buildShortsCSS hides every Shorts selector', () => {
  const css = Core.buildShortsCSS();
  assert.ok(css.endsWith(' { display: none !important; }'));
  for (const sel of Core.SHORTS_SELECTORS) assert.ok(css.includes(sel), sel);
});

test('buildGridCSS sets the per-row variables to n', () => {
  for (const n of [3, 4, 7]) {
    const css = Core.buildGridCSS(n);
    assert.ok(css.includes(`--ytd-rich-grid-items-per-row: ${n} !important;`));
    assert.ok(css.includes(`--ytd-rich-grid-slim-items-per-row: ${n} !important;`));
    assert.ok(css.includes(`grid-template-columns: repeat(${n}, minmax(0, 1fr)) !important;`));
    assert.ok(css.includes(`.${Core.GHOST_HIDDEN}`));
  }
});

test('buildGridCSS skeleton rule targets an incomplete last row', () => {
  // With n columns, children after the first row that sit in the last
  // (n - 1) positions are an incomplete row.
  const css = Core.buildGridCSS(4);
  assert.ok(css.includes(':nth-child(4n + 5):nth-last-child(-n + 3)'));
});

test('buildGridCSS has balanced braces', () => {
  const css = Core.buildGridCSS(5);
  assert.equal((css.match(/{/g) || []).length, (css.match(/}/g) || []).length);
});

test('escapeAttr escapes HTML-significant characters', () => {
  assert.equal(Core.escapeAttr(`<a href="x">&'`), `&lt;a href=&quot;x&quot;&gt;&amp;'`);
  assert.equal(Core.escapeAttr('&amp;'), '&amp;amp;', 'escapes & first, no double-decoding');
  assert.equal(Core.escapeAttr(42), '42');
});

test('loopStat: fewest repeat channels that fill half', () => {
  assert.deepEqual(Core.loopStat([10, 9, 6, 5, 5, 5, 4, 2, 2]),
    { varied: false, loopCount: 3, share: 25 / 48, total: 48, channels: 9, topCount: 3, topShare: 25 / 48 });
});
test('loopStat: one channel can be the whole loop, any input order', () => {
  assert.equal(Core.loopStat([30, 2, 1]).loopCount, 1);
  assert.equal(Core.loopStat([2, 30, 1]).loopCount, 1);
});
test('loopStat: a feed of single videos is varied, top count 0', () => {
  assert.deepEqual(Core.loopStat([1, 1, 1, 1, 1]),
    { varied: true, loopCount: 0, share: 0, total: 5, channels: 5, topCount: 0, topShare: 0 });
});
test('loopStat: exactly 50% is a loop', () => {
  const s = Core.loopStat([2, 1, 1]);
  assert.equal(s.varied, false);
  assert.equal(s.loopCount, 1);
  assert.equal(s.share, 0.5);
});
test('loopStat: one channel with everything is 100%', () => {
  const s = Core.loopStat([3]);
  assert.equal(s.loopCount, 1);
  assert.equal(s.share, 1);
  assert.equal(s.channels, 1);
});
test('loopStat: crossing the channel cap is varied', () => {
  const s = Core.loopStat([...Array(20).fill(2), ...Array(24).fill(1)]);
  assert.equal(s.varied, true);
  assert.equal(s.total, 64);
  assert.equal(s.topCount, 10);
  assert.equal(s.topShare, 20 / 64);
  assert.equal(s.loopCount, 0);
});
test('loopStat: the owner\u2019s feed (146 channels, 208 videos) is varied', () => {
  const counts = [6, 5, 4, 4, 3, 3, 3, 3, ...Array(39).fill(2), ...Array(99).fill(1)];
  const s = Core.loopStat(counts);
  assert.equal(s.channels, 146);
  assert.equal(s.total, 208);
  assert.equal(s.varied, true);
  assert.equal(s.topCount, 10);
  assert.equal(s.topShare, 35 / 208);
  assert.equal(Core.feedCopy(s)[1], '146 channels across 208 videos; your top 10 fill 16%');
});
test('loopStat: empty, zero and non-integer counts give null', () => {
  assert.equal(Core.loopStat([]), null);
  assert.equal(Core.loopStat([0, 0]), null);
  assert.equal(Core.loopStat([1.5, 0.5]), null);
});
test('loop constants', () => {
  assert.equal(Core.LOOP_MIN_VIDEOS, 2);
  assert.equal(Core.LOOP_MAX_CHANNELS, 10);
});

test('feedCopy: loop, both sources, singular and plural', () => {
  const one = Core.loopStat([30, 2, 1]);
  assert.deepEqual(Core.feedCopy(one), ['1 channel', 'fills 91% of the 33 videos on your home page']);
  assert.deepEqual(Core.feedCopy(one, 'subscriptions'), ['1 channel', 'fills 91% of the 33 videos on your subscriptions feed']);
  const three = Core.loopStat([10, 9, 6, 5, 5, 5, 4, 2, 2]);
  assert.deepEqual(Core.feedCopy(three), ['3 channels', 'fill 52% of the 48 videos on your home page']);
});
test('feedCopy: varied with top channels, one top channel, none', () => {
  const many = Core.loopStat([2, 2, 2, ...Array(10).fill(1)]);
  assert.deepEqual(Core.feedCopy(many), ['Varied feed', '13 channels across 16 videos; your top 3 fill 37%']);
  const top1 = Core.loopStat([2, 1, 1, 1, 1, 1]);
  assert.deepEqual(Core.feedCopy(top1, 'subscriptions'),
    ['Varied feed', '6 channels across 7 videos; your top channel fills 28%']);
  const none = Core.loopStat([1, 1, 1]);
  assert.deepEqual(Core.feedCopy(none), ['Varied feed', '3 channels, one video each']);
});
test('feedCopy: varied copy floors, loop copy rounds', () => {
  const varied = { varied: true, loopCount: 0, share: 0, total: 1000, channels: 50, topCount: 5, topShare: 0.496 };
  assert.equal(Core.feedCopy(varied)[1], '50 channels across 1000 videos; your top 5 fill 49%');
  const loop = { varied: false, loopCount: 2, share: 0.504, total: 1000, channels: 50, topCount: 2, topShare: 0.504 };
  assert.equal(Core.feedCopy(loop)[1], 'fill 50% of the 1000 videos on your home page');
});
test('feedCopy: varied floor survives float error (29/100 is 29%)', () => {
  const stat = { varied: true, loopCount: 0, share: 0, total: 100, channels: 40, topCount: 3, topShare: 29 / 100 };
  assert.ok(Math.floor(stat.topShare * 100) === 28); // the trap
  assert.equal(Core.feedCopy(stat)[1], '40 channels across 100 videos; your top 3 fill 29%');
});

test('FEATURES lists the six features in popup order', () => {
  assert.deepEqual(Core.FEATURES.map(f => f.id),
    ['shorts', 'grid', 'promos', 'thumbs', 'miniplayer', 'channelBar']);
  assert.ok(Core.FEATURES.every(f => f.label && f.caption));
});

test('buildHighlightCSS outlines the feature and never hides anything', () => {
  const css = Core.buildHighlightCSS('thumbs', '#C6F135');
  assert.ok(css.includes('a.ytLockupViewModelContentImage'));
  assert.ok(css.includes('2px dashed #C6F135'));
  assert.ok(!css.includes('display'));
  assert.equal(Core.buildHighlightCSS('miniplayer', '#C6F135'), '');
  assert.equal(Core.buildHighlightCSS('nope', '#C6F135'), '');
});

test('compareSummary: the defaults', () => {
  assert.deepEqual(Core.compareSummary(Core.readSettings({})),
    ['hides Shorts and promos', '3 videos per row', 'adds the channel bar']);
});
test('compareSummary: paused changes nothing', () => {
  assert.deepEqual(Core.compareSummary(Core.readSettings({ byte_paused: true })), []);
});
test('compareSummary: all three hidden', () => {
  const parts = Core.compareSummary(Core.readSettings({ byte_hide_thumbs: true }));
  assert.equal(parts[0], 'hides Shorts, promos and thumbnails');
});
