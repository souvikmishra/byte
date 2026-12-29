// Measures what BYTE costs in every state (KIV-143), on the offline Home page:
// late frames, long tasks, style, layout and script time, and what is left
// running after many rounds. Times are from headless Chromium on this computer:
// good for before and after, not for what another one will do. Run nothing else
// meanwhile. scripts/measure-tools.js measures how the Tools rows answer the mouse.
//   node scripts/measure-perf.js [--videos 240,1000] [--slow 4] [--runs 5]
//     [--only "bar|undo"] [--out after.json] [--against before.json] [--trace] [--profile]
const fs = require('node:fs');
const { chromium } = require('@playwright/test');
const { feed, lockup } = require('../test/e2e/feed');
const { cardMenu, pictures, LABELS } = require('../test/e2e/home-menu');

const arg = (name, or) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? or : process.argv[i + 1]?.startsWith('--') || process.argv[i + 1] === undefined ? true : process.argv[i + 1]; };
const SIZES = String(arg('videos', '240,1000')).split(',').map(Number), SLOW = Number(arg('slow', 4)), RUNS = Number(arg('runs', 5)), ONLY = arg('only', '') && new RegExp(arg('only'), 'i');
const OUT = arg('out', ''), AGAINST = arg('against', ''), TRACE = !!arg('trace', false), PROFILE = !!arg('profile', false);
const LATE = 20; // ms: a frame that missed its turn at 60 a second

const videos = (n, from = 0) => Array.from({ length: n }, (_, k) => { const i = k + from; return { id: `feedvid${String(i).padStart(4, '0')}`, title: `THIS IS Video number ${i}!!!`, channel: i % 6 === 2 ? `One ${i}` : `Channel ${(i * i) % 17}`, views: `${i * 37 % 900 + 1}K`, age: `${['2d', '5h', '3w', '1w', '4mo', '6d', '2y'][i % 7]} ago`, length: `${(i * 7) % 24 + 1}:10`, watched: i % 9 === 0 ? 40 : 0 }; });

// ── In the page ──
function record() {
  const R = window.__R = { frames: [], long: [] };
  let last = 0;
  const step = t => { if (last) R.frames.push(t - last); last = t; if (window.__R === R) requestAnimationFrame(step); };
  requestAnimationFrame(step);
  if (window.__long) return;
  window.__long = new PerformanceObserver(list => { for (const e of list.getEntries()) window.__R?.long.push(e.duration); });
  window.__long.observe({ entryTypes: ['longtask'] });
}
// YouTube's load-more: a batch arrives each time it comes into view, once armed.
function loadMore(batches) {
  const first = document.querySelector('ytd-continuation-item-renderer');
  let k = 0;
  const arm = c => {
    const io = new IntersectionObserver(es => {
      if (!es.some(e => e.isIntersecting)) return;
      io.disconnect();
      setTimeout(() => {
        const next = k + 1 < batches.length ? c.cloneNode(true) : null;
        c.insertAdjacentHTML('beforebegin', batches[k++]);
        if (next) { c.replaceWith(next); arm(next); } else c.remove();
      }, 300);
    });
    io.observe(c);
  };
  window.__arm = () => arm(first);
}

