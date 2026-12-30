// KIV-7, offline: Analyze feed, from Tools in the channel bar. A fake load-more element
// behaves like YouTube's: a batch arrives each time it comes into view, and it
// goes when the feed ends. Harness: ./offline.js.
const { test, expect } = require('@playwright/test');
const { open } = require('./offline');

test.use({ viewport: { width: 1280, height: 800 } });
const HOME = 'https://www.youtube.com/';

function buildFeed({ total, batch, answer }) {
  const card = i => `<ytd-rich-item-renderer><div style="height:150px"></div><a href="/@ch${i % 7}">Channel ${i % 7}</a></ytd-rich-item-renderer>`;
  const more = (n, k) => Array.from({ length: k }, (_, i) => card(n + i)).join('');
  const home = window.__page('home', more(0, 24));
  document.querySelector('ytd-page-manager').append(home);
  document.querySelector('ytd-page-manager').style.cssText = 'display:block;margin-top:56px'; // room for YouTube's header
  const contents = home.querySelector('#contents');
  let n = 24;
  window.__feed = { answer, loads: 0 };
  const next = () => {
    const c = document.createElement('ytd-continuation-item-renderer');
    c.style.cssText = 'display:block;height:200px';
    contents.append(c);
    const io = new IntersectionObserver(es => {
      if (!es.some(e => e.isIntersecting) || !window.__feed.answer) return;
      io.disconnect();
      window.__feed.loads++;
      setTimeout(() => {
        c.remove();
        const k = Math.min(batch, total - n);
        contents.insertAdjacentHTML('beforeend', more(n, k));
        n += k;
        if (n < total) next();
      }, 60);
    });
    io.observe(c);
  };
  next();
}
async function feed(page, { total = 120, batch = 24, answer = true, stored = {} } = {}) {
  const errors = await open(page, HOME, stored);
  await page.evaluate(buildFeed, { total, batch, answer });
  await expect(button(page)).toHaveText('Tools');
  return errors;
}
const button = page => page.locator('#byte-insight .byte-ib-load');
const go = page => page.locator('.byte-go');
const say = page => page.locator('.byte-load .byte-map-say');
const blocks = page => page.locator('.byte-load .byte-map-cells i');
const busy = page => expect(button(page)).toHaveAttribute('data-busy', '');
// Clicking while the menu is still opening makes Playwright scroll the page itself, so wait.
const still = page => expect.poll(() => page.evaluate(() => [document.querySelector('.byte-tools'), document.querySelector('.byte-go')].flatMap(n => (n ? n.getAnimations() : [])).length)).toBe(0);
const openMenu = async page => { await button(page).click(); await still(page); };
// Tools, then the button on the Analyze card.
const begin = async page => { await openMenu(page); await go(page).click(); await busy(page); };
const cards = page => page.locator('ytd-rich-item-renderer').count();
const pinned = page => page.locator('#byte-fullload-style');

test('Analyze feed loads the feed to its end in its card, which becomes the map', async ({ page }) => {
  const errors = await feed(page);
  expect(await cards(page), 'control: nothing loads by itself').toBe(24);
  await begin(page);
  await expect(say(page)).toContainText('found so far');
  await expect(say(page)).toHaveText('That\u2019s all 120.');
  await expect(blocks(page)).toHaveCount(120);
  await expect(button(page)).toHaveAttribute('data-ok', '');
  await page.evaluate(() => { document.querySelectorAll('.byte-map-cells i').forEach(c => { c.__same = true; }); });
  await expect(page.locator('.byte-map-ways')).toBeVisible({ timeout: 4000 });
  expect(await page.evaluate(() => [...document.querySelectorAll('.byte-map-cells i')].filter(c => c.__same).length), 'the same blocks').toBe(120);
  await expect(page.locator('.byte-load')).toHaveCount(0);
  await expect(go(page)).toHaveCount(0);
  await expect(page.locator('#byte-tool-analyze')).toContainText('Feed analyzed');
  await expect(page.locator('#byte-tool-analyze')).toContainText(/All loaded in \d+ seconds?\./);
  expect(await cards(page)).toBe(120);
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await expect(page.locator('#byte-insight .byte-ib-summary')).toContainText('120 videos');
  await expect(pinned(page)).toHaveCount(0);
  // The popup's share hears about the whole feed.
  expect((await page.evaluate(() => window.__memories())).at(-1).total).toBe(120);
  expect(errors).toEqual([]);
});

