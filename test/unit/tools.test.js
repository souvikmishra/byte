'use strict';
// The channel bar's Tools (KIV-7): reading cards, and what the feed's map says.
const test = require('node:test');
const assert = require('node:assert/strict');
const Core = require('../../lib/core.js');
const words = l => l.say.join('');
const video = (over = {}) => ({ channel: 'a', seconds: 600, views: 50000, days: 30, watched: null, ...over });
const lenses = (videos, first = 0) => Object.fromEntries(Core.feedLenses(videos, first).map(l => [l.id, l]));

test('lengths: a clock is a length, anything else is not', () => {
  assert.deepEqual(['0:41', '12:05', '1:02:03', '11 episodes', 'LIVE', '', null].map(Core.parseLength), [41, 725, 3723, null, null, null, null]);
});
test('views: every way YouTube writes them in English, and nothing guessed', () => {
  assert.deepEqual(['No views', '1 view', '312 views', '1,204 views', '5.4K views', '7.7M views', '1.2B views', '7.7 million views', '12 lakh views', '1.2 crore views'].map(Core.parseViews),
    [0, 1, 312, 1204, 5400, 7.7e6, 1.2e9, 7.7e6, 1.2e6, 1.2e7]);
  assert.deepEqual(['312 watching', '7,7 M de vistas', 'View full podcast', 'Desk Theory', ''].map(Core.parseViews), [null, null, null, null, null]);
});
test('age, in days', () => {
  assert.deepEqual(['3 hours ago', '1 day ago', '2 weeks ago', '5 months ago', 'Streamed 14 years ago', '14y ago', '4mo ago', '2w ago', 'Updated today', 'hace 3 días'].map(Core.parseAge), [0, 1, 14, 150, 5110, 5110, 120, 14, null, null]);
});
test('the Analyze entry says where the feed is', () => {
  const at = (phase, more, ms) => Core.analyzeItem(phase, { videos: 1200, more, ms });
  assert.equal(at('idle', true).name, 'Analyze feed');
  assert.deepEqual(at('busy', false), { name: 'Analyzing', line: 'Loading your whole feed.', done: false }, 'between two batches there is no load-more element');
  for (const phase of ['stopped', 'stalled', 'paused']) assert.deepEqual(at(phase, true), { name: 'Analyze feed', line: 'Stopped before the end.', done: false });
  assert.equal(at('idle', false, 5200).line, 'All loaded in 5 seconds.');
  assert.equal(at('idle', false, 300).line, 'All loaded in 1 second.');
  assert.equal(at('idle', false).line, 'Everything is loaded.', 'no time it did not measure');
});
test('the map’s sentences are computed from the feed', () => {
  const l = lenses([
    video({ seconds: 60, channel: 'x' }), video({ seconds: 120 }), video({ views: 312 }), video({ views: 4000 }),
    video({ days: 14 * 365 }), video({ days: 400 }), video({ views: 8e6 }), video({ views: 6.5e6 }),
    video({ watched: 50, seconds: 7200 }), video({ watched: 97 }),
  ], 6);
  assert.equal(words(l.first), 'Only 6 on top. 4 are out of sight.');
  assert.equal(words(l.half), 'You walked out on 1. 60 minutes to go.');
  assert.equal(words(l.short), 'All 2 fit into 3 minutes.');
  assert.equal(words(l.hidden), 'One has 312 views. Be number 313.');
  assert.equal(words(l.huge), '2 videos, 14 million views.');
  assert.equal(words(l.oldest), 'One has waited 14 years for you.');
  assert.equal(words(l.once), '1 channel got a single shot at you.');
  assert.deepEqual(l.hidden.lit, [0, 0, 1, 0.42, 0, 0, 0, 0, 0, 0], 'the one in the sentence is bright');
  assert.equal(l.top, undefined, 'three of two channels means nothing');
});
test('rounded views are never turned into an exact place in line', () => {
  assert.equal(words(lenses([video({ views: 1200 }), video()]).hidden), 'One has only 1.2 thousand views.');
});
test('three channels: their share, never more than it is', () => {
  const feed = counts => counts.flatMap((n, c) => Array.from({ length: n }, () => video({ channel: `c${c}` })));
  assert.equal(words(lenses(feed([4, 3, 3, 10, 10, 10].sort((a, b) => b - a))).top), 'Three channels own most of your feed.');
  assert.equal(words(lenses(feed([4, 3, 3, ...Array(15).fill(2)])).top), 'Three channels own 1 in 4 of your feed.');
});
test('facts most cards did not give are left out, and an empty feed says nothing', () => {
  const foreign = [video(), ...Array.from({ length: 9 }, () => video({ views: null, days: null, seconds: null }))].map(v => ({ ...v, days: v.days && 900, views: v.views && 10, seconds: v.seconds && 5 }));
  const l = lenses(foreign, 3);
  assert.deepEqual([l.hidden, l.huge, l.oldest, l.short, l.half], Array(5).fill(undefined));
  assert.ok(l.first);
  assert.deepEqual(Core.feedLenses([], 0), []);
  assert.equal(words(lenses([video({ watched: 40, seconds: null }), video()]).half), 'You walked out on 1.', 'no hours without lengths');
});
test('a long feed gets a finer map, not a taller one', () => {
  const height = n => { const c = Core.mapColumns(n); return Math.ceil(n / c) * 12 * Core.FEED_MAP.COLUMNS / c; };
  assert.equal(Core.mapColumns(60), Core.FEED_MAP.COLUMNS);
  for (const n of [241, 321, 384]) assert.equal(Core.mapColumns(n), Core.loadColumns(1), `a whole Home of ${n}: the blocks it loaded with (KIV-131)`);
  assert.equal(Core.mapColumns(385), Core.mapColumns(600), 'in steps: a batch does not shuffle the blocks');
  for (const n of [241, 264, 265, 303, 500, 608, 1000, 2900]) assert.ok(height(n) <= Core.FEED_MAP.ROOM, `${n}: ${height(n)}`);
});

