const { test, expect } = require('./fixtures');
const yt = require('./youtube');

// Start on Subscriptions: a fresh visit to youtube.com lands on /feed/subscriptions
// for a signed-in user. A fake SAPISID cookie stands in for being signed in: the
// extension only checks that the name exists, and the redirect happens before
// YouTube would reject it.

const signedIn = context => context.addCookies([
  { name: 'SAPISID', value: 'fake', domain: '.youtube.com', path: '/', secure: true, sameSite: 'Lax' },
]);
const onSubs = url => url.pathname === '/feed/subscriptions';

test.describe('Start on Subscriptions', () => {
  test('a fresh visit to the home page lands on Subscriptions', async ({ page, context }) => {
    await signedIn(context);
    await page.goto(`${yt.ORIGIN}/`);
    await page.waitForURL(onSubs);
  });

  test('control: the setting off stays on the home page', async ({ page, context, extension }) => {
    await signedIn(context);
    await extension.setStorage({ byte_start_subs: false });
    await page.bringToFront();
    await page.goto(`${yt.ORIGIN}/`);
    await expect.poll(() => page.evaluate(() => document.readyState)).toBe('complete');
    await expect(page).toHaveURL(`${yt.ORIGIN}/`);
  });

  test('control: signed out stays on the home page', async ({ page }) => {
    await page.goto(`${yt.ORIGIN}/`);
    await expect.poll(() => page.evaluate(() => document.readyState)).toBe('complete');
    await expect(page).toHaveURL(`${yt.ORIGIN}/`);
  });

  test('control: in-app navigation to the home page is not redirected', async ({ page, context }) => {
    await signedIn(context);
    await page.goto(`${yt.ORIGIN}/`);
    await page.waitForURL(onSubs);
    await page.locator('ytd-masthead a#logo, ytd-masthead a[title="YouTube Home"]').first().click();
    await page.waitForURL(url => url.pathname === '/');
    await expect.poll(() => page.evaluate(() => document.readyState)).toBe('complete');
    await expect(page).toHaveURL(`${yt.ORIGIN}/`);
  });
});