test('the button is on the card, moves to its corner, and stays visible as Stop while loading', async ({ page }) => {
  await feed(page, { total: 100000, batch: 6 });
  await openMenu(page);
  await expect(page.locator('.byte-tools-list .byte-go'), 'not in the list').toHaveCount(0);
  const see = page.locator('.byte-see'), a = await go(page).boundingBox(), box = await see.boundingBox();
  expect(Math.abs(a.x + a.width / 2 - box.x - box.width / 2), 'centred under the picture').toBeLessThan(1);
  await go(page).click();
  await busy(page);
  await expect(go(page)).toHaveAttribute('aria-label', 'Stop');
  await still(page);
  const b = await go(page).boundingBox(), now = await see.boundingBox();
  expect(b.width).toBe(32);
  expect(now.x + now.width - b.x - b.width).toBeLessThan(16);
  expect(b.y - now.y).toBeLessThan(20);
  await page.mouse.move(200, 700);
  await expect(go(page)).toHaveCSS('opacity', '1');
});

test('Stop stops it and opens the map so far; Load more keeps going', async ({ page }) => {
  const errors = await feed(page, { total: 100000, batch: 6 });
  await begin(page);
  await expect.poll(() => cards(page)).toBeGreaterThan(48);
  await go(page).click();
  await expect(button(page)).not.toHaveAttribute('data-busy');
  await expect(pinned(page)).toHaveCount(0);
  await expect.poll(async () => { const a = await cards(page); await page.evaluate(() => new Promise(r => setTimeout(r, 300))); return (await cards(page)) - a; }).toBe(0);
  const stopped = await cards(page);
  await expect(page.locator('.byte-face:not([inert]) .byte-map-partial')).toContainText(`Stopped. ${stopped} so far.`);
  await expect(page.locator('.byte-face:not([inert]) .byte-map-cells i')).toHaveCount(stopped);
  await page.locator('.byte-face:not([inert])').getByRole('button', { name: 'Keep going' }).click();
  await expect.poll(() => cards(page)).toBeGreaterThan(stopped);
  await expect.poll(() => blocks(page).count()).toBeGreaterThan(stopped);
  expect(errors).toEqual([]);
});

test('closed, it keeps going and Tools shows it; opened again, the blocks are there', async ({ page }) => {
  const errors = await feed(page, { total: 100000, batch: 6 });
  await begin(page);
  await page.keyboard.press('Escape');
  await expect(page.locator('.byte-tools')).toHaveCount(0);
  const n = await cards(page);
  await expect.poll(() => cards(page)).toBeGreaterThan(n);
  await busy(page);
  expect(await page.locator('.byte-tiles path').first().evaluate(p => getComputedStyle(p).animationName)).toBe('byte-tile');
  await button(page).click();
  expect(await blocks(page).count()).toBeGreaterThanOrEqual(n);
  await expect(go(page)).toHaveAttribute('aria-label', 'Stop');
  expect(errors).toEqual([]);
});

test('finished with the menu closed, it opens on the map', async ({ page }) => {
  const errors = await feed(page, { total: 60 });
  await begin(page);
  await page.keyboard.press('Escape');
  await expect(button(page)).toHaveAttribute('data-ok', '');
  await button(page).click();
  await expect(page.locator('.byte-map-ways')).toBeVisible();
  await expect(button(page)).not.toHaveAttribute('data-ok');
  await expect(page.locator('.byte-map-ways'), 'and stays on it').toHaveCount(1);
  expect(errors).toEqual([]);
});

