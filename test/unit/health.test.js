'use strict';

// Health checks (round 3): the pure parts. content.js measures the page and
// hands the numbers to these; nothing here touches a DOM.

const test = require('node:test');
const assert = require('node:assert/strict');
const Core = require('../../lib/core.js');

const H = Core.HEALTH_CHECKS;
const on = Core.effectiveState(Core.readSettings({}));

test('the checks, each a plain description with a check id, page kinds and a fallback', () => {
  assert.deepEqual(Object.keys(H), ['grid', 'list', 'titles', 'shorts', 'promos', 'channelBar']);
  assert.deepEqual(Object.fromEntries(Object.entries(H).map(([f, c]) => [f, c.check])), {
    grid: 'row-count', list: 'one-per-line', titles: 'titles-found', shorts: 'shorts-visible', promos: 'promo-visible', channelBar: 'grid-found',
  });
  assert.deepEqual([...H.grid.pages], ['home', 'subscriptions']);
  assert.deepEqual([...H.shorts.pages], ['home', 'subscriptions', 'search']);
  assert.deepEqual([...H.promos.pages], ['home']);
  assert.deepEqual([...H.channelBar.pages], ['home', 'subscriptions']);
  for (const [f, c] of Object.entries(H)) {
    assert.ok(Object.isFrozen(c), `${f} is frozen`);
    assert.ok(Core.FEATURES.some(x => x.id === f), `${f} is a popup feature`);
    assert.equal(typeof c.decide, 'function');
    assert.equal(c.on(on), !['list', 'titles'].includes(f), `${f}: its default`);
  }
});

test('list: one card to a line, each with its title and no taller than text needs', () => {
  const d = rows => H.list.decide({ rows });
  const row = (top, over = {}) => ({ top, height: 48, title: true, ...over });
  assert.equal(d([row(0), row(48), row(96)]), 'pass');
  assert.equal(d([row(96), row(0), row(48)]), 'pass'); // sorted: any order in the page
  assert.equal(d([row(0), row(0), row(300)]), 'fail'); // still a grid
  assert.equal(d([row(0), row(48, { title: false })]), 'fail');
  assert.equal(d([row(0, { height: 420 }), row(420, { height: 420 })]), 'fail'); // one big card per line
  assert.equal(d([row(0)]), 'skip');
  assert.equal(d(undefined), 'skip');
});

test('list: a failure puts YouTube\u2019s layout back and keeps the pictures hidden', () => {
  const s = Core.effectiveState(Core.readSettings({ byte_list_view: true }));
  const after = Core.applyHealth(s, { failed: { list: 'one-per-line' } });
  assert.deepEqual([after.listView, after.hideThumbs, after.gridColumns], [false, true, null]);
});

test('grid: the first row of the first run with n+1 laid-out cards must hold n', () => {
  const d = m => H.grid.decide(m);
  const rows = (...counts) => counts.flatMap((n, r) => Array(n).fill(r * 300));
  // Three per row, as set.
  assert.equal(d({ columns: 3, runs: [rows(3, 3, 3)] }), 'pass');
  // YouTube kept its own four (the variable was renamed): fail.
  assert.equal(d({ columns: 3, runs: [rows(4, 4)] }), 'fail');
  // Five set, four shown.
  assert.equal(d({ columns: 5, runs: [rows(4, 4, 4)] }), 'fail');
  // All on one line, more than the setting: fail.
  assert.equal(d({ columns: 3, runs: [rows(6)] }), 'fail');
  // A partial last row is fine.
  assert.equal(d({ columns: 4, runs: [rows(4, 1)] }), 'pass');
  // Not enough cards yet (n or fewer): no verdict.
  assert.equal(d({ columns: 4, runs: [rows(4)] }), 'skip');
  assert.equal(d({ columns: 4, runs: [rows(2)] }), 'skip');
  assert.equal(d({ columns: 4, runs: [] }), 'skip');
  // A section after YouTube's own first row (a short run) is ignored; the next run decides.
  assert.equal(d({ columns: 5, runs: [rows(4), rows(5, 5)] }), 'pass');
  assert.equal(d({ columns: 5, runs: [rows(4), rows(4, 4)] }), 'fail');
  // Sub-pixel jitter in offsetTop is the same row.
  assert.equal(d({ columns: 3, runs: [[0, 1, 0, 300, 301, 300]] }), 'pass');
  // Grid off: nothing to check.
  assert.equal(d({ columns: null, runs: [rows(4, 4)] }), 'skip');
});