// ── Scenarios ── each: { name, stored, start: videos there at first (all), steps(page, step, n) }
const wait = (page, ms) => page.waitForTimeout(ms);
const T = { timeout: 8000 };
const tools = page => page.locator('.byte-ib-load').click(T);
const face = page => page.locator('.byte-see .byte-face:not([inert])');
const toggle = page => page.locator('.byte-ib-toggle').first().click(T);
const at = async (page, i) => { const b = await page.locator('ytd-rich-item-renderer').nth(i).boundingBox(); await page.mouse.move(b.x + 40, b.y + b.height - 8); await wait(page, 250); };
const dock = (page, words) => page.locator('.byte-dk:not([inert]) button', { hasText: words }).first().click(T);
const pick = async (page, i, act) => { await at(page, i); await page.locator(`.byte-ask button[data-act="${act}"]`).first().click(T); };
const startCurate = async page => { await tools(page); await wait(page, 500); await page.locator('#byte-tool-curate').click(T); await wait(page, 600); };
const scroll = page => page.evaluate(() => new Promise(done => { let k = 0; const step = () => { scrollTo(0, (k < 40 ? k : 80 - k) * 40); if (++k <= 80) requestAnimationFrame(step); else done(); }; requestAnimationFrame(step); }));
const change = (page, values) => page.evaluate(v => window.__change(v), values);
const LIST = { byte_list_view: true }, CALM = { byte_calm_titles: true };
// Something on the page changes 30 times a second: under `sel`, or on the page.
const busyPage = (page, sel) => page.evaluate(async s => { const p = document.createElement('p'); (document.querySelector(s) || document.body).append(p); const end = performance.now() + 2000; while (performance.now() < end) { p.textContent = String(Math.random()); await new Promise(r => setTimeout(r, 33)); } p.remove(); }, sel);

const background = (name, stored) => ({ name: `background, ${name}`, stored, async steps(page, step) {
  await page.evaluate(() => { const v = document.createElement('div'); v.className = 'html5-video-player'; document.body.append(v); });
  await step('page changes for 2 s', () => busyPage(page, 'body'), 400);
  await step('player changes for 2 s', () => busyPage(page, '.html5-video-player'), 400);
  await step('scroll', () => scroll(page), 200);
  await step('24 more videos', () => page.evaluate(html => document.querySelector('ytd-rich-grid-renderer > #contents').insertAdjacentHTML('beforeend', html), videos(24, 5000).map(lockup).join('')), 900);
} });

const curate = (name, stored) => ({ name: `Curate${name}`, stored, async steps(page, step) {
  await startCurate(page);
  await step('start', () => face(page).locator('button').last().click(T), 700);
  await step('point at 8 cards', async () => { for (let i = 0; i < 8; i++) { await at(page, i % 4); } }, 200);
  await step('pick a video', () => pick(page, 1, 'less'), 400);
  await step('pick a channel', () => pick(page, 3, 'stop'), 400);
  await step('scroll while picking', () => scroll(page), 400);
  await step('review', () => dock(page, 'Review'), 600);
  await step('back to picking', () => page.locator('.byte-dk:not([inert]) .byte-back').click(T), 600);
  await dock(page, 'Review'); await wait(page, 600);
  await step('hold, then remove', async () => { const b = page.locator('.byte-dk:not([inert]) .byte-big'); await b.hover(T); await page.mouse.down(); await b.waitFor({ state: 'detached', ...T }).catch(() => {}); await page.mouse.up(); }, 1500);
  await step('undo', () => dock(page, 'Undo'), 900);
  await step('cancel', async () => { await page.keyboard.press('Escape'); await wait(page, 300); await page.keyboard.press('Escape'); }, 500);
} });

