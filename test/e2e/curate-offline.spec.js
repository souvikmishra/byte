// KIV-3, offline: Curate. Pick, check, remove, undo, tell YouTube. The page and
// its card menu are in ./home-menu.js; harness: ./offline.js.
const { test, expect } = require('@playwright/test');
const { home, id, LABELS } = require('./home-menu');
const Core = require('../../lib/core.js');

test.use({ viewport: { width: 1280, height: 860 } });
const tools = page => page.locator('.byte-ib-load');
const tab = page => page.locator('#byte-tool-curate');
const dock = page => page.locator('#byte-curate');
const face = (page, stage) => page.locator(`#byte-curate .byte-d-${stage}:not([inert])`);
const card = (page, n) => page.locator(`ytd-rich-item-renderer[data-n="${n}"]`);
const channel = (page, name) => page.locator(`#byte-insight .byte-rk[href="/@${name}"]`);
const next = page => dock(page).locator('.byte-dk:not([inert]) .byte-next');
const yes = page => face(page, 'check').getByRole('button', { name: 'Remove', exact: true });
const undo = page => dock(page).getByRole('button', { name: /^Undo/ });
const hidden = page => page.locator('ytd-rich-item-renderer').evaluateAll(cs => cs.filter(c => getComputedStyle(c).display === 'none').map(c => Number(c.dataset.n)));
const pressed = page => page.evaluate(() => window.__pressed);
const away = page => page.mouse.move(3, 3);
// Playwright scrolls the page when it retries on something that moves.
const still = page => page.waitForFunction(() => !document.getAnimations().some(a => a.id === 'byte-motion' && a.playState === 'running'));
async function pick(page, ...cards) {
  await tools(page).click();
  await still(page); // a scroll here would stick the bar, and Curate then leaves the channel list closed
  await tab(page).hover();
  await expect(page.locator('.byte-cta')).toBeVisible();
  await still(page);
  await page.locator('.byte-cta').click();
  await expect(face(page, 'pick')).toBeVisible();
  for (const n of cards) await card(page, n).click({ position: { x: 60, y: 60 } });
}
async function remove(page) {
  await next(page).click();
  await yes(page).click();
  await away(page);
  await expect(face(page, 'hold')).toBeVisible();
}
const done = page => expect(face(page, 'done')).toBeVisible({ timeout: 30000 });

test('cards, channels and groups are picked, nothing opens, and Cancel leaves no trace', async ({ page }) => {
  const errors = await home(page);
  const url = page.url();
  await pick(page);
  await expect(dock(page)).toContainText('Click a video, a channel or a group');
  await expect(next(page), 'the whole feed is there and nothing is picked').toBeDisabled();
  await card(page, 1).locator('h3 a').click({ force: true }); // right on the link
  await expect(dock(page)).toContainText('1 video');
  await channel(page, 'ch4').click();
  const mine = await page.locator('ytd-rich-item-renderer:has(a[href="/@ch4"])').count();
  await expect(dock(page)).toContainText(`${mine + 1} videos · 1 channel`);
  await expect(page.locator('[data-byte-pick]')).toHaveCount(mine + 1);
  await card(page, 2).click(); // one of ch4's: all of them but this one
  await expect(dock(page)).toContainText(`${mine} videos`);
  await expect(channel(page, 'ch4')).toHaveAttribute('aria-checked', 'false');
  const group = page.locator('.byte-dk-gp button', { hasText: 'Short ones' });
  await group.click();
  await expect(group).toHaveAttribute('aria-pressed', 'true');
  await expect(card(page, 13)).toHaveAttribute('data-byte-pick', '');
  await group.click();
  await expect(group).toHaveAttribute('aria-pressed', 'false');
  await dock(page).getByRole('button', { name: 'Cancel' }).click();
  await expect(dock(page)).toHaveCount(0);
  await expect(page.locator('[data-byte-pick], [data-byte-curate], #byte-insight [role="checkbox"]')).toHaveCount(0);
  expect(page.url()).toBe(url);
  expect(await page.evaluate(() => window.__menu.opened)).toBe(0);
  expect(errors).toEqual([]);
});

test('a channel with one video can be picked too', async ({ page }) => {
  await home(page);
  await pick(page);
  await page.locator('.byte-ib-ones-t').click();
  await page.locator('#byte-insight .byte-ib-ones-cols a').first().click();
  await expect(dock(page)).toContainText('1 video · 1 channel');
});

