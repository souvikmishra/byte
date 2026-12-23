// KIV-11, offline: the load-more skeletons finish the grid's last row, then
// add one full row. content.js on the end of a stored Home feed
// (fragments/home-continuation.html: YouTube's load-more markup and the live
// page's grid rules). Harness: ./offline.js.
const { test, expect } = require('@playwright/test');
const { open, read } = require('./offline');

const FRAGMENT = read('test/e2e/fragments/home-continuation.html');
const CONTINUATION = FRAGMENT.match(/<ytd-continuation-item-renderer[\s\S]*<\/ytd-continuation-item-renderer>/)[0];

const card = i => `<ytd-rich-item-renderer class="style-scope ytd-rich-grid-renderer" rendered-from-rich-grid=""><div class="fx-thumb"></div><div class="fx-text"><a href="/@ch${i % 3}">Channel ${i % 3}</a></div></ytd-rich-item-renderer>`;
const shortsCard = i => `<ytd-rich-item-renderer class="style-scope ytd-rich-grid-renderer" rendered-from-rich-grid=""><a href="/shorts/s${i}"><div class="fx-thumb"></div></a></ytd-rich-item-renderer>`;
const cards = (n, from = 0) => Array.from({ length: n }, (_, i) => card(from + i)).join('');

async function home(page, { count = 7, extra = '', stored = {} } = {}) {
  await page.setViewportSize({ width: 1500, height: 1000 });
  const errors = await open(page, 'https://www.youtube.com/', { byte_grid_columns: 5, ...stored });
  await page.evaluate(h => {
    const tpl = document.createElement('template');
    tpl.innerHTML = h;
    document.querySelector('ytd-page-manager').append(tpl.content.querySelector('ytd-browse'));
  }, FRAGMENT.replace('<!--CARDS-->', cards(count) + extra));
  return errors;
}

// Boxes in the viewport, rounded: the cards that show, BYTE's visible
// skeletons (not its spacers), and whether YouTube's own skeletons show.
const layout = page => page.evaluate(() => {
  const r = el => { const b = el.getBoundingClientRect(); return { x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height) }; };
  const items = [...document.querySelectorAll('#contents > ytd-rich-item-renderer')].filter(e => e.offsetHeight).map(r);
  const ghosts = [...document.querySelectorAll('.byte-ghosts .byte-ghost-card:not(.byte-ghost-spacer)')].map(r);
  const host = document.querySelector('#ghost-cards > ytd-ghost-grid-renderer');
  const cont = document.querySelector('#contents > ytd-continuation-item-renderer');
  return {
    items, ghosts,
    youtubeShown: !!host && host.getBoundingClientRect().height > 0,
    kids: document.querySelector('#contents').children.length,
    pull: cont && cont.getAttribute('data-byte-ghost'),
  };
});
const ghostCount = page => page.evaluate(() => document.querySelectorAll('.byte-ghosts .byte-ghost-card:not(.byte-ghost-spacer)').length);
const near = (a, b) => Math.abs(a - b) <= 1;

// The skeletons sit in the empty slots of the last row, then fill one row.
function expectFinishesRow(l, columns) {
  const cols = l.items.slice(0, columns).map(b => b.x);
  const last = l.items[l.items.length - 1];
  const onLast = l.items.filter(b => b.y === last.y).length;
  const beside = columns - onLast;
  expect(l.ghosts).toHaveLength(beside + columns);
  l.ghosts.slice(0, beside).forEach((g, i) => {
    expect(near(g.y, last.y), `skeleton ${i} on the last row (y ${g.y} vs ${last.y})`).toBe(true);
    expect(near(g.x, cols[onLast + i]), `skeleton ${i} in column ${onLast + i}`).toBe(true);
    expect(near(g.w, last.w)).toBe(true);
  });
  const below = l.ghosts.slice(beside);
  for (const [i, g] of below.entries()) {
    expect(g.y, 'the full row starts below the last row').toBeGreaterThan(last.y + last.h);
    expect(g.y).toBe(below[0].y);
    expect(near(g.x, cols[i]), `full-row skeleton ${i} in column ${i}`).toBe(true);
  }
  expect(l.youtubeShown, 'YouTube’s own skeletons are hidden').toBe(false);
}

test('7 videos at 5 per row: 3 skeletons beside the last 2, then a full row of 5', async ({ page }) => {
  const errors = await home(page);
  await expect.poll(() => ghostCount(page)).toBe(8);
  const l = await layout(page);
  expectFinishesRow(l, 5);
  expect(l.kids, 'nothing added to #contents').toBe(8);
  expect(errors).toEqual([]);
});

