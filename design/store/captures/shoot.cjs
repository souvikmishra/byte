'use strict';
// Photographs the real extension on a saved YouTube page, without YouTube's logo or red. See "Captures" in ../README.md.
// Usage: BYTE_FILM_KIT=<folder> node design/store/captures/shoot.cjs [shorts list map curate grid popup]
const fs = require('fs'), path = require('path'), { pathToFileURL } = require('url'), { chromium } = require('@playwright/test');
const Y = require('./page.cjs'), { card, SHELF, PROMO, DATA, HERE, ROOT, ORDER } = Y;
const OUT = path.join(HERE, 'out/store'); if (!HERE) throw new Error('set BYTE_FILM_KIT, see design/store/README.md'); fs.mkdirSync(OUT, { recursive: true });
const W = 1120, H = 860, DPR = 3, which = process.argv.slice(2), J = {}, file = path.join(OUT, 'places.json');
if (fs.existsSync(file)) Object.assign(J, JSON.parse(fs.readFileSync(file)));
const wait = (p, ms) => p.waitForTimeout(ms), errorsOf = new WeakMap(); // what each page threw or logged as an error: a picture of a broken page is never saved
const shot = async (p, n) => { const e = errorsOf.get(p); if (!e || e.length) throw new Error(`${n}: ${e ? e.join('\n') : 'nobody listens for errors on this page'}`); await p.screenshot({ path: path.join(OUT, n + '.png') }); console.log(n); };
const box = async l => { const r = await l.boundingBox(); return r && [r.x, r.y, r.width, r.height].map(v => +v.toFixed(1)); };
const I = { Home: 'M4 10.5 12 4l8 6.5V20h-5.5v-6h-5v6H4z', Shorts: 'M8 3h8a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM10 18h4', Subscriptions: 'M5 8h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2zM6 5h12M8.5 2h7', You: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20.5a7.5 7.5 0 0 1 15 0' };
const HREF = { Home: '/', Shorts: '/shorts/', Subscriptions: '/feed/subscriptions', You: '/feed/you' };
const CSS = `tp-yt-app-drawer{display:none!important}ytd-app[guide-persistent-and-visible] ytd-page-manager.ytd-app,ytd-page-manager{margin-left:76px!important}
ytd-mini-guide-renderer{display:block!important;position:fixed;left:0;top:56px;width:76px;padding:4px;box-sizing:border-box;z-index:3;background:#0f0f0f}
ytd-mini-guide-entry-renderer{display:block}ytd-mini-guide-entry-renderer a{display:flex;flex-direction:column;align-items:center;gap:6px;padding:15px 0 13px;border-radius:10px;font:400 10px/14px Roboto,Arial;color:#f1f1f1;text-decoration:none}
ytd-mini-guide-entry-renderer svg{width:24px;height:24px;fill:none;stroke:currentColor;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round}
.ytThumbnailOverlayProgressBarHostWatchedProgressBar{position:absolute!important;left:0;right:0;bottom:0;margin:0!important}.ytThumbnailOverlayProgressBarHostWatchedProgressBarSegment,[class*=WatchedProgressBarSegment]{background:#f1f1f1!important}
.neutral{display:block;width:30px;height:20px;border-radius:6px;background:#5a5a5e;margin-left:4px}.film-row>*:nth-child(n+6){display:none!important}`;
async function home(o) {
  const h = await Y.home({ w: W, h: H, dpr: DPR, menu: true, ...o });
  errorsOf.set(h.page, h.errors);
  await h.page.addStyleTag({ content: CSS });
  await h.page.evaluate(([I, HREF]) => {
    document.querySelectorAll('ytd-topbar-logo-renderer ytd-logo').forEach(e => { const s = document.createElement('span'); s.className = 'neutral'; e.replaceWith(s); });
    const g = document.querySelector('ytd-mini-guide-renderer'); g.hidden = false; g.removeAttribute('hidden');
    g.innerHTML = Object.keys(I).map(n => `<ytd-mini-guide-entry-renderer><a title="${n}" href="${HREF[n]}"><svg viewBox="0 0 24 24"><path d="${I[n]}"/></svg>${n}</a></ytd-mini-guide-entry-renderer>`).join('');
    document.querySelectorAll('.film-h svg').forEach(e => e.remove());
    dispatchEvent(new Event('resize'));
  }, [I, HREF]);
  await wait(h.page, 1500);
  const rest = async () => { await h.page.mouse.move(3, 500); await wait(h.page, 500); };
  return { ...h, rest };
}
const list = (a, half = []) => a.map((p, i) => card(p, i, half.includes(i))).join('');
const ON = { byte_grid_columns: 3, byte_calm_titles: true }, LOOP = [0, 1, 18, 5, 6, 3, 2, 15, 7, 21, 24, 27, 28, 16, 19, 23, 26, 12, 9, 10, 14, 29, 11, 20];
const DO = {
  async shorts() {
    const cards = SHELF + list(LOOP);
    { const { b, page, rest } = await home({ cards, stored: { ...ON, byte_hide_shorts: false, byte_channel_bar: false, byte_calm_titles: false } }); await rest(); await shot(page, 'before'); await b.close(); }
    const { b, page, rest } = await home({ cards, stored: ON }); await rest(); await shot(page, 'after'); await b.close();
  },
  async list() {
    const cards = list([2, 5, 6, 0, 22, 26, 17, 4, 7, 19, 1, 18, 25, 9, 28, 21, 13, 10], [1, 4, 8]);
    const { b, page, rest } = await home({ cards, stored: { ...ON, byte_list_view: true } }); await rest(); await shot(page, 'list');
    const sort = page.locator('#byte-insight button', { hasText: 'Sort' }).first(); J.sort = await box(sort); await sort.click(); await wait(page, 600);
    const it = page.getByText('Shortest first').first(); await it.hover(); await wait(page, 500); J.sortItem = await box(it); await shot(page, 'sort-menu');
    await it.click(); await wait(page, 1500); await rest(); await shot(page, 'sorted'); await page.mouse.move(300, 354); await wait(page, 600); await shot(page, 'sorted-hover');
    await sort.click(); await wait(page, 700); await rest(); await shot(page, 'sorted-menu'); await b.close();
  },
  async map() {
    const n = 241, cards = ORDER.slice(0, n).map((k, i) => card(k.pic, i, k.half && i % 2 === 0)).join('');
    const { b, page, rest } = await home({ cards, stored: ON, h: H }); await page.evaluate(() => document.querySelectorAll('ytd-rich-grid-renderer > #contents > ytd-continuation-item-renderer').forEach(e => e.remove())); await wait(page, 1500);
    await page.locator('.byte-ib-load').first().click(); await wait(page, 1400); await rest(); await shot(page, 'tools');
    const go = page.locator('.byte-go').first(); console.log(await page.locator('.byte-see').first().innerText()); if (await go.count()) { await go.click(); }
    for (let i = 0; i < 40 && !(await page.locator('.byte-see [role=listbox]').count()); i++) await wait(page, 500); await wait(page, 2500); await rest(); await shot(page, 'map');
    console.log(await page.locator('.byte-tools').innerText());
    for (const [t, n] of [['Half-watched', 'map-half'], ['Top', 'map-top'], ['Short', 'map-short'], ['Old', 'map-old']]) { const l = page.locator('.byte-tools button', { hasText: t }).first(); if (await l.count()) { await l.click(); await wait(page, 900); await rest(); await shot(page, n); } }
    J.tools = await box(page.locator('.byte-tools').first()); await b.close();
  },
  async curate() { await DO.curateAt('', 1120, 700, 3); await DO.curateAt('-wide', 1280, 656, 4); },
  async curateAt(x, w, h, cols) {
    const cards = list([0, 4, 1, 22, 18, 5, 17, 21, 6, 2, 19, 26, 25, 9, 28, 3]);
    const { b, page, rest } = await home({ cards, stored: { ...ON, byte_grid_columns: cols }, w, h }); await page.evaluate(() => document.querySelectorAll('ytd-rich-grid-renderer > #contents > ytd-continuation-item-renderer').forEach(e => e.remove())); await wait(page, 1000);
    await page.locator('.byte-ib-load').first().click(); await wait(page, 1000); await page.locator('.byte-tools [role=tab]', { hasText: 'Curate' }).first().click(); await wait(page, 1200); await rest(); await shot(page, 'curate-card' + x);
    await page.locator('.byte-see button:visible', { hasText: /curat|pick|start/i }).first().click(); await wait(page, 1600); await rest(); await shot(page, 'curate-on' + x);
    const c = n => page.locator(`ytd-rich-item-renderer [data-n="${n}"], [data-n="${n}"]`).first();
    const ask = async (n, t) => { const r = await c(n).boundingBox(); await page.mouse.move(r.x + 80, r.y + r.height - 14); await wait(page, 900); if (t) { await page.locator('.byte-ask button:visible', { hasText: t }).first().click(); await wait(page, 900); } };
    await ask(1, 'recommend'); await ask(2, 'Not interested'); await ask(0); await shot(page, 'curate-ask' + x); await rest(); await shot(page, 'curate-picked' + x);
    await page.locator('#byte-curate button:visible', { hasText: 'Review' }).first().click(); await wait(page, 1500); await rest(); await shot(page, 'curate-review' + x); J.dock = await box(page.locator('#byte-curate').first()); await b.close();
  },
  async grid() {
    const { b, page, rest } = await home({ cards: list(LOOP), stored: { ...ON, byte_grid_columns: 4 } }); await rest(); await shot(page, 'grid4'); await b.close();
  },
  async popup() {
    const counts = Object.values(LOOP.reduce((m, p) => { const c = DATA.videos[p].c; m[c] = (m[c] || 0) + 1; return m; }, {})).sort((a, b) => b - a);
    const src = fs.readFileSync(path.join(ROOT, 'scripts/screenshot-popup.js'), 'utf8'), stub = src.slice(src.indexOf('function installChromeStub'), src.indexOf('const hover ='));
    for (const [n, stored, act] of [['popup', {}, null], ['popup-list', { byte_list_view: true }, null], ['popup-colours', {}, 'colour']]) {
      const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 320, height: 575 }, deviceScaleFactor: 6, colorScheme: 'dark' });
      const errors = []; errorsOf.set(p, errors); p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && errors.push(m.text()));
      await p.addInitScript(`${stub}; installChromeStub(${JSON.stringify({ data: { byte_theme: 'dark', byte_count: 1234, byte_calm_titles: true, byte_grid_columns: 4, ...stored }, url: 'https://www.youtube.com/', status: { page: 'home', channelCounts: counts } })});`);
      await p.goto(pathToFileURL(path.join(ROOT, 'popup/popup.html')).href); await wait(p, 1200); J.popup = await p.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight]); await p.setViewportSize({ width: J.popup[0], height: J.popup[1] }); await wait(p, 300); await shot(p, n); await b.close();
    }
  },
};
(async () => { for (const w of which.length ? which : Object.keys(DO).filter(k => k !== 'curateAt')) await DO[w](); fs.writeFileSync(file, JSON.stringify(J, null, 1)); console.log(JSON.stringify(J)); })().catch(e => { console.error(e); process.exit(1); });