test('removing hides them at once; Undo brings all of it back and YouTube hears nothing', async ({ page }) => {
  const errors = await home(page);
  const before = await page.locator('#byte-insight').textContent();
  await pick(page, 0, 3);
  await remove(page);
  await expect.poll(() => hidden(page)).toEqual([0, 3]);
  await expect(page.locator('#byte-insight')).toContainText('34 videos');
  await undo(page).click();
  await expect(dock(page)).toHaveCount(0);
  expect(await hidden(page)).toEqual([]);
  await expect.poll(() => page.locator('#byte-insight').textContent(), 'the bar counts them again').toContain('36 videos');
  expect(before).toContain('36 videos');
  await expect(page.locator('#byte-dust, [data-byte-dust], [data-byte-gone]')).toHaveCount(0);
  expect(await page.evaluate(() => window.__menu.opened)).toBe(0);
  expect(errors).toEqual([]);
});

test('Undo has its whole 8 seconds, and waits while you are on it', async ({ page }) => {
  await page.clock.install();
  await home(page);
  await pick(page, 0);
  await page.clock.pauseAt(new Date(Date.now() + 60000)); // from here time moves only when told
  await next(page).click();
  await yes(page).click();
  await away(page);
  await page.clock.runFor(7000);
  await expect(undo(page)).toHaveText('Undo1');
  await undo(page).hover();
  await page.clock.runFor(60000);
  await expect(face(page, 'hold'), 'a minute on it costs nothing').toContainText('waiting for you');
  expect(await page.evaluate(() => window.__menu.opened)).toBe(0);
  await away(page);
  await page.clock.runFor(800);
  expect(await page.evaluate(() => window.__menu.opened), 'still inside the 8 seconds').toBe(0);
  await page.clock.runFor(400);
  expect(await page.evaluate(() => window.__menu.opened)).toBe(1);
});

test('then YouTube is told, out of sight: one press per video, one per channel to stop', async ({ page }) => {
  const errors = await home(page);
  await pick(page, 0);
  await channel(page, 'ch4').click();
  await channel(page, 'ch1').click();
  await next(page).click();
  const row = page.locator('.byte-ef', { hasText: 'Channel ch1' });
  await row.locator('.byte-ef-h').click();
  await row.getByRole('button', { name: 'See less' }).click();
  await expect(row).toContainText('Asks YouTube for fewer like these.');
  await yes(page).click();
  await away(page);
  await done(page);
  const got = await pressed(page), ch1 = await page.evaluate(() => Array.from({ length: 36 }, (_, i) => i).filter(i => i % 12 !== 11 && (i * i) % 7 === 1));
  expect(got.filter(p => p[1] === LABELS.stop), 'one press for all of ch4').toEqual([[id(2), LABELS.stop]]);
  expect(got.filter(p => p[1] === LABELS.less).map(p => p[0])).toEqual([0, ...ch1].map(id));
  expect(await page.evaluate(() => window.__menu.seen), 'the menu never showed').toBe(0);
  await expect(page.locator('html')).not.toHaveAttribute('data-byte-quiet');
  await expect(card(page, 0), 'YouTube emptied it; it stays away').toBeHidden();
  await expect(card(page, 5)).toBeHidden();
  await expect(dock(page)).toHaveCount(0);
  await tools(page).click();
  await expect(tab(page)).toContainText('gone so far');
  expect(errors).toEqual([]);
});

test('Stop stops: what YouTube has not heard comes back', async ({ page }) => {
  await home(page);
  await pick(page, 0, 1, 2, 3, 4, 5);
  await page.evaluate(() => { window.__menu.delay = 500; });
  await remove(page);
  await expect.poll(async () => (await pressed(page)).length, { timeout: 20000, intervals: [50] }).toBe(2);
  await dock(page).getByRole('button', { name: 'Stop' }).click();
  await expect(face(page, 'halt')).toContainText('4 videos came back');
  expect(await hidden(page)).toEqual([0, 1]);
  await page.waitForTimeout(1200); // nothing more may be pressed
  expect((await pressed(page)).length).toBe(2);
});

test('what YouTube does not take comes back, and it says so', async ({ page }) => {
  test.setTimeout(60000);
  await home(page, { labels: { stop: LABELS.stop } }); // no "Not interested" in this menu
  await pick(page, 0, 1, 3, 4, 7);
  await remove(page);
  await done(page);
  await expect(dock(page)).toContainText('YouTube didn’t take 5 videos. They’re back');
  expect(await hidden(page)).toEqual([]);
  expect(await pressed(page)).toEqual([]);
  expect(await page.evaluate(() => window.__menu.opened), 'it gives up after three').toBe(6);
  await expect(page.locator('tp-yt-iron-dropdown'), 'no menu left open').toBeHidden();
});

