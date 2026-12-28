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
    { act: 'stop', channel: '/@a', ids: ['a1', 'a2'], press: ['a1', 'a2'] }, ...['b1', 'c1', 'b2', 'x'].map(id => ({ act: 'less', ids: [id], press: [id] })),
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
  for (const v of feed.slice(0, 3)) Core.pickVideo(p, v);
  assert.equal(as(), 'less less less -', 'not the channel after all, but its videos');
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
  assert.equal(say('hold', { less: 1 }), '1 video gone YouTube isn\u2019t told yet');
  assert.equal(say('hold', { less: 2, stop: 1, waiting: true }), '2 videos and 1 channel gone The clock is waiting');
  assert.equal(say('work', { told: 3, jobs: 9 }), 'Telling YouTube 3 of 9');
  assert.equal(say('halt', { less: 1, back: 5 }), 'Stopped. 5 videos came back. YouTube knows: not interested in 1 video.');
  assert.equal(say('halt', { back: 1 }), 'Stopped. 1 video came back. YouTube was told nothing.');
  assert.equal(say('done', { less: 2, stop: 1 }), 'YouTube knows Not interested in 2 videos, don\u2019t recommend 1 channel');
  assert.equal(say('done', { stop: 1, back: 1 }), 'YouTube didn\u2019t take 1 video. It\u2019s back. YouTube knows: don\u2019t recommend 1 channel.');
});

// ── Several channels on one video (KIV-118) ──
const ID = c => `UC${c.repeat(22)}`, CODE = 'AB9zfp' + 'x'.repeat(60);
const joint = [{ id: 'j1', channel: '/@a', owners: ['/@a', '/@b', '/@c'], several: true }, { id: 'a1', channel: '/@a' }, { id: 'b1', channel: '/@b' }, { id: 'j2', channel: '/@d', owners: ['/@d', '/@c'], several: true }];
test('each channel of a video is picked by itself', () => {
  const p = Core.curatePicks(), on = () => joint.filter(v => Core.isPicked(p, v)).map(v => v.id).join(' ');
  Core.pickChannel(p, '/@c', joint);
  assert.equal(on(), 'j1 j2', 'every video it is on');
  Core.pickChannel(p, '/@b', joint);
  assert.deepEqual([...p.channels], ['/@c', '/@b'], 'and the other one stays picked');
  Core.pickChannel(p, '/@c', joint);
  assert.equal(on(), 'j1 b1');
  Core.pickVideo(p, joint[0]);
  assert.deepEqual([[...p.channels], Core.pickedAs(p, joint[0]), on()], [[], 'less', 'j1'], '\u201cNot interested\u201d is about the video, so no channel goes');
  Core.pickChannel(p, '/@b', joint);
  assert.equal(Core.pickedAs(p, joint[0]), 'stop');
  assert.equal(p.videos.size, 0);
  Core.unpickVideos(p, [joint[0]]);
  assert.equal(on(), '');
});
test('a guest is never pressed for on somebody else\u2019s menu', () => {
  assert.deepEqual(Core.curatePlan(joint, new Set(['j1']), new Set(['/@b', '/@c'])), [
    { act: 'stop', channel: '/@b', ids: ['j1', 'b1'], press: ['b1'] },
    { act: 'stop', channel: '/@c', ids: ['j1', 'j2'], press: [] },
  ]);
  assert.deepEqual(Core.curatePlan(joint, new Set(), new Set(['/@a']))[0].press, ['a1', 'j1'], 'the first channel: its own video before the shared one');
});
test('a video comes back only when YouTube heard nothing about it', () => {
  const jobs = Core.curatePlan(joint, new Set(), new Set(['/@b', '/@c']));
  jobs[0].told = true;
  assert.deepEqual(Core.curateBack(jobs), ['j2']);
  jobs[1].told = true;
  assert.deepEqual(Core.curateBack(jobs), []);
});
test('what YouTube says about a card\u2019s channels is checked before it is used', () => {
  const one = (c, more) => ({ name: `Name ${c}`, url: `/@${c}`, id: ID(c), pic: 'https://yt3.ggpht.com/x', ...more });
  assert.deepEqual(Core.curatePeople([one('a'), one('b', { url: undefined, pic: 'javascript:alert(1)' })]), [{ key: '/@a', name: 'Name a', id: ID('a'), pic: 'https://yt3.ggpht.com/x' }, { key: `/channel/${ID('b')}`, name: 'Name b', id: ID('b'), pic: '' }]);
  for (const bad of [null, [], [one('a')], [one('a'), one('b', { id: 'nope' })], [one('a'), one('b', { name: '' })], [one('a'), one('a')], [one('a'), null]]) assert.deepEqual(Core.curatePeople(bad), []);
  assert.equal(Core.curatePeople([one('a'), one('b', { url: 'https://elsewhere.example/' })])[1].key, `/channel/${ID('b')}`);
});
const entry = (icon, code) => ({ listItemViewModel: { leadingImage: { sources: [{ clientResource: { imageName: icon } }] }, rendererContext: { commandContext: { onTap: { innertubeCommand: { feedbackEndpoint: { feedbackToken: code } } } } } } });
const lockup = (id, owners, code = CODE) => ({ lockupViewModel: { contentId: id, contentType: 'LOCKUP_CONTENT_TYPE_VIDEO', metadata: { lockupMetadataViewModel: { image: { who: owners.map(o => ({ browseId: o })) }, menuButton: { items: [entry('HIDE', 'h'.repeat(60)), entry('REMOVE', code)] } } } } });
test('a channel\u2019s code comes only from a video that is its alone', () => {
  const A = ID('a'), B = ID('b'), mine = ['aaaaaaaaaaa', 'bbbbbbbbbbb'], find = (...ls) => Core.channelCode({ x: ls }, A, mine);
  assert.equal(find(lockup('ccccccccccc', [B], 'z'.repeat(60)), lockup('aaaaaaaaaaa', [A])), CODE);
  assert.equal(find(lockup('aaaaaaaaaaa', [A, B])), '', 'made with someone else: whose code it is can\u2019t be told');
  assert.equal(find(lockup('ccccccccccc', [A])), '', 'not on the channel\u2019s own page');
  assert.equal(find(lockup('aaaaaaaaaaa', [B])), '', 'the list says another channel');
  assert.equal(find(lockup('aaaaaaaaaaa', [A], '<script>')), '', 'not a code');
  assert.equal(find(), '');
  assert.equal(Core.channelCode(null, A, mine), '');
  assert.deepEqual(Core.channelVideos({ x: [lockup('aaaaaaaaaaa', [A]), lockup('bbbbbbbbbbb', [A]), lockup('aaaaaaaaaaa', [A])] }), mine);
  assert.deepEqual(Core.channelVideos(null), []);
});
test('the data in a YouTube page', () => {
  assert.deepEqual(Core.pageData('<script>var ytInitialData = {"a":"<\\/script>"};</script>'), { a: '</script>' });
  for (const bad of ['', null, 'var ytInitialData = {"a":1}', 'var ytInitialData = {broken;</script>']) assert.equal(Core.pageData(bad), null);
});
test('it says which channel YouTube couldn\u2019t be told about', () => {
  const say = o => Core.curateSay('done', o).join(' ');
  assert.equal(say({ stop: 1, missed: ['Copper Studio'] }), 'Couldn\u2019t tell YouTube about Copper Studio. It stays. YouTube knows: don\u2019t recommend 1 channel.');
  assert.equal(say({ back: 2, missed: ['A', 'B'] }), 'Couldn\u2019t tell YouTube about 2 channels. They stay. YouTube was told nothing.');
});
