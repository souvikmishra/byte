'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Core = require('../../lib/core.js');

test('readSettings defaults', () => {
  assert.deepEqual(Core.readSettings({}), { hideShorts: true, paused: false, channelBar: true, accent: 'lime', theme: 'system',
    gridColumns: 3, listView: false, calmTitles: false, hidePromos: true, miniplayer: true });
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
    [Core.STORAGE.LIST_VIEW]: true,
    [Core.STORAGE.CALM_TITLES]: true,
    [Core.STORAGE.HIDE_PROMOS]: false,
    [Core.STORAGE.MINIPLAYER]: false,
  });
  assert.deepEqual(s, { hideShorts: false, paused: true, channelBar: false, accent: 'violet', theme: 'dark',
    gridColumns: 6, listView: true, calmTitles: true, hidePromos: false, miniplayer: false });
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

// onAccent draws only the switch knob and the pause icon: WCAG's 3:1 for graphics.
test('PALETTES: onAccent is visible on every accent', () => {
  const lum = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  for (const p of Core.PALETTES) {
    const [a, b] = [lum(p.accent), lum(p.onAccent)].sort((x, y) => y - x);
    assert.ok((a + 0.05) / (b + 0.05) >= 3, p.id);
  }
});

test('PALETTES holds the twelve accents', () => {
  assert.deepEqual(Core.PALETTES.map(p => [p.id, p.name, p.accent, p.onAccent]), [
    ['lime', 'Lime', '#C6F135', '#141414'],
    ['cobalt', 'Cobalt', '#3D5AFE', '#FFFFFF'],
    ['tangerine', 'Tangerine', '#FF7A1A', '#1A1208'],
    ['violet', 'Violet', '#8B5CF6', '#FFFFFF'],
    ['sky', 'Sky', '#38BDF8', '#0B1720'],
    ['mint', 'Mint', '#2DD4A7', '#0C1A15'],
    ['forest', 'Forest', '#12834F', '#FFFFFF'],
    ['sunflower', 'Sunflower', '#FFC93C', '#1A1405'],
    ['bubblegum', 'Bubblegum', '#FF6FB5', '#1F0A14'],
    ['magenta', 'Magenta', '#C026D3', '#FFFFFF'],
    ['lilac', 'Lilac', '#C4B5FD', '#17122B'],
    ['cocoa', 'Cocoa', '#A0643C', '#FFFFFF'],
  ]);
  assert.equal(Core.DEFAULT_ACCENT, 'lime');
  assert.equal(Core.paletteFor('cobalt').accent, '#3D5AFE');
});

