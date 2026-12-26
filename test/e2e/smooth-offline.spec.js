// Tools and Curate stay light, and in reach (KIV-100), on a Home of 240 videos.
// What makes a page slow is checked by its causes (endless animations, work that
// goes on after a menu is closed, a face built again on every hover), not by
// frame times, which depend on the computer.
const { test, expect } = require('@playwright/test');
const { feed } = require('./feed');
const { cardMenu, pictures, LABELS } = require('./home-menu');

const VIDEOS = Array.from({ length: 240 }, (_, i) => ({ id: `feedvideo${String(i).padStart(3, '0')}`, title: `Video number ${i}`, channel: i % 6 === 2 ? `One ${i}` : `Channel ${(i * i) % 17}`, views: `${i * 37 % 900 + 1}K`, age: `${['2d', '5h', '3w', '1w', '4mo', '6d', '2y'][i % 7]} ago`, length: `${(i * 7) % 24 + 1}:10`, watched: i % 9 === 0 ? 40 : 0 }));
const HEADER = 112;
const row = page => page.locator('#byte-insight > .byte-ib-row'), dock = page => page.locator('#byte-curate');
const top = async l => Math.round((await l.boundingBox()).y);
const scroll = (page, y) => page.evaluate(v => scrollTo(0, v), y);

async function open(page, stored = {}) {
  await pictures(page);
  await page.addInitScript(() => { // every animation ever started, also on nodes that are gone
    window.__moves = [];
    const real = Element.prototype.animate;
    Element.prototype.animate = function (...a) { const m = real.apply(this, a); window.__moves.push(m); return m; };
  });
  const errors = await feed(page, stored, { videos: VIDEOS });
  await page.evaluate(cardMenu, LABELS);
  await page.evaluate(h => { // YouTube's fixed header: it clips its page, so sticky does nothing there
    document.querySelector('ytd-continuation-item-renderer').remove();
    document.body.insertAdjacentHTML('beforeend', `<div id="masthead-container" style="position:fixed;z-index:2020;top:0;left:0;right:0;height:${h}px;background:#222"></div>`);
    document.querySelector('ytd-page-manager').style.cssText = `display:block;padding-top:${h}px`;
    document.querySelector('ytd-browse').style.overflow = 'hidden';
  }, HEADER);
  await expect(page.locator('.byte-ib-load')).toBeVisible();
  return errors;
}
async function curate(page) {
  await page.locator('.byte-ib-load').click();
  await page.locator('#byte-tool-curate').hover();
  await page.locator('.byte-cta').click();
  await expect(dock(page)).toBeVisible();
}
const running = page => page.evaluate(() => window.__moves.filter(a => a.playState === 'running').length);

test('looking at Tools leaves nothing running, and no picture draws while it is out of sight', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => { window.__drawn = 0; const real = CanvasRenderingContext2D.prototype.clearRect; CanvasRenderingContext2D.prototype.clearRect = function (...a) { window.__drawn++; return real.apply(this, a); }; });
  for (let i = 0; i < 3; i++) {
    await page.locator('.byte-ib-load').click();
    await page.locator('#byte-tool-curate').hover();
    await expect(page.locator('.byte-cta')).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.__drawn), 'the picture moves').toBeGreaterThan(5);
    await page.locator('#byte-tool-analyze').hover();
    await expect(page.locator('.byte-map-ways')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.byte-tools')).toHaveCount(0);
  }
  await expect.poll(() => running(page)).toBe(0);
  const was = await page.evaluate(() => window.__drawn);
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.__drawn)).toBe(was);
  expect(errors).toEqual([]);
});

test('a screen is built once: going back to it is the same one, until the feed changes', async ({ page }) => {
  await open(page);
  await page.locator('.byte-ib-load').click();
  const map = page.locator('.byte-face:not([inert]) .byte-map-cells'), pick = page.locator('.byte-face:not([inert]) .byte-cta'), curateTab = page.locator('#byte-tool-curate'), analyze = page.locator('#byte-tool-analyze');
  await map.evaluate(n => { n.id = 'the-first'; });
  await curateTab.hover();
  await expect(pick).toBeVisible();
  await analyze.hover();
  await expect(map).toHaveId('the-first');
  await page.evaluate(() => document.querySelector('ytd-rich-item-renderer').remove());
  await curateTab.hover();
  await expect(pick).toBeVisible();
  await analyze.hover();
  await expect(map).not.toHaveId('the-first');
  await expect(map.locator('i')).toHaveCount(239);
});

// How the mouse goes: [x, y] steps, about 8 ms apart.
async function glideOver(page, steps) { for (const [x, y] of steps) { await page.mouse.move(x, y); await page.waitForTimeout(8); } }

