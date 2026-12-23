// Dev mode (dev/, never shipped), offline: the real content scripts plus
// dev-core.js and dev.js on a fake Home. Harness: ./offline.js, which opens
// dev mode's closed shadow root so the tests can look inside.
const { test, expect } = require('@playwright/test');
const { open, tick } = require('./offline');

const HOME = 'https://www.youtube.com/';
const HIDE = '#byte-dev-hide', BITE = '#byte-dev-bite';
test.use({ viewport: { width: 1280, height: 800 }, permissions: ['clipboard-read', 'clipboard-write'] });

// A Home like the live one: YouTube's logo markup, a sidebar, 20 cards, a news
// shelf after the 8th and more videos in it.
function buildHome() {
  const card = (id, title) => `<ytd-rich-item-renderer><div id="content"><yt-lockup-view-model>
    <a href="/watch?v=${id}" style="display:block"><yt-thumbnail-view-model style="display:block;height:120px;background:#567"></yt-thumbnail-view-model></a>
    <yt-lockup-metadata-view-model style="display:block;height:60px"><h3><a href="/watch?v=${id}">${title}</a></h3><a href="/@ch">Some channel</a></yt-lockup-metadata-view-model>
  </yt-lockup-view-model></div></ytd-rich-item-renderer>`;
  const cards = Array.from({ length: 20 }, (_, i) => card('video' + String(i).padStart(6, '0'), 'Video ' + i));
  const shelf = `<ytd-rich-section-renderer><div id="content"><ytd-rich-shelf-renderer style="display:block"><h2 style="height:40px;margin:0"><span id="title">Breaking news</span></h2><div style="height:150px">stories</div></ytd-rich-shelf-renderer></div></ytd-rich-section-renderer>`;
  cards.splice(8, 0, shelf);
  document.querySelector('ytd-app').insertAdjacentHTML('afterbegin', `<ytd-masthead style="display:block;height:56px"><ytd-topbar-logo-renderer style="display:inline-block;padding:18px"><a id="logo" href="/">
    <yt-icon id="logo-icon" style="display:block;width:93px;height:20px"><svg width="93" height="20" viewBox="0 0 93 20" style="pointer-events:none"><g><path d="M0 0H29V20H0Z" fill="#FF0033"></path><path d="M19 10L11.5 5.75V14.25L19 10Z" fill="white"></path></g><g><path d="M32 2h60v16h-60z"></path></g></svg></yt-icon></a></ytd-topbar-logo-renderer></ytd-masthead>`);
  document.querySelector('ytd-page-manager').append(window.__page('home', cards.join('')));
}
const card = (page, i) => page.locator(`ytd-rich-item-renderer:has(a[href="/watch?v=video${String(i).padStart(6, '0')}"])`);
const news = page => page.locator('ytd-rich-section-renderer');
const act = (page, name) => page.locator(`#byte-dev-host [data-act="${name}"]`);
const toggle = page => page.locator('ytd-topbar-logo-renderer #logo').click({ modifiers: ['Alt'] });

async function devHome(page, stored) {
  const errors = await open(page, HOME, stored, { dev: true });
  await page.evaluate(buildHome);
  await expect(card(page, 0)).toBeVisible();
  await expect(page.locator('#byte-dev-host')).toHaveCount(0);
  await toggle(page);
  await expect(page.locator('#byte-dev-host .bar')).toBeVisible();
  return errors;
}
const pickNews = async page => { await news(page).locator('h2').click(); await expect(news(page)).toBeHidden(); };
const pickCard = async (page, i) => { await card(page, i).locator('h3').click(); await expect(card(page, i)).toBeHidden(); };

