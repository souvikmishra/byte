'use strict';

// Checks that the extension files agree with each other: install defaults,
// the content-script load order, and that the shipping JS loads without a
// build step.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Core = require('../../lib/core.js');
const Mark = require('../../lib/mark.js');

const ROOT = path.join(__dirname, '..', '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const manifest = JSON.parse(read('manifest.json'));

// Runs background.js with a fake chrome API and returns what it stores on install.
function installDefaults(reason = 'install') {
  let listener;
  let stored = null;
  const chrome = {
    runtime: {
      onInstalled: { addListener: fn => { listener = fn; } },
      onStartup: { addListener() {} },
    },
    storage: {
      local: { set: obj => { stored = obj; }, get: async () => ({}) },
      onChanged: { addListener() {} },
    },
    action: { setIcon: async () => {} },
  };
  vm.runInNewContext(read('background.js'), { chrome, ByteCore: Core, ByteMark: Mark, ImageData: class {}, console }, { filename: 'background.js' });
  assert.equal(typeof listener, 'function', 'background.js registers onInstalled');
  listener({ reason });
  return stored;
}

test('background.js stores defaults on install only', () => {
  assert.ok(installDefaults('install'));
  assert.equal(installDefaults('update'), null);
});

test('install defaults use known storage keys', () => {
  const keys = new Set(Object.values(Core.STORAGE));
  for (const k of Object.keys(installDefaults())) assert.ok(keys.has(k), `unknown key ${k}`);
});

test('every setting has an install default', () => {
  const defaults = installDefaults();
  for (const key of Object.values(Core.STORAGE)) {
    if (key === Core.STORAGE.FEED_MEMORY) continue; // not a setting: written by content.js
    assert.ok(key in defaults, `no install default for ${key}`);
  }
});

test('install defaults match what content.js assumes for missing keys', () => {
  // A fresh install and a profile where background.js never ran (e.g. storage
  // cleared) must behave the same.
  assert.deepEqual(Core.readSettings(installDefaults()), Core.readSettings({}));
});

test('manifest loads lib/core.js before content.js', () => {
  const [cs] = manifest.content_scripts;
  assert.deepEqual(cs.js, ['lib/core.js', 'content.js']);
  assert.equal(cs.run_at, 'document_start');
});

test('background runs in Chrome (service_worker) and Firefox (scripts)', () => {
  // Firefox MV3 has no background service workers and uses "scripts"; Chrome
  // 121+ uses "service_worker" and ignores "scripts" (with a "Warnings" note on
  // chrome://extensions in developer mode). Both must be the same file.
  assert.equal(manifest.background.service_worker, 'background.js');
  assert.deepEqual(manifest.background.scripts, ['lib/core.js', 'lib/mark.js', manifest.background.service_worker]);
});

test('toolbar icon is drawn when background.js loads, with no event firing', async () => {
  // Re-enabling the extension or restarting the worker fires neither onInstalled nor onStartup.
  const calls = [];
  class FakeImageData { constructor(data, w, h) { this.data = data; this.width = w; this.height = h; } }
  const chrome = {
    runtime: { onInstalled: { addListener() {} }, onStartup: { addListener() {} } },
    storage: { local: { get: async () => ({ byte_accent: 'cobalt' }), set() {} }, onChanged: { addListener() {} } },
    action: { setIcon: async arg => { calls.push(arg); } },
  };
  const ctx = vm.createContext({ chrome, ImageData: FakeImageData, console });
  ctx.globalThis = ctx;
  for (const f of ['lib/core.js', 'lib/mark.js', 'background.js']) vm.runInContext(read(f), ctx, { filename: f });
  await new Promise(r => setImmediate(r));
  assert.equal(calls.length, 1);
});

test('toolbar icon uses the chosen accent', async () => {
  const calls = [];
  const listeners = {};
  class FakeImageData { constructor(data, w, h) { this.data = data; this.width = w; this.height = h; } }
  const chrome = {
    runtime: { onInstalled: { addListener() {} }, onStartup: { addListener: fn => { listeners.startup = fn; } } },
    storage: {
      local: { get: async () => ({ byte_accent: 'cobalt' }), set() {} },
      onChanged: { addListener: fn => { listeners.changed = fn; } },
    },
    action: { setIcon: async arg => { calls.push(arg); } },
  };
  const ctx = vm.createContext({ chrome, ImageData: FakeImageData, console });
  ctx.globalThis = ctx;
  for (const f of ['lib/core.js', 'lib/mark.js', 'background.js']) vm.runInContext(read(f), ctx, { filename: f });
  await new Promise(r => setImmediate(r));
  calls.length = 0; // the load-time draw is covered by its own test
  await listeners.startup();
  assert.equal(calls.length, 1);
  const sizes = calls[0].imageData;
  assert.deepEqual(Object.keys(sizes), ['16', '32']);
  for (const px of [16, 32]) {
    assert.equal(sizes[px].width, px);
    const d = sizes[px].data;
    let i = 0;
    while (i < d.length && d[i + 3] === 0) i += 4;
    assert.ok(i < d.length, `size ${px} has lit pixels`);
    assert.deepEqual([d[i], d[i + 1], d[i + 2]], [61, 90, 254]);
  }
  // A change to another key does nothing; a change to the accent re-draws.
  listeners.changed({ byte_paused: {} }, 'local');
  listeners.changed({ byte_accent: {} }, 'local');
  await new Promise(r => setImmediate(r));
  assert.equal(calls.length, 2);
});

test('every file the manifest references exists', () => {
  const files = [
    ...manifest.content_scripts.flatMap(cs => cs.js),
    manifest.background.service_worker,
    ...manifest.background.scripts,
    manifest.action.default_popup,
    ...Object.values(manifest.icons),
    ...Object.values(manifest.action.default_icon),
  ];
  for (const f of files) assert.ok(fs.existsSync(path.join(ROOT, f)), f);
});

test('manifest permissions are unchanged (adding one needs sign-off)', () => {
  assert.deepEqual(manifest.permissions, ['storage', 'tabs']);
  assert.deepEqual(manifest.host_permissions, ['*://*.youtube.com/*']);
});

test('manifest version is semver', () => {
  assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
});

test('lib/core.js exposes ByteCore as a plain script (no module system)', () => {
  const ctx = vm.createContext({});
  ctx.globalThis = ctx;
  vm.runInContext(read('lib/core.js'), ctx, { filename: 'lib/core.js' });
  assert.ok(ctx.ByteCore, 'global defined');
  assert.deepEqual([...ctx.ByteCore.SHORTS_SELECTORS], [...Core.SHORTS_SELECTORS]);
});

// Runs the content scripts in a vm with a stubbed page and chrome.
function runContent({ matchMedia = () => ({ matches: false }), data = {} } = {}) {
  const appended = [];
  const removed = [];
  let getKeys;
  let onChanged = null;
  const styles = new Map();
  const document = {
    head: { appendChild: el => { appended.push(el.id); styles.set(el.id, el); } },
    documentElement: {},
    hidden: false,
    getElementById: id => styles.get(id) || null,
    createElement: () => { const el = { remove() { removed.push(el.id); styles.delete(el.id); } }; return el; },
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: () => {},
  };
  const chrome = {
    storage: {
      local: { get: (keys, cb) => { getKeys = keys; cb(data.current || {}); }, set: () => {} },
      onChanged: { addListener: fn => { onChanged = fn; } },
    },
    runtime: { onMessage: { addListener: () => {} }, onConnect: { addListener: () => {} } },
  };
  class MutationObserver { observe() {} disconnect() {} }
  const location = { pathname: '/', search: '', hash: '', hostname: 'www.youtube.com' };
  const ctx = vm.createContext({ document, chrome, MutationObserver, setTimeout, clearTimeout, matchMedia, location });
  ctx.globalThis = ctx;
  for (const f of manifest.content_scripts[0].js) vm.runInContext(read(f), ctx, { filename: f });
  return {
    appended, removed, getKeys: () => getKeys,
    change(next) { data.current = next; onChanged({ byte_hide_shorts: { newValue: next.byte_hide_shorts } }, 'local'); },
  };
}

test('content.js starts with lib/core.js loaded and reads settings from storage', () => {
  const page = runContent();
  assert.equal(page.getKeys(), null, 'reads all keys so applyAll sees every setting');
  assert.ok(page.appended.includes('byte-style'), 'Shorts CSS injected with default settings');
});

test('applyAll reads reduced motion only for storage changes, and a failing matchMedia means instant', () => {
  let calls = 0;
  const page = runContent({ matchMedia: () => { calls++; throw new Error('no matchMedia'); } });
  assert.equal(calls, 0, 'init never asks about motion');
  assert.ok(page.appended.includes('byte-style'));
  page.change({ byte_hide_shorts: false });
  assert.equal(calls, 1, 'a storage change asks once');
  assert.ok(page.removed.includes('byte-style'), 'committed instantly');
});

test('content.js reacts to storage changes, not popup SET_* messages', () => {
  const src = read('content.js');
  assert.match(src, /storage\.onChanged\.addListener/);
  assert.doesNotMatch(src, /SET_[A-Z]+/);
  assert.doesNotMatch(read('popup/popup.js'), /SET_[A-Z]+/);
});

test('content.js passes applyAll a string trigger, never an Event', () => {
  const src = read('content.js');
  assert.doesNotMatch(src, /addEventListener\(\s*'yt-navigate-finish',\s*applyAll\s*\)/);
  assert.match(src, /addEventListener\('yt-navigate-finish', \(\) => \{[^}]*\binsightExpanded = false;\s*applyAll\('navigate'\);/);
  const calls = [...src.matchAll(/\bapplyAll\(([^)]*)\)/g)].map(m => m[1]).filter(a => !a.startsWith('trigger ='));
  for (const a of calls) assert.match(a, /^('[a-z]+'|trigger)$/, `applyAll(${a}) must pass a string trigger`);
});
