// Tools and Curate stay light, and in reach (KIV-100), on a Home of 240 videos.
// What makes a page slow is checked by its causes (endless animations, work that
// goes on after a menu is closed, a face built again on every hover), not by
// frame times, which depend on the computer.
const { test, expect } = require('@playwright/test');
const { feed } = require('./feed');
const { cardMenu, pictures, LABELS, choose } = require('./home-menu');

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
const still = page => page.waitForFunction(() => !document.getAnimations().some(a => a.id === 'byte-motion' && a.playState === 'running' && a.effect.getTiming().iterations !== Infinity));
async function curate(page) {
  await page.locator('.byte-ib-load').click();
  await still(page); // a scroll while the menu opens would move the row from under the pointer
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
    await still(page); // a scroll while the menu opens would move the row from under the pointer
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
    await expect(dock(page)).toContainText(i === n - 1 ? 'Point at a video' : `${await page.locator('[data-byte-pick="less"]').count()} videos`);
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

// YouTube's header as on the live page, 27 Dec 2026: its layers, its glass, its rules.
// topics: Home's row of topics, where one sheet of glass is behind both.
async function openGlass(page, { topics, dark }) {
  const errors = await open(page);
  await page.evaluate(([withTopics, night]) => {
    const app = document.querySelector('ytd-app'), ground = night ? 'rgba(15, 15, 15, .8)' : 'rgba(255, 255, 255, .9)', mode = withTopics ? 'with-chipbar' : 'without-chipbar';
    document.documentElement.toggleAttribute('dark', night);
    document.getElementById('masthead-container').remove();
    app.insertAdjacentHTML('afterbegin', `<style>
      html, body { background: ${night ? '#0f0f0f' : '#fff'}; --yt-sys-color-baseline--base-background: ${night ? '#0f0f0f' : '#fff'}; }
      #frosted-glass.ytd-app { position: fixed; top: 0; width: 100%; z-index: 2018; height: 56px; }
      #frosted-glass.with-chipbar.ytd-app { background: ${ground}; backdrop-filter: blur(48px); height: 112px; }
      #frosted-glass.without-chipbar.ytd-app { display: none; }
      #masthead-container { position: fixed; z-index: 2020; top: 0; left: 0; right: 0; height: 56px; }
      ytd-masthead { display: block; position: relative; height: 56px; z-index: 0; }
      ytd-masthead #background { position: absolute; inset: 0; z-index: -1; }
      ytd-masthead[frosted-glass-mode="without-chipbar"] #background { background: ${ground}; backdrop-filter: blur(48px); }
      #chips-wrapper { position: fixed; z-index: 2019; top: 56px; left: 0; right: 0; height: 56px; }
      .ytThumbnailViewModelImage { background: none !important; }
      ytd-rich-item-renderer:nth-child(3n) .ytThumbnailViewModelHost { background: #f33; } ytd-rich-item-renderer:nth-child(3n + 1) .ytThumbnailViewModelHost { background: #3c3; } ytd-rich-item-renderer:nth-child(3n + 2) .ytThumbnailViewModelHost { background: #36f; }
    </style>
    <div id="frosted-glass" class="${mode} style-scope ytd-app"></div>
    <div id="masthead-container"><ytd-masthead frosted-glass-mode="${mode}"><div id="background" class="style-scope ytd-masthead"></div></ytd-masthead></div>`);
    if (withTopics) document.querySelector('ytd-rich-grid-renderer').insertAdjacentHTML('beforebegin', '<ytd-feed-filter-chip-bar-renderer><div id="chips-wrapper"></div></ytd-feed-filter-chip-bar-renderer>');
    document.querySelector('ytd-page-manager').style.paddingTop = withTopics ? '112px' : '56px';
    document.querySelector('ytd-rich-item-renderer:last-child').remove(); // BYTE looks at the page again
  }, [topics, dark]);
  return errors;
}

// How much the picture changes from one line of pixels to the next around `y`: the
// biggest step, from the left edge to `wide` (the bar's words start at 24).
async function seam(page, y, wide = 1500) {
  const png = (await page.screenshot({ clip: { x: 0, y: y - 6, width: wide, height: 12 } })).toString('base64');
  return page.evaluate(async src => {
    const img = new Image();
    img.src = `data:image/png;base64,${src}`;
    await img.decode();
    const c = document.createElement('canvas'), g = c.getContext('2d');
    c.width = img.width; c.height = img.height;
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    let most = 0;
    for (let row = 1; row < c.height; row++) for (let x = 0; x < c.width; x += 5) for (let k = 0; k < 3; k++) most = Math.max(most, Math.abs(d[(row * c.width + x) * 4 + k] - d[((row - 1) * c.width + x) * 4 + k]));
    return most;
  }, png);
}

for (const [name, topics, dark] of [['topics, dark', true, true], ['topics, light', true, false], ['no topics, dark', false, true], ['no topics, light', false, false]]) {
  test(`${name}: the stuck row and YouTube's header are one sheet of glass`, async ({ page }) => {
    const errors = await openGlass(page, { topics, dark }), head = topics ? 112 : 56, bar = page.locator('#byte-insight'), glass = page.locator('#byte-glass-style');
    await expect(glass).toHaveCount(0);
    await scroll(page, 460);
    await expect(bar).toHaveAttribute('data-stuck', '');
    await expect(glass).toHaveCount(1);
    await expect.poll(() => top(row(page))).toBe(head + 12);
    await expect.poll(() => running(page)).toBe(0);
    expect(await seam(page, head), 'no edge where the header ends').toBeLessThanOrEqual(4);
    const colours = await page.evaluate(y => ['chips-wrapper', 'masthead-container'].map(id => document.getElementById(id)).filter(Boolean).every(n => { const r = n.getBoundingClientRect(); return n.contains(document.elementFromPoint(700, r.top + 20)); }) && !!document.elementFromPoint(1440, y + 24).closest('#byte-insight'), head);
    expect(colours, 'the header stays on top, the row is in reach under it').toBe(true);

    // The channel list hangs on the same sheet.
    await page.locator('.byte-ib-toggle').click();
    const list = page.locator('#byte-insight-rest');
    await expect(list).toBeVisible();
    await expect.poll(() => running(page)).toBe(0);
    const [end, sheet] = await page.evaluate(() => {
      const own = getComputedStyle(document.querySelector('#byte-insight'), '::before'), theirs = document.querySelector('#frosted-glass').offsetHeight;
      return [document.querySelector('#byte-insight-rest').getBoundingClientRect().bottom, theirs || parseFloat(own.height)];
    });
    expect(Math.abs(end - sheet)).toBeLessThanOrEqual(1);
    expect(await seam(page, head + 46, 20), 'nor where the list begins').toBeLessThanOrEqual(4);
    await page.keyboard.press('Escape');

    await scroll(page, 0);
    await expect(bar).not.toHaveAttribute('data-stuck', '');
    await expect(glass).toHaveCount(0);
    if (topics) expect(await page.locator('#frosted-glass').evaluate(n => n.offsetHeight)).toBe(112);
    expect(errors).toEqual([]);
  });
}

test('an open channel list, scrolled half away, stays under the header', async ({ page }) => {
  await openGlass(page, { topics: true, dark: true });
  await page.locator('.byte-ib-toggle').click();
  await expect.poll(() => running(page)).toBe(0);
  const list = page.locator('#byte-insight-rest'), box = await list.boundingBox();
  await scroll(page, Math.round(box.y + box.height / 2 - 60));
  await expect(page.locator('#byte-insight')).toHaveAttribute('data-stuck', '');
  expect(await page.evaluate(() => { const n = document.elementFromPoint(300, 80); return !!n.closest('#byte-insight-rest'); })).toBe(false);
});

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
  await choose(page, page.locator('ytd-rich-item-renderer').first());
  await page.locator('.byte-ib-load').click();
  const [menu, mark] = await page.evaluate(() => [getComputedStyle(document.querySelector(document.querySelector('#byte-insight[data-stuck]') ? '#byte-insight > .byte-ib-row' : '#byte-insight')).zIndex, getComputedStyle(document.querySelector('ytd-rich-item-renderer'), '::before').zIndex].map(Number));
  expect(menu).toBeGreaterThan(mark);
  await expect(page.locator('.byte-ask')).toHaveCount(0);
});
