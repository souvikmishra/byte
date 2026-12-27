'use strict';
// Curate (KIV-3): the Undo clock, what gets pressed, and the words.
const test = require('node:test');
const assert = require('node:assert/strict');
const Core = require('../../lib/core.js');
const { CURATE: C } = Core;
const EN = { less: 'Not interested', stop: 'Don\'t recommend channel' };

test('the Undo clock gives its whole 8 seconds', () => {
  let clock = Core.undoStart(1000), ticks = 0;
  for (let now = 1000; clock.left > 0; ticks++) clock = Core.undoStep(clock, now += C.UNDO.TICK_MS, false);
  assert.equal(ticks * C.UNDO.TICK_MS, 8000);
});
test('waiting really stops it, however long, and costs nothing after', () => {
  let clock = Core.undoStep(Core.undoStart(0), 50, false);
  for (let now = 100; now <= 600000; now += 50) clock = Core.undoStep(clock, now, true);
  assert.equal(clock.left, 7950);
  assert.equal(Core.undoStep(clock, 600050, false).left, 7900);
});
test('a frozen page, a sleeping laptop or a clock set back cannot use it up', () => {
  const slept = Core.undoStep(Core.undoStart(0), 3600000, false);
  assert.equal(slept.left, 8000 - C.UNDO.MAX_STEP);
  assert.equal(Core.undoStep(Core.undoStart(5000), 0, false).left, 8000);
});

const videos = [['a1', '/@a'], ['b1', '/@b'], ['a2', '/@a'], ['c1', '/@c'], ['b2', '/@b'], ['x', '']].map(([id, channel]) => ({ id, channel }));
test('one press stops a channel; everything else is one per video', () => {
  assert.deepEqual(Core.curatePlan(videos, new Set(['a1', 'b1', 'b2', 'c1', 'x']), new Set(['/@a'])), [
    { act: 'stop', ids: ['a1', 'a2'] }, { act: 'less', ids: ['b1'] }, { act: 'less', ids: ['c1'] }, { act: 'less', ids: ['b2'] }, { act: 'less', ids: ['x'] },
  ]);
  assert.deepEqual(Core.curatePlan(videos, new Set(), new Set([''])), [], 'a video without a channel belongs to none');
});

const menu = ['Add to queue', 'Save to Watch later', 'Not interested', 'Don\'t recommend channel', 'Report'].map(text => ({ text, path: '' }));
test('the menu entry is found by its words, or by its icon, or not at all', () => {
  assert.equal(Core.curateEntry(menu, 'less', EN), 2);
  assert.equal(Core.curateEntry(menu, 'stop', { ...EN, stop: 'Don\u2019t  recommend channel' }), 3, 'either apostrophe');
  const german = [{ text: 'Teilen', path: 'M1' }, { text: 'Kein Interesse', path: C.ACTS.less.path }, { text: 'Kanal nicht empfehlen', path: C.ACTS.stop.path }];
  assert.equal(Core.curateEntry(german, 'less', EN), 1);
  assert.equal(Core.curateEntry(german, 'stop', EN), 2);
  assert.equal(Core.curateEntry(german.slice(0, 1), 'less', EN), -1);
  assert.equal(Core.curateEntry([...menu, menu[2]], 'less', EN), -1, 'two of them: not sure, so neither');
  assert.equal(Core.curateEntry([{ text: 'Not interested in this ad', path: '' }], 'less', EN), -1);
});
test('YouTube\u2019s own words come from the page', () => {
  const item = (title, icon) => `{"listItemViewModel":{"title":{"content":${JSON.stringify(title)}},"leadingImage":{"sources":[{"clientResource":{"imageName":"${icon}"}}]}}}`;
  assert.deepEqual(Core.curateLabels(`var ytInitialData = {"x":[${item('Teilen', 'SHARE')},${item('Kein "Interesse"', 'HIDE')},${item('Kanal nicht empfehlen', 'REMOVE')},${item('Anders', 'HIDE')}]};`), { less: 'Kein "Interesse"', stop: 'Kanal nicht empfehlen' });
  assert.deepEqual(Core.curateLabels('nothing here'), EN);
  assert.deepEqual(Core.curateLabels(null), EN);
});