test('from the keyboard: start, stop, go on, and end on the map', async ({ page }) => {
  const errors = await feed(page, { total: 200, batch: 8 });
  await button(page).focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(go(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await busy(page);
  await expect(go(page), 'seen while it has the focus').toHaveCSS('opacity', '1');
  await page.keyboard.press('Enter');
  await expect(page.locator('.byte-face:not([inert]) .byte-map-partial')).toContainText('Stopped.');
  await page.keyboard.press('Enter');
  await busy(page);
  await expect(page.locator('.byte-face:not([inert]) .byte-map-ways:not(.byte-ghosts)')).toBeVisible({ timeout: 15000 });
  await expect(page.locator('.byte-face:not([inert]) .byte-map-cells')).toBeFocused();
  expect(errors).toEqual([]);
});

test('pauses at 1,000 videos, shows the map so far, and offers Load more', async ({ page }) => {
  const errors = await feed(page, { total: 5000, batch: 200 });
  await begin(page);
  await expect(page.locator('.byte-face:not([inert]) .byte-map-partial')).toContainText('Paused at 1,', { timeout: 15000 });
  await expect(button(page)).toHaveAttribute('data-paused', '');
  const n = await cards(page);
  await page.locator('.byte-face:not([inert])').getByRole('button', { name: 'Keep going' }).click();
  await expect.poll(() => cards(page)).toBeGreaterThan(n);
  expect(errors).toEqual([]);
});

test('another page, or the bar turned off, ends it', async ({ page }) => {
  const errors = await feed(page, { total: 100000, batch: 6 });
  await begin(page);
  await expect(pinned(page)).toHaveCount(1);
  await page.evaluate(() => window.__navigate('/feed/subscriptions', window.__page('subscriptions', window.__cards(['a', 'a', 'b']))));
  await expect(pinned(page)).toHaveCount(0);
  await expect(button(page)).not.toHaveAttribute('data-busy');
  await page.evaluate(() => window.__navigate('/', document.querySelector('ytd-browse[page-subtype="home"]')));
  await begin(page);
  await expect(pinned(page)).toHaveCount(1);
  await page.evaluate(() => window.__change({ byte_channel_bar: false }));
  await expect(page.locator('#byte-insight')).toHaveCount(0);
  await expect(pinned(page)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('YouTube stops answering: it shows the map so far and offers to try again', async ({ page }) => {
  await feed(page, { total: 100000, answer: false });
  await begin(page);
  await expect(page.locator('.byte-face:not([inert]) .byte-map-partial')).toContainText('YouTube stopped at 24.', { timeout: 16000 });
  await expect(page.getByRole('button', { name: 'Keep going' })).toBeVisible();
  await expect(pinned(page)).toHaveCount(0);
});

test('the open list keeps its rows while loading, and they slide', async ({ page }) => {
  const errors = await feed(page, { total: 100000, batch: 6 });
  await page.locator('.byte-ib-toggle').click();
  await expect(page.locator('#byte-insight-rest')).toBeVisible();
  await page.evaluate(() => { document.querySelectorAll('.byte-rk').forEach(r => { r.__same = true; }); });
  const sum = () => page.evaluate(() => [...document.querySelectorAll('.byte-rk-c')].reduce((n, c) => n + Number(c.textContent), 0));
  const before = await sum();
  await begin(page);
  await expect.poll(sum).toBeGreaterThan(before + 12);
  expect(await page.evaluate(() => [...document.querySelectorAll('.byte-rk')].map(r => !!r.__same))).toEqual(Array(7).fill(true));
  await expect(page.locator('.byte-ib-toggle')).toHaveAttribute('aria-expanded', 'true');
  expect(errors).toEqual([]);
});

test('reduced motion: the same steps, nothing moves', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const errors = await feed(page, { total: 80 });
  await begin(page);
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  await expect(say(page)).toHaveText('That\u2019s all 80.');
  await expect(page.locator('.byte-map-ways')).toBeVisible({ timeout: 4000 });
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  expect(errors).toEqual([]);
});

// Blocks keep one size while loading and into the map, with no dead gap under them;
// once loaded, the card keeps its size as the map fades in over the placeholders.
test('blocks keep one size into the map, with no dead gap, and the finish stays in place', async ({ page }) => {
  const errors = await feed(page, { total: 173, batch: 30 });
  await begin(page);
  await still(page);
  await page.evaluate(() => {
    const seen = window.__sizes = { block: new Set(), finishChoices: new Set() };
    (function look() {
      const see = document.querySelector('.byte-see')?.getBoundingClientRect(), face = document.querySelector('.byte-see > .byte-face:not([inert])');
      if (!see || !face) return;
      const cell = face.querySelector('.byte-map-cells i');
      if (cell) seen.block.add(`${cell.offsetWidth} ${cell.offsetHeight}`);
      if (face.hasAttribute('data-done') || !face.classList.contains('byte-load')) {
        const firstChoice = face.querySelector('.byte-map-ways > *');
        if (firstChoice) seen.finishChoices.add(Math.round(firstChoice.getBoundingClientRect().top - see.top));
      }
      requestAnimationFrame(look);
    })();
  });
  await expect(page.locator('.byte-load .byte-ghosts')).toHaveAttribute('aria-hidden', 'true');
  // No dead 108px empty void while only a few rows have loaded.
  const earlyCellsH = await page.locator('.byte-load .byte-map-cells').evaluate(el => el.offsetHeight);
  expect(earlyCellsH).toBeLessThan(80);
  await expect(page.locator('.byte-map:not(.byte-load)')).toBeVisible({ timeout: 15000 });
  await expect(page.locator('.byte-ghosts'), 'the places give way to the choices').toHaveCount(0);
  await expect(page.locator('.byte-map-pick')).toBeVisible();
  const sizes = await page.evaluate(() => Object.fromEntries(Object.entries(window.__sizes).map(([k, v]) => [k, [...v]])));
  for (const [what, all] of Object.entries(sizes)) expect(all, what).toHaveLength(1);
  // Closing and reopening Tools renders the exact same card height (no snap).
  await still(page);
  const beforeClose = await page.locator('.byte-see').evaluate(el => Math.round(el.getBoundingClientRect().height));
  await page.keyboard.press('Escape');
  await button(page).click();
  await expect(page.locator('.byte-map:not(.byte-load)')).toBeVisible();
  await still(page);
  const afterReopen = await page.locator('.byte-see').evaluate(el => Math.round(el.getBoundingClientRect().height));
  expect(afterReopen).toBe(beforeClose);
  expect(errors).toEqual([]);
});

// KIV-114: the blocks came in fits and starts, some before earlier ones.
test('the blocks come in order, one after the other, and stay where they are', async ({ page }) => {
  await feed(page, { total: 200, batch: 24 });
  await page.evaluate(() => {
    const seen = new Set();
    window.__blocks = { at: [], columns: new Set() };
    const look = () => {
      const cells = document.querySelector('.byte-load .byte-map-cells');
      if (cells) {
        window.__blocks.columns.add(cells.style.gridTemplateColumns);
        for (const c of cells.children) {
          if (seen.has(c)) continue;
          seen.add(c);
          const a = c.getAnimations()[0];
          if (a) window.__blocks.at.push((a.startTime ?? document.timeline.currentTime) + a.effect.getTiming().delay);
        }
      }
      requestAnimationFrame(look);
    };
    look();
  });
  await begin(page);
  await expect(say(page)).toHaveText('That\u2019s all 200.', { timeout: 15000 });
  const { at, columns } = await page.evaluate(() => ({ at: window.__blocks.at, columns: [...window.__blocks.columns] }));
  expect(at.length, 'the ones that were not there before').toBe(200 - 24);
  // A frame of slack: a batch's animations may start a frame after the clock was read.
  expect(at.filter((t, i) => i && t < at[i - 1] - 17), 'none before an earlier one').toEqual([]);
  expect(columns, 'no reshuffle').toHaveLength(1);
});

test('pausing BYTE during Analyze unpins loading and resuming picks back up', async ({ page }) => {
  const errors = await feed(page, { total: 100000, batch: 6 });
  await begin(page);
  await expect(pinned(page)).toHaveCount(1);
  await page.evaluate(() => window.__change({ byte_paused: true }));
  await expect(pinned(page)).toHaveCount(0);
  await page.waitForTimeout(300);
  const pausedAt = await cards(page);
  await page.waitForTimeout(350);
  expect(await cards(page), 'paused tab does not keep loading').toBe(pausedAt);
  await page.evaluate(() => window.__change({ byte_paused: false }));
  await expect(pinned(page)).toHaveCount(1);
  await expect.poll(() => cards(page)).toBeGreaterThan(pausedAt);
  expect(errors).toEqual([]);
});

test('a feed that changes just before the map comes: a click on it still goes to one video, once', async ({ page }) => {
  const errors = await feed(page);
  await page.evaluate(() => { // the map is built early, on the blocks themselves; then one more video comes
    window.__went = 0;
    const real = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (...a) { if (this.matches('ytd-rich-item-renderer')) window.__went++; return real.apply(this, a); };
    new MutationObserver((_, o) => {
      if (!document.querySelector('.byte-load .byte-map-cells[role="listbox"]')) return;
      o.disconnect();
      window.__early = document.querySelector('.byte-map-cells').tabIndex;
      const all = document.querySelectorAll('ytd-rich-item-renderer'), last = all[all.length - 1], c = last.cloneNode(true);
      last.after(c);
    }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['role'] });
  });
  await begin(page);
  await expect(page.locator('.byte-map-ways:not(.byte-ghosts)')).toBeVisible({ timeout: 30000 });
  expect(await page.evaluate(() => window.__early), 'not a stop for Tab before it can be read').toBe(-1);
  await expect(page.locator('.byte-map-cells')).toHaveAttribute('tabindex', '0');
  await page.locator('.byte-map-cells i').nth(5).click();
  await expect(page.locator('.byte-tools')).toHaveCount(0);
  expect(await page.evaluate(() => window.__went)).toBe(1);
  expect(errors).toEqual([]);
});