test('shorts: only after the CSS has been on for a tick, and any visible Shorts link fails', () => {
  const d = H.shorts.decide;
  assert.equal(d({ cssTicks: 0, visible: 3 }), 'skip');
  assert.equal(d({ cssTicks: 1, visible: 0 }), 'pass');
  assert.equal(d({ cssTicks: 2, visible: 1 }), 'fail');
});

test('promos: a listed banner still showing fails; its fallback reveals nothing', () => {
  assert.equal(H.promos.decide({ visible: 0 }), 'pass');
  assert.equal(H.promos.decide({ visible: 1 }), 'fail');
  assert.equal(Core.applyHealth(on, { ...Core.emptyHealth(), failed: { promos: 'promo-visible' } }).hidePromos, true);
});

test('channelBar: no cards is no verdict; cards without the grid fail', () => {
  const d = H.channelBar.decide;
  assert.equal(d({ cards: false, grid: false }), 'skip');
  assert.equal(d({ cards: true, grid: true }), 'pass');
  assert.equal(d({ cards: true, grid: false }), 'fail');
});

test('healthVerdict: other pages and features that are off are skipped without measuring; the debug flag fails', () => {
  let measured = 0;
  const measure = () => { measured++; return { cards: true, grid: true }; };
  const v = (o) => Core.healthVerdict('channelBar', { page: 'home', state: on, forced: false, measure, ...o });
  assert.equal(v({ page: 'watch' }), 'skip');
  assert.equal(v({ state: { ...on, channelBar: false } }), 'skip');
  assert.equal(measured, 0);
  assert.equal(v({ forced: true }), 'fail');
  assert.equal(measured, 0, 'a forced failure needs no measurement');
  assert.equal(v({ page: 'watch', forced: true }), 'skip', 'the debug flag applies only where the check runs');
  assert.equal(v({}), 'pass');
  assert.equal(measured, 1);
  assert.equal(Core.healthVerdict('nope', { page: 'home', state: on, measure }), 'skip');
  assert.equal(Core.healthVerdict('grid', { page: 'home', state: { ...on, gridColumns: null }, measure }), 'skip');
});

test('pageHealth: a failure counts only once it holds for CONFIRM_MS; a pass or skip clears it', () => {
  const C = Core.HEALTH.CONFIRM_MS;
  const r = (h, feature, verdict, now) => Core.healthReduce(h, { type: 'result', feature, verdict, check: H[feature].check, now });
  let h = Core.emptyHealth();
  assert.deepEqual(h, { failed: {}, suspect: {}, noticed: {} });
  h = r(h, 'channelBar', 'fail', 1000);
  assert.deepEqual(h.failed, {});
  assert.deepEqual(h.suspect, { channelBar: 1000 });
  h = r(h, 'channelBar', 'fail', 1000 + C - 1);
  assert.deepEqual(h.failed, {});
  h = r(h, 'channelBar', 'pass', 1000 + C);
  assert.deepEqual(h.suspect, {}, 'a pass clears the suspicion');
  h = r(h, 'channelBar', 'fail', 5000);
  h = r(h, 'channelBar', 'skip', 5100);
  assert.deepEqual(h.suspect, {}, 'a skip clears it too');
  h = r(h, 'channelBar', 'fail', 6000);
  const before = h;
  h = r(h, 'channelBar', 'fail', 6000 + C);
  assert.deepEqual(h.failed, { channelBar: 'grid-found' });
  assert.deepEqual(h.suspect, {});
  assert.notEqual(h, before, 'a new object');
  assert.deepEqual(before.failed, {}, 'the old one is untouched');
  // Failed sticks for the page: later passes don't clear it.
  h = r(h, 'channelBar', 'pass', 9000);
  assert.deepEqual(h.failed, { channelBar: 'grid-found' });
  h = Core.healthReduce(h, { type: 'noticed', feature: 'channelBar' });
  assert.deepEqual(h.noticed, { channelBar: true });
  assert.deepEqual(Core.healthReduce(h, { type: 'reset' }), Core.emptyHealth());
  // calm (the tab went hidden): suspicions start over; failures and notices stay.
  let c = r(Core.emptyHealth(), 'grid', 'fail', 100);
  c = Core.healthReduce({ ...c, failed: { channelBar: 'grid-found' } }, { type: 'calm' });
  assert.deepEqual(c.suspect, {});
  assert.deepEqual(c.failed, { channelBar: 'grid-found' });
  assert.equal(Core.healthReduce(c, { type: 'calm' }), c, 'nothing suspect: the same object');
  assert.equal(Core.healthReduce(h, { type: 'result', feature: 'nope', verdict: 'fail', now: 1 }), h, 'unknown features change nothing');
});

