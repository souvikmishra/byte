// Tools (KIV-7) and Curate (KIV-3) with List view, Calm titles and Sort (KIV-68,
// KIV-69, KIV-80), offline, on cards with YouTube's real markup (./feed.js) and
// the card menu of ./home-menu.js.
const { test, expect } = require('@playwright/test');
const { feed, cards, lockup } = require('./feed');
const { agree, cardMenu, pictures, LABELS, pointAt, choose } = require('./home-menu');

const AGES = ['2d', '5h', '3w', '1w', '4mo', '6d'], CHANNELS = ['Desk Theory', 'Transit Notes', 'Volt Lab', 'Far North', 'Pixel Sprint'];
const id = i => `feedvideo${String(i).padStart(2, '0')}`;
const VIDEOS = Array.from({ length: 24 }, (_, i) => ({ id: id(i), title: i === 0 ? 'THIS CHANGED EVERYTHING!!!' : `Video number ${i}`, channel: CHANNELS[(i * i) % 5], views: `${i + 1}K`, age: `${AGES[i % 6]} ago`, length: `${(i * 7) % 24 + 6}:10` }));
const LIST = { byte_list_view: true };

const card = (page, i) => page.locator(`[data-id="${id(i)}"]`);
// Playwright scrolls the page when it retries on something that moves.
const still = page => page.waitForFunction(() => !document.getAnimations().some(a => a.id === 'byte-motion' && a.playState === 'running' && a.effect.getTiming().iterations !== Infinity));
const face = (page, stage) => page.locator(`#byte-curate .byte-d-${stage}:not([inert])`);
const next = page => page.locator('#byte-curate .byte-dk:not([inert]) .byte-next');
const seen = async page => (await cards(page)).map(c => c.id);
const change = (page, stored) => page.evaluate(s => window.chrome.storage.local.set(s), stored);
async function open(page, stored = {}, { more = false, width } = {}) {
  await pictures(page);
  const errors = await feed(page, stored, { videos: VIDEOS, width });
  await page.evaluate(cardMenu, LABELS);
  if (!more) await page.evaluate(() => document.querySelector('ytd-continuation-item-renderer').remove());
  await expect(page.locator('.byte-ib-load')).toBeVisible();
  await expect(page.locator('.byte-sort')).toBeVisible();
  return errors;
}
async function sort(page, name) {
  await page.locator('.byte-sort').click();
  await still(page);
  await page.getByRole('menuitemradio', { name }).click();
  await expect(page.getByRole('menuitemradio')).toHaveCount(0);
  // The videos leave, then land; between the two nothing runs for a moment.
  await page.evaluate(async () => {
    const moving = () => document.getAnimations().some(a => a.id === 'byte-motion' && a.playState === 'running');
    for (let calm = 0; calm < 12; calm = moving() ? 0 : calm + 1) await new Promise(requestAnimationFrame);
  });
}
async function pick(page, ...list) {
  await page.locator('.byte-ib-load').click();
  await still(page);
  await page.locator('#byte-tool-curate').hover();
  await still(page);
  await page.locator('.byte-cta').click();
  await expect(face(page, 'pick')).toBeVisible();
  await still(page);
  for (const i of list) await choose(page, card(page, i));
}
async function remove(page) {
  await next(page).click();
  await agree(page);
  await page.mouse.move(3, 3);
  await expect(face(page, 'hold')).toBeVisible();
}
const undo = page => page.locator('#byte-curate').getByRole('button', { name: /^Undo/ }).click();

for (const [name, stored] of [['grid', {}], ['list', LIST]]) {
  test(`${name}: picks, removes, tells YouTube, and removed cards stay away when the view changes`, async ({ page }) => {
    const errors = await open(page, stored);
    await pick(page, 1, 4);
    await expect(page.locator('[data-byte-pick]')).toHaveCount(2);
    await remove(page);
    await expect(card(page, 1)).toBeHidden();
    await expect(card(page, 4)).toBeHidden();
    // Switching the view during the 8 seconds, both ways round.
    for (const on of [!stored.byte_list_view, !!stored.byte_list_view]) {
      await change(page, { byte_list_view: on });
      await expect(page.locator('#byte-list-style')).toHaveCount(on ? 1 : 0);
      await expect(card(page, 1)).toBeHidden();
      await expect(card(page, 4)).toBeHidden();
    }
    expect(await page.evaluate(() => window.__pressed), 'nothing before the 8 seconds are over').toEqual([]);
    await expect(face(page, 'done')).toBeVisible({ timeout: 30000 });
    expect(await page.evaluate(() => window.__pressed)).toEqual([[id(1), LABELS.less], [id(4), LABELS.less]]);
    expect(await seen(page)).toHaveLength(22);
    expect(errors).toEqual([]);
  });
}

