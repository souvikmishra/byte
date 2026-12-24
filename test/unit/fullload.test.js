'use strict';
// Full load (KIV-7): when it stops, and what it says.
const test = require('node:test');
const assert = require('node:assert/strict');
const Core = require('../../lib/core.js');
const { FULL_LOAD: L } = Core;
const start = (over = {}) => Core.fullLoadStart({ cards: 24, videos: 24, now: 0, ...over });
const look = (load, over = {}) => Core.fullLoadStep(load, { cards: load.cards, videos: load.videos, more: true, hidden: false, now: 500, ...over });

test('pauses at the next thousand, never within half a step of where it started', () => {
  assert.deepEqual([0, 24, 500, 501, 990, 1000, 1500, 1600].map(Core.fullLoadLimit), [1000, 1000, 1000, 2000, 2000, 2000, 2000, 3000]);
  assert.equal(look(start(), { cards: 999, videos: 999 }).phase, 'busy');
  assert.equal(look(start(), { cards: 1010, videos: 1000 }).phase, 'paused');
});
test('ends only once the load-more element stays away', () => {
  const once = look(start(), { more: false });
  assert.equal(once.phase, 'busy');
  assert.equal(look(once).gone, 0, 'it came back: a batch was swapped in');
  assert.equal(look(once, { more: false }).phase, 'done');
});
test('a stall is no new videos for STALL_MS, in a visible tab', () => {
  assert.equal(look(start(), { now: L.STALL_MS - 1 }).phase, 'busy');
  assert.equal(look(start(), { now: L.STALL_MS }).phase, 'stalled');
  const away = look(start(), { now: 60000, hidden: true });
  assert.equal(away.phase, 'busy');
  assert.equal(look(away, { now: 60500 }).phase, 'busy', 'the clock restarts on return');
  assert.equal(look(start(), { cards: 48, videos: 48, now: L.STALL_MS }).phase, 'busy');
});
test('a feed that got shorter was swapped by YouTube: back to the start', () => {
  assert.equal(look(start(), { cards: 10, videos: 10 }).phase, 'idle');
});
test('words: what the loading screen says in every phase', () => {
  const v = (phase, videos = 1200) => Core.fullLoadView(phase, { videos });
  assert.equal(v('busy').lead.join(''), '1,200 found so far');
  assert.equal(v('stopped').lead.join(''), 'Stopped. 1,200 so far.');
  assert.equal(v('paused').lead.join(''), 'Paused at 1,200.');
  assert.equal(v('stalled').lead.join(''), 'YouTube stopped at 1,200.');
  assert.equal(v('done').lead.join(''), 'That\u2019s all 1,200.');
  assert.equal(v('done', 1).say, 'Whole feed loaded, 1 video');
  assert.equal(v('idle').say, '');
});
test('the pin keeps the load-more element on screen, out of the way', () => {
  const css = Core.buildFullLoadCSS();
  assert.ok(css.startsWith(L.MORE));
  for (const rule of ['position: fixed', 'width: 1px', 'opacity: 0', 'pointer-events: none']) assert.ok(css.includes(rule));
  assert.ok(!css.includes('display: none'), 'YouTube loads only what has a box');
});