test('groups are the map\u2019s, for what the cards say', () => {
  const card = (o = {}) => ({ channel: '/@a', seconds: 900, views: 9e5, days: 10, watched: null, ...o });
  const feed = [card({ watched: 40 }), card({ seconds: 100 }), card({ days: 900 }), card({ views: 12 }), card()];
  assert.deepEqual(Core.curateGroups(feed), [{ id: 'half', name: 'Half-watched', ids: [0] }, { id: 'oldest', name: 'Oldest', ids: [2] }, { id: 'short', name: 'Short ones', ids: [1] }, { id: 'hidden', name: 'Hidden', ids: [3] }]);
  assert.deepEqual(Core.curateGroups([]), []);
});
test('a click changes what was clicked and nothing else, however much groups share', () => {
  // old: a b c; hidden: a b; half: b d; short: a b c d. Turning off half used to turn off all of them.
  const feed = ['a', 'b', 'c', 'd', 'e'].map(id => ({ id, channel: id < 'c' ? '/@x' : '/@y' })), groups = { oldest: ['a', 'b', 'c'], hidden: ['a', 'b'], half: ['b', 'd'], short: ['a', 'b', 'c', 'd'] };
  const p = Core.curatePicks(), on = () => feed.filter(v => Core.isPicked(p, v)).map(v => v.id).join(''), press = id => Core.pickGroup(p, id, groups[id]), pressed = () => [...p.groups.keys()].join(' ');
  for (const id of Object.keys(groups)) press(id);
  assert.equal(on(), 'abcd');
  press('short');
  assert.equal(pressed(), 'oldest hidden half');
  assert.equal(on(), 'abcd', 'the others still hold them');
  press('half');
  assert.equal(on(), 'abc');
  Core.pickVideo(p, feed[1]);
  assert.equal(on(), 'ac');
  assert.equal(pressed(), 'oldest hidden');
  press('half');
  assert.equal(on(), 'abcd', 'a group you click is all there');
  press('half');
  press('hidden');
  press('oldest');
  assert.equal(on(), '');
  press('hidden');
  Core.unpickVideos(p, feed.slice(0, 2));
  assert.equal(pressed(), '', 'a group with nothing left is off');
});
test('each video is picked for one of the two choices, and the last thing said counts', () => {
  const feed = ['a1', 'a2', 'a3', 'b1'].map(id => ({ id, channel: `/@${id[0]}` })), p = Core.curatePicks(), as = () => feed.map(v => Core.pickedAs(p, v) || '-').join(' ');
  Core.pickVideo(p, feed[0]);
  assert.equal(as(), 'less - - -');
  Core.pickChannel(p, '/@a', feed);
  assert.equal(as(), 'stop stop stop -');
  Core.pickChannel(p, '/@a', feed);
  assert.equal(as(), '- - - -', 'taken back is taken back');
  Core.pickChannel(p, '/@a', feed);
  Core.pickVideo(p, feed[1]);
  assert.equal(as(), '- less - -', 'not interested in one: only that one, the channel stays');
  Core.pickVideo(p, feed[1]);
  assert.equal(as(), '- - - -');
  Core.pickChannel(p, '/@a', feed);
  Core.pickInstead(p, '/@a', feed);
  assert.equal(as(), 'less less less -');
  Core.pickGroup(p, 'old', ['a1', 'b1']);
  Core.pickChannel(p, '/@a', feed);
  assert.equal(as(), 'stop stop stop less', 'a group is about its videos; the channel wins');
  Core.unpickVideos(p, feed.slice(0, 3));
  assert.equal(as(), '- - - less', 'kept on Home, also out of the group');
});
test('any text becomes one CSS string', () => {
  assert.equal(Core.cssString('Kein Interesse'), '"Kein Interesse"');
  assert.equal(Core.cssString('Don\u2019t'), '"Don\u2019t"');
  assert.equal(Core.cssString('"; } </style>\\\n'), '"\\22 \\3b  \\7d  \\3c \\2f style\\3e \\5c \\a "');
});
test('words', () => {
  const say = (stage, o) => Core.curateSay(stage, o).join(' ');
  assert.equal(Core.curateLine('less', 1), 'Only that video goes. Its channel stays.');
  assert.equal(Core.curateLine('less', 2), 'Only these videos go. Their channels stay.');
  assert.equal(Core.curateLine('stop', 0), 'The channel leaves Home. Subscriptions stay.');
  assert.equal(Core.curateLine('stop', 3), 'The channels leave Home. Subscriptions stay.');
  assert.equal(Core.curateCount({ less: 1, stop: 2 }), '1 video and 2 channels');
  assert.equal(Core.curateCount({ stop: 1 }), '1 channel');
  assert.equal(say('hold', { less: 1 }), '1 video gone from Home. YouTube isn\u2019t told yet. Pointing here stops the clock.');
  assert.equal(say('hold', { less: 2, stop: 1, waiting: true }), '2 videos and 1 channel gone from Home. YouTube isn\u2019t told yet. The clock is waiting for you.');
  assert.equal(say('work', { told: 3, jobs: 9 }), 'Telling YouTube 3 of 9');
  assert.equal(say('halt', { less: 1, back: 5 }), 'Stopped. 5 videos came back. YouTube was told: not interested in 1 video.');
  assert.equal(say('halt', { back: 1 }), 'Stopped. 1 video came back. YouTube was told nothing.');
  assert.equal(say('done', { less: 2, stop: 1 }), 'YouTube was told: not interested in 2 videos, don\u2019t recommend 1 channel. To undo later, clear all your feedback in');
  assert.equal(say('done', { stop: 1, back: 1 }), 'YouTube didn\u2019t take 1 video. It\u2019s back. YouTube was told: don\u2019t recommend 1 channel.');
});