test('loading: the blocks come as one even stream, whatever way the videos arrive', () => {
  // [ms, videos so far], recorded on a real Home on 28 Dec 2026.
  const home = [[0, 34], [657, 59], [1484, 84], [2731, 104], [3722, 129], [4892, 154], [5852, 179], [6989, 204], [8001, 224], [9145, 249], [10205, 274], [11357, 299], [12281, 324], [13474, 344], [14450, 369]];
  const late = home.map(([t, n], i) => [i % 2 ? t + 300 : t, n]), fast = home.map(([t, n]) => [t / 5, n]);
  for (const [name, arrive, most] of [['as recorded', home, 100], ['every other batch late', late, 160], ['five times as fast', fast, 60]]) {
    const at = [];
    let last = 0;
    arrive.slice(1).forEach(([now, n], i) => {
      const had = arrive[i][1], gap = Core.flowGap({ fresh: n - had, laid: had - 34, spent: now, waiting: last - now });
      for (let k = had; k < n; k++) at.push(last = Math.max(now, last + gap));
    });
    const gaps = at.slice(1).map((t, i) => t - at[i]);
    assert.ok(gaps.every(g => g > 0), `${name}: in order`);
    assert.ok(Math.max(...gaps) <= most, `${name}: longest pause ${Math.max(...gaps)}`);
    assert.ok(last - arrive.at(-1)[0] < 2600, `${name}: never far behind (${last - arrive.at(-1)[0]})`);
  }
  assert.equal(Core.loadColumns(34), Core.loadColumns(384), 'and no block moves to another place');
});

test('whose video a card made by several channels is', () => {
  const { firstOwner } = Core;
  assert.equal(firstOwner('Ana Lee and Bo'), 'Ana Lee');
  assert.equal(firstOwner('Ana Lee and 3 more'), 'Ana Lee');
  assert.equal(firstOwner(' Ana  Lee '), 'Ana Lee');
  assert.equal(firstOwner('Salt and Pepper and 3 more'), 'Salt and Pepper');
  assert.equal(firstOwner('Salt and Pepper and Bo', ['Salt and Pepper', 'Salt']), 'Salt and Pepper', 'a name known from the feed');
  assert.equal(firstOwner('Salt and Pepper and Bo'), 'Salt and Pepper and Bo', 'can\u2019t be told: never half a name');
  assert.equal(firstOwner('Ana Lee und Bo', [], 'de'), 'Ana Lee');
  assert.equal(firstOwner('Ana and Bo', [], 'not a language!'), 'Ana');
  assert.equal(firstOwner(null), '');
});

test('a channel is stopped from a video of its own, when there is one', () => {
  const v = (id, channel, several) => ({ id, channel, several });
  const plan = Core.curatePlan([v('a', '/@x', true), v('b', '/@x'), v('c', '/@x', true), v('d', '/@x')], new Set(), new Set(['/@x']));
  assert.deepEqual(plan, [{ act: 'stop', channel: '/@x', ids: ['a', 'b', 'c', 'd'], press: ['b', 'd', 'a', 'c'] }]);
});

test('unpickChannel keeps co-authors of a shared collab video picked', () => {
  const collab = { id: 'v1', channel: '/@alpha', owners: ['/@alpha', '/@beta'], several: true };
  const soloA = { id: 'v2', channel: '/@alpha', owners: ['/@alpha'] };
  const feed = [collab, soloA];
  const picks = Core.curatePicks();
  Core.pickChannel(picks, '/@alpha', feed);
  Core.pickChannel(picks, '/@beta', feed);
  Core.unpickChannel(picks, '/@alpha', [collab, soloA]);
  assert.equal(picks.channels.has('/@alpha'), false);
  assert.equal(picks.channels.has('/@beta'), true);
  assert.equal(Core.isPicked(picks, soloA), false);
  assert.equal(Core.isPicked(picks, collab), true);
  assert.equal(Core.pickedAs(picks, collab), 'stop');
  Core.unpickChannel(picks, '/@beta', [collab]);
  assert.equal(picks.channels.has('/@beta'), false);
  assert.equal(Core.isPicked(picks, collab), false);
});
