// KIV-3, offline: Curate. Pick, check, remove, undo, tell YouTube. The page and
// its card menu are in ./home-menu.js; harness: ./offline.js.
const { test, expect } = require('@playwright/test');
const { home, several, lockup, UC, id, LABELS, pointAt, choose, agree } = require('./home-menu');
const Core = require('../../lib/core.js');

test.use({ viewport: { width: 1280, height: 860 } });
const tools = page => page.locator('.byte-ib-load');
const tab = page => page.locator('#byte-tool-curate');
const dock = page => page.locator('#byte-curate');
const face = (page, stage) => page.locator(`#byte-curate .byte-d-${stage}:not([inert])`);
const card = (page, n) => page.locator(`ytd-rich-item-renderer[data-n="${n}"]`);
const channel = (page, name) => page.locator(`#byte-insight .byte-rk[href="/@${name}"]`);
const next = page => dock(page).locator('.byte-dk:not([inert]) .byte-next');
const yes = page => face(page, 'check').getByRole('button', { name: /^Hold to remove .* from Home$/ });
const ask = (page, act) => page.locator(`.byte-ask button[data-act="${act}"]`);
const count = (page, act) => face(page, 'pick').locator(`.byte-ch[data-act="${act}"] em`);
const dockRow = (page, name) => face(page, 'check').locator('.byte-row', { hasText: name });
const whySign = (page, name) => dockRow(page, name).locator('.byte-why');
const because = page => dock(page).locator('.byte-because');
const clock = page => dock(page).locator('.byte-dk:not([inert]) .byte-clock > span');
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
  await still(page);
  for (const n of cards) await choose(page, card(page, n));
}
async function remove(page) {
  await next(page).click();
  await agree(page);
  await away(page);
  await expect(face(page, 'hold')).toBeVisible();
}
const done = page => expect(face(page, 'done')).toBeVisible({ timeout: 30000 });

test('cards, channels and groups are picked, nothing opens, and Cancel leaves no trace', async ({ page }) => {
  const errors = await home(page);
  const url = page.url();
  await pick(page);
  await expect(dock(page)).toContainText('Point at a video to choose.');
  await expect(next(page), 'the whole feed is there and nothing is picked').toBeDisabled();
  await pointAt(page, card(page, 1));
  const on = await card(page, 1).locator('h3 a').boundingBox();
  await page.mouse.click(on.x + 5, on.y + 5); // right on the link: it could mean either, so it picks nothing
  await expect(page.locator('[data-byte-pick]')).toHaveCount(0);
  await ask(page, 'less').click();
  await expect(count(page, 'less')).toHaveText('1 video');
  await channel(page, 'ch4').click();
  const mine = await page.locator('ytd-rich-item-renderer:has(a[href="/@ch4"])').count();
  await expect(count(page, 'stop')).toHaveText('1 channel');
  await expect(page.locator('[data-byte-pick]')).toHaveCount(mine + 1);
  await expect(channel(page, 'ch4')).toHaveAttribute('aria-checked', 'true');
  await choose(page, card(page, 2)); // one of ch4's: only this one, then
  await expect(count(page, 'less')).toHaveText('2 videos');
  await expect(channel(page, 'ch4')).toHaveAttribute('aria-checked', 'false');
  await expect(face(page, 'pick').getByRole('button'), 'no groups here: the map has them').toHaveText(['Cancel', 'Review']);
  await dock(page).getByRole('button', { name: 'Cancel' }).click();
  await expect(dock(page)).toHaveCount(0);
  await expect(page.locator('[data-byte-pick], [data-byte-near], [data-byte-ask], .byte-ask, [data-byte-curate], #byte-insight [role="checkbox"], #byte-insight [aria-description]')).toHaveCount(0);
  expect(page.url()).toBe(url);
  expect(await page.evaluate(() => window.__menu.opened)).toBe(0);
  expect(errors).toEqual([]);
});

test('the two choices are on the card you point at, by name, and each card says which it got', async ({ page }) => {
  const errors = await home(page);
  await pick(page);
  // The pointer was on the menu's button, so it is on a card now: its choices show, in
  // the right place although the channel list has just pushed the cards down.
  const off = () => page.evaluate(() => { const [a, c] = ['.byte-ask', '[data-byte-ask]'].map(q => document.querySelector(q)?.getBoundingClientRect()); return a && c ? Math.round(Math.abs(a.top - c.top) + Math.abs(a.left - c.left)) : 'none'; });
  await expect.poll(off, { timeout: 2000 }).toBe(0);
  await away(page);
  await expect(page.locator('.byte-ask')).toHaveCount(0);
  const mine = await page.locator('ytd-rich-item-renderer:has(a[href="/@ch4"])').count(), as = n => card(page, n).getAttribute('data-byte-pick');
  await pointAt(page, card(page, 2));
  await expect(ask(page, 'less')).toHaveText('Not interestedOnly this video');
  await expect(ask(page, 'stop')).toHaveText('Don’t recommend channelEverything from Channel ch4');
  // Over the card it is about.
  const [a, c] = [await page.locator('.byte-ask').boundingBox(), await card(page, 2).boundingBox()];
  for (const k of ['x', 'y', 'width', 'height']) expect(a[k]).toBeCloseTo(c[k], 0);
  // Pointing shows what each would take; it picks nothing.
  await ask(page, 'less').hover();
  await expect(page.locator('[data-byte-near="less"]')).toHaveCount(1);
  await ask(page, 'stop').hover();
  await expect(page.locator('[data-byte-near="stop"]')).toHaveCount(mine);
  await expect(page.locator('[data-byte-pick]')).toHaveCount(0);

  await ask(page, 'stop').click();
  await expect(ask(page, 'stop')).toHaveAttribute('aria-pressed', 'true');
  await expect(ask(page, 'stop')).toContainText('Click to take back');
  await expect(page.locator('[data-byte-pick="stop"]')).toHaveCount(mine);
  await expect(count(page, 'stop')).toHaveText('1 channel');
  await expect(count(page, 'less')).toHaveText('');
  // The other choice on the same card: the last thing said counts.
  await ask(page, 'less').click();
  expect(await as(2)).toBe('less');
  await expect(page.locator('[data-byte-pick]')).toHaveCount(1);
  await expect(count(page, 'stop')).toHaveText('');
  await expect(count(page, 'less')).toHaveText('1 video');
  await expect(face(page, 'pick').getByRole('status')).toHaveText('Only this video now. Channel ch4 stays.');
  await away(page);
  await expect(page.locator('.byte-ask')).toHaveCount(0);
  await expect(page.locator('[data-byte-near], [data-byte-ask]')).toHaveCount(0);
  const label = n => card(page, n).evaluate(e => { const s = getComputedStyle(e, '::before'); return [s.content, s.visibility]; });
  expect(await label(2)).toEqual(['"Not interested"', 'visible']);
  await choose(page, card(page, 4), 'stop');
  await away(page);
  expect(await label(4)).toEqual(['"Don’t recommend channel"', 'visible']);
  await choose(page, card(page, 2));
  expect(await as(2), 'taken back').toBe(null);
  expect(errors).toEqual([]);
});

