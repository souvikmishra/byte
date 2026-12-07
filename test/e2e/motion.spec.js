const { test, expect } = require('./fixtures');
const yt = require('./youtube');

// A settings change from the popup moves the page (Web Animations tagged
// 'byte-motion'); loads and reduced motion never animate, and nothing is left
// behind: no running animations, no inline styles.

const GRID_PAGE = '/@YouTube/videos';
const SHORTS_PARTS = [yt.SEL.shortsShelf, yt.SEL.shortsLockup, yt.SEL.guideShortsEntry].join(', ');
const inlineStyles = page => page.locator(SHORTS_PARTS).evaluateAll(els => els.map(el => el.style.cssText));
const noop = async () => {};

async function toggleShortsOffAndOn(page, extension, { animates }) {
  await yt.gotoSearch(page, 'cat');
  await expect(page.locator(yt.SEL.shortsLockup).first()).toBeAttached();
  expect(await yt.maxMotionDuring(page, noop, 1000), 'a page load never animates').toBe(0);
  expect(await yt.visibleShortsLinkCount(page)).toBe(0);
  const popup = await extension.openPopup(page);
  const toggle = popup.locator('#toggle-shorts');

  const showing = await yt.maxMotionDuring(page, () => toggle.click());
  if (animates) expect(showing, 'Shorts arrive with motion').toBeGreaterThan(0);
  else expect(showing, 'reduced motion: no animation').toBe(0);
  await expect.poll(() => yt.visibleShortsLinkCount(page)).toBeGreaterThan(0);
  await expect(page.locator('style#byte-style')).not.toBeAttached();

  const hiding = await yt.maxMotionDuring(page, () => toggle.click());
  if (animates) expect(hiding, 'Shorts leave with motion').toBeGreaterThan(0);
  else expect(hiding, 'reduced motion: no animation').toBe(0);
  await expect.poll(() => yt.visibleShortsLinkCount(page)).toBe(0);
  await expect(page.locator('style#byte-style')).toBeAttached();
  await expect.poll(() => yt.byteAnimationCount(page)).toBe(0);
  const styles = await inlineStyles(page);
  expect(styles.length, 'Shorts parts still in the page').toBeGreaterThan(0);
  for (const css of styles) expect(css, 'no motion property left inline on Shorts').not.toMatch(/opacity|transform|height/);
  expect((await extension.storageIn(popup)).byte_hide_shorts).toBe(true);
}

test.describe('Page motion', () => {
  test('Hide Shorts off and on animates, then leaves nothing behind', async ({ page, extension }) => {
    await toggleShortsOffAndOn(page, extension, { animates: true });
  });

  test('CONTROL: reduced motion changes the page with no animation', async ({ page, extension }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await toggleShortsOffAndOn(page, extension, { animates: false });
  });

  test('rapid toggles end in the last state with no animation left', async ({ page, extension }) => {
    await yt.gotoSearch(page, 'cat');
    await expect(page.locator(yt.SEL.shortsLockup).first()).toBeAttached();
    const popup = await extension.openPopup(page);
    const toggle = popup.locator('#toggle-shorts');
    for (let i = 0; i < 3; i++) await toggle.click();
    await expect(toggle).not.toBeChecked();
    expect((await extension.storageIn(popup)).byte_hide_shorts).toBe(false);
    await expect.poll(() => yt.visibleShortsLinkCount(page)).toBeGreaterThan(0);
    await expect(page.locator('style#byte-style')).not.toBeAttached();
    await expect.poll(() => yt.byteAnimationCount(page)).toBe(0);
  });

  test('channel bar unfolds with motion and folds on Enter', async ({ page }) => {
    await yt.gotoYouTube(page, yt.CHANNEL_GRID_PAGE);
    const bar = page.locator('#byte-insight');
    await expect(bar.locator('.byte-ib-summary')).toBeVisible({ timeout: 30_000 });
    const more = bar.locator('.byte-ib-toggle');
    const rest = page.locator('#byte-insight-rest');

    expect(await yt.maxMotionDuring(page, () => more.click()), 'unfold animates').toBeGreaterThan(0);
    await expect(more).toHaveAttribute('aria-expanded', 'true');
    await expect(rest).toBeVisible();
    expect(await yt.maxMotionDuring(page, () => more.press('Enter')), 'fold animates').toBeGreaterThan(0);
    await expect(more).toHaveAttribute('aria-expanded', 'false');
    await expect(rest).toBeHidden();
    await expect.poll(() => yt.byteAnimationCount(page)).toBe(0);
  });

  // The podcasts feed opens with shelves (their own row size), so the
  // columns are checked on a channel's Videos tab, as in popup.spec.
  test('the grid FLIPs to its new columns and ends untransformed', async ({ page, extension }) => {
    await yt.gotoYouTube(page, GRID_PAGE);
    expect(await yt.gridItemsPerRow(page)).toBe(3);
    const popup = await extension.openPopup(page);
    const flipping = await yt.maxMotionDuring(page, () => popup.locator('#grid-inc').click());
    expect(flipping, 'grid cards FLIP').toBeGreaterThan(0);
    await expect.poll(() => yt.gridItemsPerRow(page)).toBe(4);
    await expect.poll(() => page.locator(yt.SEL.gridItem).first().evaluate(el => getComputedStyle(el).transform))
      .toBe('none');
    await expect.poll(() => yt.byteAnimationCount(page)).toBe(0);
  });
});