test('Tools: the row under the mouse lights up at once; the card waits until the mouse rests', async ({ page }) => {
  const errors = await open(page);
  await page.locator('.byte-ib-load').click();
  await expect(page.locator('.byte-map-ways')).toBeVisible();
  await expect.poll(() => running(page)).toBe(0);
  const [a, c] = [await page.locator('#byte-tool-analyze').boundingBox(), await page.locator('#byte-tool-curate').boundingBox()], x = a.x + 220, up = a.y + 55, down = c.y + 20;
  await page.mouse.move(x, up);
  await page.evaluate(() => { // which row is lit each time the mouse has moved, and every size the card takes
    window.__lit = []; window.__sizes = new Set();
    addEventListener('pointermove', e => { const on = e.target.closest?.('.byte-tool'); if (on) queueMicrotask(() => window.__lit.push(on.hasAttribute('data-on'))); });
    const see = document.querySelector('.byte-see'), look = () => { window.__sizes.add(see.offsetWidth); if (see.isConnected) requestAnimationFrame(look); };
    look();
  });
  // Up and down, drifting left all the way: once this held the light back 140 ms.
  for (let i = 0; i < 6; i++) await glideOver(page, [[x - i * 12 - 4, up + 12], [x - i * 12 - 6, i % 2 ? up : down], [x - i * 12 - 8, i % 2 ? up - 4 : down + 4]]);
  const seen = await page.evaluate(() => ({ lit: window.__lit, sizes: window.__sizes.size }));
  expect(seen.lit.length).toBeGreaterThan(10);
  expect(seen.lit.every(Boolean), 'always the row under the mouse').toBe(true);
  expect(seen.sizes, 'a flick leaves the card alone').toBe(1);

  // Resting brings the card; heading for it across the other row doesn't.
  const curateTab = page.locator('#byte-tool-curate'), analyze = page.locator('#byte-tool-analyze');
  await page.mouse.move(x, down + 8);
  await expect(page.locator('.byte-face:not([inert]) .byte-cta')).toBeVisible();
  await expect(curateTab).toHaveAttribute('aria-selected', 'true');
  await expect.poll(() => running(page)).toBe(0);
  await glideOver(page, Array.from({ length: 16 }, (_, i) => [x - i * 14, down - i * 3]));
  await page.mouse.move(a.x - 40, up);
  await expect(curateTab, 'the light goes back to the card you see').toHaveAttribute('data-on', '');
  await expect(analyze).not.toHaveAttribute('data-on', '');
  await expect(curateTab).toHaveAttribute('aria-selected', 'true');
  expect(errors).toEqual([]);
});

test('a group turns on and off by its own button only', async ({ page }) => {
  await open(page);
  await curate(page);
  const groups = page.locator('.byte-dk-gp button'), n = await groups.count();
  expect(n).toBeGreaterThan(2);
  const pressed = () => groups.evaluateAll(all => all.map(b => b.getAttribute('aria-pressed') === 'true'));
  for (let i = 0; i < n; i++) await groups.nth(i).click();
  expect(await pressed()).toEqual(Array(n).fill(true));
  for (let i = 0; i < n; i++) {
    await groups.nth(i).click();
    expect(await pressed()).toEqual(Array.from({ length: n }, (_, k) => k > i));
    await expect(dock(page)).toContainText(i === n - 1 ? 'Click a video' : `${await page.locator('[data-byte-pick]').count()} videos`);
  }
  await expect(page.locator('[data-byte-pick]')).toHaveCount(0);
});

for (const [name, stored] of [['grid', {}], ['list', { byte_list_view: true }]]) {
  test(`${name}: the bar's row stays under YouTube's header, and nothing in the feed moves`, async ({ page }) => {
    const errors = await open(page, stored);
    const place = () => page.evaluate(() => Math.round(document.querySelector('[data-id="feedvideo030"]').getBoundingClientRect().top + scrollY));
    const was = await place(), home = await page.locator('.byte-ib-toggle').boundingBox();
    await scroll(page, 900);
    await expect(page.locator('#byte-insight')).toHaveAttribute('data-stuck', '');
    expect(await top(row(page))).toBe(HEADER + 12);
    const now = await page.locator('.byte-ib-toggle').boundingBox();
    expect([now.x, now.width]).toEqual([home.x, home.width]);
    expect(await place()).toBe(was);

    // The list hangs under it, over the feed.
    await page.locator('.byte-ib-toggle').click();
    await expect(page.locator('#byte-insight-rest')).toBeVisible();
    await expect(page.locator('.byte-ib-toggle')).toHaveAttribute('aria-expanded', 'true');
    expect(await place()).toBe(was);
    await page.keyboard.press('Escape');
    await expect(page.locator('#byte-insight-rest')).toBeHidden();
    await expect(page.locator('.byte-ib-toggle')).toBeFocused();

    // Tools and Curate from down here.
    await curate(page);
    expect(await place()).toBe(was);
    await page.locator('.byte-ib-toggle').click();
    await page.locator('#byte-insight-rest .byte-rk').first().click();
    await expect(dock(page)).toContainText('1 channel');
    await dock(page).getByRole('button', { name: 'Cancel' }).click();

    await scroll(page, 0);
    await expect(page.locator('#byte-insight')).not.toHaveAttribute('data-stuck', '');
    await expect(page.locator('#byte-insight-rest')).toBeHidden();
    expect(await page.locator('.byte-ib-toggle').boundingBox()).toEqual(home);
    expect(errors).toEqual([]);
  });
}

test('one-video channels: the mark is left of the name, and no name moves', async ({ page }) => {
  await open(page);
  await page.locator('.byte-ib-toggle').click();
  await page.locator('.byte-ib-ones-btn').click();
  const words = () => page.locator('.byte-ib-ones-cols a').evaluateAll(all => all.slice(0, 12).map(a => { const r = document.createRange(); r.selectNodeContents(a); return Math.round(r.getBoundingClientRect().left); }));
  await expect.poll(() => running(page)).toBe(0);
  const was = await words();
  await curate(page);
  expect(await words()).toEqual(was);
  const mark = await page.locator('.byte-ib-ones-cols a').first().evaluate(a => a.getBoundingClientRect().left + parseFloat(getComputedStyle(a, '::before').left) + parseFloat(getComputedStyle(a, '::before').width));
  expect(mark).toBeLessThan(was[0]);
});

test('no pick mark shows through the Tools menu', async ({ page }) => {
  await open(page);
  await curate(page);
  await page.locator('.byte-ib-load').click();
  const [menu, mark] = await page.evaluate(() => [getComputedStyle(document.querySelector('#byte-insight')).zIndex, getComputedStyle(document.querySelector('ytd-rich-item-renderer'), '::before').zIndex].map(Number));
  expect(menu).toBeGreaterThan(mark);
});
