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
  await expect(button(page)).toHaveAttribute('aria-label', 'Tools');
  return errors;
}
const button = page => page.locator('#byte-insight .byte-ib-load');
const item = page => page.locator('.byte-tool');
// Tools, then the Analyze entry ("Analyze feed", or "Keep loading" after a stop).
// Clicking while the menu is still opening makes Playwright scroll the page itself, so wait.
const begin = async page => {
  await button(page).click();
  await expect.poll(() => page.evaluate(() => document.querySelector('.byte-tools').getAnimations().length)).toBe(0);
  await item(page).click();
};
const pill = page => page.locator('#byte-load-pill');
const cards = page => page.locator('ytd-rich-item-renderer').count();
const pinned = page => page.locator('#byte-fullload-style');

test('Analyze feed loads the feed to its end without moving the page', async ({ page }) => {
  const errors = await feed(page);
  expect(await cards(page), 'control: nothing loads by itself').toBe(24);
  await begin(page);
  await expect(button(page)).toHaveAttribute('aria-label', 'Stop');
  await expect(button(page)).toHaveAttribute('aria-label', 'Whole feed');
  expect(await cards(page)).toBe(120);
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await expect(page.locator('#byte-insight .byte-ib-summary')).toContainText('120 videos');
  await expect(pinned(page)).toHaveCount(0);
  await expect(pill(page)).toHaveCount(0);
  // The popup's share hears about the whole feed.
  expect((await page.evaluate(() => window.__memories())).at(-1).total).toBe(120);
  await expect(button(page), 'Tools again').toHaveAttribute('aria-label', 'Tools', { timeout: 8000 });
  expect(errors).toEqual([]);
});

test('Stop stops it, Keep loading goes on', async ({ page }) => {
  const errors = await feed(page, { total: 100000, batch: 6 });
  await begin(page);
  await expect.poll(() => cards(page)).toBeGreaterThan(48);
  await button(page).click();
  await expect(button(page)).toHaveAttribute('aria-label', 'Tools');
  await expect(pinned(page)).toHaveCount(0);
  await expect.poll(async () => { const a = await cards(page); await page.evaluate(() => new Promise(r => setTimeout(r, 300))); return (await cards(page)) - a; }).toBe(0);
  const stopped = await cards(page);
  await button(page).click();
  await expect(item(page)).toContainText(`Stopped at ${stopped} videos`);
  await item(page).click();
  await expect.poll(() => cards(page)).toBeGreaterThan(stopped);
  expect(errors).toEqual([]);
});

test('scrolled away from the bar, the pill counts and stops; at the bar it goes', async ({ page }) => {
  const errors = await feed(page, { total: 100000, batch: 6 });
  await begin(page);
  await expect(pill(page)).toHaveCount(0);
  await page.evaluate(() => scrollTo(0, 700));
  await expect(pill(page)).toContainText(/\d+ videos · 7 channels/);
  const y = await page.evaluate(() => scrollY);
  await page.evaluate(() => scrollTo(0, 0));
  await expect(pill(page)).toHaveCount(0);
  await page.evaluate(() => scrollTo(0, 700));
  await pill(page).getByRole('button', { name: 'Stop' }).click();
  await expect(pill(page)).toHaveCount(0);
  await expect(button(page)).toHaveAttribute('aria-label', 'Tools');
  expect(await page.evaluate(() => scrollY)).toBe(y);
  expect(errors).toEqual([]);
});

test('pauses at 1,000 videos and asks', async ({ page }) => {
  const errors = await feed(page, { total: 5000, batch: 200 });
  await page.evaluate(() => scrollTo(0, 700));
  await page.evaluate(() => { document.querySelector('.byte-ib-load').click(); document.querySelector('.byte-tool').click(); });
  await expect(pill(page)).toContainText('Paused · 1,', { timeout: 15000 });
  await expect(button(page)).toHaveAttribute('aria-label', 'Tools');
  const n = await cards(page);
  await pill(page).getByRole('button', { name: 'Keep loading' }).click();
  await expect.poll(() => cards(page)).toBeGreaterThan(n);
  expect(errors).toEqual([]);
});