test('list: the choices and the label sit at the row’s end, in place of its numbers, and nothing moves', async ({ page }) => {
  await open(page, LIST);
  await page.locator('#byte-insight .byte-ib-toggle').first().click(); // Curate opens the channel list: open it first
  await still(page);
  const spots = () => page.evaluate(() => [...document.querySelectorAll('ytd-rich-item-renderer')].map(c => [c, c.querySelector('h3 a'), c.querySelector('.ytBadgeShapeText')].map(e => { const b = e.getBoundingClientRect(); return [b.x, b.y, b.width, b.height]; })));
  const before = await spots();
  await pick(page, 2);
  expect(await spots()).toEqual(before);
  const look = i => card(page, i).evaluate(c => { const s = getComputedStyle(c, '::before'), see = q => getComputedStyle(c.querySelector(q)).visibility; return { label: s.content, right: s.right, numbers: ['yt-thumbnail-bottom-overlay-view-model', '.ytContentMetadataViewModelMetadataTextLastPart', '.ytLockupMetadataViewModelMenuButton'].map(see), title: see('h3 a'), channel: see('.ytAttributedStringLink'), back: getComputedStyle(c).backgroundColor }; });
  await page.mouse.move(3, 3);
  const picked = await look(2), free = await look(3);
  expect(picked).toMatchObject({ label: '"Not interested"', right: '12px', numbers: ['hidden', 'hidden', 'hidden'], title: 'visible', channel: 'visible' });
  expect(free).toMatchObject({ label: 'none', numbers: ['visible', 'visible', 'hidden'] });
  expect(picked.back).not.toBe(free.back);
  // Both choices fit in the row, clear of the channel's name.
  await pointAt(page, card(page, 3));
  const row = await card(page, 3).boundingBox(), name = await card(page, 3).locator('.ytAttributedStringLink').boundingBox();
  for (const act of ['less', 'stop']) {
    const b = await page.locator(`.byte-ask button[data-act="${act}"]`).boundingBox();
    expect(b.y).toBeGreaterThanOrEqual(row.y);
    expect(b.y + b.height).toBeLessThanOrEqual(row.y + row.height);
    expect(b.x).toBeGreaterThan(name.x + name.width);
    expect(b.x + b.width).toBeLessThanOrEqual(row.x + row.width);
  }
  expect(await spots()).toEqual(before);
});

test('list: a removed row falls to dust, it doesn’t just go blank', async ({ page }) => {
  await open(page, { ...LIST, byte_calm_titles: true });
  await pick(page, 0, 3);
  await next(page).click();
  await page.evaluate(() => { window.__drawn = []; const f = CanvasRenderingContext2D.prototype.fillText; CanvasRenderingContext2D.prototype.fillText = function (t, ...a) { window.__drawn.push(t); return f.call(this, t, ...a); }; });
  await agree(page);
  await expect(page.locator('#byte-dust')).toBeVisible();
  const drawn = await page.evaluate(() => window.__drawn);
  for (const words of ['This Changed Everything!', 'Desk Theory', '1K', '2d', '6:10', 'Video number 3']) expect(drawn).toContain(words);
  await expect(page.locator('#byte-dust')).toHaveCount(0);
  await undo(page);
  await expect(card(page, 0)).toBeVisible();
});