const SCENARIOS = [
  background('BYTE paused', { byte_paused: true }),
  background('as installed', {}),
  background('List view', LIST),
  background('List view and Calm titles', { ...LIST, ...CALM }),
  { name: 'channel bar', async steps(page, step) {
    await step('open', () => toggle(page), 450);
    await step('close', () => toggle(page), 450);
    await step('open, closed halfway', async () => { await toggle(page); await wait(page, 100); await toggle(page); }, 450);
    await toggle(page); await wait(page, 500);
    await step('one-video names', () => page.locator('.byte-ib-ones-btn').click(T), 450);
    await page.evaluate(() => scrollTo(0, 1500)); await wait(page, 500);
    await step('open under the stuck row', () => toggle(page), 450);
  } },
  { name: 'channel bar, List view', stored: LIST, async steps(page, step) {
    await step('open', () => toggle(page), 450);
    await step('close', () => toggle(page), 450);
  } },
  { name: 'Tools', async steps(page, step) {
    await step('open, on the map', () => tools(page), 600);
    await step('point at each choice', async () => { for (const b of await page.locator('.byte-map-ways > button').all()) { await b.hover(T); await wait(page, 120); } }, 300);
    await step('to Curate', () => page.locator('#byte-tool-curate').click(T), 600);
    await step('back to the map', () => page.locator('#byte-tool-analyze').click(T), 600);
    await step('close', () => page.keyboard.press('Escape'), 300);
  } },
  { name: 'Analyze feed', start: 24, async steps(page, step) {
    await tools(page); await wait(page, 700);
    await step('load it all', async () => { await page.evaluate(() => window.__arm()); await page.locator('.byte-go').click(T); await page.waitForFunction(() => document.querySelector('.byte-ib-load').hasAttribute('data-ok'), null, { timeout: 120000, polling: 100 }); }, 300);
    await step('loading becomes the map', () => page.waitForFunction(() => document.querySelector('.byte-map-ways:not(.byte-ghosts)'), null, { timeout: 20000, polling: 100 }), 700);
  } },
  { name: 'Analyze feed, menu closed', start: 24, async steps(page, step) { // what loading costs without the blocks
    await tools(page); await wait(page, 700);
    await step('load it all', async () => { await page.evaluate(() => window.__arm()); await page.locator('.byte-go').click(T); await page.keyboard.press('Escape'); await page.waitForFunction(() => document.querySelector('.byte-ib-load').hasAttribute('data-ok'), null, { timeout: 120000, polling: 100 }); }, 300);
  } },
  { name: 'Analyze feed, reduced motion', start: 24, still: true, async steps(page, step) {
    await tools(page); await wait(page, 700);
    await step('load it all', async () => { await page.evaluate(() => window.__arm()); await page.locator('.byte-go').click(T); await page.waitForFunction(() => document.querySelector('.byte-ib-load').hasAttribute('data-ok'), null, { timeout: 120000, polling: 100 }); }, 300);
  } },
  { name: 'Analyze feed, bar open', start: 24, async steps(page, step) {
    await toggle(page); await wait(page, 500); await tools(page); await wait(page, 700);
    await step('load it all', async () => { await page.evaluate(() => window.__arm()); await page.locator('.byte-go').click(T); await page.waitForFunction(() => document.querySelector('.byte-ib-load').hasAttribute('data-ok'), null, { timeout: 120000, polling: 100 }); }, 300);
  } },
  curate('', {}),
  curate(', List view', LIST),
  { name: 'Sort', async steps(page, step) {
    await step('open the menu', () => page.locator('.byte-sort').click(T), 400);
    await step('shortest first', () => page.locator('.byte-sort-menu button', { hasText: 'Shortest' }).click(T), 900);
    await page.locator('.byte-sort').click(T); await wait(page, 300);
    await step('YouTube’s order', () => page.locator('.byte-sort-menu button', { hasText: 'YouTube' }).first().click(T), 900);
  } },
  { name: 'settings', async steps(page, step) {
    await step('3 to 5 per row', () => change(page, { byte_grid_columns: 5 }), 700);
    await step('grid to list', () => change(page, LIST), 900);
    await step('list to grid', () => change(page, { byte_list_view: false }), 900);
    await step('Calm titles on', () => change(page, CALM), 600);
    await step('pause', () => change(page, { byte_paused: true }), 700);
    await step('back on', () => change(page, { byte_paused: false }), 700);
  } },
  { name: 'page change', async steps(page, step) {
    await step('Home to watch', () => page.evaluate(() => { const w = document.createElement('ytd-watch-flexy'); w.id = 'w'; window.__home = document.querySelector('ytd-browse'); window.__navigate('/watch?v=x', w); }), 900);
    await step('player changes for 2 s', () => busyPage(page, '#w'), 400);
    await step('back to Home', () => page.evaluate(() => window.__navigate('/', window.__home)), 900);
  } },
];

const round = n => Math.round(n), median = list => { const s = [...list].sort((a, b) => a - b); return s[s.length >> 1]; };