test('7 videos at 6 per row: 5 skeletons beside the last one, then a full row of 6', async ({ page }) => {
  const errors = await home(page, { stored: { byte_grid_columns: 6 } });
  await expect.poll(() => ghostCount(page)).toBe(11);
  expectFinishesRow(await layout(page), 6);
  expect(errors).toEqual([]);
});

test('a full last row gets one full row of skeletons below it, with nothing pulled up', async ({ page }) => {
  const errors = await home(page, { count: 10 });
  await expect.poll(() => ghostCount(page)).toBe(5);
  const l = await layout(page);
  expectFinishesRow(l, 5);
  expect(l.pull).toBe('0');
  expect(errors).toEqual([]);
});

test('hidden Shorts at the end of the grid take no slot', async ({ page }) => {
  const errors = await home(page, { extra: shortsCard(1) + shortsCard(2) });
  await expect.poll(() => ghostCount(page)).toBe(8);
  const l = await layout(page);
  expect(l.items).toHaveLength(7);
  expectFinishesRow(l, 5);
  expect(errors).toEqual([]);
});

test('control: the same Shorts with hiding off show and take grid slots', async ({ page }) => {
  const errors = await home(page, { extra: shortsCard(1) + shortsCard(2), stored: { byte_hide_shorts: false } });
  // 9 videos: 4 on the last row, 1 skeleton beside them, then 5.
  await expect.poll(() => ghostCount(page)).toBe(6);
  const l = await layout(page);
  expect(l.items).toHaveLength(9);
  expectFinishesRow(l, 5);
  expect(errors).toEqual([]);
});

test('the videos on the last row stay clickable under the pulled-up load-more element', async ({ page }) => {
  const errors = await home(page);
  await expect.poll(() => ghostCount(page)).toBe(8);
  const hits = await page.evaluate(() => {
    const items = [...document.querySelectorAll('#contents > ytd-rich-item-renderer')];
    return items.slice(-2).map(el => {
      const b = el.getBoundingClientRect();
      const top = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
      return !!top && el.contains(top);
    });
  });
  expect(hits).toEqual([true, true]);
  expect(errors).toEqual([]);
});

test('control: paused BYTE leaves YouTube’s own skeletons alone; resuming brings BYTE’s back', async ({ page }) => {
  const errors = await home(page, { stored: { byte_paused: true } });
  await expect.poll(() => layout(page)).toMatchObject({ youtubeShown: true, pull: null, ghosts: [] });
  await page.evaluate(() => window.__change({ byte_paused: false }));
  await expect.poll(() => ghostCount(page)).toBe(8);
  await page.evaluate(() => window.__change({ byte_paused: true }));
  await expect.poll(() => layout(page)).toMatchObject({ youtubeShown: true, pull: null, ghosts: [] });
  expect(await page.locator('.byte-ghosts').count()).toBe(0);
  expect(await page.locator('#byte-ghost-style').count()).toBe(0);
  expect(errors).toEqual([]);
});

test('after a resize the skeletons line up with the last row again', async ({ page }) => {
  const errors = await home(page);
  await expect.poll(() => ghostCount(page)).toBe(8);
  await page.setViewportSize({ width: 1100, height: 1000 });
  await expect.poll(async () => {
    const l = await layout(page);
    const last = l.items[l.items.length - 1];
    return near(l.ghosts[0].y, last.y) && near(l.ghosts[0].w, last.w);
  }).toBe(true);
  expectFinishesRow(await layout(page), 5);
  expect(errors).toEqual([]);
});

test('the next batch brings a new load-more element, laid out for the new last row', async ({ page }) => {
  const errors = await home(page);
  await expect.poll(() => ghostCount(page)).toBe(8);
  // As YouTube does it: the old load-more element goes, cards and a new one come.
  await page.evaluate(([more, cont]) => {
    const contents = document.querySelector('#contents');
    contents.querySelector(':scope > ytd-continuation-item-renderer').remove();
    contents.insertAdjacentHTML('beforeend', more + cont);
  }, [cards(4, 7), CONTINUATION]);
  // 11 videos: one on the last row, 4 skeletons beside it, then 5.
  await expect.poll(() => ghostCount(page)).toBe(9);
  expectFinishesRow(await layout(page), 5);
  expect(errors).toEqual([]);
});