test('applyHealth: a failed feature falls back to YouTube’s layout; the rest stay', () => {
  const failed = { ...Core.emptyHealth(), failed: { channelBar: 'grid-found', grid: 'row-count' } };
  const s = Core.applyHealth(on, failed);
  assert.equal(s.channelBar, false);
  assert.equal(s.gridColumns, null);
  assert.equal(s.hideShorts, true);
  assert.equal(s.hidePromos, true);
  assert.equal(s.miniplayer, true);
  assert.equal(Core.applyHealth(on, Core.emptyHealth()), on, 'healthy: the same object');
  const all = { ...Core.emptyHealth(), failed: { shorts: 'shorts-visible', channelBar: 'grid-found' } };
  assert.equal(Core.applyHealth(on, all).channelBar, false);
  // A failed Shorts check never reveals Shorts: BYTE keeps hiding what it can.
  assert.equal(Core.applyHealth(on, all).hideShorts, true);
  assert.equal(Core.applyHealth(on, { ...Core.emptyHealth(), failed: { shorts: 'shorts-visible' } }).hideShorts, true);
});

test('healthList: failed features whose setting is still on, in check order', () => {
  const h = { ...Core.emptyHealth(), failed: { channelBar: 'grid-found', grid: 'row-count' } };
  assert.deepEqual(Core.healthList(h, on), [
    { feature: 'grid', check: 'row-count' },
    { feature: 'channelBar', check: 'grid-found' },
  ]);
  assert.deepEqual(Core.healthList(h, { ...on, channelBar: false }), [{ feature: 'grid', check: 'row-count' }]);
  const paused = Core.effectiveState(Core.readSettings({ byte_paused: true }));
  assert.deepEqual(Core.healthList(h, paused), []);
  assert.deepEqual(Core.healthList(Core.emptyHealth(), on), []);
});

test('debug flag: a comma list of known feature ids', () => {
  assert.deepEqual([...Core.debugBreaks('channelBar')], ['channelBar']);
  assert.deepEqual([...Core.debugBreaks(' grid , shorts,nope,,channelBar ')], ['grid', 'shorts', 'channelBar']);
  assert.deepEqual([...Core.debugBreaks(null)], []);
  assert.deepEqual([...Core.debugBreaks('')], []);
  assert.deepEqual([...Core.debugBreaks(42)], []);
});

test('browserFamily: from the user agent, coarse', () => {
  assert.equal(Core.browserFamily('Mozilla/5.0 (Macintosh) Gecko/20100101 Firefox/121.0'), 'Firefox');
  assert.equal(Core.browserFamily('Mozilla/5.0 AppleWebKit/537.36 Chrome/131.0 Safari/537.36 Edg/131.0'), 'Edge');
  assert.equal(Core.browserFamily('Mozilla/5.0 AppleWebKit/537.36 Chrome/131.0 Safari/537.36'), 'Chrome');
  assert.equal(Core.browserFamily(undefined), 'Other');
});

test('reportURL: a prefilled GitHub issue with only feature, check, page kind, version and browser', () => {
  const url = Core.reportURL({ feature: 'channelBar', check: 'grid-found', page: 'home', version: '1.0.0', browser: 'Chrome' });
  const u = new URL(url);
  assert.equal(`${u.origin}${u.pathname}`, 'https://github.com/souvikmishra/byte/issues/new');
  assert.deepEqual([...u.searchParams.keys()], ['title', 'body']);
  const title = u.searchParams.get('title');
  const body = u.searchParams.get('body');
  assert.match(title, /Channel bar/);
  for (const part of ['Channel bar (channelBar)', 'grid-found', 'Page: home', '1.0.0', 'Chrome']) {
    assert.ok(body.includes(part), `body has ${part}`);
  }
});

