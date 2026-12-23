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
test('words: the button and the pill in every phase', () => {
  const v = (phase, more = true) => Core.fullLoadView(phase, { videos: 1000, channels: 1, more });
  assert.equal(v('idle').button.label, 'Load all');
  assert.equal(v('idle', false).button, null);
  assert.deepEqual([v('busy').button.label, v('busy').pill.lead, v('busy').pill.rest], ['Stop', '1,000 videos', '1 channel']);
  assert.deepEqual([v('paused').button.label, v('paused').pill.label, v('stopped').button.label, v('stopped').pill], ['Keep loading', 'Keep loading', 'Keep loading', null]);
  assert.equal(v('stalled').pill.lead, 'YouTube stopped loading');
  assert.equal(v('done', false).button.label, 'Whole feed');
});
test('the flight spring lands without overshoot, whatever the frame rate, and can turn back', () => {
  for (const dt of [1 / 120, 1 / 60, 0.2]) {
    let s = { x: 0, v: 0 }, top = 0;
    for (let t = 0; t < 1.2; t += dt) { s = Core.springStep(s, 1, L.FLY_Y, dt); top = Math.max(top, s.x); }
    assert.ok(Math.abs(s.x - 1) < 0.001 && top <= 1, `dt ${dt}`);
  }
  let s = { x: 0, v: 0 };
  for (let i = 0; i < 10; i++) s = Core.springStep(s, 1, 11, 1 / 60);
  const turned = Core.springStep(s, 0, 11, 1 / 240);
  assert.ok(turned.x > s.x, 'it keeps its speed for a moment instead of snapping back');
});
test('the pin keeps the load-more element on screen, out of the way', () => {
  const css = Core.buildFullLoadCSS();
  assert.ok(css.startsWith(L.MORE));
  for (const rule of ['position: fixed', 'width: 1px', 'opacity: 0', 'pointer-events: none']) assert.ok(css.includes(rule));
  assert.ok(!css.includes('display: none'), 'YouTube loads only what has a box');
});
