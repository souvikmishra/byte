'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Core = require('../../lib/core.js');

const base = { hideShorts: false, hidePromos: false, hideThumbs: false, channelBar: false, gridColumns: 3,
  miniplayer: true, startSubs: true };
const withState = (o) => Object.assign({}, base, o);

test('MOTION is frozen, durations are 100-400ms, EASE matches popup.css --ease', () => {
  assert.ok(Object.isFrozen(Core.MOTION));
  for (const k of ['HIDE_MS', 'SHOW_MS', 'FLIP_MS', 'UNFOLD_MS', 'FOLD_MS', 'TINT_MS']) {
    assert.ok(Core.MOTION[k] >= 100 && Core.MOTION[k] <= 400, k);
  }
  assert.equal(Core.MOTION.ANIM_ID, 'byte-motion');
  const css = fs.readFileSync(path.join(__dirname, '../../popup/popup.css'), 'utf8');
  const declared = /--ease:\s*([^;]+);/.exec(css)[1];
  const norm = (s) => s.replace(/\s+/g, '');
  assert.equal(norm(Core.MOTION.EASE), norm(declared));
});

test('MOTION_SELECTORS.flip names the grid items and sections', () => {
  assert.ok(Object.isFrozen(Core.MOTION_SELECTORS));
  assert.deepEqual(Core.MOTION_SELECTORS.flip, [
    'ytd-rich-grid-renderer #contents > ytd-rich-item-renderer',
    'ytd-rich-grid-renderer #contents > ytd-rich-section-renderer']);
});

test('diffState: identical states and a null prev give no changes', () => {
  assert.deepEqual(Core.diffState(base, withState({})), []);
  assert.deepEqual(Core.diffState(null, base), []);
});

test('diffState: each feature, with its direction', () => {
  const one = (o) => Core.diffState(base, withState(o));
  assert.deepEqual(one({ hideShorts: true }), [{ feature: 'shorts', dir: 'hide' }]);
  assert.deepEqual(one({ hidePromos: true }), [{ feature: 'promos', dir: 'hide' }]);
  assert.deepEqual(one({ hideThumbs: true }), [{ feature: 'thumbs', dir: 'hide' }]);
  assert.deepEqual(one({ channelBar: true }), [{ feature: 'channelBar', dir: 'show' }]);
  const on = withState({ hideShorts: true, channelBar: true });
  assert.deepEqual(Core.diffState(on, base), [
    { feature: 'channelBar', dir: 'hide' }, { feature: 'shorts', dir: 'show' }]);
});

test('diffState: grid 3 to 4 and 3 to null (and back)', () => {
  assert.deepEqual(Core.diffState(base, withState({ gridColumns: 4 })), [{ feature: 'grid', dir: 'move', from: 3, to: 4 }]);
  assert.deepEqual(Core.diffState(base, withState({ gridColumns: null })), [{ feature: 'grid', dir: 'move', from: 3, to: null }]);
  assert.deepEqual(Core.diffState(withState({ gridColumns: null }), base), [{ feature: 'grid', dir: 'move', from: null, to: 3 }]);
});

test('diffState ignores miniplayer and startSubs', () => {
  assert.deepEqual(Core.diffState(base, withState({ miniplayer: false, startSubs: false })), []);
});

test('diffState: Subscriptions headers commit instantly (no fade of the shelf they mark)', () => {
  assert.deepEqual(Core.diffState(withState({ subHeaders: true }), withState({ subHeaders: false })), []);
});

test('diffState: pause reports every change, in fixed order', () => {
  const on = withState({ hideShorts: true, hidePromos: true, hideThumbs: true, channelBar: true, gridColumns: 5 });
  const off = withState({ hideShorts: false, hidePromos: false, hideThumbs: false, channelBar: false, gridColumns: null,
    miniplayer: false, startSubs: false });
  assert.deepEqual(Core.diffState(on, off), [
    { feature: 'channelBar', dir: 'hide' },
    { feature: 'shorts', dir: 'show' },
    { feature: 'promos', dir: 'show' },
    { feature: 'thumbs', dir: 'show' },
    { feature: 'grid', dir: 'move', from: 5, to: null }]);
  assert.deepEqual(Core.diffState(off, on).map(c => c.feature), ['channelBar', 'shorts', 'promos', 'thumbs', 'grid']);
});

test('diffState: pausing the install defaults reports exactly what pause turns off', () => {
  const s = Core.readSettings({});
  const a = Core.effectiveState(s);
  const b = Core.effectiveState(Object.assign({}, s, { paused: true }));
  assert.deepEqual(Core.diffState(a, b), [
    { feature: 'channelBar', dir: 'hide' },
    { feature: 'shorts', dir: 'show' },
    { feature: 'promos', dir: 'show' },
    { feature: 'grid', dir: 'move', from: 3, to: null }]);
  assert.deepEqual(Core.diffState(b, a).map(c => c.dir), ['show', 'hide', 'hide', 'move']);
});

test('motionMode: only a visible, motion-allowed storage change animates', () => {
  for (const trigger of ['init', 'navigate', 'compare', 'storage']) {
    for (const reducedMotion of [false, true]) {
      for (const hidden of [false, true]) {
        const want = trigger === 'storage' && !reducedMotion && !hidden ? 'animate' : 'instant';
        assert.equal(Core.motionMode({ trigger, reducedMotion, hidden }), want, `${trigger} ${reducedMotion} ${hidden}`);
      }
    }
  }
});

