const { test, expect } = require('./fixtures');
const yt = require('./youtube');

const GRID_PAGE = '/@YouTube/videos';

test.describe('Grid columns', () => {
  for (const n of [3, 5]) {
    test(`stored setting of ${n} columns applies on page load`, async ({ page, extension }) => {
      await extension.setStorage({ byte_grid_columns: n });
      await yt.gotoYouTube(page, GRID_PAGE);
      expect(await yt.gridItemsPerRow(page, n * 3)).toBe(n);
    });
  }
});

test.describe('Watch page', () => {
  test('a video plays with the extension loaded', async ({ page }) => {
    await yt.gotoWatch(page);
    const s = await yt.playerState(page);
    expect(s.ad).toBe(false);
    expect(s.paused).toBe(false);
  });
});

test.describe('Channel bar', () => {
  test('channel bar: one quiet row that unfolds a ranked list, switch removes it', async ({ page, extension }) => {
    await yt.gotoYouTube(page, yt.CHANNEL_GRID_PAGE);
    const bar = page.locator('#byte-insight');
    await expect(bar.locator('.byte-ib-summary')).toBeVisible({ timeout: 30_000 });
    // The row is one button, one line however varied the feed, with no avatars.
    const toggle = bar.locator('.byte-ib-toggle');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect((await toggle.boundingBox()).height).toBeLessThanOrEqual(30);
    await expect(toggle.locator('.byte-av, img')).toHaveCount(0);
    await expect(toggle.locator('.byte-seg').first()).toBeVisible();
    await expect(toggle.locator('.byte-ib-callout')).not.toBeEmpty();

    // Clicking the row unfolds the ranked list: rank · avatar · name · count.
    const rest = page.locator('#byte-insight-rest');
    await expect(rest).toBeHidden();
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(rest).toBeVisible();
    const first = rest.locator('.byte-rk').first();
    await expect(first.locator('.byte-rk-n')).toHaveText('1');
    await expect(first.locator('.byte-av')).toBeVisible();
    await expect(first.locator('.byte-rk-name')).not.toBeEmpty();
    await expect(first.locator('.byte-rk-c')).toHaveText(/^\d+$/);

    // The one-video count unfolds a names-only list, and folds it again.
    const ones = rest.locator('.byte-ib-ones-btn');
    const names = page.locator('#byte-insight-ones');
    await expect(names).toBeHidden();
    await ones.click();
    await expect(ones).toHaveAttribute('aria-expanded', 'true');
    await expect(names.locator('a').first()).toBeVisible();
    await ones.click();
    await expect(ones).toHaveAttribute('aria-expanded', 'false');
    await expect(names).toBeHidden();

    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(rest).toBeHidden();

    await extension.setStorage({ byte_channel_bar: false });
    await yt.gotoYouTube(page, yt.CHANNEL_GRID_PAGE);
    await expect(page.locator('ytd-rich-grid-renderer #contents').first()).toBeAttached();
    await expect(page.locator('#byte-insight')).not.toBeAttached();

    await extension.setStorage({ byte_channel_bar: true });
    await yt.gotoYouTube(page, yt.CHANNEL_GRID_PAGE);
    await expect(page.locator('#byte-insight')).toBeAttached({ timeout: 30_000 });
  });
});