test('it reads YouTube’s menu in the page’s own language', async ({ page }) => {
  const words = { less: 'Kein Interesse', stop: 'Kanal nicht empfehlen' };
  const item = (title, icon) => ({ listItemViewModel: { title: { content: title }, leadingImage: { sources: [{ clientResource: { imageName: icon } }] } } });
  await home(page, { labels: words, script: `var ytInitialData = ${JSON.stringify({ a: [item(words.less, 'HIDE'), item(words.stop, 'REMOVE')] })};` });
  await pick(page, 0);
  await remove(page);
  await done(page);
  expect(await pressed(page)).toEqual([[id(0), words.less]]);
});

test('a click of yours in the middle is yours: BYTE waits, then tries again', async ({ page }) => {
  await home(page);
  await pick(page, 0, 1);
  await page.evaluate(() => { window.__menu.delay = 700; });
  await remove(page);
  await expect.poll(() => page.evaluate(() => window.__menu.opened), { timeout: 20000, intervals: [50] }).toBe(1);
  await page.mouse.click(4, 400);
  await done(page);
  expect((await pressed(page)).map(p => p[0])).toEqual([id(0), id(1)]);
  expect(await page.evaluate(() => [window.__menu.opened, window.__menu.seen]), 'the menu that came late did not show').toEqual([3, 0]);
});

test('leaving the page inside the 8 seconds sends nothing', async ({ page }) => {
  const errors = await home(page);
  await pick(page, 0, 1);
  await remove(page);
  await expect.poll(() => hidden(page)).toEqual([0, 1]);
  await page.evaluate(() => { window.__home = document.querySelector('ytd-browse'); window.__navigate('/feed/subscriptions', window.__page('subscriptions', window.__cards(['a', 'a', 'b']))); });
  await expect(dock(page)).toHaveCount(0);
  await tools(page).click();
  await expect(page.locator('#byte-tool-analyze')).toBeVisible();
  await expect(tab(page), 'Curate is only on Home').toHaveCount(0);
  await page.evaluate(() => window.__navigate('/', window.__home));
  await expect.poll(() => hidden(page)).toEqual([]);
  expect(await page.evaluate(() => window.__menu.opened)).toBe(0);
  expect(errors).toEqual([]);
});

test('the check screen: one stop per video, Whole channel, Only this one, Keep', async ({ page }) => {
  await home(page);
  await pick(page, 1);
  await next(page).click();
  const title = dock(page).getByRole('heading'), over = name => page.locator('.byte-vd').first().getByRole('button', { name });
  await expect(title).toHaveText('Remove 1 video?');
  const all = await page.locator('ytd-rich-item-renderer:has(a[href="/@ch1"])').count();
  await page.locator('.byte-vd').first().hover();
  await over(/^Whole channel/).click();
  await expect(title).toHaveText(`Remove ${all} videos?`);
  await page.locator('.byte-vd').first().hover();
  await over(/^Only this one/).click();
  await expect(title).toHaveText('Remove 1 video?');
  await dock(page).getByRole('button', { name: 'Back' }).click();
  await expect(face(page, 'pick')).toContainText('1 video');
  await next(page).click();
  await page.locator('.byte-vd').first().hover();
  await over(/^Keep/).click();
  await expect(face(page, 'pick'), 'nothing left to remove').toContainText('Click a video');
});

test('a section and the row of videos follow each other', async ({ page }) => {
  await home(page);
  await pick(page);
  for (const c of ['ch1', 'ch2', 'ch4']) await channel(page, c).click();
  await next(page).click();
  const reel = page.locator('.byte-reel'), open = page.locator('.byte-ef[data-on]'), left = () => reel.evaluate(r => r.scrollLeft);
  await expect(open).toContainText('Channel ch1');
  await page.locator('.byte-ef-h', { hasText: 'Channel ch4' }).click();
  await expect(open).toContainText('Channel ch4');
  await expect.poll(left).toBeGreaterThan(600);
  await page.waitForTimeout(900); // the slide is over
  await reel.evaluate(r => r.scrollTo({ left: 0 }));
  await expect(open).toContainText('Channel ch1');
});

