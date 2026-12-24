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
  for (const phase of ['idle', 'paused', 'stalled', 'stopped']) assert.equal(v(phase).button.label, 'Tools');
  assert.equal(v('idle', false).button.label, 'Tools', 'the map is there with nothing left to load');
  assert.deepEqual([v('busy').button.label, v('busy').pill.lead, v('busy').pill.rest], ['Stop', '1,000 videos', '1 channel']);
  assert.deepEqual([v('paused').pill.label, v('stopped').pill], ['Keep loading', null]);
  assert.equal(v('stalled').pill.lead, 'YouTube stopped loading');
  assert.equal(v('done', false).button.label, 'Whole feed');
});
test('the flight spring starts where it is at the speed it has, and settles', () => {
  for (const spring of [L.FLY_X, L.FLY_Y]) {
    const start = Core.springAt(100, -30, spring, 0);
    assert.ok(start.x === 100 && Math.abs(start.v + 30) < 1e-9);
    let past = 0;
    for (let t = 0; t < 1.5; t += 0.01) {
      const p = Core.springAt(100, 0, spring, t), h = 1e-5;
      assert.ok(Math.abs((Core.springAt(100, 0, spring, t + h).x - p.x) / h - p.v) < 1, `speed at ${t}`);
      past = Math.min(past, p.x);
    }
    assert.ok(past > -2, 'it settles, it does not wobble');
    assert.ok(Math.abs(Core.springAt(100, 0, spring, 1.5).x) < 0.01);
  }
  const { frames, duration } = Core.flightFrames({ x: 494, y: -600, s: -0.2, vx: 0, vy: 0, vs: 0 });
  assert.equal(frames[0].transform, 'translate(494.00px, -600.00px) scale(0.8000)');
  assert.equal(frames.at(-1).transform, 'none');
  assert.ok(duration > 350 && duration < 900, `${duration} ms`);
});
test('the pin keeps the load-more element on screen, out of the way', () => {
  const css = Core.buildFullLoadCSS();
  assert.ok(css.startsWith(L.MORE));
  for (const rule of ['position: fixed', 'width: 1px', 'opacity: 0', 'pointer-events: none']) assert.ok(css.includes(rule));
  assert.ok(!css.includes('display: none'), 'YouTube loads only what has a box');
});
