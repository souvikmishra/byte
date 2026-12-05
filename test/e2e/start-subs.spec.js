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

// A late redirect would show up within the polling window; the URL must hold
// for all of it (expect.poll with a failing-on-change check, no fixed sleep).
async function expectStaysHome(page) {
  await expect(page.locator(yt.SEL.app)).toBeAttached();
  const start = Date.now();
  await expect.poll(() => {
    if (new URL(page.url()).pathname !== '/') throw new Error(`redirected to ${page.url()}`);
    return Date.now() - start >= 1500;
  }, { timeout: 5000, intervals: [100] }).toBe(true);
}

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
    await expectStaysHome(page);
  });

  test('control: signed out stays on the home page', async ({ page }) => {
    await page.goto(`${yt.ORIGIN}/`);
    await expectStaysHome(page);
  });

  test('control: in-app navigation to the home page is not redirected', async ({ page, context }) => {
    await signedIn(context);
    await page.goto(`${yt.ORIGIN}/`);
    await page.waitForURL(onSubs);
    await page.locator('ytd-masthead a#logo, ytd-masthead a[title="YouTube Home"]').first().click();
    await page.waitForURL(url => url.pathname === '/');
    await expectStaysHome(page);
  });
});