test('a card that does not say whose it is offers only "Not interested"', async ({ page }) => {
  await home(page);
  await page.evaluate(() => document.querySelector('[data-n="1"] a[href^="/@"]').remove());
  await pick(page);
  await pointAt(page, card(page, 1));
  await expect(ask(page, 'less')).toBeVisible();
  await expect(ask(page, 'stop')).toBeHidden();
});

test('a channel with one video can be picked too', async ({ page }) => {
  await home(page);
  await pick(page);
  await page.locator('.byte-ib-ones-t').click();
  await page.locator('#byte-insight .byte-ib-ones-cols li > a').first().click();
  await expect(count(page, 'stop')).toHaveText('1 channel');
  await expect(page.locator('[data-byte-pick="stop"]')).toHaveCount(1);
});

test('removing hides them at once; Undo brings all of it back into Review and YouTube hears nothing', async ({ page }) => {
  const errors = await home(page);
  const before = await page.locator('#byte-insight').textContent();
  await pick(page, 0, 3);
  await remove(page);
  await expect.poll(() => hidden(page)).toEqual([0, 3]);
  await expect(page.locator('#byte-insight')).toContainText('34 videos');
  await undo(page).click();
  await expect(face(page, 'check')).toBeVisible();
  await expect(yes(page)).toHaveText('Hold to remove 2 videos from Home');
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
  await yes(page).hover();
  await page.mouse.down();
  await page.clock.runFor(Core.CURATE.HOLD_MS);
  await page.mouse.up();
  await away(page);
  await page.clock.runFor(7000);
  await expect(clock(page)).toHaveText('1');
  await undo(page).hover();
  await page.clock.runFor(60000);
  await expect(face(page, 'hold'), 'a minute on it costs nothing').toContainText('The clock is waiting');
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
  const mine = [1, 6, 8], n = mine.length;
  for (const i of mine) await choose(page, card(page, i)); // not the channel after all, but these videos of it
  await next(page).click();
  await expect(yes(page)).toHaveText(`Hold to remove ${n + 1} videos and 1 channel from Home`);
  await agree(page);
  await away(page);
  await expect(face(page, 'hold')).toContainText(`${n + 1} videos and 1 channel gone`);
  await done(page);
  await expect(face(page, 'done'), 'it says what was sent').toContainText(`YouTube knowsNot interested in ${n + 1} videos, don’t recommend 1 channel`);
  const got = await pressed(page);
  expect(got.filter(p => p[1] === LABELS.stop), 'one press for all of ch4').toEqual([[id(2), LABELS.stop]]);
  expect(got.filter(p => p[1] === LABELS.less).map(p => p[0])).toEqual([0, ...mine].map(id));
  expect(await page.evaluate(() => window.__menu.seen), 'the menu never showed').toBe(0);
  await expect(page.locator('html')).not.toHaveAttribute('data-byte-quiet');
  await expect(card(page, 0), 'YouTube emptied it; it stays away').toBeHidden();
  await expect(card(page, 5)).toBeHidden();
  await expect(dock(page), 'it leaves by itself').toHaveCount(0, { timeout: 12000 });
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
  await expect(face(page, 'halt')).toContainText('Stopped. 4 videos came back.YouTube knows: not interested in 2 videos.');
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
  await expect(dock(page)).toContainText('YouTube didn’t take 5 videos. They’re back.YouTube was told nothing.');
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
  await expect(ask(page, 'less'), 'and calls them the same').toContainText(words.less);
  await expect(ask(page, 'stop')).toContainText(words.stop);
  expect(await card(page, 0).evaluate(e => getComputedStyle(e, '::before').content)).toBe(`"${words.less}"`);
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

test('the review: a box per choice, and Keep on Home for each', async ({ page }) => {
  await home(page);
  await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<ytd-guide-section-renderer><a href="/@ch1">Channel ch1</a></ytd-guide-section-renderer>'));
  await pick(page, 0, 5);
  await channel(page, 'ch1').click();
  await channel(page, 'ch2').click();
  await next(page).click();
  const review = face(page, 'check'), box = act => review.locator(`.byte-grp[data-act="${act}"]`);
  await expect(review.getByRole('heading', { level: 2 })).toHaveText('Review your picks');
  await expect(box('less')).toContainText('Not interested (2)Only these videos go. Their channels stay.');
  await expect(box('stop')).toContainText('Don’t recommend channel (2)The channels leave Home. Subscriptions stay.');
  await expect(yes(page)).toHaveText('Hold to remove 2 videos and 2 channels from Home');
  await expect(review.locator('> small a'), 'the only way to take it back later').toHaveAttribute('href', 'https://myactivity.google.com/');
  // Every channel row uses consistent Home count wording; header states Subscriptions stay.
  await expect(dockRow(page, 'Channel ch1')).toContainText('on Home now');
  await expect(dockRow(page, 'Channel ch2')).toHaveText(/^\W*(C2|\w{0,2})Channel ch2\d+ videos on Home nowKeep$/);
  await expect(dockRow(page, 'Channel ch1').getByRole('link', { name: 'Open channel: Channel ch1' })).toHaveAttribute('href', '/@ch1');
  // Channel bar checkboxes are not active during Review.
  await expect(page.locator('#byte-insight [role="checkbox"]')).toHaveCount(0);
  // Two edges: signs and pictures on one, words on the other; one line and one button per channel (KIV-126).
  const edges = sel => box('stop').locator(sel).evaluateAll(ns => [...new Set(ns.map(n => Math.round(n.getBoundingClientRect().left)))]);
  expect(await edges('.byte-sign, .byte-row > :first-child')).toHaveLength(1);
  expect(await edges('h3, > p, .byte-row b, .byte-row small')).toHaveLength(1);
  await expect(dockRow(page, 'Channel ch2').getByRole('button')).toHaveCount(1);
  await box('less').getByRole('button', { name: 'Keep on Home: Video number 0' }).click();
  await expect(yes(page)).toHaveText('Hold to remove 1 video and 2 channels from Home');
  await dockRow(page, 'Channel ch2').getByRole('button', { name: 'Keep on Home' }).click();
  await expect(yes(page)).toHaveText('Hold to remove 1 video and 1 channel from Home');
  await dock(page).getByRole('button', { name: 'Back' }).click();
  await expect(channel(page, 'ch2')).toHaveAttribute('aria-checked', 'false');
  await expect(count(page, 'less')).toHaveText('1 video');
  await expect(count(page, 'stop')).toHaveText('1 channel');
  await next(page).click();
  await box('less').getByRole('button', { name: /^Keep on Home/ }).click();
  await expect(box('less')).toHaveCount(0);
  await dockRow(page, 'Channel ch1').getByRole('button', { name: 'Keep on Home' }).click();
  await expect(face(page, 'pick'), 'nothing left to remove').toContainText('Point at a video to choose.');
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
  // On a card the choices show; Enter or Space goes to them, Tab or Escape comes back.
  await card(page, 0).locator('h3 a').focus();
  await expect(page.locator('.byte-ask')).toBeVisible();
  await key('Enter');
  await expect(ask(page, 'less')).toBeFocused();
  await key('Enter');
  await expect(ask(page, 'less')).toHaveAttribute('aria-pressed', 'true');
  await key('Escape');
  await expect(card(page, 0).locator('h3 a')).toBeFocused();
  await card(page, 1).locator('h3 a').focus();
  await key('Space');
  await key('ArrowDown');
  await expect(ask(page, 'stop')).toBeFocused();
  await key('Space');
  await expect(count(page, 'stop')).toHaveText('1 channel');
  await key('Space');
  await expect(count(page, 'stop')).toHaveText('');
  await key('Shift+Tab');
  await key('Tab');
  await key('Tab');
  await expect(card(page, 1).locator('a[href^="/@"]'), 'on from the card').toBeFocused();
  await choose(page, card(page, 1));
  await channel(page, 'ch4').focus();
  await key('Space');
  await expect(page.getByRole('checkbox', { name: /ch4/, checked: true })).toHaveCount(1);
  await next(page).focus();
  await key('Enter');
  await expect(dock(page).getByRole('button', { name: 'Back' })).toBeFocused();
  await key('Tab');
  await expect(page.locator('.byte-vd button:focus')).toHaveAccessibleName('Keep on Home: Video number 0');
  await key('End');
  await expect(page.locator('.byte-vd').last().locator('button:focus')).toHaveCount(1);
  await key('Enter');
  await expect(page.locator('.byte-vd button:focus'), 'the keyboard stays there').toHaveAccessibleName('Keep on Home: Video number 0');
  await key('Escape');
  await expect(face(page, 'pick')).toBeVisible();
  await expect(next(page)).toBeFocused();
  await key('Enter');
  await yes(page).focus();
  await key('Enter');
  await expect(face(page, 'check'), 'only pressed, not held').toBeVisible();
  await page.keyboard.down('Enter');
  await expect(undo(page)).toBeFocused();
  for (let i = 0; i < 3; i++) await page.keyboard.down('Enter'); // a key held down repeats
  await page.keyboard.up('Enter');
  await expect(face(page, 'hold'), 'the same press does not undo it').toBeVisible();
  await key('Enter');
  await expect(face(page, 'check'), 'Undo returns to Review with picks kept').toBeVisible();
  expect(await hidden(page)).toEqual([]);
  await key('Escape');
  await expect(face(page, 'pick')).toBeVisible();
  await key('Escape');
  await expect(dock(page)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('with more to load it offers Analyze first', async ({ page }) => {
  await home(page, { more: true });
  await tools(page).click();
  await still(page); // a scroll while the menu opens would move the row from under the pointer
  await tab(page).hover();
  await expect(tab(page)).toContainText('Best after Analyze feed.');
  await page.locator('.byte-cta').click();
  await expect(next(page)).toHaveText('Analyze first');
  await still(page); // the panel and the channel list have opened
  await choose(page, card(page, 0));
  await expect(next(page)).toHaveText('Review');
  await choose(page, card(page, 0));
  await next(page).click();
  await expect(dock(page)).toHaveCount(0);
  await expect(tools(page)).toHaveAttribute('data-busy', '');
});

test('the map’s chosen group starts it; Top channels picks channels; discovery lenses keep Curate secondary', async ({ page }) => {
  await home(page);
  await tools(page).click();
  await still(page); // a scroll while the menu opens would move the row from under the pointer
  await tab(page).hover();
  await expect(page.locator('.byte-face:not([inert]) button')).toHaveText(['Start picking']);
  await page.locator('#byte-tool-analyze').hover();
  await page.locator('.byte-map-ways button', { hasText: 'Short ones' }).click();
  await expect(page.locator('.byte-map-pick')).toHaveText('Jump to first match');
  await page.locator('.byte-map-curate').click();
  await expect(count(page, 'less')).toHaveText('4 videos');
  await dock(page).getByRole('button', { name: 'Cancel' }).click();
  // Top channels hands off the 3 channels as Don't recommend channel, not 28 videos.
  await tools(page).click();
  await still(page);
  await page.locator('.byte-map-ways button', { hasText: 'Top channels' }).click();
  await expect(page.locator('.byte-map-pick')).toHaveText('Curate these 3 channels');
  await page.locator('.byte-map-pick').click();
  await expect(count(page, 'stop')).toHaveText('3 channels');
  await expect(count(page, 'less')).toHaveText('');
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

test('the choices stay on their card while the page scrolls, and go when the card does', async ({ page }) => {
  await home(page);
  await pick(page);
  await pointAt(page, card(page, 1));
  const gap = () => page.evaluate(() => Math.abs(Math.round(document.querySelector('.byte-ask').getBoundingClientRect().top - document.querySelector('[data-n="1"]').getBoundingClientRect().top)));
  expect(await gap()).toBe(0);
  await page.evaluate(() => { document.querySelector('ytd-page-manager').style.paddingTop = '30px'; document.querySelector('#contents').append(document.createElement('div')); }); // YouTube puts something above
  await expect.poll(gap).toBe(0);
  await page.evaluate(() => document.querySelector('[data-n="1"]').remove()); // the next card is under the pointer now
  await expect(page.locator('.byte-ask[aria-label="Video number 1"]')).toHaveCount(0);
});

test('scrolling under a still pointer: the choices do not jump from card to card, they come to the one you end on', async ({ page }) => {
  await home(page);
  await pick(page);
  await pointAt(page, card(page, 1));
  await expect(card(page, 1)).toHaveAttribute('data-byte-ask', '');
  await page.evaluate(() => { window.asked = []; new MutationObserver(l => { for (const m of l) if (m.target.hasAttribute('data-byte-ask')) window.asked.push(m.target.dataset.n); }).observe(document.body, { subtree: true, attributeFilter: ['data-byte-ask'] }); });
  for (let i = 0; i < 20; i++) { await page.mouse.wheel(0, 60); await page.evaluate(() => new Promise(requestAnimationFrame)); }
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(1000);
  await expect.poll(() => page.evaluate(() => window.asked)).toEqual(['19']);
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
  await choose(page, card(page, 0));
  await remove(page);
  await done(page);
  expect((await pressed(page)).map(p => p[0])).toEqual(['another00001', id(1)]);
});

// KIV-113. Cards that don't link to an /@name: BYTE used to offer only "Not interested" there.
test('a video made by several channels can be told "Don\u2019t recommend channel": it is the first one\u2019s', async ({ page }) => {
  const errors = await home(page, { special: { 1: 'Salt and Pepper and 3 more', 5: 'New Studio and Some Guest', 6: 'New Studio and Another', 8: 'Channel ch4 and Some Guest', 10: 'id' } });
  await pick(page);
  for (const [n, name] of [[5, 'New Studio'], [1, 'Salt and Pepper'], [8, 'Channel ch4'], [10, 'Plain Id']]) {
    await pointAt(page, card(page, n));
    await expect(ask(page, 'stop')).toBeVisible();
    await expect(ask(page, 'stop')).toContainText(`Everything from ${name}`);
  }
  await choose(page, card(page, 5), 'stop');
  await expect(page.locator('[data-byte-pick="stop"]'), 'both of its videos').toHaveCount(2);
  await choose(page, card(page, 8), 'stop');
  await expect(channel(page, 'ch4'), 'the same channel as in the bar').toHaveAttribute('aria-checked', 'true');
  await choose(page, card(page, 10), 'stop');
  await expect(count(page, 'stop')).toHaveText('3 channels');
  await next(page).click();
  await expect(dockRow(page, 'New Studio').getByRole('link')).toHaveAttribute('href', `/watch?v=${id(5)}`);
  await expect(dockRow(page, 'Channel ch4').getByRole('link')).toHaveAttribute('href', '/@ch4');
  await expect(dockRow(page, 'Plain Id').getByRole('link')).toHaveAttribute('href', '/channel/UCplain');
  await agree(page);
  await away(page);
  await done(page);
  const got = await pressed(page);
  expect(got.map(p => p[1])).toEqual([LABELS.stop, LABELS.stop, LABELS.stop]);
  expect(got.map(p => p[0]), 'one press per channel, on a video that is its alone when there is one').toEqual(expect.arrayContaining([id(5), id(10)]));
  expect(got.map(p => p[0])).not.toContain(id(8));
  expect(await hidden(page)).toEqual(expect.arrayContaining([5, 6, 8, 10]));
  expect(errors).toEqual([]);
});

test('a mix has no channel: one choice, and it says why', async ({ page }) => {
  await home(page, { special: { 1: 'mix' } });
  await pick(page);
  await pointAt(page, card(page, 1));
  await expect(ask(page, 'stop')).toBeHidden();
  await expect(ask(page, 'less')).toContainText('It has no channel of its own.');
  await ask(page, 'less').click();
  await remove(page);
  await done(page);
  expect(await pressed(page)).toEqual([[id(1), LABELS.less]]);
});

test('the two choices are one set: alike until one is shown or chosen, and then it has the colour (KIV-115)', async ({ page }) => {
  const errors = await home(page);
  const look = l => l.evaluate(n => { const s = getComputedStyle(n); return [s.backgroundColor, s.color]; });
  // The card in Tools: as wide as Analyze feed's, and pointing at a choice keeps it playing.
  await tools(page).click();
  await still(page);
  const see = page.locator('.byte-see'), wide = (await see.boundingBox()).width;
  await tab(page).hover();
  await expect(page.locator('.byte-cta')).toBeVisible();
  await still(page);
  expect((await see.boundingBox()).width).toBe(wide);
  const [less, stop] = [page.locator('.byte-half').nth(0), page.locator('.byte-half').nth(1)];
  await stop.hover();
  await expect(stop).toHaveAttribute('data-on', '');
  await expect(less).not.toHaveAttribute('data-on');
  await page.waitForTimeout(3900); // longer than its turn
  await expect(stop, 'still this one').toHaveAttribute('data-on', '');
  await less.hover();
  await expect(less).toHaveAttribute('data-on', '');
  await expect(stop).not.toHaveAttribute('data-on');
  await page.locator('.byte-cta').click();
  await expect(face(page, 'pick')).toBeVisible();

  // On a video: the same look for both, also with the pointer still on the chosen one.
  await pointAt(page, card(page, 1));
  const sign = act => face(page, 'pick').locator(`.byte-ch[data-act="${act}"] .byte-sign`);
  expect(await look(ask(page, 'less'))).toEqual(await look(ask(page, 'stop')));
  expect(await look(sign('less'))).toEqual(await look(sign('stop')));
  const rest = await look(ask(page, 'less')), chosen = {};
  for (const act of ['less', 'stop']) {
    await ask(page, act).click();
    await expect(ask(page, act)).toHaveAttribute('aria-pressed', 'true');
    chosen[act] = await look(ask(page, act));
  }
  expect(chosen.less).toEqual(chosen.stop);
  expect(chosen.less).not.toEqual(rest);
  expect(chosen.less).toEqual(await page.evaluate(() => { const n = document.body.appendChild(document.createElement('i')); n.style.cssText = 'background: var(--byte-pick-ink); color: var(--byte-pick-on)'; const s = getComputedStyle(n), got = [s.backgroundColor, s.color]; n.remove(); return got; }));
  // Readable in every colour.
  for (const p of Core.PALETTES) {
    const was = (await look(ask(page, 'stop')))[0];
    await page.evaluate(byte_accent => window.__change({ byte_accent }), p.id);
    if (p.id !== Core.DEFAULT_ACCENT && p !== Core.PALETTES[0]) await expect(ask(page, 'stop')).not.toHaveCSS('background-color', was);
    const ratio = await ask(page, 'stop').evaluate(n => {
      const g = document.createElement('canvas').getContext('2d', { willReadFrequently: true }), s = getComputedStyle(n);
      const [a, z] = [s.color, s.backgroundColor].map(css => { g.fillStyle = css; g.fillRect(0, 0, 1, 1); const [r, gr, b] = [...g.getImageData(0, 0, 1, 1).data].map(v => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * gr + 0.0722 * b; }).sort((x, y) => y - x);
      return (a + 0.05) / (z + 0.05);
    });
    expect(ratio, p.id).toBeGreaterThanOrEqual(4.5);
  }
  expect(errors).toEqual([]);
});

test('opened with the keys at once, Curate has its icons', async ({ page }) => {
  await home(page);
  await tools(page).focus();
  await page.evaluate(() => { document.querySelector('.byte-ib-load').click(); document.querySelector('#byte-tool-curate').focus(); });
  await expect(page.locator('.byte-half .byte-sign').first()).toHaveCSS('border-radius', '50%');
});

test('Remove is held down: a click or letting go early removes nothing; a screen reader\u2019s click counts (KIV-120)', async ({ page }) => {
  await home(page);
  await pick(page, 0);
  await next(page).click();
  await still(page);
  await yes(page).click();
  await yes(page).hover();
  await page.mouse.down();
  await page.waitForTimeout(350);
  await page.mouse.up();
  await page.waitForTimeout(900);
  await expect(face(page, 'check')).toBeVisible();
  await page.mouse.down();
  await page.waitForTimeout(350);
  await away(page);
  await page.waitForTimeout(700);
  await page.mouse.up();
  await expect(face(page, 'check')).toBeVisible();
  expect(await hidden(page)).toEqual([]);
  await yes(page).evaluate(b => b.click());
  await expect(face(page, 'hold')).toBeVisible();
});

test('after a click, no button has the keyboard\u2019s ring, whatever key was hit meanwhile, and the last card leaves (KIV-120)', async ({ page }) => {
  await home(page);
  await pick(page, 0);
  await remove(page);
  await page.keyboard.press('a');
  await done(page);
  expect(await page.evaluate(() => document.querySelectorAll('#byte-curate :is(button, a):focus-visible').length)).toBe(0);
  await expect(dock(page)).toHaveCount(0, { timeout: 12000 });
});

test('between the two choices, and between two videos, nothing goes out (KIV-119)', async ({ page }) => {
  await home(page);
  await page.addStyleTag({ content: 'ytd-rich-item-renderer { margin-bottom: 30px !important; }' });
  await pick(page);
  await pointAt(page, card(page, 1));
  await still(page);
  const [a, b] = [await ask(page, 'less').boundingBox(), await ask(page, 'stop').boundingBox()], x = a.x + a.width / 2;
  const lit = () => page.locator('.byte-ch[data-lit]').evaluateAll(all => all.map(n => n.dataset.act));
  for (let y = a.y + 4; y < b.y + b.height - 2; y += 1) {
    await page.mouse.move(x, y);
    expect((await lit()).length, `at ${y - a.y} px`).toBe(1);
  }
  expect(await lit()).toEqual(['stop']);
  const one = await card(page, 1).boundingBox(), two = await card(page, 2).boundingBox();
  await page.mouse.move(one.x + one.width / 2, one.y + one.height + 12);
  expect(await page.evaluate(([x, y]) => document.elementFromPoint(x, y).id, [one.x + one.width / 2, one.y + one.height + 12])).toBe('contents');
  await expect(page.locator('.byte-ask')).toBeVisible();
  await page.mouse.move(two.x + 20, two.y + two.height - 6);
  await expect(card(page, 2)).toHaveAttribute('data-byte-ask', '');
});

test('YouTube\u2019s \u201cVideo removed\u201d box stays hidden when it draws Home again; one you made with its own menu stays (KIV-121)', async ({ page }) => {
  await home(page);
  const boxes = () => page.locator('.ytDismissibleItemReplacedContent').evaluateAll(all => all.map(b => [b.closest('ytd-rich-item-renderer').dataset.n, b.checkVisibility()]));
  // Yours, from before Curate, and later on.
  const own = async n => { await card(page, n).locator('button-view-model button').click(); await page.getByRole('menuitem', { name: 'Not interested' }).click(); };
  await own(7);
  await pick(page, 0);
  await remove(page);
  await done(page);
  await own(5);
  await still(page);
  await page.waitForTimeout(400);
  expect(await boxes()).toEqual([['0', false], ['5', true], ['7', true]]);
  // Home again: every card shows another video, and the box is in a card that had one.
  await page.evaluate(() => {
    const cards = [...document.querySelectorAll('ytd-rich-item-renderer')].slice(8), html = cards.map(c => c.innerHTML);
    cards.forEach((c, i) => { c.innerHTML = i === 4 ? window.__menu.box : html[(i + 3) % html.length]; });
  });
  await expect.poll(boxes).toEqual([['0', false], ['5', true], ['7', true], ['12', false]]);
  // More feed, with a box in a card BYTE never saw.
  await page.evaluate(() => { const c = document.createElement('ytd-rich-item-renderer'); c.dataset.n = 'new'; c.innerHTML = window.__menu.box; document.querySelector('ytd-rich-item-renderer').parentNode.append(c); });
  await expect.poll(boxes).toEqual([['0', false], ['5', true], ['7', true], ['12', false], ['new', false]]);
  // YouTube puts a video back in that card.
  await page.evaluate(() => { document.querySelector('[data-n="12"]').innerHTML = document.querySelector('[data-n="13"]').innerHTML.replaceAll('vid', 'new'); });
  await expect(card(page, 12)).toBeVisible();
});

test('Tell now skips the wait; the last card is a tick that leaves in 3 seconds (KIV-120)', async ({ page }) => {
  const errors = await home(page);
  await pick(page, 0);
  await remove(page);
  const t0 = Date.now();
  await dock(page).getByRole('button', { name: 'Tell now' }).click();
  await done(page);
  expect(Date.now() - t0).toBeLessThan(5000);
  expect(await pressed(page)).toEqual([[id(0), LABELS.less]]);
  await expect(face(page, 'done').locator('.byte-ok')).toBeVisible();
  await expect(face(page, 'done')).toContainText('YouTube knowsNot interested in 1 video');
  await away(page);
  await expect(dock(page)).toHaveCount(0, { timeout: 5000 });
  expect(errors).toEqual([]);
});

test('hold keeps Undo visible (no cross); work can minimize to Tools and returns on failure', async ({ page }) => {
  test.setTimeout(60000);
  await home(page);
  await pick(page, 0, 1);
  await remove(page);
  await expect(face(page, 'hold').locator('.byte-x')).toHaveCount(0);
  // During sending (work), minimizing hides the dock and lights up Tools.
  await page.evaluate(() => { window.__menu.delay = 400; });
  await dock(page).getByRole('button', { name: 'Tell now' }).click();
  await expect(face(page, 'work')).toBeVisible();
  const min = face(page, 'work').getByRole('button', { name: 'Minimize. BYTE keeps telling YouTube' });
  await min.click();
  await expect(dock(page)).toBeHidden();
  await expect(tools(page)).toHaveAttribute('data-curating', '');
  await expect.poll(async () => (await pressed(page)).map(p => p[0]), { timeout: 15000 }).toEqual([id(0), id(1)]);
  await expect(dock(page)).toHaveCount(0);
  expect(await hidden(page)).toEqual([0, 1]);
  // Failure brings the minimized dock back with Retry.
  await page.evaluate(() => { window.__menu.labels = { stop: window.__menu.labels.stop }; window.__menu.delay = 60; });
  await pick(page, 3);
  await remove(page);
  await dock(page).getByRole('button', { name: 'Tell now' }).click();
  await expect(face(page, 'done')).toBeVisible({ timeout: 20000 });
  await expect(face(page, 'done')).toContainText('YouTube didn\u2019t take 1 video. It\u2019s back.');
  await expect(face(page, 'done').getByRole('button', { name: 'Retry' })).toBeVisible();
  await expect(card(page, 3)).toBeVisible();
});

test('minimized during work: Tools shows Show progress and restores the dock', async ({ page }) => {
  await home(page);
  await page.evaluate(() => { window.__menu.delay = 800; });
  await pick(page, 0, 1);
  await remove(page);
  await dock(page).getByRole('button', { name: 'Tell now' }).click();
  await expect(face(page, 'work')).toBeVisible();
  await face(page, 'work').getByRole('button', { name: 'Minimize. BYTE keeps telling YouTube' }).click();
  await expect(dock(page)).toBeHidden();
  await tools(page).click();
  await tab(page).click();
  await expect(page.locator('.byte-cta')).toHaveText('Show progress');
  await page.locator('.byte-cta').click();
  await expect(dock(page)).toBeVisible();
});

// KIV-118: each channel of a video by itself. The first is YouTube's to press; the others are only
// in YouTube's data, and the code to tell it is looked for on their own pages.
const chip = (page, name) => page.locator('.byte-chips button', { hasText: name });
const CREW = { 5: [['Harbor Lane', 'harbor', UC('h')], ['Copper Studio', 'copper', UC('c')], ['Channel ch4', 'ch4', UC('4')]] };
const CODE = `AB9zfp${'k'.repeat(60)}`;
const own = ['copper00001', 'copper00002', 'copper00003', 'copper00004', 'copper00005'];
const PAGES = { [`/channel/${UC('c')}/videos`]: { x: own.map(v => lockup(v, UC('c'))) }, '/watch?v=copper00002': { x: [lockup('elsewhere01', UC('h'), 'n'.repeat(60)), lockup('copper00004', UC('c'), CODE)] } };

test('a video made by several channels has a button for each, and each is chosen by itself (KIV-118)', async ({ page }) => {
  const errors = await home(page, { special: { 5: 'Harbor Lane and 2 more' } });
  await several(page, CREW);
  await pick(page);
  await pointAt(page, card(page, 5));
  await expect(page.locator('.byte-ask button:visible')).toHaveCount(4);
  await expect(page.locator('.byte-many')).toContainText('Don\u2019t recommend channel');
  await chip(page, 'Copper Studio').click();
  await expect(chip(page, 'Copper Studio')).toHaveAttribute('aria-pressed', 'true');
  await expect(chip(page, 'Harbor Lane')).toHaveAttribute('aria-pressed', 'false');
  await expect(card(page, 5)).toHaveAttribute('data-byte-pick', 'stop');
  await chip(page, 'Channel ch4').click();
  await expect(count(page, 'stop')).toHaveText('2 channels');
  await expect(channel(page, 'ch4'), 'the same channel as in the bar').toHaveAttribute('aria-checked', 'true');
  await expect(card(page, 2), 'and its other videos').toHaveAttribute('data-byte-pick', 'stop');
  await ask(page, 'less').click();
  await expect(count(page, 'less')).toHaveText('1 video');
  await expect(count(page, 'stop')).toHaveText('');
  await expect(page.locator('.byte-chips [aria-pressed="true"]')).toHaveCount(0);
  await expect(face(page, 'pick').getByRole('status')).toHaveText('Only this video now. Its channels stay.');
  // The arrows go along all of them.
  await ask(page, 'less').focus();
  for (const name of ['Harbor Lane', 'Copper Studio', 'Channel ch4']) { await page.keyboard.press('ArrowDown'); await expect(chip(page, name)).toBeFocused(); }
  await page.keyboard.press('ArrowDown');
  await expect(ask(page, 'less')).toBeFocused();
  expect(errors).toEqual([]);
});

test('keeping one co-author of a collab video in Review preserves the other co-author', async ({ page }) => {
  const errors = await home(page, { special: { 5: 'Harbor Lane and 2 more' } });
  await several(page, CREW);
  await pick(page);
  await pointAt(page, card(page, 5));
  await chip(page, 'Harbor Lane').click();
  await chip(page, 'Copper Studio').click();
  await expect(count(page, 'stop')).toHaveText('2 channels');
  await next(page).click();
  await expect(dockRow(page, 'Harbor Lane')).toBeVisible();
  await expect(dockRow(page, 'Copper Studio')).toBeVisible();
  await dockRow(page, 'Harbor Lane').getByRole('button', { name: 'Keep on Home' }).click();
  await expect(face(page, 'check')).toBeVisible();
  await expect(dockRow(page, 'Harbor Lane')).toHaveCount(0);
  await expect(dockRow(page, 'Copper Studio')).toBeVisible();
  await expect(yes(page)).toHaveText('Hold to remove 1 channel from Home');
  await expect(card(page, 5)).toHaveAttribute('data-byte-pick', 'stop');
  await dockRow(page, 'Copper Studio').getByRole('button', { name: 'Keep on Home' }).click();
  await expect(face(page, 'pick')).toContainText('Point at a video to choose.');
  await expect(card(page, 5)).not.toHaveAttribute('data-byte-pick');
  expect(errors).toEqual([]);
});

test('the sign beside a channel says why when you ask, over the dock, and nothing moves (KIV-126)', async ({ page }) => {
  const errors = await home(page, { special: { 5: 'Harbor Lane and 2 more' } });
  await several(page, CREW, PAGES);
  await pick(page);
  await pointAt(page, card(page, 5));
  await chip(page, 'Copper Studio').click();
  await chip(page, 'Channel ch4').click();
  await next(page).click();
  await still(page);
  const row = dockRow(page, 'Copper Studio'), sign = whySign(page, 'Copper Studio');
  const boxes = () => face(page, 'check').locator('*').evaluateAll(all => all.map(n => { const r = n.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round).join(); }).join(' '));
  await expect(row.locator('small'), 'the row says what every row says').toHaveText('1 video on Home now');
  await expect(sign).toHaveAccessibleName(`Copper Studio: ${Core.CURATE.NO_BUTTON.join(' ')}`);
  await expect(because(page)).toHaveCount(0);
  const before = await boxes();
  // Pointing shows it whole, on the screen; you can go onto the note; leaving takes it away.
  await sign.hover();
  await expect(because(page)).toContainText('YouTube has no button for it here.');
  await still(page);
  expect(await boxes(), 'nothing moved').toBe(before);
  const note = await because(page).boundingBox(), at = await sign.boundingBox(), sheet = await dock(page).boundingBox();
  expect(note.y + note.height).toBeLessThanOrEqual((await row.locator('b').boundingBox()).y);
  expect(note.x).toBeGreaterThanOrEqual(sheet.x);
  expect(note.x + note.width).toBeLessThanOrEqual(sheet.x + sheet.width);
  await page.mouse.move(at.x + at.width / 2, note.y + 10, { steps: 12 });
  await expect(because(page)).toHaveCount(1);
  await away(page);
  await expect(because(page)).toHaveCount(0);
  // A click keeps it; Escape closes the note first and the review stays.
  await sign.click();
  await away(page);
  await expect(because(page)).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(because(page)).toHaveCount(0);
  await expect(face(page, 'check')).toBeVisible();
  // Tab from the name reaches it and shows it; on to the button hides it.
  await row.locator('a').focus();
  await page.keyboard.press('Tab');
  await expect(sign).toBeFocused();
  await expect(because(page)).toHaveCount(1);
  await page.keyboard.press('Tab');
  await expect(row.locator('.byte-keep')).toBeFocused();
  await expect(because(page)).toHaveCount(0);
  // Keeping the channel takes its note along.
  await sign.hover();
  await row.locator('.byte-keep').click();
  await expect(because(page)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('a guest channel: BYTE finds YouTube\u2019s own code on its pages, after the undo time, and only then (KIV-118)', async ({ page }) => {
  const errors = await home(page, { special: { 5: 'Harbor Lane and 2 more' } });
  const loads = await several(page, CREW, PAGES);
  await pick(page);
  await pointAt(page, card(page, 5));
  await chip(page, 'Copper Studio').click();
  await chip(page, 'Channel ch4').click();
  await next(page).click();
  await expect(whySign(page, 'Copper Studio')).toBeVisible();
  await expect(whySign(page, 'Channel ch4'), 'YouTube has a button for this one').toHaveCount(0);
  await agree(page);
  await away(page);
  await expect(face(page, 'hold')).toBeVisible();
  expect(loads, 'nothing is loaded while you can still undo').toEqual([]);
  await dock(page).getByRole('button', { name: 'Tell now' }).click();
  await done(page);
  expect(loads).toEqual([`/channel/${UC('c')}/videos`, '/watch?v=copper00001', '/watch?v=copper00002']);
  expect(await page.evaluate(() => window.__codes)).toEqual([CODE]);
  expect(await pressed(page), 'ch4 has a video of its own here, so its menu says it').toEqual([[id(2), LABELS.stop]]);
  await expect(face(page, 'done')).toContainText('YouTube knowsDon\u2019t recommend 2 channels');
  await expect(card(page, 5)).toBeHidden();
  expect(errors).toEqual([]);
});

test('no code, or YouTube says no: BYTE says so and the channel stays (KIV-118)', async ({ page }) => {
  await home(page, { special: { 5: 'Harbor Lane and 2 more' } });
  const none = { ...PAGES, '/watch?v=copper00002': {} }, loads = await several(page, CREW, none);
  const go = async () => {
    await pick(page);
    await pointAt(page, card(page, 5));
    await chip(page, 'Copper Studio').click();
    await remove(page);
    await dock(page).getByRole('button', { name: 'Tell now' }).click();
    await done(page);
    await expect(face(page, 'done')).toContainText('Couldn\u2019t tell YouTube about Copper Studio.It stays. YouTube was told nothing.');
    await expect(card(page, 5)).toBeVisible();
    await face(page, 'done').getByRole('button', { name: 'Close' }).click();
    await expect(dock(page)).toHaveCount(0);
  };
  await go();
  expect(loads.length, 'its page and four of its videos, no more').toBe(5);
  expect(await page.evaluate(() => window.__codes)).toEqual([]);
  none['/watch?v=copper00002'] = PAGES['/watch?v=copper00002'];
  await page.evaluate(() => { window.__takes = false; });
  await go();
  expect(await page.evaluate(() => window.__codes)).toEqual([CODE]);
});

test('Undo and Stop hold for a guest channel too: nothing is sent (KIV-118)', async ({ page }) => {
  await home(page, { special: { 5: 'Harbor Lane and 2 more' } });
  const loads = await several(page, CREW, PAGES);
  await pick(page);
  await pointAt(page, card(page, 5));
  await chip(page, 'Copper Studio').click();
  await remove(page);
  await undo(page).click();
  await expect(face(page, 'check')).toBeVisible();
  await expect(card(page, 5)).toBeVisible();
  expect(loads).toEqual([]);
  // Stop while a page is loading (pick is still preserved in Review after Undo).
  let open; const held = new Promise(r => { open = r; });
  await page.route('**/watch?v=copper00001', async r => { await held; await r.fulfill({ contentType: 'text/html', body: '' }).catch(() => {}); });
  await agree(page);
  await away(page);
  await expect(face(page, 'hold')).toBeVisible();
  await dock(page).getByRole('button', { name: 'Tell now' }).click();
  await expect.poll(() => loads.length).toBe(1);
  await dock(page).getByRole('button', { name: 'Stop' }).click();
  await expect(face(page, 'halt')).toContainText('Stopped. 1 video came back.YouTube was told nothing.');
  open();
  await expect(card(page, 5)).toBeVisible();
  expect(await page.evaluate(() => window.__codes)).toEqual([]);
});

test('after Remove, Escape during hold triggers Undo safely; after done, Escape closes and returns focus to Tools', async ({ page }) => {
  const errors = await home(page);
  await pick(page, 0);
  const said = dock(page).locator('.byte-heard');
  await expect(said, 'there from the start, or its first words are not read out').toHaveText('');
  await next(page).click();
  await yes(page).focus();
  await page.keyboard.down('Enter');
  await expect(face(page, 'hold')).toBeVisible();
  await page.keyboard.up('Enter');
  await expect(said).toHaveText('1 video gone. YouTube isn\u2019t told yet. You have 8 seconds to undo');
  await expect(undo(page)).toBeFocused();
  // Escape in hold safely undoes back to Review (never commits invisibly).
  await page.keyboard.press('Escape');
  await expect(face(page, 'check')).toBeVisible();
  await expect(card(page, 0)).toBeVisible();
  expect(await pressed(page)).toEqual([]);
  // Hold again and Tell now -> done -> Escape leaves and returns focus to Tools.
  await yes(page).focus();
  await page.keyboard.down('Enter');
  await expect(face(page, 'hold')).toBeVisible();
  await page.keyboard.up('Enter');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter'); // Tell now
  await done(page);
  await expect(said).toHaveText('YouTube knows. Not interested in 1 video');
  await page.keyboard.press('Escape');
  await expect(dock(page)).toHaveCount(0);
  await expect(tools(page)).toBeFocused();
  expect(errors).toEqual([]);
});

test('List view Review hides thumbnails, and Pause preserves active Curate picks', async ({ page }) => {
  const errors = await home(page, { stored: { byte_list_view: true } });
  await pick(page, 0, 1);
  // Pausing BYTE suspends Curate visually and stops intercepting page pointer/click events without wiping picks.
  await page.evaluate(() => window.__change({ byte_paused: true }));
  await expect(dock(page)).toBeHidden();
  await expect(page.locator('#byte-insight')).toHaveCount(0);
  await pointAt(page, card(page, 2));
  await expect(page.locator('.byte-ask')).toHaveCount(0);
  const cancelled = await page.evaluate(() => {
    const a = document.querySelector('[data-n="2"] h3 a');
    const ev = new MouseEvent('click', { bubbles: true, cancelable: true });
    let blockedByCapture = false;
    a.addEventListener('click', e => { blockedByCapture = e.defaultPrevented; e.preventDefault(); }, { once: true });
    a.dispatchEvent(ev);
    return blockedByCapture;
  });
  expect(cancelled).toBe(false);
  await page.evaluate(() => window.__change({ byte_paused: false }));
  await expect(dock(page)).toBeVisible();
  await expect(count(page, 'less')).toHaveText('2 videos');
  await next(page).click();
  await expect(face(page, 'check').locator('.byte-row-vid')).toHaveCount(2);
  await expect(face(page, 'check').locator('.byte-grp[data-act="less"] img')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('the channels\u2019 buttons show where the keyboard is, in the list too (KIV-118)', async ({ page }) => {
  await home(page, { special: { 5: 'Harbor Lane and 2 more' }, stored: { byte_list_view: true } });
  await several(page, CREW);
  await pick(page);
  await pointAt(page, card(page, 5));
  await ask(page, 'less').focus();
  await page.keyboard.press('ArrowDown');
  await expect(chip(page, 'Harbor Lane')).toBeFocused();
  await expect(chip(page, 'Harbor Lane')).not.toHaveCSS('box-shadow', 'none');
  await expect(chip(page, 'Copper Studio')).toHaveCSS('box-shadow', 'none');
});