test('reportURL: nothing personal gets in, whatever the caller passes', () => {
  const url = Core.reportURL({
    feature: 'channelBar', check: 'grid-found', page: 'home', version: '1.0.0', browser: 'Chrome',
    url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', channel: '/@SomeCreator', title: 'My secret video',
  });
  const text = decodeURIComponent(url);
  assert.doesNotMatch(text, /youtube\.com/i);
  assert.doesNotMatch(text, /dQw4w9WgXcQ|SomeCreator|secret|@/);
  // Unknown or odd values become "unknown" instead of passing through.
  const odd = decodeURIComponent(Core.reportURL({
    feature: 'channelBar', check: 'https://www.youtube.com/@me', page: '/watch?v=abc', version: '1.0.0 <b>', browser: 'Chrome/@me',
  }));
  assert.doesNotMatch(odd, /youtube\.com|@me|watch|abc|<b>/);
  assert.match(odd, /unknown/);
  assert.match(decodeURIComponent(Core.reportURL({ feature: 'nope' })), /unknown/);
});

test('notice copy: the round 2 wording, adapted per feature', () => {
  const n = Core.noticeCopy;
  assert.deepEqual(n('channelBar', 'broken'), {
    lead: 'BYTE couldn’t place its channel bar.',
    rest: 'YouTube may have changed this page. It’s off here for now.',
    turnOff: 'Turn off channel bar',
  });
  assert.deepEqual(n('channelBar', 'off'), {
    lead: 'The channel bar is off.',
    rest: 'Turn it back on any time from BYTE’s toolbar button.',
    turnOff: null,
  });
  for (const f of ['grid', 'channelBar']) {
    const c = n(f, 'broken');
    assert.ok(c.lead.startsWith('BYTE couldn’t'), f);
    assert.match(c.rest, /^YouTube may have changed this page\./, f);
  }
  // Shorts: BYTE keeps hiding what it can, so there's nothing to turn off.
  assert.deepEqual(n('shorts', 'broken'), { lead: 'Some Shorts got through on this page.', rest: 'YouTube may have changed it.', turnOff: null });
  assert.deepEqual(n('promos', 'broken'), { lead: 'A promo got through on this page.', rest: 'YouTube may have changed it.', turnOff: null });
  assert.equal(n('promos', 'off').lead, 'Hide promos is off.');
  // Videos per row has no off switch, so no "Turn off" button.
  assert.equal(n('grid', 'broken').turnOff, null);
  assert.equal(n('nope', 'broken'), null);
});

test('healthTitle: the toolbar tooltip names what is paused', () => {
  assert.equal(Core.healthTitle([]), 'BYTE');
  assert.equal(Core.healthTitle([{ feature: 'channelBar', check: 'grid-found' }]), 'BYTE · Channel bar paused on this page');
  assert.equal(Core.healthTitle([{ feature: 'grid' }, { feature: 'channelBar' }]), 'BYTE · Videos per row, Channel bar paused on this page');
  // Shorts isn't paused, so the tooltip says what happened instead.
  assert.equal(Core.healthTitle([{ feature: 'shorts' }]), 'BYTE · Some Shorts got through on this page');
  assert.equal(Core.healthTitle([{ feature: 'grid' }, { feature: 'shorts' }]), 'BYTE · Videos per row paused on this page · Some Shorts got through on this page');
  assert.doesNotMatch(Core.healthTitle([{ feature: 'shorts' }]), /paused/i);
  assert.equal(Core.healthTitle([{ feature: 'promos' }]), 'BYTE · A promo got through on this page');
});

test('popup row line: "Paused on this page", except Shorts and promos, which aren’t paused', () => {
  assert.equal(H.grid.rowNote, 'Paused on this page');
  assert.equal(H.channelBar.rowNote, 'Paused on this page');
  assert.equal(H.shorts.rowNote, 'Some got through on this page');
  assert.equal(H.promos.rowNote, 'Some got through on this page');
});

test('health settings: each check names the setting its "Turn off" writes (none for the grid)', () => {
  assert.equal(H.shorts.storageKey, Core.STORAGE.HIDE_SHORTS);
  assert.equal(H.promos.storageKey, Core.STORAGE.HIDE_PROMOS);
  assert.equal(H.channelBar.storageKey, Core.STORAGE.CHANNEL_BAR);
  assert.equal(H.grid.storageKey, null);
});