test('all of it works from the keyboard', async ({ page }) => {
  const errors = await home(page);
  const key = k => page.keyboard.press(k);
  await tools(page).focus();
  await key('Enter');
  await key('Tab');
  await key('ArrowDown');
  await expect(tab(page)).toBeFocused();
  await key('Tab');
  await expect(page.locator('.byte-cta')).toBeFocused();
  await key('Enter');
  await expect(dock(page).locator('button:focus')).toHaveCount(1);
  await card(page, 0).locator('h3 a').focus();
  await key('Enter');
  await card(page, 1).locator('h3 a').focus();
  await key('Space');
  await channel(page, 'ch4').focus();
  await key('Space');
  await expect(page.getByRole('checkbox', { name: /ch4/, checked: true })).toHaveCount(1);
  await next(page).focus();
  await key('Enter');
  await expect(dock(page).getByRole('button', { name: 'Back' })).toBeFocused();
  await key('Tab');
  await expect(page.locator('.byte-vd button:focus')).toHaveAccessibleName(/^Only this one/);
  await key('End');
  await expect(page.locator('.byte-vd').last().locator('button:focus')).toHaveCount(1);
  await key('Escape');
  await expect(face(page, 'pick')).toBeVisible();
  await expect(next(page)).toBeFocused();
  await key('Enter');
  await yes(page).focus();
  await key('Enter');
  await expect(undo(page)).toBeFocused();
  await key('Enter');
  await expect(dock(page)).toHaveCount(0);
  expect(await hidden(page)).toEqual([]);
  await pick(page);
  await key('Escape');
  await expect(dock(page)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('with more to load it offers Analyze first, and no groups yet', async ({ page }) => {
  await home(page, { more: true });
  await tools(page).click();
  await still(page); // a scroll while the menu opens would move the row from under the pointer
  await tab(page).hover();
  await expect(page.locator('.byte-gs')).toHaveCount(0);
  await expect(tab(page)).toContainText('Best after Analyze feed.');
  await page.locator('.byte-cta').click();
  await expect(next(page)).toHaveText('Analyze first');
  await card(page, 0).click();
  await expect(next(page)).toHaveText('Next');
  await card(page, 0).click();
  await next(page).click();
  await expect(dock(page)).toHaveCount(0);
  await expect(tools(page)).toHaveAttribute('data-busy', '');
});

test('groups start it, from the card and from the map', async ({ page }) => {
  await home(page);
  await tools(page).click();
  await still(page); // a scroll while the menu opens would move the row from under the pointer
  await tab(page).hover();
  await page.locator('.byte-gs').getByRole('button', { name: /Oldest$/ }).click();
  await expect(dock(page)).toContainText('3 videos');
  await dock(page).getByRole('button', { name: 'Cancel' }).click();
  await tools(page).click();
  await page.locator('.byte-map-ways button', { hasText: 'Short ones' }).hover();
  await page.locator('.byte-map-pick').click();
  await expect(dock(page)).toContainText('4 videos');
});

test('with less motion nothing falls or slides, and it works the same', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await home(page);
  await pick(page, 0);
  await remove(page);
  expect(await hidden(page)).toEqual([0]);
  await expect(page.locator('#byte-dust')).toHaveCount(0);
  expect(await page.evaluate(() => document.getAnimations().filter(a => a.id === 'byte-motion').length)).toBe(0);
  await undo(page).click();
  expect(await hidden(page)).toEqual([]);
});

test('the dock is readable in every colour, light and dark', async ({ page }) => {
  for (const dark of [true, false]) {
    for (const p of Core.PALETTES) {
      const lum = h => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
      const mix = `#${[1, 3, 5].map(i => Math.round(parseInt(p.accent.slice(i, i + 2), 16) * (dark ? 0.94 : 0.82)).toString(16).padStart(2, '0')).join('')}`;
      const [a, b] = [lum(mix), lum(p.onAccent)].sort((x, y) => y - x);
      expect((a + 0.05) / (b + 0.05), `${p.id} ${dark ? 'dark' : 'light'}`).toBeGreaterThanOrEqual(4.5);
    }
  }
});

test('when YouTube reuses a card for another video, the pick does not stay on it', async ({ page }) => {
  await home(page);
  await pick(page, 0, 1);
  await page.evaluate(() => { // a topic chip: the same card, another video
    const c = document.querySelector('[data-n="0"]');
    c.querySelector('h3').innerHTML = '<a href="/watch?v=another00001">Another video</a>';
  });
  await expect(card(page, 0)).not.toHaveAttribute('data-byte-pick');
  await expect(dock(page)).toContainText('1 video');
  await card(page, 0).click({ position: { x: 60, y: 60 } });
  await remove(page);
  await done(page);
  expect((await pressed(page)).map(p => p[0])).toEqual(['another00001', id(1)]);
});