test('⌥-click on the logo bites it and shows the bar; again heals it and leaves nothing behind', async ({ page }) => {
  const errors = await devHome(page);
  const clip = () => page.evaluate(() => getComputedStyle(document.querySelector('ytd-topbar-logo-renderer svg > g')).clipPath);
  await expect.poll(clip).toMatch(/^path\(/);
  // The wordmark is untouched.
  expect(await page.evaluate(() => getComputedStyle(document.querySelector('ytd-topbar-logo-renderer svg > g:last-child')).clipPath)).toBe('none');
  await pickNews(page);
  await toggle(page);
  await expect(page.locator('#byte-dev-host')).toHaveCount(0);
  await expect(page.locator('[id^="byte-dev"]')).toHaveCount(0);
  expect(await page.locator('[data-byte-dev]').count()).toBe(0);
  expect(await clip()).toBe('none');
  await expect(news(page)).toBeVisible();
  await page.waitForFunction(() => !document.getAnimations().some(a => a.id === 'byte-dev-motion'));
  await expect(page.locator(BITE)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('⌥-click on the logo turns it on and off, even while picking; a plain click stays YouTube’s', async ({ page }) => {
  const errors = await open(page, HOME, {}, { dev: true });
  await page.evaluate(buildHome);
  await page.evaluate(() => { window.__clicks = 0; document.addEventListener('click', e => { window.__clicks++; e.preventDefault(); }); });
  const logo = page.locator('ytd-topbar-logo-renderer #logo');
  await logo.click();
  await page.keyboard.press('Alt+Shift+KeyD'); // the old shortcut is gone
  await expect(page.locator('#byte-dev-host')).toHaveCount(0);
  expect(await page.evaluate(() => window.__clicks)).toBe(1);
  await logo.click({ modifiers: ['Alt'] });
  await expect(act(page, 'picking')).toHaveAttribute('aria-pressed', 'true');
  await logo.click({ modifiers: ['Alt'] });
  await expect(page.locator('#byte-dev-host')).toHaveCount(0);
  expect(await page.evaluate(() => window.__clicks)).toBe(1);
  expect(errors).toEqual([]);
});

test('pointing names a thing in words; ↑ takes its parent; a click hides and lists it; undo brings it back', async ({ page }) => {
  const errors = await devHome(page);
  await card(page, 2).locator('h3').hover();
  const label = page.locator('#byte-dev-host .pick-label');
  await expect(label).toHaveText('Video card · Video 2 · 20 like it');
  await page.keyboard.press('ArrowUp');
  await expect(label).toHaveText('Video grid');
  await page.keyboard.press('ArrowDown');
  await expect(label).toContainText('Video card');
  await pickNews(page);
  await expect(card(page, 2)).toBeVisible(); // the control: only the shelf went
  expect(page.url()).toBe(HOME); // nothing was opened
  await expect(act(page, 'tray')).toContainText('1hidden');
  await act(page, 'tray').click();
  await expect(page.locator('#byte-dev-host .tray')).toContainText('Hidden on Home');
  await expect(page.locator('#byte-dev-host .row')).toHaveText(/^Breaking newsShelf$/);
  await expect(page.locator('#byte-dev-host')).not.toContainText(/ytd|renderer|view-model|:has/);
  await page.locator('#byte-dev-host .row').hover();
  await act(page, 'undo').click();
  await expect(news(page)).toBeVisible();
  await expect(page.locator('#byte-dev-host .empty')).toContainText('Nothing hidden yet');
  await expect(page.locator(HIDE)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('a click hides only that video, “All” hides every match, and “Only this one” follows the video when YouTube reuses the card', async ({ page }) => {
  await devHome(page);
  await pickCard(page, 3);
  await expect(card(page, 15)).toBeVisible();
  await act(page, 'tray').click();
  await page.locator('#byte-dev-host .row').hover();
  await act(page, 'more').click();
  await page.locator('#byte-dev-host [data-act="scope"][data-v="all"]').click();
  await expect(card(page, 15)).toBeHidden();
  const preview = page.locator('#byte-dev-host .peek-card');
  await expect(preview).toContainText('all 20 hidden');
  await page.locator('#byte-dev-host [data-act="scope"][data-v="one"]').click();
  await expect(preview).not.toContainText('all 20');
  await expect(card(page, 15)).toBeVisible();
  await expect(card(page, 3)).toBeHidden();
  await expect(page.locator('#byte-dev-host .name')).toHaveText('Video 3');
  // YouTube swaps the contents of two cards.
  await page.evaluate(() => {
    const c = [...document.querySelectorAll('ytd-rich-item-renderer')], a = c[3].innerHTML;
    c[3].innerHTML = c[7].innerHTML; c[7].innerHTML = a;
  });
  await expect(card(page, 3)).toBeHidden();
  await expect(card(page, 7)).toBeVisible();
});

test('“Only this one” by title when it has no link of its own', async ({ page }) => {
  await devHome(page);
  await page.evaluate(() => { const s = document.querySelector('ytd-rich-section-renderer'), o = document.createElement('ytd-rich-section-renderer'); o.innerHTML = s.innerHTML.replace('Breaking news', 'Games'); s.after(o); });
  await news(page).first().locator('h2').click();
  await expect(news(page).first()).toBeHidden();
  await expect(news(page).nth(1)).toBeVisible();
  // The titles change places: the pick goes with its title.
  await page.evaluate(() => { const [a, b] = document.querySelectorAll('ytd-rich-section-renderer #title'); a.replaceChildren('Games'); b.replaceChildren('Breaking news'); });
  await expect(news(page).first()).toBeVisible();
  await expect(news(page).nth(1)).toBeHidden();
});

test('a thing nothing tells apart says it hides all of them before the click', async ({ page }) => {
  await devHome(page);
  await page.evaluate(() => document.querySelector('ytd-masthead').insertAdjacentHTML('beforeend', '<yt-icon-button style="display:inline-block;width:40px;height:40px"></yt-icon-button>'.repeat(2)));
  await page.locator('yt-icon-button').first().hover();
  await expect(page.locator('#byte-dev-host .pick-label')).toHaveText('Button · hides all 2');
});

test('a button that is on every card is hidden only on the card you clicked', async ({ page }) => {
  await devHome(page);
  await page.evaluate(() => document.querySelectorAll('yt-lockup-metadata-view-model').forEach(m => m.insertAdjacentHTML('beforeend', '<yt-icon-button aria-label="More actions" style="display:inline-block;width:24px;height:24px"></yt-icon-button>')));
  const more = i => card(page, i).locator('yt-icon-button');
  await more(2).hover();
  await expect(page.locator('#byte-dev-host .pick-label')).toHaveText('Button · More actions · 20 like it');
  await more(2).click();
  await expect(more(2)).toBeHidden();
  await expect(card(page, 2)).toBeVisible();
  await expect(more(3)).toBeVisible();
});

test('same-named text buttons on two cards stay hidden together', async ({ page }) => {
  await devHome(page);
  await page.evaluate(() => document.querySelectorAll('yt-lockup-metadata-view-model').forEach(m => m.insertAdjacentHTML('beforeend', '<ytd-button-renderer style="display:inline-block;width:60px;height:24px">Save</ytd-button-renderer>')));
  const saveBtn = i => card(page, i).locator('ytd-button-renderer');
  await saveBtn(2).click();
  await expect(saveBtn(2)).toBeHidden();
  await saveBtn(3).click();
  await expect(saveBtn(3)).toBeHidden();
  await tick(page);
  await expect(saveBtn(2)).toBeHidden();
  await expect(saveBtn(4)).toBeVisible();
});

test('going to a pick again while it folds away shows it for its full time', async ({ page }) => {
  await devHome(page);
  await pickCard(page, 1);
  await act(page, 'tray').click();
  await act(page, 'go').first().click();
  await expect(card(page, 1)).toBeVisible();
  // Clicked the moment the fold starts; the old fold would end 180 ms later.
  const later = await page.evaluate(() => new Promise(done => {
    const el = document.querySelector('ytd-rich-item-renderer:has(a[href="/watch?v=video000001"])');
    (function wait() {
      if (!el.getAnimations().some(a => a.id === 'byte-dev-motion')) return requestAnimationFrame(wait);
      document.querySelector('#byte-dev-host').shadowRoot.querySelector('[data-act="go"]').click();
      setTimeout(() => done(el.getClientRects().length > 0), 400);
    })();
  }));
  expect(later).toBe(true);
  await expect(card(page, 1)).toBeHidden();
});

test('going to a pick inside a card that is hidden too shows both, then hides both', async ({ page }) => {
  await devHome(page);
  const thumb = card(page, 1).locator('yt-thumbnail-view-model');
  await thumb.click();
  await expect(thumb).toBeHidden();
  await pickCard(page, 1);
  await act(page, 'tray').click();
  await page.locator('#byte-dev-host .row', { hasText: 'Thumbnail' }).locator('[data-act="go"]').click();
  await expect(thumb).toBeVisible();
  await expect(card(page, 1)).toBeHidden();
  await expect(page.locator('[data-byte-dev-open]')).toHaveCount(0);
});

test('pointing at a row or a mark shows what it was; a mark goes there, shows it, folds it away', async ({ page }) => {
  await devHome(page);
  await pickNews(page);
  await act(page, 'tray').click();
  const preview = page.locator('#byte-dev-host .peek-card');
  await expect(preview).toBeHidden();
  await page.locator('#byte-dev-host .row').hover();
  await expect(preview).toBeVisible();
  await expect(preview).toContainText('Breaking news');
  await act(page, 'exit').hover();
  await expect(preview).toBeHidden();
  const mark = page.locator('#byte-dev-host .tick[data-id]:not(.ic)');
  await expect(mark).toHaveCount(1);
  await mark.hover();
  await expect(preview).toBeVisible();
  await mark.click();
  await expect(news(page)).toBeVisible();
  await expect(news(page)).toBeInViewport();
  await expect(news(page)).toBeHidden();
});

test('the eye shows everything while held', async ({ page }) => {
  await devHome(page);
  await pickNews(page);
  await act(page, 'peek').hover();
  await page.mouse.down();
  await expect(news(page)).toBeVisible();
  await page.mouse.up();
  await expect(news(page)).toBeHidden();
  await act(page, 'peek').focus();
  await page.keyboard.down('Space');
  await expect(news(page)).toBeVisible();
  await page.keyboard.up('Space');
  await expect(news(page)).toBeHidden();
});

test('menu: one popover at a time, arrows and Esc; Esc then closes the list, then stops picking', async ({ page }) => {
  await devHome(page);
  await act(page, 'tray').click();
  await act(page, 'menu').click();
  await expect(page.locator('#byte-dev-host .tray')).toHaveCount(0);
  const item = page.getByRole('menuitemradio', { name: 'Hide elements' });
  await expect(item).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(item).toBeFocused(); // one tool: it wraps to itself
  await page.keyboard.press('Escape');
  await expect(item).toHaveCount(0);
  await expect(act(page, 'menu')).toBeFocused();
  await act(page, 'tray').click();
  await page.keyboard.press('Escape');
  await expect(page.locator('#byte-dev-host .tray')).toHaveCount(0);
  await expect(act(page, 'picking')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(act(page, 'picking')).toHaveAttribute('aria-pressed', 'false');
});

test('typing a note: YouTube never hears the keys, the note is kept, and the prompt has it with the selector', async ({ page }) => {
  await devHome(page);
  await page.evaluate(() => { window.__keys = []; for (const t of ['keydown', 'keypress', 'keyup']) document.addEventListener(t, e => window.__keys.push(e.key), true); });
  await pickNews(page);
  await act(page, 'tray').click();
  await page.locator('#byte-dev-host .row').hover();
  await act(page, 'more').click();
  await act(page, 'note').click();
  await page.keyboard.type('khm: no thanks');
  await expect(act(page, 'note')).toHaveValue('khm: no thanks');
  expect(await page.evaluate(() => window.__keys)).toEqual([]);
  await act(page, 'ship').selectOption('new');
  await expect(act(page, 'newname')).toBeFocused();
  await page.keyboard.type('Hide news');
  await act(page, 'copy').click();
  await expect(act(page, 'copy')).toHaveText('Copied');
  const text = await page.evaluate(() => navigator.clipboard.readText());
  for (const part of ['`ytd-rich-section-renderer`', 'khm: no thanks', '**Hide news**', '**Page:** Home', 'Breaking news']) expect(text).toContain(part);
});

test('a reload keeps the picks hidden with picking off, so links work', async ({ page }) => {
  const errors = await devHome(page);
  await pickNews(page);
  await page.reload();
  await page.evaluate(buildHome);
  await expect(card(page, 0)).toBeVisible();
  await expect(news(page)).toBeHidden();
  await expect(act(page, 'picking')).toHaveAttribute('aria-pressed', 'false');
  await card(page, 0).locator('h3 a').click();
  await expect(page).toHaveURL(/watch\?v=video000000/);
  expect(errors).toEqual([]);
});

test('picks belong to their kind of page', async ({ page }) => {
  await devHome(page);
  await pickCard(page, 1);
  await page.evaluate(() => window.__navigate('/feed/subscriptions', window.__page('subscriptions', window.__cards(['a', 'b']))));
  await expect(page.locator('ytd-browse[page-subtype="subscriptions"] ytd-rich-item-renderer').first()).toBeVisible();
  await expect(act(page, 'tray')).toContainText('0hidden');
  await expect(act(page, 'copy')).toBeEnabled(); // Home's pick still goes in the prompt
  await page.evaluate(() => window.__navigate('/', document.querySelector('ytd-browse[page-subtype="home"]')));
  await expect(card(page, 1)).toBeHidden();
  await expect(act(page, 'tray')).toContainText('1hidden');
});

test('hiding every card does not trip BYTE’s health checks', async ({ page }) => {
  const errors = await devHome(page, { byte_grid_columns: 5 });
  await pickCard(page, 1);
  await act(page, 'tray').click();
  await page.locator('#byte-dev-host .row').hover();
  await act(page, 'more').click();
  await page.locator('#byte-dev-host [data-act="scope"][data-v="all"]').click();
  await expect(card(page, 15)).toBeHidden();
  await tick(page);
  const start = await page.evaluate(() => performance.now());
  await expect.poll(() => page.evaluate(() => performance.now())).toBeGreaterThan(start + 3000);
  expect((await page.evaluate(() => window.__status())).health).toEqual([]);
  await expect(page.locator('[data-byte-notice]')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('reduced motion: nothing animates', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => { window.__animated = 0; const real = Element.prototype.animate; Element.prototype.animate = function (...a) { window.__animated++; return real.apply(this, a); }; });
  await devHome(page);
  await pickNews(page);
  await act(page, 'tray').click();
  await page.locator('#byte-dev-host .row').hover();
  await act(page, 'undo').click();
  await expect(news(page)).toBeVisible();
  expect(await page.evaluate(() => window.__animated)).toBe(0);
});