async function run(browser, scene, n) {
  const page = await browser.newPage(), all = videos(n), out = [];
  await pictures(page);
  if (scene.still) await page.emulateMedia({ reducedMotion: 'reduce' });
  const errors = await feed(page, scene.stored || {}, { videos: scene.start ? all.slice(0, scene.start) : all });
  await page.evaluate(cardMenu, LABELS);
  if (scene.start) {
    const batches = [];
    for (let i = scene.start; i < n; i += 72) batches.push(all.slice(i, i + 72).map(lockup).join(''));
    await page.evaluate(loadMore, batches);
  } else await page.evaluate(() => document.querySelector('ytd-continuation-item-renderer').remove());
  await wait(page, 900);
  const cdp = await page.context().newCDPSession(page), metrics = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));
  await cdp.send('Performance.enable');
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: SLOW });
  const step = async (name, act, rest) => {
    await wait(page, 300);
    await page.evaluate(record);
    await wait(page, 40);
    if (TRACE) await browser.startTracing(page, { categories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'disabled-by-default-devtools.timeline.invalidationTracking'] });
    if (PROFILE) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 }); await cdp.send('Profiler.start'); }
    const from = await metrics();
    let failed = '';
    try { await act(); } catch (e) { failed = e.message.split('\n')[0]; }
    await wait(page, rest);
    const to = await metrics(), r = await page.evaluate(() => { const was = window.__R; window.__R = null; return was; }), ms = k => (to[k] - from[k]) * 1000;
    out.push({ scene: scene.name, n, step: name, failed, late: r.frames.filter(f => f > LATE).length, frames: r.frames.length, worst: Math.max(0, ...r.frames), long: Math.max(0, ...r.long), style: ms('RecalcStyleDuration'), layout: ms('LayoutDuration'), layouts: to.LayoutCount - from.LayoutCount, script: ms('ScriptDuration'), busy: ms('TaskDuration') });
    if (PROFILE) { // time in each function: its own, and with what it calls
      const { profile } = await cdp.send('Profiler.stop'), of = new Map(profile.nodes.map(x => [x.id, x])), own = {}, all = {};
      const title = x => `${x.callFrame.functionName || '(no name)'}:${x.callFrame.lineNumber + 1}`;
      const up = new Map(profile.nodes.flatMap(x => (x.children || []).map(c => [c, x.id])));
      profile.samples.forEach((id, i) => {
        const t = profile.timeDeltas[i] / 1000, met = new Set();
        own[title(of.get(id))] = (own[title(of.get(id))] || 0) + t;
        for (let at = id; at; at = up.get(at)) { const k = title(of.get(at)); if (!met.has(k)) { met.add(k); all[k] = (all[k] || 0) + t; } }
      });
      const most = o => Object.entries(o).filter(([k]) => !/^\((root|program|idle)\)/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, 16).map(([k, v]) => `${k} ${round(v)}`).join(', ');
      console.log(`${scene.name} · ${name}\n  own: ${most(own)}\n  all: ${most(all)}`);
    }
    if (TRACE) {
      const sum = {}, events = JSON.parse(await browser.stopTracing()).traceEvents, why = {};
      const styles = events.filter(e => e.name === 'UpdateLayoutTree' && e.dur).sort((a, b) => b.dur - a.dur).slice(0, 5).map(e => `${e.args.elementCount} elements in ${round(e.dur / 1000)} ms`);
      for (const e of events) if (/Invalidat/.test(e.name) && e.args.data) { const d = e.args.data, k = [e.name, d.reason, d.extraData, d.changedAttribute, d.changedClass, d.changedPseudo, d.nodeName?.slice(0, 60), d.invalidationSet?.slice(0, 80), d.invalidatedSelectorId].filter(Boolean).join(' | '); why[k] = (why[k] || 0) + 1; }
      console.log(`${scene.name} · ${name}, restyled: ${styles.join(', ')}\n${Object.entries(why).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => `   ${v} × ${k}`).join('\n')}`);
      for (const e of events) if (e.ph === 'X' && e.dur && !/^(RunTask|ThreadControllerImpl|v8|V8)/.test(e.name)) { const s = sum[e.name] ||= [0, 0, 0]; s[0] += e.dur / 1000; s[1]++; s[2] = Math.max(s[2], e.dur / 1000); }
      console.log(`${scene.name} · ${name}: ${Object.entries(sum).sort((a, b) => b[1][0] - a[1][0]).slice(0, 16).map(([k, v]) => `${k} ${round(v[0])} ms in ${v[1]} (longest ${round(v[2])})`).join(', ')}`);
    }
  };
  try { await scene.steps(page, step, n); } catch (e) { out.push({ scene: scene.name, n, step: 'STOPPED', failed: e.message.split('\n')[0] }); }
  for (const e of errors) console.log(`${scene.name}: the page said ${e}`);
  await page.close();
  return out;
}