test('inView: edges of the band', () => {
  const r = (top, height = 100) => ({ top, bottom: top + height, left: 0, right: 100, width: 100, height });
  assert.equal(Core.inView(r(0), 800, 200), true);
  assert.equal(Core.inView(r(999), 800, 200), true);
  assert.equal(Core.inView(r(1000), 800, 200), false);
  assert.equal(Core.inView(r(-299), 800, 200), true);
  assert.equal(Core.inView(r(-300), 800, 200), false);
  assert.equal(Core.inView({ top: 10, bottom: 10, left: 0, right: 0, width: 0, height: 0 }, 800, 200), false);
});

test('flipDelta: null, translate, scale', () => {
  const rc = (left, top, width, height) => ({ left, top, width, height });
  assert.equal(Core.flipDelta(rc(0, 0, 0, 0), rc(0, 0, 100, 100), { scale: true }), null);
  assert.equal(Core.flipDelta(rc(0, 0, 100, 100), rc(0, 0, 100, 0), {}), null);
  assert.equal(Core.flipDelta(rc(10, 10, 100, 100), rc(10.5, 10.5, 100, 100), {}), null);
  assert.deepEqual(Core.flipDelta(rc(10, 20, 100, 100), rc(50, 70, 100, 100), {}), { dx: -40, dy: -50, s: 1 });
  assert.deepEqual(Core.flipDelta(rc(0, 0, 200, 100), rc(0, 0, 100, 50), { scale: true }), { dx: 0, dy: 0, s: 2 });
  assert.deepEqual(Core.flipDelta(rc(0, 0, 200, 100), rc(5, 0, 100, 50), { scale: false }), { dx: -5, dy: 0, s: 1 });
});

test('flipDelta without scale: a size-only change is nothing to animate', () => {
  const rc = (left, top, width, height) => ({ left, top, width, height });
  assert.equal(Core.flipDelta(rc(0, 0, 200, 100), rc(0, 0, 100, 50), { scale: false }), null);
  assert.equal(Core.flipDelta(rc(0, 0, 200, 100), rc(0.5, 0.5, 100, 50), {}), null);
});

const box = { height: 80, marginTop: 8, marginBottom: 12, paddingTop: 4, paddingBottom: 6, borderTopWidth: 1, borderBottomWidth: 2 };

test('collapseKeyframes: starts at the measurement, ends at zero', () => {
  const [a, mid, z] = Core.collapseKeyframes(box);
  assert.equal(a.offset, 0);
  assert.equal(a.height, '80px');
  assert.equal(a.marginTop, '8px');
  assert.equal(a.marginBottom, '12px');
  assert.equal(a.paddingTop, '4px');
  assert.equal(a.paddingBottom, '6px');
  assert.equal(a.borderTopWidth, '1px');
  assert.equal(a.borderBottomWidth, '2px');
  assert.equal(a.opacity, 1);
  assert.equal(mid.offset, 0.6);
  assert.equal(mid.opacity, 0);
  assert.equal(z.offset, 1);
  for (const k of ['height', 'marginTop', 'marginBottom', 'paddingTop', 'paddingBottom', 'borderTopWidth', 'borderBottomWidth']) {
    assert.equal(z[k], '0px', k);
  }
  assert.equal(z.opacity, 0);
  assert.equal(z.transform, 'translateY(-4px) scale(.98)');
  for (const f of [a, z]) { assert.equal(f.overflow, 'hidden'); assert.equal(f.boxSizing, 'border-box'); }
});

test('expandKeyframes mirrors collapse; opacity stays 0 until offset .4', () => {
  const [z, mid, a] = Core.expandKeyframes(box);
  assert.equal(z.offset, 0);
  assert.equal(z.height, '0px');
  assert.equal(z.opacity, 0);
  assert.equal(mid.offset, 0.4);
  assert.equal(mid.opacity, 0);
  assert.equal(a.offset, 1);
  assert.equal(a.height, '80px');
  assert.equal(a.borderBottomWidth, '2px');
  assert.equal(a.opacity, 1);
  assert.equal(a.transform, 'none');
  for (const f of [z, a]) { assert.equal(f.overflow, 'hidden'); assert.equal(f.boxSizing, 'border-box'); }
});

test('fadeKeyframes: out and in are mirror images, scaled from MOTION.SCALE_FROM', () => {
  const gone = { opacity: 0, transform: `scale(${Core.MOTION.SCALE_FROM})` };
  assert.equal(gone.transform, 'scale(0.96)');
  assert.deepEqual(Core.fadeKeyframes('out'), [{ opacity: 1, transform: 'none' }, gone]);
  assert.deepEqual(Core.fadeKeyframes('in'), [gone, { opacity: 1, transform: 'none' }]);
});

test('fadeKeyframes for rows: a 4px lift, never a scale (wide rows would move their edges)', () => {
  const out = Core.fadeKeyframes('out', { row: true });
  assert.deepEqual(out, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-4px)' }]);
  assert.deepEqual(Core.fadeKeyframes('in', { row: true }), [out[1], out[0]]);
  for (const f of [...out, ...Core.fadeKeyframes('in', { row: true })]) assert.doesNotMatch(f.transform, /scale\(/);
  assert.match(Core.fadeKeyframes('out', { row: false })[1].transform, /scale\(/);
});

test('flipScaleTooLarge: uniform FLIP scale is kept within MOTION.MAX_FLIP_SCALE either way', () => {
  assert.equal(Core.MOTION.MAX_FLIP_SCALE, 1.5);
  assert.equal(Core.flipScaleTooLarge(1), false);
  assert.equal(Core.flipScaleTooLarge(1.5), false);
  assert.equal(Core.flipScaleTooLarge(1 / 1.5), false);
  assert.equal(Core.flipScaleTooLarge(1.51), true);
  assert.equal(Core.flipScaleTooLarge(0.66), true);
});
