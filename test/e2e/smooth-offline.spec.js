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
  const words = () => page.locator('.byte-ib-ones-cols li > a').evaluateAll(all => all.slice(0, 12).map(a => { const r = document.createRange(); r.selectNodeContents(a); return Math.round(r.getBoundingClientRect().left); }));
  await expect.poll(() => running(page)).toBe(0);
  const was = await words();
  await curate(page);
  expect(await words()).toEqual(was);
  const mark = await page.locator('.byte-ib-ones-cols a').first().evaluate(a => a.getBoundingClientRect().left + parseFloat(getComputedStyle(a, '::before').left) + parseFloat(getComputedStyle(a, '::before').width));
  expect(mark).toBeLessThan(was[0]);
});

test('a one-video channel has two ways out while you are on it: its page, and its video here (KIV-132)', async ({ page }) => {
  const errors = await open(page);
  await page.locator('.byte-ib-toggle').click();
  await page.locator('.byte-ib-ones-btn').click();
  await expect.poll(() => running(page)).toBe(0);
  const li = page.locator('.byte-ib-ones-cols li', { hasText: 'One 122' }), channel = li.locator('.byte-ways a'), video = li.getByRole('button'), ways = li.locator('.byte-ways');
  const places = () => page.locator('#byte-insight').evaluate(bar => [...bar.querySelectorAll('li')].map(n => { const r = n.getBoundingClientRect(), w = document.createRange(); w.selectNodeContents(n.firstElementChild); return [r.x, r.y, r.width, r.height, w.getBoundingClientRect().x].map(Math.round).join(); }).join(' ') + bar.offsetHeight);
  const was = await places();
  await expect(ways).toHaveCSS('opacity', '0');
  await li.hover();
  await expect(ways).toHaveCSS('opacity', '1');
  expect(await places(), 'nothing moves').toBe(was);
  await expect(channel).toHaveAttribute('href', '/@One122');
  const [a, b, name] = [await channel.boundingBox(), await video.boundingBox(), await li.locator('> a').boundingBox()];
  expect(Math.min(a.width, a.height, b.width, b.height)).toBeGreaterThanOrEqual(24);
  expect(name.x + name.width, 'the name is not under them').toBeLessThanOrEqual(a.x);
  await channel.hover();
  await expect(page.locator('.byte-tip')).toHaveText('Open channel');
  await video.hover();
  await expect(page.locator('.byte-tip')).toHaveText('Show its video in the feed');
  await video.click();
  const card = page.locator('ytd-rich-item-renderer[data-id="feedvideo122"]');
  await expect(card).toBeInViewport({ ratio: 0.9 });
  await expect(card.locator('h3 a')).toBeFocused();
  await expect(page.locator('.byte-tip')).toHaveCount(0);
  // From the list that hangs under the stuck row: it folds, and the video is not behind it.
  await page.locator('.byte-ib-toggle').click();
  await expect(page.locator('#byte-insight')).toHaveAttribute('data-peek', '');
  const far = page.locator('.byte-ib-ones-cols li', { hasText: 'One 20' }).first();
  if (!await far.isVisible()) await page.locator('.byte-ib-ones-btn').click();
  await far.hover();
  await far.getByRole('button').click();
  await expect(page.locator('#byte-insight[data-peek]')).toHaveCount(0);
  await expect(page.locator('ytd-rich-item-renderer:has(h3 a:focus)')).toBeInViewport({ ratio: 0.9 });
  expect(errors).toEqual([]);
});

