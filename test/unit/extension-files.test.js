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
    if (key === Core.STORAGE.HIDE_THUMBS) continue; // List view's old key: only read
    assert.ok(key in defaults, `no install default for ${key}`);
  }
});

test('install defaults match what content.js assumes for missing keys', () => {
  // A fresh install and a profile where background.js never ran (e.g. storage
  // cleared) must behave the same.
  assert.deepEqual(Core.readSettings(installDefaults()), Core.readSettings({}));
});

test('manifest loads lib/core.js and lib/mark.js (the notice’s mark) before content.js, dev mode last', () => {
  const [cs] = manifest.content_scripts;
  assert.deepEqual(cs.js, ['lib/core.js', 'lib/titles.js', 'lib/mark.js', 'content.js', 'dev/dev-core.js', 'dev/dev.js']);
  assert.equal(cs.run_at, 'document_start');
});

test('one small file runs in the page\u2019s own world, and nothing else does', () => {
  const [, page, ...rest] = manifest.content_scripts;
  assert.deepEqual(page, { matches: ['*://*.youtube.com/*'], js: ['lib/page.js'], run_at: 'document_start', all_frames: false, world: 'MAIN' });
  assert.deepEqual(rest, []);
  assert.doesNotMatch(read('lib/page.js'), /chrome\.|browser\.|cookie|localStorage|SAPISID/i, 'it reads no login and has no extension powers');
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
  // A change to an unrelated key does nothing; accent and pause re-draw.
  listeners.changed({ byte_hide_shorts: {} }, 'local');
  listeners.changed({ byte_accent: {} }, 'local');
  await new Promise(r => setImmediate(r));
  assert.equal(calls.length, 2);
  listeners.changed({ byte_paused: {} }, 'local');
  await new Promise(r => setImmediate(r));
  assert.equal(calls.length, 3);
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

test('manifest permissions are unchanged (adding one needs sign-off; no tabs: it adds the "browsing history" install warning)', () => {
  assert.deepEqual(manifest.permissions, ['storage']);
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
  for (const f of manifest.content_scripts[0].js.filter(x => !x.startsWith('dev/'))) vm.runInContext(read(f), ctx, { filename: f });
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

// Icon 2 (round 3): content.js reports its page health; background.js draws the
// outline tile on that tab only, and the accent tile again once it's healthy.
function runBackground({ accent = 'cobalt', session = true, saved = {} } = {}) {
  const calls = [];
  const titles = [];
  const listeners = {};
  const sessionData = { ...saved };
  class FakeImageData { constructor(data, w, h) { this.data = data; this.width = w; this.height = h; } }
  const chrome = {
    runtime: {
      onInstalled: { addListener() {} },
      onStartup: { addListener() {} },
      onMessage: { addListener: fn => { listeners.message = fn; } },
    },
    storage: {
      local: { get: async () => ({ byte_accent: accent }), set() {} },
      onChanged: { addListener: fn => { listeners.changed = fn; } },
      ...(session ? { session: { get: async () => ({ ...sessionData }), set: async v => { Object.assign(sessionData, v); } } } : {}),
    },
    action: { setIcon: async arg => { calls.push(arg); }, setTitle: async arg => { titles.push(arg); } },
    tabs: {
      onUpdated: { addListener: fn => { listeners.updated = fn; } },
      onRemoved: { addListener: fn => { listeners.removed = fn; } },
    },
  };
  const ctx = vm.createContext({ chrome, ImageData: FakeImageData, console });
  ctx.globalThis = ctx;
  for (const f of ['lib/core.js', 'lib/mark.js', 'background.js']) vm.runInContext(read(f), ctx, { filename: f });
  const settle = () => new Promise(r => setTimeout(r, 5));
  return { calls, titles, listeners, settle, session: () => sessionData };
}
const firstLit = d => { let i = 0; while (i < d.length && d[i + 3] === 0) i += 4; return [d[i], d[i + 1], d[i + 2]]; };
const HEALTH_MSG = { type: 'HEALTH', health: [{ feature: 'channelBar', check: 'grid-found' }] };

test('a HEALTH failure draws the outline tile on that tab only, and names it in the tooltip', async () => {
  const bg = runBackground();
  await bg.settle();
  bg.calls.length = 0;
  assert.equal(typeof bg.listeners.message, 'function', 'background.js listens for messages');
  const ret = bg.listeners.message(HEALTH_MSG, { tab: { id: 7 } }, () => {});
  assert.notEqual(ret, true, 'no async response held open');
  await bg.settle();
  assert.equal(bg.calls.length, 1);
  const { tabId, imageData } = bg.calls[0];
  assert.equal(tabId, 7);
  assert.deepEqual(Object.keys(imageData), ['16', '32']);
  for (const px of [16, 32]) {
    assert.equal(imageData[px].width, px);
    assert.deepEqual([...imageData[px].data], [...Mark.markOutlinePixels(px, Mark.OUTLINE_HEX)]);
  }
  assert.deepEqual({ ...bg.titles.at(-1) }, { tabId: 7, title: 'BYTE · Channel bar paused on this page' });
});

test('healthy again: the accent tile comes back on that tab', async () => {
  const bg = runBackground();
  await bg.settle();
  bg.listeners.message(HEALTH_MSG, { tab: { id: 7 } }, () => {});
  await bg.settle();
  bg.calls.length = 0;
  bg.listeners.message({ type: 'HEALTH', health: [] }, { tab: { id: 7 } }, () => {});
  await bg.settle();
  assert.equal(bg.calls.length, 1);
  assert.equal(bg.calls[0].tabId, 7);
  assert.deepEqual(firstLit(bg.calls[0].imageData[16].data), [61, 90, 254]);
  assert.deepEqual([...bg.calls[0].imageData[32].data], [...Mark.markPixels(32, '#3D5AFE')]);
  assert.deepEqual({ ...bg.titles.at(-1) }, { tabId: 7, title: 'BYTE' });
});

test('a tab that starts loading gets the accent tile back; other tabs and messages are left alone', async () => {
  const bg = runBackground();
  await bg.settle();
  bg.listeners.message(HEALTH_MSG, { tab: { id: 7 } }, () => {});
  await bg.settle();
  bg.calls.length = 0;
  bg.listeners.updated(8, { status: 'loading' });
  bg.listeners.updated(7, { title: 'x' });
  bg.listeners.message({ type: 'GET_STATUS' }, { tab: { id: 7 } }, () => {});
  bg.listeners.message(HEALTH_MSG, {}, () => {}); // not from a tab
  await bg.settle();
  assert.equal(bg.calls.length, 0);
  bg.listeners.updated(7, { status: 'loading' });
  await bg.settle();
  assert.equal(bg.calls.length, 1);
  assert.equal(bg.calls[0].tabId, 7);
  assert.deepEqual(firstLit(bg.calls[0].imageData[16].data), [61, 90, 254]);
});

test('a new accent re-tints the tabs BYTE gave their own tile, but not an outline one', async () => {
  const bg = runBackground();
  await bg.settle();
  bg.listeners.message(HEALTH_MSG, { tab: { id: 7 } }, () => {});
  bg.listeners.message(HEALTH_MSG, { tab: { id: 9 } }, () => {});
  await bg.settle();
  bg.listeners.message({ type: 'HEALTH', health: [] }, { tab: { id: 9 } }, () => {});
  await bg.settle();
  bg.calls.length = 0;
  bg.listeners.changed({ byte_accent: {} }, 'local');
  await bg.settle();
  const tabIds = bg.calls.map(c => c.tabId);
  assert.deepEqual(tabIds.sort(), [9, undefined].sort(), 'the global icon and tab 9 only');
  // Closed tabs are forgotten.
  bg.listeners.removed(9);
  await bg.settle();
  bg.calls.length = 0;
  bg.listeners.changed({ byte_accent: {} }, 'local');
  await bg.settle();
  assert.deepEqual(bg.calls.map(c => c.tabId), [undefined]);
});

test('the tabs with their own tile survive a worker restart (storage.session)', async () => {
  const first = runBackground();
  await first.settle();
  first.listeners.message(HEALTH_MSG, { tab: { id: 7 } }, () => {});
  first.listeners.message(HEALTH_MSG, { tab: { id: 9 } }, () => {});
  await first.settle();
  first.listeners.message({ type: 'HEALTH', health: [] }, { tab: { id: 9 } }, () => {});
  await first.settle();
  const saved = JSON.parse(JSON.stringify(first.session()));
  assert.deepEqual(saved, { byte_tab_icons: { 7: 'outline', 9: 'accent' } });
  // A new worker: tab 9 still follows the accent, tab 7 still restores on load.
  const next = runBackground({ saved });
  await next.settle();
  next.calls.length = 0;
  next.listeners.changed({ byte_accent: {} }, 'local');
  await next.settle();
  assert.deepEqual(next.calls.map(c => c.tabId).sort(), [9, undefined].sort());
  next.calls.length = 0;
  next.listeners.updated(7, { status: 'loading' });
  await next.settle();
  assert.deepEqual(next.calls.map(c => c.tabId), [7]);
  // Works without storage.session too (older browsers).
  const bare = runBackground({ session: false });
  await bare.settle();
  bare.calls.length = 0;
  bare.listeners.message(HEALTH_MSG, { tab: { id: 3 } }, () => {});
  await bare.settle();
  assert.equal(bare.calls.length, 1);
});

test('icon work runs in order: a failure right after "healthy" ends on the outline', async () => {
  const bg = runBackground();
  await bg.settle();
  bg.calls.length = 0;
  // "healthy" needs an extra storage read (the accent); the failure must still land last.
  bg.listeners.message({ type: 'HEALTH', health: [] }, { tab: { id: 7 } }, () => {});
  bg.listeners.message(HEALTH_MSG, { tab: { id: 7 } }, () => {});
  await bg.settle();
  assert.equal(bg.calls.length, 2);
  assert.deepEqual([...bg.calls.at(-1).imageData[16].data], [...Mark.markOutlinePixels(16, Mark.OUTLINE_HEX)]);
});

test('a page-load reset never lands after a failure the new page reported meanwhile', async () => {
  const bg = runBackground();
  await bg.settle();
  bg.listeners.message(HEALTH_MSG, { tab: { id: 7 } }, () => {});
  await bg.settle();
  bg.calls.length = 0;
  // The reset is queued first; the new page's failure right behind it must win.
  bg.listeners.updated(7, { status: 'loading' });
  bg.listeners.message(HEALTH_MSG, { tab: { id: 7 } }, () => {});
  await bg.settle();
  assert.equal(bg.calls.length, 2);
  assert.deepEqual([...bg.calls.at(-1).imageData[16].data], [...Mark.markOutlinePixels(16, Mark.OUTLINE_HEX)]);
  assert.deepEqual({ ...bg.titles.at(-1) }, { tabId: 7, title: 'BYTE · Channel bar paused on this page' });
});

// PRIVACY.md promises that BYTE talks to nobody but YouTube, and says when it does:
//   - Curate, for a channel you picked that YouTube's menu has no button for: BYTE
//     loads that channel's page and a few of its videos' pages (loadPage), and
//     YouTube's own code sends the choice (lib/page.js).
//   - <img> for a picture at an address taken from YouTube's own page.
// Shipped code must not gain another network call or a remote script; the only
// links out are ones the user clicks (the GitHub report links, in a new tab).
test('shipped code talks to nobody but YouTube, in one place (PRIVACY.md stays true)', () => {
  const shipped = [
    'background.js', 'content.js', 'lib/core.js', 'lib/mark.js', 'lib/page.js', 'lib/titles.js',
    ...fs.readdirSync(path.join(ROOT, 'popup')).map(f => `popup/${f}`),
  ];
  const banned = /\bfetch\s*\(|XMLHttpRequest|sendBeacon|\bWebSocket\b|\bEventSource\b|importScripts\s*\(\s*['"]https?:|<script[^>]+src=["']https?:|<link[^>]+href=["']https?:|@import\s+(url\()?["']?https?:/;
  const only = 'await fetch(location.origin + path, {', content = read('content.js');
  assert.equal(content.split(only).length, 2, 'the one request, to the site you are on');
  assert.deepEqual([...content.matchAll(/loadPage\((`[^`]*`)/g)].map(m => m[1]), ['`/channel/${id}/videos`', '`/watch?v=${video}`']);
  for (const f of shipped) assert.doesNotMatch(f === 'content.js' ? content.replace(only, '') : read(f), banned, f);
});

test('targetManifest builds clean Chrome and Firefox manifests from the shared root manifest', () => {
  const { targetManifest } = require('../../scripts/build-zips.cjs');
  const chrome = targetManifest(manifest, 'chrome');
  assert.equal(chrome.background.service_worker, 'background.js');
  assert.equal('scripts' in chrome.background, false);
  assert.equal('browser_specific_settings' in chrome, false);

  const firefox = targetManifest(manifest, 'firefox');
  assert.deepEqual(firefox.background.scripts, ['lib/core.js', 'lib/mark.js', 'background.js']);
  assert.equal('service_worker' in firefox.background, false);
  assert.deepEqual(firefox.browser_specific_settings.gecko.data_collection_permissions, { required: ['none'] });
});

// Dev mode (dev/) is for the unpacked folder only.
test('store builds contain no dev mode', t => {
  const { stageTarget } = require('../../scripts/build-zips.cjs');
  const os = require('node:os');
  for (const target of ['chrome', 'firefox']) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), `byte-test-${target}-`));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    stageTarget(target, dir);
    const staged = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
    assert.deepEqual(staged.content_scripts[0].js, ['lib/core.js', 'lib/titles.js', 'lib/mark.js', 'content.js']);
    assert.equal(fs.existsSync(path.join(dir, 'dev')), false);
    for (const f of fs.readdirSync(dir, { recursive: true }).map(String)) {
      if (!/\.(js|json|html|css)$/.test(f)) continue;
      assert.doesNotMatch(fs.readFileSync(path.join(dir, f), 'utf8'), /\bdev\/|ByteDev\b|byte-dev\b/, `${target}: ${f}`);
    }
  }
});

// The share page exists because WhatsApp only reads the first 300 KB of a page
// and the Chrome Web Store puts its preview tags far past that.
test('the share page has a full preview card and forwards to the store', () => {
  const html = read('site/index.html');
  const workflow = read('.github/workflows/pages.yml');
  const page = 'https://souvikmishra.github.io/byte/';
  const store = read('README.md').match(/https:\/\/chromewebstore\.google\.com\/detail\/[a-z]{32}/)[0];
  const meta = name => {
    const found = [...html.matchAll(new RegExp(`<meta (?:property|name)="${name}" content="([^"]+)">`, 'g'))];
    assert.equal(found.length, 1, `one ${name} tag`);
    return found[0][1];
  };

  assert.ok(html.indexOf('</head>') > 0 && Buffer.byteLength(html) < 10_000, 'the page stays small');
  for (const name of ['og:type', 'og:site_name', 'og:image:alt']) meta(name);
  assert.equal(meta('og:title'), html.match(/<title>([^<]+)<\/title>/)[1]);
  assert.equal(meta('og:description'), meta('description'));
  assert.equal(meta('og:url'), page);
  assert.equal(meta('og:image'), `${page}card.png`);
  assert.equal(meta('twitter:card'), 'summary_large_image');

  // The deploy copies the card from the store images; its size must match the tags.
  const [, source] = workflow.match(/cp (\S+) \S+\/card\.png/);
  const png = fs.readFileSync(path.join(ROOT, source));
  assert.equal(meta('og:image:width'), String(png.readUInt32BE(16)));
  assert.equal(meta('og:image:height'), String(png.readUInt32BE(20)));

  // Script only: a preview bot could follow a meta refresh to the store page.
  // Firefox goes to Firefox Add-ons (the README's link), every other browser to the Chrome Web Store.
  const amo = read('README.md').match(/https:\/\/addons\.mozilla\.org\/firefox\/addon\/[a-z0-9-]+\//)[0];
  assert.ok(html.includes(`location.replace(/Firefox\\//.test(navigator.userAgent) ? '${amo}' : '${store}')`), 'forwards to the right store');
  assert.ok(html.includes(`<a href="${store}">`), 'has a Chrome link if the script does not run');
  assert.ok(html.includes(`<a href="${amo}">`), 'has a Firefox link if the script does not run');
  assert.doesNotMatch(html, /http-equiv/i);
});