for (const [name, stored] of [['grid', {}], ['list', LIST]]) {
  test(`${name}: Undo in a sorted feed puts every video back in its sorted place, also when sorted meanwhile`, async ({ page }) => {
    const errors = await open(page, stored);
    await sort(page, 'Most viewed first');
    const most = await seen(page);
    expect(most[0]).toBe(id(23));
    await pick(page, 23, 21);
    await remove(page);
    await expect.poll(() => seen(page)).toEqual(most.filter(v => v !== id(23) && v !== id(21)));
    await sort(page, 'YouTube’s order');
    await sort(page, 'Most viewed first');
    await expect(card(page, 23)).toBeHidden();
    await page.mouse.move(3, 3);
    await undo(page);
    await expect.poll(() => seen(page)).toEqual(most);
    expect(await page.evaluate(() => window.__pressed)).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test('YouTube emptying most of the sorted cards doesn’t end the sort', async ({ page }) => {
  await open(page, LIST);
  await sort(page, 'Most viewed first');
  await page.evaluate(ids => { for (const v of ids) { const c = document.querySelector(`[data-id="${v}"]`); c.setAttribute('data-byte-gone', v); } }, VIDEOS.slice(0, 16).map(v => v.id));
  await pick(page, 16);
  await page.locator('#byte-curate').getByRole('button', { name: 'Cancel' }).click();
  await expect(page.locator('.byte-sort')).toHaveAttribute('data-sorted', '');
});

test('the map shows the feed as it is seen: sorted, with calm titles, and goes to the row', async ({ page }) => {
  await open(page, { ...LIST, byte_calm_titles: true });
  await sort(page, 'Oldest first');
  const now = await seen(page), titleOf = v => { const at = VIDEOS.findIndex(x => x.id === v); return at === 0 ? 'This Changed Everything!' : VIDEOS[at].title; };
  await page.locator('.byte-ib-load').click();
  const blocks = page.locator('.byte-map .byte-map-cells i');
  await expect(blocks).toHaveCount(24);
  expect(await blocks.evaluateAll(els => els.map(e => e.getAttribute('aria-label').split(',')[0]))).toEqual(now.map(titleOf));
  // First look lights what is on the first screen.
  const top = await page.evaluate(() => [...document.querySelectorAll('ytd-rich-item-renderer')].filter(c => { const r = c.getBoundingClientRect(); return r.height && r.top + r.height / 2 < innerHeight; }).length);
  const lit = await blocks.evaluateAll(els => els.map(e => e.classList.contains('b1') || e.classList.contains('b2')));
  expect(lit).toEqual(lit.map((_, i) => i < top));
  await blocks.nth(20).click();
  await expect(page.locator(`[data-id="${now[20]}"] h3 a`)).toBeFocused();
  await expect(page.locator(`[data-id="${now[20]}"]`)).toBeInViewport();
});

test('Tools and Sort: one open at a time, side by side in one row, Sort first', async ({ page }) => {
  await open(page, LIST);
  const tools = page.locator('.byte-ib-load'), sortB = page.locator('.byte-sort');
  const [a, b] = [await sortB.boundingBox(), await tools.boundingBox()];
  expect(a.x + a.width).toBeLessThanOrEqual(b.x);
  expect(a.y + a.height / 2).toBeCloseTo(b.y + b.height / 2, 0);
  await tools.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.byte-tools')).toBeVisible();
  await sortB.evaluate(n => n.click());
  await expect(page.locator('.byte-tools')).toHaveCount(0);
  await expect(page.locator('.byte-sort-menu')).toBeVisible();
  await tools.evaluate(n => n.click());
  await expect(page.locator('.byte-sort-menu')).toHaveCount(0);
  await expect(sortB).toHaveAttribute('aria-expanded', 'false');
  // Neither menu lets the header, the rows or the open channel list through.
  await page.keyboard.press('Escape');
  await page.locator('#byte-insight .byte-ib-toggle').first().click();
  for (const [button, menu] of [[tools, '.byte-tools > div'], [sortB, '.byte-sort-menu']]) {
    await button.click();
    await still(page);
    const covered = await page.locator(menu).evaluateAll(els => els.every(m => { const r = m.getBoundingClientRect(); for (let x = r.left + 16; x < r.right - 16; x += 24) for (let y = r.top + 16; y < Math.min(r.bottom - 16, innerHeight); y += 12) { const hit = document.elementFromPoint(x, y); if (!m.contains(hit) && !m.parentElement.contains(hit)) return false; } return true; }));
    expect(covered).toBe(true);
    await page.keyboard.press('Escape');
  }
});

for (const [name, stored] of [['grid', {}], ['list', LIST]]) {
  test(`${name}: Analyze feed with a sorted feed: videos wait under the line, Sort takes them in`, async ({ page }) => {
    const errors = await open(page, stored, { more: true });
    await sort(page, 'Most viewed first');
    const extra = Array.from({ length: 60 }, (_, i) => ({ ...VIDEOS[i % 24], id: `latevideo${String(i).padStart(2, '0')}`, title: `Late ${i}`, views: `${100 + i}K` }));
    // YouTube's side: more videos while its load-more element is in view, then the end.
    await page.evaluate(batches => {
      const more = document.querySelector('ytd-continuation-item-renderer');
      setInterval(() => {
        const r = more.getBoundingClientRect();
        if (!more.isConnected || r.top > innerHeight || r.bottom < 0) return;
        if (batches.length) more.insertAdjacentHTML('beforebegin', batches.shift()); else more.remove();
      }, 250);
    }, [0, 1, 2].map(b => extra.slice(b * 20, b * 20 + 20).map(lockup).join('')));
    const before = (await seen(page)).slice(0, 5), y = await page.evaluate(() => scrollY);
    await page.locator('.byte-ib-load').click();
    await still(page);
    await page.getByRole('button', { name: 'Analyze feed' }).last().click();
    await expect(page.locator('.byte-map .byte-map-cells i')).toHaveCount(84, { timeout: 20000 });
    await expect(page.locator('#byte-sort-late')).toContainText('60 new videos');
    expect((await seen(page)).slice(0, 5)).toEqual(before);
    expect(await page.evaluate(() => scrollY)).toBe(y);
    await page.keyboard.press('Escape');
    await page.locator('#byte-sort-late button').evaluate(n => n.click());
    await expect(page.locator('#byte-sort-late')).toHaveCount(0);
    await expect.poll(async () => (await seen(page))[0]).toBe('latevideo59');
    expect(errors).toEqual([]);
  });
}

test('a notice goes above the bar and the list’s header, and they stay where they are', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('byte-debug-break', 'titles'));
  await open(page, { ...LIST, byte_calm_titles: true });
  await expect(page.locator('[data-byte-notice]').first()).toBeVisible({ timeout: 15000 });
  const ids = await page.evaluate(() => { const out = []; for (let n = document.querySelector('ytd-rich-grid-renderer > #contents'); n && out.length < 4; n = n.previousElementSibling) out.push(n.id || (n.hasAttribute('data-byte-notice') ? 'notice' : n.localName)); return out; });
  expect(ids.slice(0, 4)).toEqual(['contents', 'byte-list-head', 'byte-insight', 'notice']);
});