test('from the keyboard: Tab goes from a one-video channel to its video button, once; while picking there are none (KIV-132)', async ({ page }) => {
  const errors = await open(page);
  await page.locator('.byte-ib-toggle').click();
  await page.locator('.byte-ib-ones-btn').click();
  const rows = page.locator('.byte-ib-ones-cols li');
  await page.locator('.byte-ib-ones-btn').focus();
  await page.keyboard.press('Tab');
  await expect(rows.nth(0).locator('> a')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(rows.nth(0).getByRole('button', { name: /^Show the video from One \d+ in the feed$/ })).toBeFocused();
  await expect(rows.nth(0).locator('.byte-ways')).toHaveCSS('opacity', '1');
  await page.keyboard.press('Tab');
  await expect(rows.nth(1).locator('> a')).toBeFocused();
  await page.keyboard.press('Tab');
  const from = (await rows.nth(1).locator('> a').textContent()).trim();
  await page.keyboard.press('Enter');
  await expect(page.locator('ytd-rich-item-renderer:has(h3 a:focus)')).toContainText(from);
  await page.evaluate(() => scrollTo(0, 0));
  await curate(page);
  await rows.nth(3).hover();
  await expect(rows.nth(3).locator('.byte-ways a')).toBeHidden();
  await expect(rows.nth(3).getByRole('checkbox')).toHaveCount(1);
  expect(errors).toEqual([]);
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

// ── What makes it stutter, by its causes (KIV-6) ──

// Which properties every animation outside the cards that BYTE starts moves.
const LAID_OUT = ['height', 'width', 'marginTop', 'marginBottom', 'paddingTop', 'paddingBottom', 'top', 'left'];
const moved = page => page.evaluate(() => window.__moves.slice(window.__told || 0, window.__told = window.__moves.length).map(m => ({ on: m.effect.target.id || m.effect.target.className || m.effect.target.localName, props: [...new Set(m.effect.getKeyframes().flatMap(k => Object.keys(k)))] })));
// How often the page asks each card who it is from: the cost of a look at the whole feed.
const countReads = page => page.evaluate(() => {
  window.__reads = 0;
  for (const name of ['querySelector', 'querySelectorAll']) {
    const real = Element.prototype[name];
    Element.prototype[name] = function (sel) { if (this.localName === 'ytd-rich-item-renderer') window.__reads++; return real.call(this, sel); };
  }
});
const reads = page => page.evaluate(() => { const n = window.__reads; window.__reads = 0; return n; });

for (const [name, stored] of [['grid', {}], ['list', { byte_list_view: true }]]) {
  test(`${name}: the channel bar opens and closes without laying the page out again, also when turned round halfway`, async ({ page }) => {
    const errors = await open(page, stored), card = page.locator('ytd-rich-item-renderer').first(), toggle = page.locator('.byte-ib-toggle');
    await expect.poll(() => running(page)).toBe(0);
    const shut = await top(card);
    await moved(page);
    await toggle.click();
    const opening = await moved(page);
    expect(opening.length).toBeGreaterThan(3);
    expect(opening.filter(m => m.props.some(p => LAID_OUT.includes(p)))).toEqual([]);
    await expect.poll(() => running(page)).toBe(0);
    const wide = await top(card);
    expect(wide).toBeGreaterThan(shut + 40);
    await toggle.click();
    expect((await moved(page)).filter(m => m.props.some(p => LAID_OUT.includes(p)))).toEqual([]);
    await expect.poll(() => running(page)).toBe(0);
    await expect.poll(() => top(card)).toBe(shut);
    // Halfway: no jump. Where the card is in every frame, from the first click to the end.
    const path = await page.evaluate(async () => {
      const b = document.querySelector('.byte-ib-toggle'), c = document.querySelector('ytd-rich-item-renderer'), at = [], frame = () => new Promise(requestAnimationFrame);
      const look = async ms => { for (const t = performance.now(); performance.now() - t < ms;) { await frame(); at.push([performance.now(), c.getBoundingClientRect().top]); } };
      b.click(); await look(110);
      const before = c.getBoundingClientRect().top;
      b.click();
      const after = c.getBoundingClientRect().top;
      await look(600);
      return { before, after, end: at.at(-1)[1] };
    });
    expect(path.before).toBeGreaterThan(shut + 5);
    expect(Math.abs(path.after - path.before), 'it turns round where it is').toBeLessThan(2);
    expect(Math.round(path.end)).toBe(shut);
    expect(errors).toEqual([]);
  });
}

test('the player, and BYTE\u2019s own pop-ups, are no news about the feed', async ({ page }) => {
  const errors = await open(page, { byte_list_view: true, byte_calm_titles: true });
  await curate(page);
  await expect.poll(() => running(page)).toBe(0);
  await page.evaluate(() => { const v = document.createElement('div'); v.className = 'html5-video-player'; document.body.append(v); });
  await countReads(page);
  // The player goes on changing for longer than BYTE waits between two full looks at the feed (2 s).
  const busy = () => page.evaluate(async () => { for (let i = 0; i < 45; i++) { document.querySelector('.html5-video-player').textContent = String(i); await new Promise(r => setTimeout(r, 60)); } });
  await busy();
  await reads(page); // what was still due when this began
  await busy();
  expect(await reads(page), 'the player').toBe(0);
  await page.locator('ytd-rich-item-renderer').nth(2).hover();
  await expect(page.locator('.byte-ask')).toBeVisible();
  await busy();
  expect(await reads(page), 'the choices over a card').toBeLessThan(10);
  expect(errors).toEqual([]);
});

test('List view and Calm titles read a card that changed, not the whole feed, and before it is painted', async ({ page }) => {
  const errors = await open(page, { byte_list_view: true, byte_calm_titles: true });
  await expect.poll(() => running(page)).toBe(0);
  await countReads(page);
  await expect.poll(() => reads(page), 'the feed has been read').toBe(0);
  const seen = await page.evaluate(async () => {
    const card = document.querySelectorAll('ytd-rich-item-renderer')[5], a = card.querySelector('a.ytLockupMetadataViewModelTitle');
    window.__reads = 0;
    a.querySelector('span').textContent = 'THIS IS ANOTHER VIDEO ENTIRELY!!!';
    await new Promise(r => queueMicrotask(r)); // the observer has asked for its frame; ours comes after it, in the same one
    await new Promise(requestAnimationFrame);
    return { title: a.getAttribute('data-byte-title'), reads: window.__reads };
  });
  expect(seen.title).toBe('This Is Another Video Entirely!');
  expect(seen.reads).toBeLessThan(10);
  expect(errors).toEqual([]);
});

const nth = (page, i) => page.locator('ytd-rich-item-renderer').nth(i);

for (const [name, stored] of [['grid', {}], ['list', { byte_list_view: true }]]) {
  test(`${name}: going to a video far down the feed lands on it, and scrolling back up doesn’t jump`, async ({ page }) => {
    const errors = await open(page, stored);
    await page.locator('.byte-ib-load').click();
    await still(page);
    await page.locator('.byte-map-cells').focus();
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    await expect(page.locator('.byte-tools')).toHaveCount(0);
    const spot = () => nth(page, 239).evaluate(c => { const r = c.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; });
    await expect.poll(spot).toBe(true);
    // Up again in steps: a card in the middle moves by as much as was scrolled.
    const jumps = await page.evaluate(async () => {
      const frame = () => new Promise(requestAnimationFrame), out = [];
      for (let i = 0; i < 25; i++) {
        const c = document.elementsFromPoint(innerWidth / 2, innerHeight / 2).map(n => n.closest('ytd-rich-item-renderer')).find(Boolean), was = c && c.getBoundingClientRect().top;
        scrollBy(0, -160);
        await frame(); await frame();
        if (c) out.push(Math.abs(c.getBoundingClientRect().top - was - 160));
      }
      return out;
    });
    expect(jumps.length).toBeGreaterThan(15);
    expect(Math.max(...jumps)).toBeLessThan(3);
    expect(errors).toEqual([]);
  });
}

test('picking quiets only the cards near the screen, follows a scroll, and gives them back', async ({ page }) => {
  const errors = await open(page);
  const rests = i => nth(page, i).evaluate(c => getComputedStyle(c.querySelector('a')).pointerEvents);
  await curate(page);
  await expect.poll(() => rests(1)).toBe('none');
  expect(await rests(230)).toBe('auto');
  expect(await page.locator('[data-byte-rest]').count()).toBeLessThan(60);
  await nth(page, 230).scrollIntoViewIfNeeded();
  await expect.poll(() => rests(230)).toBe('none');
  // Paused, the cards are YouTube's; on again, they rest again.
  await page.evaluate(() => window.__change({ byte_paused: true }));
  await expect.poll(() => rests(230)).toBe('auto');
  await page.evaluate(() => window.__change({ byte_paused: false }));
  await expect(dock(page)).toBeVisible();
  await nth(page, 230).scrollIntoViewIfNeeded(); // the grid's columns came back, so the page moved
  await expect.poll(() => rests(230)).toBe('none');
  await dock(page).getByRole('button', { name: 'Cancel' }).click();
  await expect(page.locator('[data-byte-rest]')).toHaveCount(0);
  expect(await rests(230)).toBe('auto');
  expect(errors).toEqual([]);
});

test('in the list hanging under the row, the one-video names fold away as they do in the page', async ({ page }) => {
  const errors = await open(page);
  await scroll(page, 900);
  await page.locator('.byte-ib-toggle').click();
  const names = page.locator('.byte-ib-ones-cols'), list = page.locator('#byte-insight-rest'), button = page.locator('.byte-ib-ones-btn');
  const light = async () => { // where the running fold begins and ends
    await button.click();
    return page.evaluate(() => document.querySelector('.byte-ib-ones-cols').getAnimations().filter(a => a.id === 'byte-motion').flatMap(a => a.effect.getKeyframes()).filter(k => 'opacity' in k).map(k => Number(k.opacity)));
  };
  const place = () => nth(page, 30).evaluate(c => Math.round(c.getBoundingClientRect().top)), was = await place(), low = (await list.boundingBox()).height;
  expect(await light()).toEqual([0, 1]);
  await still(page);
  await expect(names).toBeVisible();
  expect((await list.boundingBox()).height).toBeGreaterThan(low);
  expect(await light()).toEqual([1, 0, 0]);
  await still(page);
  await expect(names).toBeHidden();
  expect((await list.boundingBox()).height).toBeCloseTo(low, 1);
  expect(await place()).toBe(was);
  await expect.poll(() => running(page)).toBe(0);
  expect(errors).toEqual([]);
});

test('Curate left while removed cards still fade: they are all seen again', async ({ page }) => {
  const errors = await open(page);
  await curate(page);
  await page.locator('#byte-insight-rest .byte-rk').first().click();
  await dock(page).getByRole('button', { name: 'Review' }).click();
  await page.evaluate(() => { // the moment they start to fade, the bar is turned off
    new MutationObserver((_, o) => { if (!document.querySelector('[data-byte-dust]')) return; o.disconnect(); window.__faded = true; window.__change({ byte_channel_bar: false }); }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['data-byte-dust'] });
  });
  const hold = dock(page).locator('.byte-dk:not([inert]) .byte-next'), b = await hold.boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await expect.poll(() => page.evaluate(() => window.__faded)).toBe(true);
  await page.mouse.up();
  await expect(dock(page)).toHaveCount(0);
  await page.waitForTimeout(700); // longer than the cards take to go
  expect(await page.evaluate(() => [...document.querySelectorAll('ytd-rich-item-renderer')].filter(c => getComputedStyle(c).opacity !== '1' || getComputedStyle(c).display === 'none' || c.hasAttribute('data-byte-dust')).length)).toBe(0);
  expect(errors).toEqual([]);
});

test('cards that load during the review rest too, and the middle button opens nothing', async ({ page, context }) => {
  const errors = await open(page);
  await curate(page);
  await page.locator('#byte-insight-rest .byte-rk').first().click();
  await dock(page).getByRole('button', { name: 'Review' }).click();
  await page.evaluate(() => { const c = document.querySelector('ytd-rich-item-renderer').cloneNode(true); for (const n of [...c.attributes]) if (n.name.startsWith('data-byte')) c.removeAttribute(n.name); c.id = 'late'; document.querySelector('ytd-rich-item-renderer').before(c); });
  await expect(page.locator('#late')).toHaveAttribute('data-byte-rest', '');
  const b = await page.locator('#late').boundingBox();
  await page.mouse.click(b.x + 40, b.y + 40, { button: 'middle' });
  await page.locator('#late a').first().dispatchEvent('auxclick', { button: 1 });
  expect(context.pages().length).toBe(1);
  expect(errors).toEqual([]);
});

for (const [name, stored] of [['grid', {}], ['list', { byte_list_view: true }]]) {
  test(`${name}: starting Curate restyles what is near the screen, not the whole feed`, async ({ page, browser }) => {
    const errors = await open(page, stored);
    await page.locator('.byte-ib-load').click();
    await still(page);
    await page.locator('#byte-tool-curate').hover();
    await expect(page.locator('.byte-cta')).toBeVisible();
    await still(page);
    await browser.startTracing(page, { categories: ['devtools.timeline', 'disabled-by-default-devtools.timeline'] });
    await page.locator('.byte-cta').click();
    await expect(dock(page)).toBeVisible();
    await still(page);
    const { traceEvents } = JSON.parse((await browser.stopTracing()).toString());
    const most = Math.max(...traceEvents.filter(e => e.name === 'UpdateLayoutTree').map(e => e.args.elementCount || 0));
    expect(most, 'the count is there').toBeGreaterThan(0);
    expect(most, '240 cards; before, every element in them').toBeLessThan(1500);
    expect(errors).toEqual([]);
  });
}