// 50 rounds of opening and closing: what stays behind?
async function leftovers(browser) {
  const page = await browser.newPage();
  await pictures(page);
  await page.addInitScript(() => { window.__moves = []; const real = Element.prototype.animate; Element.prototype.animate = function (...a) { const m = real.apply(this, a); window.__moves.push(new WeakRef(m)); return m; }; });
  await feed(page, {}, { videos: videos(240) });
  await page.evaluate(() => document.querySelector('ytd-continuation-item-renderer').remove());
  await wait(page, 900);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  const look = async () => { await wait(page, 600); await cdp.send('HeapProfiler.collectGarbage'); const m = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x => [x.name, x.value])); return { nodes: m.Nodes, listeners: m.JSEventListeners, 'heap MB': Math.round(m.JSHeapUsedSize / 1e5) / 10, moving: await page.evaluate(() => window.__moves.filter(a => a.deref()?.playState === 'running').length) }; };
  const rounds = async k => { for (let i = 0; i < k; i++) { await toggle(page); await wait(page, 60); await toggle(page); await tools(page); await wait(page, 60); await page.locator('#byte-tool-curate').click(T); await wait(page, 60); await page.keyboard.press('Escape'); await wait(page, 30); } };
  await rounds(5); // what is made once and kept
  const before = await look();
  await rounds(50);
  console.table({ 'after 5 rounds': before, 'after 55': await look() });
  await page.close();
}

(async () => {
  const browser = await chromium.launch(), runs = [];
  if (!ONLY || ONLY.test('leftovers')) await leftovers(browser);
  for (const scene of SCENARIOS) {
    if (ONLY && !ONLY.test(scene.name)) continue;
    for (const n of SIZES) for (let i = 0; i < RUNS; i++) runs.push(...await run(browser, scene, n));
    process.stderr.write(`${scene.name}\n`);
  }
  await browser.close();
  const groups = Map.groupBy(runs, r => `${r.scene} · ${r.step} · ${r.n}`), was = AGAINST ? JSON.parse(fs.readFileSync(AGAINST, 'utf8')) : {}, now = {};
  for (const [key, list] of groups) now[key] = Object.fromEntries(['late', 'frames', 'worst', 'long', 'style', 'layout', 'layouts', 'script', 'busy'].map(k => [k, round(median(list.map(r => r[k] ?? 0)))]).concat([['failed', list.map(r => r.failed).find(Boolean)?.slice(0, 40) || '']]));
  const both = (key, k) => (was[key] ? `${was[key][k]} → ${now[key][k]}` : now[key][k]);
  console.table(Object.fromEntries(Object.keys(now).map(key => [key, { 'late frames': both(key, 'late'), frames: now[key].frames, 'worst frame': both(key, 'worst'), 'longest task': both(key, 'long'), style: both(key, 'style'), layout: both(key, 'layout'), script: both(key, 'script'), busy: both(key, 'busy'), failed: now[key].failed }])));
  if (OUT) fs.writeFileSync(OUT, JSON.stringify(now, null, 1));
})();
