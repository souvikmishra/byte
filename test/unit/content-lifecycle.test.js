'use strict';

// content.js's page lifecycle, run in a vm against a stub page: a fresh,
// signed-in visit to youtube.com/ that Start on Subscriptions redirects.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '../..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const manifest = JSON.parse(read('manifest.json'));

function stubPage({ readyState = 'loading', stored = {} } = {}) {
  const log = [];
  const listeners = {};
  let onChanged = null;
  const styles = new Map();
  const document = {
    readyState,
    cookie: 'SOCS=CAI; SAPISID=abc',
    hidden: false,
    head: { appendChild: el => { styles.set(el.id, el); log.push(`style:${el.id}`); } },
    documentElement: { animate() {} },
    getElementById: id => styles.get(id) || null,
    createElement: () => ({ remove() {} }),
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: (type, fn) => { (listeners[type] = listeners[type] || []).push(fn); },
  };
  const location = {
    hostname: 'www.youtube.com', pathname: '/', search: '', hash: '',
    replace: url => log.push(`replace:${url}`),
  };
  const chrome = {
    storage: {
      local: { get: (keys, cb) => cb(stored), set: v => log.push(`set:${Object.keys(v)}`) },
      onChanged: { addListener: fn => { onChanged = fn; } },
    },
    runtime: { onMessage: { addListener: () => {} }, onConnect: { addListener: () => {} } },
  };
  class MutationObserver { observe() {} disconnect() {} }
  const ctx = vm.createContext({
    document, location, chrome, MutationObserver,
    performance: { getEntriesByType: () => [{ type: 'navigate' }] },
    matchMedia: () => ({ matches: false }),
    getComputedStyle: () => ({}),
    innerHeight: 900,
    setTimeout: () => 0,
    clearTimeout: () => {},
  });
  ctx.globalThis = ctx;
  for (const f of manifest.content_scripts[0].js) vm.runInContext(read(f), ctx, { filename: f });
  return {
    log,
    fire: type => (listeners[type] || []).forEach(fn => fn({ type })),
    change: changes => onChanged(changes, 'local'),
  };
}

test('lifecycle: a fresh visit to / redirects once and applies nothing to the page it leaves', () => {
  const page = stubPage();
  assert.deepEqual(page.log, ['replace:/feed/subscriptions']);
  // YouTube can still finish a navigation before the redirect commits.
  page.fire('yt-navigate-finish');
  page.change({ byte_hide_promos: { newValue: false } });
  assert.deepEqual(page.log, ['replace:/feed/subscriptions'], 'no style, no storage write while leaving');
});

test('lifecycle: a tab that was already open (Firefox install/update) is not redirected', () => {
  const page = stubPage({ readyState: 'complete' });
  assert.ok(!page.log.includes('replace:/feed/subscriptions'));
  assert.ok(page.log.includes('style:byte-style'), 'applied as usual');
});
