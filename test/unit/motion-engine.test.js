'use strict';

// The motion engine in content.js, run in a vm against a stub page: one Shorts
// shelf in view, Element.animate that records cancel(), and fake timers. The
// log shows the order of commits (Shorts style added/removed) and cancels.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Core = require('../../lib/core.js');

const root = path.join(__dirname, '../..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const manifest = JSON.parse(read('manifest.json'));

function stubPage({ hideShorts, reduced = false }) {
  const log = [];
  const anims = [];
  const timers = [];
  const styles = new Map();
  let stored = { byte_hide_shorts: hideShorts };
  let onChanged = null;
  let onConnect = null;

  const rect = { top: 100, bottom: 300, left: 0, right: 1000, width: 1000, height: 200 };
  const shelf = {
    id: '', parentElement: null, offsetHeight: 200,
    getBoundingClientRect: () => rect,
    closest: () => null,
    animate(keyframes, opts) {
      const a = { id: opts.id, fill: opts.fill, cancelled: false, cancel() { this.cancelled = true; log.push('cancel'); } };
      anims.push(a);
      log.push('animate');
      return a;
    },
  };
  const shelfSelector = Core.HIGHLIGHT_SELECTORS.shorts[0];

  const document = {
    head: { appendChild: el => { styles.set(el.id, el); if (el.id === 'byte-style') log.push('commit:hidden'); } },
    documentElement: { animate() {} },
    hidden: false,
    getElementById: id => styles.get(id) || null,
    createElement: () => {
      const el = { remove() { styles.delete(el.id); if (el.id === 'byte-style') log.push('commit:shown'); } };
      return el;
    },
    querySelector: () => null,
    querySelectorAll: sel => (sel === shelfSelector ? [shelf] : []),
    addEventListener: () => {},
  };
  const chrome = {
    storage: {
      local: { get: (keys, cb) => cb(stored), set: () => {} },
      onChanged: { addListener: fn => { onChanged = fn; } },
    },
    runtime: { onMessage: { addListener: () => {} }, onConnect: { addListener: fn => { onConnect = fn; } } },
  };
  class MutationObserver { observe() {} disconnect() {} }
  const ctx = vm.createContext({
    document, chrome, MutationObserver,
    location: { pathname: '/', search: '', hash: '', hostname: 'www.youtube.com' },
    matchMedia: () => ({ matches: reduced }),
    getComputedStyle: () => ({}),
    innerHeight: 900,
    innerWidth: 1400,
    setTimeout: (fn, ms) => { const t = { fn, ms, done: false }; timers.push(t); return t; },
    clearTimeout: t => { if (t) t.done = true; },
  });
  ctx.globalThis = ctx;
  for (const f of manifest.content_scripts[0].js.filter(x => !x.startsWith('dev/'))) vm.runInContext(read(f), ctx, { filename: f });

  return {
    log, anims,
    // Motion timers only: the health check's run (runHealth) and the far cards' height
    // (measureFar) are scheduled after a commit.
    pending: () => timers.filter(t => !t.done && !['runHealth', 'measureFar'].includes(t.fn.name)),
    // Runs due timers (in order) until none is left.
    flush() {
      for (let t; (t = timers.find(x => !x.done));) { t.done = true; t.fn(); }
    },
    set(hide) {
      stored = { byte_hide_shorts: hide };
      onChanged({ byte_hide_shorts: { newValue: hide } }, 'local');
    },
    connect() {
      const listeners = { msg: null, gone: null };
      onConnect({
        name: 'byte-popup',
        onMessage: { addListener: fn => { listeners.msg = fn; } },
        onDisconnect: { addListener: fn => { listeners.gone = fn; } },
      });
      return { send: m => listeners.msg(m), close: () => listeners.gone() };
    },
  };
}

test('engine: a storage hide fades first and commits only when HIDE_MS ends', () => {
  const page = stubPage({ hideShorts: false });
  page.log.length = 0;
  page.set(true);
  assert.deepEqual(page.log, ['animate'], 'leaving animation started, nothing committed yet');
  assert.equal(page.anims[0].id, 'byte-motion');
  assert.equal(page.anims[0].fill, 'forwards');
  assert.deepEqual(page.pending().map(t => t.ms), [Core.MOTION.HIDE_MS]);
  page.flush();
  assert.deepEqual(page.log, ['animate', 'commit:hidden', 'cancel'], 'commit, then cancel, in the same task');
  assert.equal(page.pending().length, 0, 'motion ended');
});

test('engine: a storage change mid-phase-A commits before it cancels, then moves on', () => {
  const page = stubPage({ hideShorts: false });
  page.set(true);
  page.log.length = 0;
  page.set(false); // user flips it back while Shorts are still fading out
  assert.deepEqual(page.log.slice(0, 3), ['commit:hidden', 'cancel', 'commit:shown']);
  assert.ok(page.anims[0].cancelled);
  page.flush();
  assert.ok(page.anims.every(a => a.cancelled), 'every animation is gone at the end');
  assert.equal(page.pending().length, 0);
});

test('engine: COMPARE mid-phase settles synchronously and is instant', () => {
  const page = stubPage({ hideShorts: false });
  const port = page.connect();
  page.set(true);
  page.log.length = 0;
  port.send({ type: 'COMPARE', on: true });
  assert.deepEqual(page.log, ['commit:hidden', 'cancel', 'commit:shown'], 'settled, then YouTube as-is, no animation');
  assert.equal(page.pending().length, 0, 'no timer left');
  port.send({ type: 'COMPARE', on: false });
  assert.deepEqual(page.log.slice(3), ['commit:hidden'], 'release is instant too');
});

test('engine: closing the popup without compare does not cut a running animation', () => {
  const page = stubPage({ hideShorts: false });
  const port = page.connect();
  page.set(true);
  page.log.length = 0;
  port.close();
  assert.deepEqual(page.log, [], 'phase A keeps running');
  page.flush();
  assert.deepEqual(page.log, ['commit:hidden', 'cancel']);
});

test('engine: init and reduced motion never animate', () => {
  const page = stubPage({ hideShorts: true });
  assert.equal(page.anims.length, 0, 'init');
  assert.equal(page.pending().length, 0);
  const still = stubPage({ hideShorts: false, reduced: true });
  still.log.length = 0;
  still.set(true);
  assert.deepEqual(still.log, ['commit:hidden'], 'instant');
  assert.equal(still.pending().length, 0);
});