test('another page, or the bar turned off, ends it', async ({ page }) => {
  const errors = await feed(page, { total: 100000, batch: 6 });
  await begin(page);
  await expect(pinned(page)).toHaveCount(1);
  await page.evaluate(() => window.__navigate('/feed/subscriptions', window.__page('subscriptions', window.__cards(['a', 'a', 'b']))));
  await expect(pinned(page)).toHaveCount(0);
  await expect(button(page)).toHaveAttribute('aria-label', 'Tools');
  await page.evaluate(() => window.__navigate('/', document.querySelector('ytd-browse[page-subtype="home"]')));
  await expect(button(page)).toHaveAttribute('aria-label', 'Tools');
  await begin(page);
  await expect(pinned(page)).toHaveCount(1);
  await page.evaluate(() => window.__change({ byte_channel_bar: false }));
  await expect(page.locator('#byte-insight')).toHaveCount(0);
  await expect(pinned(page)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('YouTube stops answering: it gives up and offers to go on', async ({ page }) => {
  await feed(page, { total: 100000, answer: false });
  await begin(page);
  await expect(button(page)).toHaveAttribute('aria-label', 'Stop');
  await expect(button(page)).toHaveAttribute('aria-label', 'Tools', { timeout: 16000 });
  await expect(pinned(page)).toHaveCount(0);
});

// Where the circle is, every frame, until `until` holds.
const track = page => page.evaluate(() => {
  window.__fly = [];
  (function f() {
    const e = document.querySelector('#byte-load-pill[data-flying] button, .byte-ib-load[data-flying]');
    if (e) { const r = e.getBoundingClientRect(); window.__fly.push([r.left + r.width / 2, r.top + r.height / 2]); }
    requestAnimationFrame(f);
  })();
});
const fly = page => page.locator('[data-flying]');

test('the circle flies from the bar to the pill, and back', async ({ page }) => {
  const errors = await feed(page, { total: 100000, batch: 6 });
  await begin(page);
  await expect(button(page)).toHaveAttribute('data-dial', 'busy');
  await track(page);
  await page.evaluate(() => scrollTo(0, 700));
  await expect(pill(page)).toBeVisible();
  await expect(fly(page)).toHaveCount(0);
  const down = await page.evaluate(() => window.__fly.splice(0));
  expect(down.length).toBeGreaterThan(8);
  expect(down[0][1]).toBeLessThan(80); // out from under the header
  expect(down.at(-1)[1]).toBeGreaterThan(720);
  expect(Math.max(...down.map(p => p[1])) - down.at(-1)[1], 'it settles, it does not bounce').toBeLessThan(8);
  await page.evaluate(() => scrollTo(0, 0));
  await expect(pill(page)).toHaveCount(0);
  await expect(fly(page)).toHaveCount(0);
  const up = await page.evaluate(() => window.__fly.splice(0));
  const home = await button(page).boundingBox();
  expect(Math.hypot(up.at(-1)[0] - home.x - home.width / 2, up.at(-1)[1] - home.y - home.height / 2)).toBeLessThan(12);
  await expect(page.locator('[data-away]')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('turning back halfway goes on from where the circle is', async ({ page }) => {
  const errors = await feed(page, { total: 100000, batch: 6 });
  await begin(page);
  await track(page);
  await page.evaluate(() => scrollTo(0, 700));
  await expect.poll(() => page.evaluate(() => (window.__fly.at(-1) || [0, 0])[1])).toBeGreaterThan(250);
  await page.evaluate(() => scrollTo(0, 0));
  await expect(pill(page)).toHaveCount(0);
  await expect(fly(page)).toHaveCount(0);
  const path = await page.evaluate(() => window.__fly);
  const jumps = path.slice(1).map((p, i) => Math.hypot(p[0] - path[i][0], p[1] - path[i][1]));
  expect(Math.max(...jumps), 'no jump').toBeLessThan(260);
  expect(errors).toEqual([]);
});

test('a page change in mid-flight leaves no circle behind', async ({ page }) => {
  const errors = await feed(page, { total: 100000, batch: 6 });
  await begin(page);
  await page.evaluate(() => scrollTo(0, 700));
  await expect(fly(page)).toHaveCount(1);
  await page.evaluate(() => window.__navigate('/feed/subscriptions', window.__page('subscriptions', window.__cards(['a', 'a', 'b']))));
  await expect(fly(page)).toHaveCount(0);
  await expect(pill(page)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('finished: a tick, then Tools comes back with no jump', async ({ page }) => {
  await feed(page, { total: 60 });
  await begin(page);
  await expect(button(page)).toHaveAttribute('data-dial', 'done');
  const widths = await page.evaluate(() => new Promise(done => {
    const out = [], t = () => document.querySelector('.byte-ib-toggle').getBoundingClientRect().width;
    let after = 0;
    (function f() { out.push(t()); if (document.querySelector('[data-dial]') || after++ < 40) requestAnimationFrame(f); else done(out); })();
  }));
  const steps = widths.slice(1).map((w, i) => Math.abs(w - widths[i]));
  expect(widths[0] - widths.at(-1), 'the bar gives the room back').toBeGreaterThan(20);
  expect(Math.max(...steps), 'in small steps').toBeLessThan(20);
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

test('reduced motion: no flight, no shrinking, the same places', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const errors = await feed(page, { total: 100000, batch: 6 });
  await begin(page);
  await track(page);
  await page.evaluate(() => scrollTo(0, 700));
  await expect(pill(page)).toBeVisible();
  await page.evaluate(() => scrollTo(0, 0));
  await expect(pill(page)).toHaveCount(0);
  expect(await page.evaluate(() => window.__fly.length)).toBe(0);
  expect(errors).toEqual([]);
});
