// Measures how the Tools menu answers the mouse (KIV-100), on the offline Home
// page with 240 videos: how long the row under the pointer stays unlit, whether
// the card beside it moves while you only flick past, and how the frames run.
//   node scripts/measure-tools.js [out.json]
// Compare two versions by running it on each. Times are from headless Chromium
// on this computer: good for before and after, not for what another one will do.
const fs = require('node:fs');
const { chromium } = require('@playwright/test');
const { feed } = require('../test/e2e/feed');
const { cardMenu, pictures, LABELS } = require('../test/e2e/home-menu');

const VIDEOS = Array.from({ length: 240 }, (_, i) => ({ id: `feedvideo${String(i).padStart(3, '0')}`, title: `Video number ${i}`, channel: i % 6 === 2 ? `One ${i}` : `Channel ${(i * i) % 17}`, views: `${i * 37 % 900 + 1}K`, age: `${['2d', '5h', '3w', '1w', '4mo', '6d', '2y'][i % 7]} ago`, length: `${(i * 7) % 24 + 1}:10`, watched: i % 9 === 0 ? 40 : 0 }));
// Ways the mouse goes between the two rows. drift: px to the side per switch;
// rest: ms on a row before the next switch.
const PATHS = [
  { name: 'straight', drift: () => 0, rest: 60 },
  { name: 'slightly left', drift: () => -8, rest: 60 },
  { name: 'zigzag', drift: i => (i % 2 ? 10 : -10), rest: 60 },
  { name: 'fast zigzag', drift: i => (i % 2 ? 10 : -10), rest: 25 },
  { name: 'stopping on each', drift: i => (i % 2 ? 6 : -6), rest: 700 },
];
const SWITCHES = 16;

function watch() { // in the page
  const tabs = [...document.querySelectorAll('.byte-tool')], see = document.querySelector('.byte-see');
  const R = window.__R = { unlit: [], frames: [], cards: 0 };
  let was = null, since = 0, last = 0, size = '';
  addEventListener('pointermove', e => {
    const on = tabs.find(t => { const r = t.getBoundingClientRect(); return e.clientY >= r.top && e.clientY <= r.bottom; });
    if (!on || on === was) return;
    if (since) R.unlit.push(performance.now() - since); // left before it lit up
    was = on;
    since = performance.now();
  }, true);
  const frame = now => {
    if (last) R.frames.push(now - last);
    last = now;
    if (since && was.hasAttribute('data-on')) { R.unlit.push(performance.now() - since); since = 0; }
    const s = see.style.width + see.style.height;
    if (size && s !== size) R.cards++;
    size = s;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

(async () => {
  const browser = await chromium.launch(), rows = [];
  for (const slow of [1, 6]) for (const path of PATHS) {
    const page = await browser.newPage();
    await pictures(page);
    await feed(page, {}, { videos: VIDEOS });
    await page.evaluate(cardMenu, LABELS);
    await page.evaluate(() => document.querySelector('ytd-continuation-item-renderer').remove());
    const cdp = await page.context().newCDPSession(page), metrics = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));
    await cdp.send('Performance.enable');
    await page.locator('.byte-ib-load').click();
    await page.waitForTimeout(1200);
    const [a, b] = [await page.locator('#byte-tool-analyze').boundingBox(), await page.locator('#byte-tool-curate').boundingBox()];
    const ys = [a.y + 55, b.y + 20];
    let x = a.x + 200;
    await page.mouse.move(x, ys[0]);
    await page.waitForTimeout(500);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: slow });
    await page.evaluate(watch);
    const from = await metrics();
    for (let i = 0; i < SWITCHES; i++) {
      const start = ys[i % 2], end = ys[(i + 1) % 2];
      for (let s = 1; s <= 3; s++) { x += path.drift(i) / 3; await page.mouse.move(x, start + (end - start) * s / 3); await page.waitForTimeout(8); }
      await page.waitForTimeout(path.rest);
    }
    const flicked = await page.evaluate(() => window.__R.cards); // before the last rest settles
    await page.waitForTimeout(500);
    const to = await metrics(), r = await page.evaluate(() => window.__R), up = list => [...list].sort((p, q) => p - q), unlit = up(r.unlit), frames = up(r.frames), round = n => Math.round(n * 10) / 10;
    rows.push({ 'slowed': `${slow}x`, path: path.name, 'unlit, typical ms': round(unlit[unlit.length >> 1]), 'longest ms': round(unlit.at(-1)), 'over 50 ms': `${unlit.filter(v => v > 50).length} of ${unlit.length}`, 'card changes': flicked, 'worst frame ms': round(frames.at(-1)), 'frames over 20 ms': `${frames.filter(v => v > 20).length} of ${frames.length}`, 'layouts': to.LayoutCount - from.LayoutCount, 'busy ms': Math.round((to.TaskDuration - from.TaskDuration) * 1000) });
    await page.close();
  }
  await browser.close();
  console.table(rows);
  if (process.argv[2]) fs.writeFileSync(process.argv[2], JSON.stringify(rows, null, 1));
})();