test('effectiveState: paused turns everything off, including the mini player', () => {
  const e = Core.effectiveState(Core.readSettings({ byte_paused: true }));
  assert.deepEqual(e, { hideShorts: false, hidePromos: false, listView: false, hideThumbs: false, calmTitles: false, channelBar: false, gridColumns: null, miniplayer: false });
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

test('readSettings: only an explicit true turns List view and Calm titles on', () => {
  for (const v of [undefined, null, 1, 'true', false]) {
    assert.equal(Core.readSettings({ byte_list_view: v }).listView, false, JSON.stringify(v));
    assert.equal(Core.readSettings({ byte_calm_titles: v }).calmTitles, false, JSON.stringify(v));
  }
});

test('readSettings: Hide thumbnails turned on before the update becomes List view, until the user chooses', () => {
  assert.equal(Core.readSettings({ byte_hide_thumbs: true }).listView, true);
  assert.equal(Core.readSettings({ byte_hide_thumbs: false }).listView, false);
  assert.equal(Core.readSettings({ byte_hide_thumbs: true, byte_list_view: false }).listView, false);
  assert.equal(Core.readSettings({ byte_hide_thumbs: false, byte_list_view: true }).listView, true);
});

test('effectiveState: List view hides the pictures and has no videos per row; the saved number is kept', () => {
  const s = Core.readSettings({ byte_list_view: true, byte_grid_columns: 6 });
  const e = Core.effectiveState(s);
  assert.deepEqual([e.listView, e.hideThumbs, e.gridColumns], [true, true, null]);
  assert.equal(s.gridColumns, 6);
  assert.equal(Core.effectiveState({ ...s, listView: false }).gridColumns, 6);
});

test('readSettings: grid columns must be an integer >= GRID_MIN', () => {
  for (const v of [null, 0, 2, 3.5, 'x', NaN]) assert.equal(Core.readSettings({ [Core.STORAGE.GRID]: v }).gridColumns, Core.GRID_MIN, String(v));
  assert.equal(Core.readSettings({ [Core.STORAGE.GRID]: 7 }).gridColumns, 7);
});

test('readSettings: grid columns stop at GRID_MAX (15, the owner\'s limit)', () => {
  assert.equal(Core.GRID_MAX, 15);
  assert.equal(Core.readSettings({ [Core.STORAGE.GRID]: 15 }).gridColumns, 15);
  for (const v of [16, 40, 1e9]) assert.equal(Core.readSettings({ [Core.STORAGE.GRID]: v }).gridColumns, Core.GRID_MAX, String(v));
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

test('generic shelf containers are only hidden when they hold Shorts or promos', () => {
  // These tags also wrap regular videos; a bare entry would hide them too.
  const generic = ['grid-shelf-view-model', 'ytd-rich-shelf-renderer', 'ytd-rich-section-renderer'];
  for (const list of [Core.SHORTS_SELECTORS, Core.PROMO_SELECTORS]) {
    for (const sel of list) {
      const tag = sel.match(/^[a-z-]+/)?.[0];
      if (generic.includes(tag)) assert.match(sel, /^[a-z-]+:has\(/, sel);
    }
  }
  assert.ok(Core.SHORTS_SELECTORS.some(s => s.startsWith('grid-shelf-view-model:has(')));
});

test('promo selectors stay out of the Shorts list (they are not counted as blocked)', () => {
  for (const sel of Core.PROMO_SELECTORS) assert.ok(!Core.SHORTS_SELECTORS.includes(sel), sel);
});

test('promo selectors cover Playables shelves', () => {
  for (const token of ['ytd-mini-game-card-view-model', 'mini-game-card-view-model', 'a[href^="/playables"]']) {
    assert.ok(Core.PROMO_SELECTORS.some(s => s.includes(token)), `PROMO_SELECTORS missing ${token}`);
    assert.ok(Core.HIGHLIGHT_SELECTORS.promos.some(s => s.includes(token)), `HIGHLIGHT_SELECTORS.promos missing ${token}`);
  }
});

test('statement banners are only hidden by title, never all of them', () => {
  // YouTube uses the same element for banners that aren't promos.
  const banners = Core.PROMO_SELECTORS.filter(s => s.includes('ytd-statement-banner-renderer'));
  assert.equal(banners.length, Core.PROMO_BANNER_TITLES.length);
  for (const t of Core.PROMO_BANNER_TITLES) {
    assert.doesNotMatch(t, /["\\\n]/, 'safe inside [aria-label="…"]');
    assert.ok(banners.some(s => s.includes(`[aria-label="${t}"]`)), t);
  }
  assert.equal(Core.isPromoBannerTitle('\n 2 months of ad-free\n  holiday videos  '), true);
  assert.equal(Core.isPromoBannerTitle('Get 2 months of ad-free holiday videos'), false);
  assert.equal(Core.isPromoBannerTitle('Your year in music is here'), false);
  assert.equal(Core.isPromoBannerTitle(null), false);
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
  }
});

// KIV-11: the load-more skeletons finish the last row, then one full row.
test('ghostPlan: spacers for the cards on the last row, skeletons to finish it, then one full row', () => {
  assert.deepEqual(Core.ghostPlan({ partial: 2, columns: 5 }), { spacers: 2, ghosts: 8 });
  assert.deepEqual(Core.ghostPlan({ partial: 1, columns: 6 }), { spacers: 1, ghosts: 11 });
  assert.deepEqual(Core.ghostPlan({ partial: 4, columns: 5 }), { spacers: 4, ghosts: 6 });
});

test('ghostPlan: a full last row (or none) gets one full row of skeletons and no spacers', () => {
  for (const partial of [0, 5, 7, -1, 1.5, undefined, NaN]) {
    assert.deepEqual(Core.ghostPlan({ partial, columns: 5 }), { spacers: 0, ghosts: 5 }, String(partial));
  }
});

test('ghostPlan: no plan without a column count', () => {
  for (const columns of [null, undefined, 0, -3, 2.5, NaN, '5']) {
    assert.equal(Core.ghostPlan({ partial: 2, columns }), null, String(columns));
  }
});

test('buildGhostCSS: hides YouTube’s own skeletons only where BYTE’s block is, and pulls by whole pixels', () => {
  const css = Core.buildGhostCSS([322, 321.6, 0, -4, NaN, Infinity]);
  const S = Core.GHOST_SELECTORS;
  assert.ok(css.includes(`#ghost-cards:has(> .${Core.GHOST_BLOCK}) > ${S.host} { display: none; }`));
  assert.ok(css.includes(`.${Core.GHOST_SPACER} { visibility: hidden; }`));
  // 321.6 rounds to 322: one rule. Zero, negative and non-finite pulls make none.
  assert.equal(css.split('margin-top:').length - 1, 1);
  assert.ok(css.includes(`${S.continuation}[${Core.GHOST_ATTR}="322"]:has(.${Core.GHOST_BLOCK}) { margin-top: -322px; pointer-events: none; }`));
  // YouTube's Retry button stays clickable.
  assert.ok(css.includes(`[${Core.GHOST_ATTR}="322"]:has(.${Core.GHOST_BLOCK}) #button { pointer-events: auto; }`));
  assert.ok(!/NaN|Infinity|-4px|"0"/.test(css));
});

test('buildGhostCSS: no pulls, no pull rules', () => {
  assert.ok(!Core.buildGhostCSS([]).includes('margin-top'));
});

test('buildGridCSS skeleton rule targets an incomplete last row', () => {
  // With n columns, children after the first row that sit in the last
  // (n - 1) positions are an incomplete row.
  const css = Core.buildGridCSS(4);
  assert.ok(css.includes(':nth-child(4n + 5):nth-last-child(-n + 3)'));
});

// KIV-81: YouTube renamed its card markers from attributes to classes.
test('buildGridCSS evens the margins of cards marked by class or by attribute', () => {
  const css = Core.buildGridCSS(5);
  for (const mark of ['.ytdRichItemRendererNoGutterMargins', '[no-gutter-margins]', '.ytdRichItemRendererNoFirstColumnMargin', '[is-in-first-column]']) {
    assert.ok(css.includes(mark), mark);
  }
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
test('the strip has room for every loop channel', () => {
  assert.equal(Core.STRIP_SEGMENTS, 24);
  assert.ok(Core.LOOP_MAX_CHANNELS <= Core.STRIP_SEGMENTS);
});

// ── Channel bar markup ──────────────────────────────────

// [{name, href, avatarSrc, count}] largest first, as content.js collects them.
function feedChannels(counts, names = []) {
  return counts.map((count, i) => ({ name: names[i] || `Channel ${i}`, href: `/@ch${i}`, avatarSrc: `https://yt3.example/${i}.jpg`, count }));
}
function insight(counts, names) {
  return Core.buildInsightHTML(feedChannels(counts, names), Core.loopStat(counts));
}
// Splits the markup into the collapsed row and the expandable panel.
function parts(html) {
  const at = html.indexOf('<div class="byte-ib-rest"');
  return at < 0 ? { row: html, rest: '' } : { row: html.slice(0, at), rest: html.slice(at) };
}
const count = (s, re) => (s.match(re) || []).length;
const text = s => s.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
// The callout's visible words.
function callout(html) {
  const from = html.indexOf('<span class="byte-ib-callout">');
  return text(html.slice(from, html.indexOf('<span class="byte-chv"', from)));
}
const segments = html => [...html.matchAll(/<span class="byte-seg ([\w-]+)" data-byte-grow="(\d+)" data-byte-tip="([^"]*)"><\/span>/g)]
  .map(m => ({ cls: m[1], grow: Number(m[2]), tip: m[3] }));
const OWNER_FEED = [6, 5, 4, 4, 3, 3, 3, 3, ...Array(39).fill(2), ...Array(99).fill(1)];

test('buildInsightHTML: nothing for an empty feed', () => {
  assert.equal(Core.buildInsightHTML([], null), '');
});
test('buildInsightHTML: the collapsed row is one button with counts, strip, callout and chevron, and no avatars', () => {
  const { row } = parts(insight(OWNER_FEED));
  assert.match(row, /^<button type="button" class="byte-ib-toggle" aria-expanded="false" aria-controls="byte-insight-rest" aria-label="[^"]+">/);
  assert.match(row, /<span class="byte-ib-summary"><strong>146<\/strong> channels · 208 videos<\/span>/);
  assert.match(row, /<span class="byte-ib-strip" aria-hidden="true">/);
  assert.match(row, /<span class="byte-chv"><svg class="byte-cv" viewBox="0 0 14 14" aria-hidden="true">/);
  assert.match(row, /<\/button>$/);
  assert.doesNotMatch(row, /byte-av|<img|<a /, 'no avatars or links in the collapsed row');
});
test('buildInsightHTML: varied callout names the leader; its count is in the tooltip and the label', () => {
  const html = insight(OWNER_FEED);
  assert.equal(callout(html), 'Most from Channel 0');
  assert.match(html, /<strong class="byte-nm" data-byte-tip="Channel 0 · 6 videos">Channel 0<\/strong>/);
  assert.doesNotMatch(html, /is-loop|byte-c-loop/, 'a varied feed has no accent');
  assert.match(html, /aria-label="146 channels, 208 videos. Most from Channel 0, 6 videos."/);
});
test('buildInsightHTML: loop callout names the loop, with "N more" and the share in words', () => {
  const html = insight([10, 9, 6, 5, 5, 5, 4, 2, 2]);
  assert.equal(callout(html), 'Channel 0, Channel 1 and 1 more fill half your feed');
  assert.match(html, /<strong class="byte-nm is-loop" data-byte-tip="Channel 0 · 10 videos">Channel 0<\/strong>/);
  assert.match(html, /<strong class="byte-nm is-loop" data-byte-tip="Channel 1 · 9 videos">Channel 1<\/strong>/);
  assert.match(html, /<span class="byte-more" data-byte-tip="Channel 2 · 6 videos">1 more<\/span>/);
  assert.match(html, /<span class="byte-share" data-byte-tip="25 of 48 videos · 52%">half<\/span>/);
  // Screen readers get every loop name and count from the row's label.
  assert.match(html, /aria-label="9 channels, 48 videos. Channel 0 \(10 videos\), Channel 1 \(9 videos\) and Channel 2 \(6 videos\) fill half your feed."/);
});
test('buildInsightHTML: loop callout wordings for one and two channels', () => {
  assert.equal(callout(insight([30, 2, 1])), 'Channel 0 fills three quarters of your feed');
  assert.equal(callout(insight([5, 5, 1])), 'Channel 0 and Channel 1 fill three quarters of your feed');
  assert.equal(callout(insight([4, 4, 2, 1, 1])), 'Channel 0 and Channel 1 fill two thirds of your feed');
});
test('buildInsightHTML: long loop names compact to "+N"', () => {
  const counts = [18, 12, 6, 5, 4, 3, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1];
  assert.equal(Core.loopStat(counts).loopCount, 3);
  const html = insight(counts, ['Quiet Engineering', 'Atlas Orion', 'Tidewater Tales']);
  assert.equal(callout(html), 'Quiet Engineering +2 fill half your feed');
  assert.match(html, /<span class="byte-more" data-byte-tip="Atlas Orion · 12 videos, Tidewater Tales · 6 videos">\+2<\/span>/);
  assert.equal(callout(insight([5, 5, 1], ['Quiet Engineering', 'Northbound Kitchen'])), 'Quiet Engineering +1 fill three quarters of your feed');
  // Short names that fit the budget stay whole.
  assert.equal(callout(insight(counts, ['Lumen Lab', 'Atlas Orion'])), 'Lumen Lab, Atlas Orion and 1 more fill half your feed');
});
test('buildInsightHTML: a very long name is cut in the callout, whole in its tooltip', () => {
  const long = 'The Extraordinarily Long Channel Name That Goes On';
  const html = insight([30, 2, 1], [long]);
  assert.equal(callout(html), `${Array.from(long).slice(0, Core.CALLOUT_NAME_MAX - 1).join('').trimEnd()}… fills three quarters of your feed`);
  assert.match(html, new RegExp(`data-byte-tip="${long} · 30 videos"`));
});
test('buildInsightHTML: a feed with no repeats says so and has one quiet segment', () => {
  const html = insight([1, 1, 1]);
  assert.equal(callout(html), 'One video per channel');
  assert.deepEqual(segments(html), [{ cls: 'byte-c-else', grow: 3, tip: '3 channels · one video each' }]);
  assert.doesNotMatch(html, /byte-ib-rank/);
  assert.match(html, /<strong>\+3<\/strong> channels with one video each/);
});
test('buildInsightHTML: the strip has a segment per repeat channel, loop ones in the accent', () => {
  const html = insight([10, 9, 6, 5, 5, 5, 4, 2, 2, 1, 1]);
  const segs = segments(html);
  assert.deepEqual(segs.map(s => s.cls), ['byte-c-loop', 'byte-c-loop', 'byte-c-loop', 'byte-c-g1', 'byte-c-g2', 'byte-c-g1', 'byte-c-g2', 'byte-c-g1', 'byte-c-g2', 'byte-c-else']);
  assert.deepEqual(segs.map(s => s.grow), [10, 9, 6, 5, 5, 5, 4, 2, 2, 2]);
  assert.equal(segs[0].tip, 'Channel 0 · 10 videos');
  assert.equal(segs.at(-1).tip, '2 channels · one video each');
});
test('buildInsightHTML: past STRIP_SEGMENTS, the other channels share the quiet segment', () => {
  const segs = segments(insight(OWNER_FEED));
  assert.equal(segs.length, Core.STRIP_SEGMENTS + 1);
  assert.deepEqual(segs.at(-1), { cls: 'byte-c-else', grow: 145, tip: '122 more channels · 145 videos' });
  assert.equal(segs.reduce((a, s) => a + s.grow, 0), 208);
});
test('buildInsightHTML: the panel ranks every repeat channel: avatar, name, count; loop rows ringed', () => {
  const { rest } = parts(insight([10, 9, 6, 5, 5, 5, 4, 2, 2, 1, 1]));
  assert.match(rest, /^<div class="byte-ib-rest" id="byte-insight-rest"><div class="byte-ib-rank">/);
  assert.equal(count(rest, /<a class="byte-rk[ "]/g), 9);
  assert.equal(count(rest, /<a class="byte-rk is-loop"/g), 3);
  assert.match(rest, /<a class="byte-rk is-loop" href="\/@ch0" aria-label="Channel 0, 10 videos"><span class="byte-av is-loop"><img class="byte-av-img" loading="lazy" decoding="async" src="https:\/\/yt3.example\/0.jpg" alt=""><\/span><span class="byte-rk-name" data-byte-tip="Channel 0" data-byte-tip-clip>Channel 0<\/span><span class="byte-rk-c">10<\/span><\/a>/);
  assert.match(rest, /<a class="byte-rk" href="\/@ch8" aria-label="Channel 8, 2 videos"><span class="byte-av">/);
  // One-video channels are not ranked.
  assert.doesNotMatch(rest, /href="\/@ch9" aria-label/);
});
test('buildInsightHTML: the owner’s feed ranks all 47 repeat channels', () => {
  const { rest } = parts(insight(OWNER_FEED));
  assert.equal(count(rest, /<a class="byte-rk[ "]/g), 47);
});
test('buildInsightHTML: a missing picture is a two-letter monogram on a tint from the name', () => {
  const channels = [
    { name: 'Northbound Kitchen', href: '/@nk', avatarSrc: '', count: 2 },
    { name: 'Beta', href: '/@beta', avatarSrc: 'https://yt3.example/b.jpg', count: 2 },
  ];
  const html = Core.buildInsightHTML(channels, Core.loopStat([2, 2]));
  const hue = Core.monogram('Northbound Kitchen').hue;
  assert.match(html, new RegExp(`<span class="byte-av is-loop"><span class="byte-av-img byte-av-mono byte-h${hue}" aria-hidden="true">NK</span></span>`));
  assert.match(html, /<img class="byte-av-img" loading="lazy" decoding="async" src="https:\/\/yt3.example\/b.jpg" alt="">/);
});
test('monogram: two letters from the name, a stable hue bucket', () => {
  const letters = n => Core.monogram(n).letters;
  assert.equal(letters('Northbound Kitchen'), 'NK');
  assert.equal(letters('The Long Take'), 'LT');
  assert.equal(letters('Copper & Clay'), 'CC');
  assert.equal(letters('alpha'), 'AL');
  assert.equal(letters('\u{1F3A7} Beats'), 'BE');
  assert.equal(letters('Ölmühle Klang'), 'ÖK');
  assert.equal(letters('日本 チャンネル'), '日チ');
  assert.equal(letters(''), '?');
  assert.equal(letters('\u{1F3A7}'), '?');
  for (const n of ['a', 'Northbound Kitchen', 'x'.repeat(50)]) {
    const { hue } = Core.monogram(n);
    assert.ok(Number.isInteger(hue) && hue >= 0 && hue < Core.MONO_HUES);
    assert.equal(Core.monogram(n).hue, hue);
  }
});
test('buildInsightHTML: one-video channels: a toggle that unfolds a names-only list', () => {
  const { rest } = parts(insight(OWNER_FEED));
  assert.match(rest, /<div class="byte-ib-ones"><button type="button" class="byte-ib-ones-btn" aria-expanded="false" aria-controls="byte-insight-ones"><span class="byte-ib-ones-t"><strong>\+99<\/strong> channels with one video each<\/span><span class="byte-chv"><svg/);
  assert.match(rest, /<div class="byte-ib-ones-cols" id="byte-insight-ones"><ul><li><a href="\/@ch47">Channel 47<\/a><\/li>/);
  assert.equal(count(rest, /<li><a href="\/@ch\d+">Channel \d+<\/a><\/li>/g), 99);
  assert.match(insight([2, 1]), /<strong>\+1<\/strong> channel with one video</);
  assert.doesNotMatch(insight([3, 2]), /byte-ib-ones/, 'no toggle without one-video channels');
});
test('buildInsightHTML: singular copy', () => {
  const html = insight([1]);
  assert.match(html, /<strong>1<\/strong> channel · 1 video</);
  assert.match(insight([2]), /aria-label="Channel 0, 2 videos"/);
});
test('buildInsightHTML: escapes every value and never uses inline style', () => {
  const evil = '"><img src=x onerror=alert(1)><b title="x';
  const channels = [
    { name: evil, href: `/@a"onmouseover="x`, avatarSrc: `x" onerror="y`, count: 2 },
    { name: `<i>&`, href: '/@b', avatarSrc: '', count: 1 },
  ];
  const html = Core.buildInsightHTML(channels, Core.loopStat([2, 1]));
  assert.doesNotMatch(html, /<img src=x/);
  assert.doesNotMatch(html, /"onmouseover="/);
  assert.doesNotMatch(html, /" onerror="/);
  assert.doesNotMatch(html, /<i>&/);
  assert.match(html, /&lt;i&gt;&amp;/);
  assert.doesNotMatch(html, /style=/i);
  assert.doesNotMatch(insight(OWNER_FEED), /style=/i);
  assert.doesNotMatch(insight([10, 9, 6, 5, 5, 5, 4, 2, 2]), /style=/i);
});
test('insightModel: returns structured data matching loop, varied, and empty feeds', () => {
  assert.equal(Core.insightModel([], null), null);
  const channels = [
    { name: 'Kurzgesagt', href: '/@kurzgesagt', avatarSrc: 'https://yt3.example/k.jpg', count: 5 },
    { name: 'Veritasium', href: '/@veritasium', avatarSrc: 'javascript:alert(1)', count: 3 },
    { name: 'Solo', href: '/@solo', avatarSrc: '', count: 1 },
  ];
  const m = Core.insightModel(channels, Core.loopStat([5, 3, 1]));
  assert.equal(m.channels, 3);
  assert.equal(m.videosText, '9 videos');
  assert.equal(m.callout.kind, 'loop');
  assert.equal(m.callout.verb, 'fills');
  assert.equal(m.callout.shareWords, 'half');
  assert.equal(m.strip.length, 3);
  assert.equal(m.strip[0].cls, 'byte-c-loop');
  assert.equal(m.strip[2].cls, 'byte-c-else');
  assert.equal(m.repeats[0].avatarSrc, 'https://yt3.example/k.jpg');
  assert.equal(m.repeats[0].monogram, null);
  assert.equal(m.repeats[1].avatarSrc, '');
  assert.equal(m.repeats[1].monogram.letters, 'VE');
  assert.deepEqual(m.ones, [{ name: 'Solo', href: '/@solo' }]);

  const varied = Core.insightModel(feedChannels([1, 1, 1]), Core.loopStat([1, 1, 1]));
  assert.equal(varied.callout.kind, 'none');
  assert.equal(varied.callout.text, 'One video per channel');
});

test('avatar memory: remembers http(s) pictures once and fills channels without one', () => {
  const memory = new Map();
  Core.rememberAvatars(memory, [
    { href: '/@a', avatarSrc: 'https://yt3.example/a.jpg' },
    { href: '/@b', avatarSrc: '' },
    { href: '/@c', avatarSrc: 'data:image/gif;base64,R0lGOD' },
  ]);
  assert.deepEqual([...memory], [['/@a', 'https://yt3.example/a.jpg']]);
  // Never overwritten or shrunk.
  Core.rememberAvatars(memory, [{ href: '/@a', avatarSrc: 'https://yt3.example/a2.jpg' }, { href: '/@a', avatarSrc: '' }]);
  assert.equal(memory.get('/@a'), 'https://yt3.example/a.jpg');

  const now = [
    { name: 'A', href: '/@a', avatarSrc: '', count: 3 },
    { name: 'B', href: '/@b', avatarSrc: 'https://yt3.example/b.jpg', count: 2 },
    { name: 'C', href: '/@c', avatarSrc: '', count: 1 },
  ];
  const merged = Core.mergeAvatars(now, memory);
  assert.deepEqual(merged.map(c => c.avatarSrc), ['https://yt3.example/a.jpg', 'https://yt3.example/b.jpg', '']);
  assert.equal(now[0].avatarSrc, '', 'the input is not changed');
  assert.equal(merged[1], now[1], 'channels with a picture are passed through');
  assert.deepEqual(Core.AVATAR_IMG_SELECTORS.length > 0, true);
});

test('avatar memory: keyed by normalized handle, so case and encoding meet', () => {
  const memory = new Map();
  Core.rememberAvatars(memory, [{ href: '/@Alpha', avatarSrc: 'https://yt3.example/a.jpg' }]);
  assert.deepEqual([...memory.keys()], ['/@alpha']);
  const merged = Core.mergeAvatars([{ name: 'A', href: '/@ALPHA', avatarSrc: '', count: 1 }], memory);
  assert.equal(merged[0].avatarSrc, 'https://yt3.example/a.jpg');
  assert.equal(merged[0].href, '/@ALPHA', 'the href itself is kept');
});

test('seedAvatars: adds pictures only, never over a known one, and counts what it added', () => {
  const memory = new Map([['/@a', 'https://yt3.example/dom-a.jpg']]);
  const added = Core.seedAvatars(memory, {
    '/@A': 'https://yt3.example/seed-a.jpg',
    '/@b': 'https://yt3.example/seed-b.jpg',
    '/@c': 'javascript:alert(1)',
    'not-a-handle': 'https://yt3.example/x.jpg',
  });
  assert.equal(added, 1);
  assert.deepEqual([...memory], [['/@a', 'https://yt3.example/dom-a.jpg'], ['/@b', 'https://yt3.example/seed-b.jpg']]);
  assert.equal(Core.seedAvatars(memory, undefined), 0);
  // A later DOM picture for a seeded channel doesn't replace the seed (set once).
  Core.rememberAvatars(memory, [{ href: '/@b', avatarSrc: 'https://yt3.example/dom-b.jpg' }]);
  assert.equal(memory.get('/@b'), 'https://yt3.example/seed-b.jpg');
});

// Sanitised samples of live ytInitialData shapes (see the file's _about).
const INITIAL_DATA = require('./fixtures/ytinitialdata-sample.json');
const asScript = data => `var ytInitialData = ${JSON.stringify(data)};`;
const pic = (n, size = 68) => `https://yt3.ggpht.com/sample-${n}=s${size}-c-k-c0x00ffffff-no-rj`;

test('avatarsFromInitialData: a watch page (owner + related lockups)', () => {
  assert.deepEqual(Core.avatarsFromInitialData(asScript(INITIAL_DATA.watch)), {
    '/@sampleowner': pic(10, 48),            // smallest source of at least 48px (48/88/176)
    '/@samplechannelone': pic(1),            // first one wins over the later card (sample-41)
    '/@sampleäthree': pic(3),                // %-decoded and lowercased like normalizeHandle
  });                                         // the channel with no @handle is skipped
});

test('avatarsFromInitialData: a rich grid (lockup, videoRenderer, older channel thumbnail, Shorts shelf)', () => {
  const out = Core.avatarsFromInitialData(asScript(INITIAL_DATA.browse));
  assert.deepEqual(out, {
    '/@samplechannelfive': pic(5),
    '/@samplechannelsix': pic(6),
    '/@samplechannelseven': pic(7),
  });
  assert.deepEqual(Object.keys(out), ['/@samplechannelfive', '/@samplechannelsix', '/@samplechannelseven'], 'page order');
});

test('avatarsFromInitialData: both assignment forms, with code around them', () => {
  const json = JSON.stringify(INITIAL_DATA.browse);
  const expected = Core.avatarsFromInitialData(asScript(INITIAL_DATA.browse));
  assert.equal(Object.keys(expected).length, 3);
  assert.deepEqual(Core.avatarsFromInitialData(`window["ytInitialData"] = ${json};`), expected);
  assert.deepEqual(Core.avatarsFromInitialData(`window['ytInitialData']=${json};\nif (window.ytcsi) {window.ytcsi.tick("pdr", null, '');}`), expected);
  assert.deepEqual(Core.avatarsFromInitialData(`(function(){})();var ytInitialData = ${json};var x = {"a":"}"};`), expected);
});

test('avatarsFromInitialData: anything unexpected gives {}', () => {
  const json = JSON.stringify(INITIAL_DATA.browse);
  for (const text of [
    undefined, null, 42, '', 'garbage {{{ "', '<html>nope</html>',
    `var ytInitialPlayerResponse = ${json};`,             // missing var
    'var ytInitialData = "\\x7b\\x22a\\x22:1\\x7d";',       // a string, not an object
    `var ytInitialData = ${json.slice(0, -10)}`,            // cut off
    'var ytInitialData = {"a": [1, 2,]};',                  // not JSON
    `var ytInitialData = ${json};`.padEnd(Core.INITIAL_DATA.MAX_CHARS + 1), // too big
  ]) assert.deepEqual(Core.avatarsFromInitialData(text), {}, String(text).slice(0, 40));
});

test('avatarsFromInitialData: non-picture URLs are ignored, handles normalized, no handle no entry', () => {
  const dav = (url, handle, extra = {}) => ({ decoratedAvatarViewModel: {
    avatar: { avatarViewModel: { image: { sources: [{ url, width: 68, height: 68 }] } } },
    rendererContext: { commandContext: { onTap: { innertubeCommand: { browseEndpoint: { browseId: 'UC1', ...(handle ? { canonicalBaseUrl: handle } : {}) }, ...extra } } } },
  } });
  const data = { items: [
    dav('data:image/gif;base64,R0lGOD', '/@DataUrl'),
    dav('//yt3.ggpht.com/no-scheme', '/@NoScheme'),
    dav('https://yt3.ggpht.com/ok', '/@Mixed%20Case/videos'),
    dav('https://yt3.ggpht.com/none', null),
    dav('https://yt3.ggpht.com/channel-path', '/channel/UC123'),
    // The same channel's later, picture-less card can't erase the first.
    dav('', '/@MIXED%20CASE'),
  ] };
  assert.deepEqual(Core.avatarsFromInitialData(asScript(data)), { '/@mixed case': 'https://yt3.ggpht.com/ok' });
});

test('avatarsFromInitialData: picks the smallest source of at least 48px, else the widest', () => {
  const owner = thumbs => ({ videoOwnerRenderer: { thumbnail: { thumbnails: thumbs }, navigationEndpoint: { browseEndpoint: { canonicalBaseUrl: '/@o' } } } });
  const t = (side, name = `s${side}`) => ({ url: `https://yt3.example/${name}`, width: side, height: side });
  const one = thumbs => Core.avatarsFromInitialData(asScript(owner(thumbs)))['/@o'];
  assert.equal(one([t(176), t(88), t(48)]), 'https://yt3.example/s48');
  assert.equal(one([t(32), t(40), t(68)]), 'https://yt3.example/s68');
  assert.equal(one([t(24), t(40), t(32)]), 'https://yt3.example/s40');
  assert.equal(one([{ url: 'https://yt3.example/nosize' }]), 'https://yt3.example/nosize');
});

test('avatarsFromInitialData: deep or wide data is walked without recursion and within the node cap', () => {
  // 50k levels deep would overflow a recursive walk.
  // (JSON.stringify itself recurses: the text is built by hand.)
  const inner = JSON.stringify({ decoratedAvatarViewModel: { avatar: { avatarViewModel: { image: { sources: [{ url: 'https://yt3.example/deep', width: 68 }] } } }, canonicalBaseUrl: '/@deep' } });
  const deepText = `var ytInitialData = ${'{"c":'.repeat(50000)}${inner}${'}'.repeat(50000)};`;
  let parsed = true;
  try { JSON.parse(deepText.slice(20, -1)); } catch (_) { parsed = false; }
  if (parsed) assert.deepEqual(Core.avatarsFromInitialData(deepText), { '/@deep': 'https://yt3.example/deep' });
  else assert.deepEqual(Core.avatarsFromInitialData(deepText), {}); // engine can't parse it: still no throw
  // Past MAX_NODES, the rest is not walked.
  const filler = Array.from({ length: Core.INITIAL_DATA.MAX_NODES + 10 }, () => ({}));
  const late = { decoratedAvatarViewModel: { avatar: { avatarViewModel: { image: { sources: [{ url: 'https://yt3.example/late', width: 68 }] } } }, canonicalBaseUrl: '/@late' } };
  assert.deepEqual(Core.avatarsFromInitialData(asScript({ filler, late })), {});
  assert.deepEqual(Core.avatarsFromInitialData(asScript({ late, filler })), { '/@late': 'https://yt3.example/late' });
});

test('tipPosition: below the target, centred, clamped inside the bar', () => {
  const bar = { left: 100, top: 50, width: 800 };
  const tip = { width: 200 };
  assert.deepEqual(Core.tipPosition(bar, { left: 480, width: 40, bottom: 80 }, tip), { x: 300, y: 38 });
  assert.deepEqual(Core.tipPosition(bar, { left: 110, width: 20, bottom: 80 }, tip), { x: 4, y: 38 });
  assert.deepEqual(Core.tipPosition(bar, { left: 880, width: 10, bottom: 80 }, tip), { x: 596, y: 38 });
  assert.deepEqual(Core.tipPosition(bar, { left: 480, width: 40, bottom: 80 }, { width: 900 }), { x: 4, y: 38 });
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

test('FEATURES lists the features in popup order', () => {
  assert.deepEqual(Core.FEATURES.map(f => f.id),
    ['shorts', 'list', 'grid', 'titles', 'promos', 'miniplayer', 'channelBar']);
  assert.ok(Core.FEATURES.every(f => f.label && f.caption));
});

test('buildHighlightCSS outlines the feature and never hides anything', () => {
  const css = Core.buildHighlightCSS('titles', '#C6F135');
  assert.ok(css.includes('a.ytLockupMetadataViewModelTitle'));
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
test('compareSummary: List view and Calm titles, and a page whose list failed', () => {
  const s = Core.readSettings({ byte_list_view: true, byte_calm_titles: true });
  assert.deepEqual(Core.compareSummary(s), ['hides Shorts and promos', 'shows videos as a list', 'calms titles', 'adds the channel bar']);
  assert.deepEqual(Core.compareSummary(s, { health: [{ feature: 'list', check: 'one-per-line' }] }),
    ['hides Shorts, promos and thumbnails', 'calms titles', 'adds the channel bar']);
});
test('compareSummary: what the health mask paused on this page is not claimed', () => {
  const s = Core.readSettings({});
  const health = [{ feature: 'grid', check: 'row-count' }, { feature: 'channelBar', check: 'grid-found' }];
  assert.deepEqual(Core.compareSummary(s, { page: 'home', health }), ['hides Shorts and promos']);
  assert.deepEqual(Core.compareSummary(s, { page: 'home', health: [{ feature: 'channelBar', check: 'grid-found' }] }),
    ['hides Shorts and promos', '3 videos per row']);
  // Shorts failing keeps hiding (its fallback is empty), so the summary still says so.
  assert.deepEqual(Core.compareSummary(s, { health: [{ feature: 'shorts', check: 'shorts-visible' }] }),
    ['hides Shorts and promos', '3 videos per row', 'adds the channel bar']);
  // Junk in the list changes nothing.
  assert.deepEqual(Core.compareSummary(s, { health: [null, { feature: 'nope' }, 'grid'] }), Core.compareSummary(s));
  // Page-specific filtering: watch and search don't claim grid or channel bar.
  assert.deepEqual(Core.compareSummary(s, { page: 'watch' }), ['hides Shorts']);
  assert.deepEqual(Core.compareSummary(s, { page: 'search' }), ['hides Shorts']);
  assert.deepEqual(Core.compareSummary(s, { page: 'channel' }), ['hides Shorts', '3 videos per row']);
});

test('pageKind covers every kind', () => {
  const cases = {
    '/': 'home', '/feed/subscriptions': 'subscriptions', '/watch': 'watch',
    '/results': 'search', '/@x/videos': 'channel', '/@x': 'channel',
    '/channel/UCabc123': 'channel', '/c/x': 'channel', '/user/x': 'channel',
    '/feed/history': 'other', '/shorts/abc': 'other', '/podcasts': 'other', '': 'home',
  };
  for (const [p, kind] of Object.entries(cases)) assert.equal(Core.pageKind(p), kind, p);
});

test('outermost drops elements nested inside another match', () => {
  const a = { contains: x => x === b || x === a }, b = { contains: x => x === b }, c = { contains: x => x === c };
  assert.deepEqual(Core.outermost([a, b, c]), [a, c]);
  assert.deepEqual(Core.outermost([]), []);
});

test('shouldWriteFeedMemory writes only on change, at most every 10s', () => {
  const m = (total, counts, at = 0, source = 'home') => ({ source, at, total, counts });
  const T = Core.FEED_MEMORY_MIN_MS;
  assert.equal(Core.shouldWriteFeedMemory(null, m(5, { '/@a': 5 }), 1), true);
  assert.equal(Core.shouldWriteFeedMemory(null, m(0, {}), 1), false);
  assert.equal(Core.shouldWriteFeedMemory(m(5, { '/@a': 5 }), m(6, { '/@a': 6 }), T - 1), false);
  assert.equal(Core.shouldWriteFeedMemory(m(5, { '/@a': 5 }), m(6, { '/@a': 6 }), T), true);
  assert.equal(Core.shouldWriteFeedMemory(m(5, { '/@a': 5 }), m(5, { '/@a': 5 }), T * 9), false);
  assert.equal(Core.shouldWriteFeedMemory(m(5, { '/@a': 5 }), m(5, { '/@b': 5 }), T), true);
  assert.equal(Core.shouldWriteFeedMemory(m(5, { '/@a': 5 }), m(5, { '/@a': 5 }, 0, 'subscriptions'), T), true);
  // leaving the feed: no time throttle, but still only a non-empty change
  const leave = { throttle: false };
  assert.equal(Core.shouldWriteFeedMemory(m(5, { '/@a': 5 }), m(6, { '/@a': 6 }), 1, leave), true);
  assert.equal(Core.shouldWriteFeedMemory(m(5, { '/@a': 5 }), m(5, { '/@a': 5 }), 1, leave), false);
  assert.equal(Core.shouldWriteFeedMemory(m(5, { '/@a': 5 }), m(0, {}), 1, leave), false);
});

test('normalizeHandle gives a lowercase /@handle or null', () => {
  assert.equal(Core.normalizeHandle('@YouTube'), '/@youtube');
  assert.equal(Core.normalizeHandle('/@YouTube/videos'), '/@youtube');
  assert.equal(Core.normalizeHandle('/@Caf%C3%A9?x=1'), '/@café');
  for (const v of ['', null, undefined, '/channel/UC1', 'YouTube', ' 1.2M subscribers']) assert.equal(Core.normalizeHandle(v), null, String(v));
  assert.ok(Core.CHANNEL_HANDLE_SELECTORS.length > 0);
});

// ── pageCopy ──────────────────────────────────────────

const S0 = Core.readSettings({});
const NOW = 1_000_000_000_000;
const mem = (counts, total, at = NOW - 5 * 60000, source = 'home') => ({ source, at, total, counts });
const copy = (status, settings = S0, memory, now = NOW) => Core.pageCopy(status, settings, memory, now);

test('relativeTime', () => {
  const t = ms => Core.relativeTime(NOW - ms, NOW);
  assert.equal(t(0), 'just now');
  assert.equal(t(59_000), 'just now');
  assert.equal(t(-5000), 'just now');
  assert.equal(t(5 * 60000), '5 min ago');
  assert.equal(t(2 * 3600000 + 1000), '2 h ago');
  assert.equal(t(30 * 3600000), 'yesterday');
  assert.equal(t(3 * 86400000), '3 days ago');
});

test('pageCopy: home and subscriptions mirror, with where', () => {
  const loop = [9, 8, 6, 5, 4, 4, 3, 2, 2, 1, 1, 1, 1, 1];
  const home = copy({ page: 'home', channelCounts: loop });
  assert.equal(home.face, 'mirror');
  assert.equal(home.where, 'your home feed');
  assert.deepEqual([home.headline, home.sub], Core.feedCopy(Core.loopStat(loop), 'home'));
  const subs = copy({ page: 'subscriptions', channelCounts: loop });
  assert.equal(subs.face, 'mirror');
  assert.equal(subs.where, 'your subscriptions feed');
  assert.deepEqual([subs.headline, subs.sub], Core.feedCopy(Core.loopStat(loop), 'subscriptions'));
  assert.match(subs.sub, /subscriptions feed/);
});

test('pageCopy: empty home falls back to the receipt', () => {
  const c = copy({ page: 'home', channelCounts: [], hidden: { shorts: 2, promos: 0 } });
  assert.equal(c.face, 'text');
  assert.equal(c.headline, 'BYTE hid 2 Shorts here');
  assert.equal(c.where, '');
  assert.equal(c.big, true);
});

test('pageCopy: big marks numeric headlines only', () => {
  const big = (status, settings, memory) => copy(status, settings, memory).big;
  assert.equal(big({ page: 'home', channelCounts: [3, 2] }), true);
  assert.equal(big({ page: 'search', hidden: { shorts: 1, promos: 0 } }), true);
  assert.equal(big({ page: 'search', hidden: { shorts: 0, promos: 2 } }), true);
  assert.equal(big({ page: 'search' }), false);
  assert.equal(big({ page: 'watch' }), false);
  assert.equal(big({ page: 'channel', channel: '/@z' }, S0, mem({ '/@a': 3 }, 20)), false);
  assert.equal(big({ page: 'channel', channel: '/@a' }, S0, mem({ '/@a': 3 }, 20)), true);
});

test('pageCopy: channel share and loop flag', () => {
  // loop feed: /@a (9) and /@b (8) fill 17 of 30
  const counts = { '/@a': 9, '/@b': 8, '/@c': 5, '/@d': 4, '/@e': 1, '/@f': 1, '/@g': 1, '/@h': 1 };
  const m = mem(counts, 30);
  const a = copy({ page: 'channel', channel: '/@a' }, S0, m);
  assert.equal(a.share, 9 / 30);
  assert.equal(a.loop, true);
  const e = copy({ page: 'channel', channel: '/@e' }, S0, m);
  assert.equal(e.loop, false);
  // a single-video channel is never a loop channel, even in a tiny feed
  assert.equal(copy({ page: 'channel', channel: '/@x' }, S0, mem({ '/@x': 1 }, 1)).loop, false);
  // varied feed: nobody is a loop channel
  const varied = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`/@c${i}`, 2]));
  assert.equal(copy({ page: 'channel', channel: '/@c0' }, S0, mem(varied, 60)).loop, false);
  // ties: the loop is the first loopCount channels in feed order, as the bar shows it
  const tied = mem({ '/@p': 2, '/@q': 2, '/@r': 2, '/@s': 2 }, 8);
  assert.equal(Core.loopStat([2, 2, 2, 2]).loopCount, 2);
  assert.deepEqual(['/@p', '/@q', '/@r', '/@s'].map(ch => copy({ page: 'channel', channel: ch }, S0, tied).loop),
    [true, true, false, false]);
  // share never exceeds 1
  assert.equal(copy({ page: 'channel', channel: '/@a' }, S0, mem({ '/@a': 9 }, 5)).share, 1);
  assert.equal(copy({ page: 'channel', channel: '/@a' }, S0, mem({ '/@a': 9 }, 9)).share, 1);
});

test('countHiddenShorts: distinct Shorts videos, not shelves', () => {
  const c = (...containers) => Core.countHiddenShorts(containers);
  // a shelf of 3 Shorts (one linked twice: thumbnail + title) is 3 Shorts
  assert.equal(c({ hrefs: ['/shorts/a', '/shorts/a?pp=x', '/shorts/b', '/shorts/c'] }), 3);
  // the same Short in two containers counts once; absolute links count too
  assert.equal(c({ hrefs: ['/shorts/a'] }, { hrefs: ['https://www.youtube.com/shorts/a', '/shorts/d#t'] }), 2);
  // the search Shorts chip and the sidebar entry are navigation, not Shorts
  assert.equal(c({ nav: true, hrefs: ['/shorts/'] }, { hrefs: ['/shorts/a'] }), 1);
  assert.equal(c({ nav: true, hrefs: ['/shorts/zz'] }, { hrefs: ['/shorts/a'] }), 1);
  assert.equal(c({ nav: true, hrefs: [] }), 0);
  // no links at all (not rendered yet): fall back to the containers, without navigation
  assert.equal(c({ hrefs: [] }, { hrefs: [null] }, { nav: true, hrefs: [] }), 2);
  assert.equal(c(), 0);
  for (const sel of Core.SHORTS_NAV_SELECTORS) {
    assert.ok(Core.SHORTS_SELECTORS.some(s => s.startsWith(sel)), `${sel} is hidden as a Shorts selector`);
  }
  assert.equal(typeof Core.SHORTS_LINK_SELECTOR, 'string');
});

test('sharePercent: a tiny share is "<1%", never "0%"', () => {
  assert.equal(Core.sharePercent(0.15), '15%');
  assert.equal(Core.sharePercent(1), '100%');
  assert.equal(Core.sharePercent(0.005), '1%');
  assert.equal(Core.sharePercent(0.0049), '<1%');
  assert.equal(Core.sharePercent(1 / 400), '<1%');
  assert.equal(Core.sharePercent(0), '0%');
});

test('pageCopy: corrupt memory counts as absent', () => {
  const st = { page: 'channel', channel: '/@a', hidden: { shorts: 0, promos: 0 } };
  const ok = mem({ '/@a': 3 }, 20);
  assert.equal(copy(st, S0, ok).headline, '3 of 20');
  for (const bad of [{ ...ok, counts: 'abc' }, { ...ok, counts: ['x'] }, { ...ok, counts: null }, { ...ok, at: undefined },
    { ...ok, at: 'now' }, { ...ok, source: 'x' }, 'junk', null]) {
    assert.equal(copy(st, S0, bad).headline, 'Nothing to hide here', JSON.stringify(bad));
  }
});

test('pageCopy: channel in memory', () => {
  const m = mem({ '/@a': 3, '/@b': 1 }, 20);
  const c = copy({ page: 'channel', channel: '/@a' }, S0, m);
  assert.deepEqual([c.face, c.headline, c.sub, c.where],
    ['text', '3 of 20', 'videos on your home feed came from this channel (5 min ago)', '']);
  const one = copy({ page: 'channel', channel: '/@b' }, S0, mem({ '/@b': 1 }, 20, NOW, 'subscriptions'));
  assert.equal(one.headline, '1 of 20');
  assert.equal(one.sub, 'video on your subscriptions feed came from this channel (just now)');
});

test('pageCopy: channel not in memory', () => {
  const c = copy({ page: 'channel', channel: '/@z' }, S0, mem({ '/@a': 3 }, 20));
  assert.equal(c.headline, 'Not in your feed lately');
  assert.equal(c.sub, 'None of the 20 videos on your home feed last time came from this channel.');
});

test('pageCopy: channel without memory or handle falls back to the receipt', () => {
  const hidden = { shorts: 0, promos: 0 };
  assert.equal(copy({ page: 'channel', channel: '/@a', hidden }).headline, 'Nothing to hide here');
  assert.equal(copy({ page: 'channel', channel: null, hidden }, S0, mem({ '/@a': 1 }, 5)).headline, 'Nothing to hide here');
  assert.equal(copy({ page: 'channel', channel: '/@a', hidden }, S0, mem({}, 0)).headline, 'Nothing to hide here');
});

test('pageCopy: watch hint needs Keep playing on', () => {
  const on = copy({ page: 'watch', hidden: { shorts: 0, promos: 0 } });
  assert.deepEqual([on.face, on.headline, on.sub], ['text', 'Keep playing is on', 'Search or browse; this video keeps playing in the corner.']);
  const off = copy({ page: 'watch', hidden: { shorts: 0, promos: 0 } }, Core.readSettings({ byte_miniplayer: false }));
  assert.equal(off.headline, 'Nothing to hide here');
});

test('pageCopy: receipt wording', () => {
  const h = (page, hidden, settings = S0) => copy({ page, hidden }, settings);
  assert.deepEqual([h('search', { shorts: 14, promos: 2 }).headline, h('search', { shorts: 14, promos: 2 }).sub],
    ['BYTE hid 14 Shorts here', 'and 2 promo shelves']);
  assert.equal(h('search', { shorts: 1, promos: 1 }).headline, 'BYTE hid 1 Short here');
  assert.equal(h('search', { shorts: 1, promos: 1 }).sub, 'and 1 promo shelf');
  assert.equal(h('search', { shorts: 0, promos: 1 }).headline, 'BYTE hid 1 promo shelf here');
  assert.equal(h('search', { shorts: 0, promos: 3 }).headline, 'BYTE hid 3 promo shelves here');
  assert.equal(h('search', { shorts: 0, promos: 3 }).sub, '');
  // videos per row only on pages with a grid
  assert.equal(h('channel', { shorts: 5, promos: 2 }).sub, 'and 2 promo shelves · 3 videos per row');
  assert.equal(h('channel', { shorts: 5, promos: 0 }).sub, '3 videos per row');
  assert.equal(h('other', { shorts: 5, promos: 0 }).sub, '');
  assert.equal(h('subscriptions', { shorts: 0, promos: 4 }).sub, '3 videos per row');
  // paused: nothing is hidden and the grid is off in the effective state
  assert.equal(h('channel', { shorts: 5, promos: 0 }, Core.readSettings({ byte_paused: true })).headline, 'Nothing to hide here');
  // counts only what the settings still hide (the status can predate a toggle)
  const noShorts = Core.readSettings({ byte_hide_shorts: false });
  assert.equal(h('search', { shorts: 4, promos: 2 }, noShorts).headline, 'BYTE hid 2 promo shelves here');
  assert.equal(h('search', { shorts: 4, promos: 0 }, noShorts).headline, 'Nothing to hide here');
  const noPromos = Core.readSettings({ byte_hide_promos: false });
  assert.deepEqual([h('search', { shorts: 4, promos: 2 }, noPromos).headline, h('search', { shorts: 4, promos: 2 }, noPromos).sub],
    ['BYTE hid 4 Shorts here', '']);
  assert.equal(h('search', { shorts: 4, promos: 2 }, Core.readSettings({ byte_paused: true })).headline, 'Nothing to hide here');
  const none = h('other', { shorts: 0, promos: 0 });
  assert.deepEqual([none.headline, none.sub, none.where], ['Nothing to hide here', 'BYTE is on and keeps watching as the page loads.', '']);
  assert.equal(copy({ page: 'other' }).headline, 'Nothing to hide here');
});

// ── List view, sorting (KIV-68, KIV-80) ───────────────────

test('timeLeft: what the length column says for a video you started', () => {
  assert.equal(Core.timeLeft(1491, 62), '9m left');
  assert.equal(Core.timeLeft(7200, 10), '1h 48m left');
  assert.equal(Core.timeLeft(40, 50), '1m left');
  assert.equal(Core.timeLeft(552, 100), 'Watched');
  assert.equal(Core.timeLeft(552, 95), 'Watched');
  for (const [s, p] of [[552, 0], [null, 40], [0, 40], [552, NaN], [552, null]]) assert.equal(Core.timeLeft(s, p), null);
});

test('parseLength, parseViews, ageMinutes read what a card says, long or short', () => {
  assert.deepEqual(['9:12', '1:31:15', 'LIVE', '11 episodes', ''].map(Core.parseLength), [552, 5475, null, null, null]);
  assert.deepEqual(['4.1M views', '803 views', '6.4 million views', 'No views', '1.2K watching', '4.1M'].map(Core.parseViews), [4100000, 803, 6400000, 0, null, null]);
  const age = Core.ageMinutes;
  assert.ok(age('30 minutes ago') < age('5h ago') && age('5h ago') < age('1 day ago') && age('6 days ago') < age('1 week ago'));
  assert.ok(age('4 weeks ago') < age('1mo ago') && age('11 months ago') < age('1y ago'));
  assert.equal(age('Streamed 3 days ago'), age('3d ago'));
  for (const t of ['Premieres 27 Dec', '1.2K watching', '', null, '3 constructor ago']) assert.equal(age(t), null, String(t));
});

test('sortPlaces: every order, unknowns last both ways, ties in YouTube’s order', () => {
  const facts = [
    { age: 10, length: 300, views: 5, channel: 'beta' },
    { age: null, length: null, views: null, channel: null },
    { age: 5, length: 100, views: 50, channel: 'Alpha' },
    { age: 10, length: 200, views: 5, channel: 'alpha' },
  ];
  const seen = id => { const p = Core.sortPlaces(facts, id); return facts.map((_, i) => i).sort((a, b) => p[a] - p[b]); };
  assert.deepEqual(seen(''), [0, 1, 2, 3]);
  assert.deepEqual(seen('newest'), [2, 0, 3, 1]);
  assert.deepEqual(seen('oldest'), [0, 3, 2, 1]);
  assert.deepEqual(seen('shortest'), [2, 3, 0, 1]);
  assert.deepEqual(seen('longest'), [0, 3, 2, 1]);
  assert.deepEqual(seen('views'), [2, 0, 3, 1]);
  assert.deepEqual(seen('channel'), [2, 3, 0, 1]);
  assert.deepEqual(seen('nope'), [0, 1, 2, 3]);
});

test('the list and sort styles: every list rule is !important, and a sort alone hides nothing', () => {
  const list = Core.buildListCSS();
  for (const body of list.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/\{([^{}]*)\}/g)) {
    for (const d of body[1].split(';').map(x => x.trim()).filter(Boolean)) assert.match(d, /!important$/, d);
  }
  assert.doesNotMatch(Core.buildSortCSS({}), /display: none/);
  const lateCSS = Core.buildSortCSS({ late: '3 new videos' });
  assert.match(lateCSS, /order: 8999/);
  assert.ok(lateCSS.indexOf('@supports not (anchor-name: --a)') > lateCSS.indexOf('#byte-sort-late { position: absolute'), 'anchor fallback comes after base rule');
});

test('listCell: views and age as short as they go; anything else stays YouTube\u2019s', () => {
  const rows = { '2d ago': '2d', '13 days ago': '13d', 'Streamed 3 weeks ago': '3w', '11 months ago': '11mo', '5 minutes ago': '5m',
    'Updated today': 'Today', 'Updated yesterday': 'Yesterday', '1.2M views': '1.2M', '803 views': '803', '1 view': '1', '1.2K watching': '1.2K' };
  for (const [from, to] of Object.entries(rows)) assert.equal(Core.listCell(from), to, from);
  for (const t of ['4.1M', 'Premieres 27 Dec', 'hace 2 días', 'No views', '', null]) assert.equal(Core.listCell(t), null, String(t));
});

test('the stuck row is on one sheet of glass: YouTube\'s own, or one of the same make', () => {
  const theirs = Core.buildGlassCSS({ high: 164 }), ours = Core.buildGlassCSS({ high: 108, colour: 'rgba(15, 15, 15, 0.8)', blur: 'blur(48px)' });
  assert.match(theirs, /#frosted-glass\.ytd-app\.with-chipbar \{ height: 164px !important; \}/);
  assert.doesNotMatch(theirs, /backdrop-filter|visibility/);
  assert.match(ours, /#background\.ytd-masthead \{ visibility: hidden !important; \}/);
  assert.match(ours, /height: 108px; background: rgba\(15, 15, 15, 0\.8\);.* backdrop-filter: blur\(48px\)/);
  for (const css of [theirs, ours]) assert.match(css, /> \.byte-ib-row::before, .*> \.byte-ib-rest \{ background: none; box-shadow: none; \}/);
});

test('videos waiting below a sort: one or more', () => {
  assert.equal(Core.sortWaiting(1), '1 new video is at the bottom');
  assert.equal(Core.sortWaiting(12), '12 new videos are at the bottom');
});
