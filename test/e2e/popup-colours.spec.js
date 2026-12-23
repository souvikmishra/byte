// The popup's Colour row: a button that opens a list of every colour. No YouTube:
// popup.html is loaded on its own with a stubbed `chrome`.
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test, expect } = require('@playwright/test');
const Core = require('../../lib/core.js');

const POPUP = pathToFileURL(path.resolve(__dirname, '..', '..', 'popup', 'popup.html')).href;

async function open(page, data = {}) {
  await page.setViewportSize({ width: 320, height: 560 });
  await page.addInitScript(stored => {
    window.__saved = [];
    window.chrome = {
      runtime: { getManifest: () => ({ version: '0' }), onMessage: { addListener() {} } },
      storage: {
        local: { get(keys, cb) { cb({ ...stored }); }, set(values) { window.__saved.push(values); } },
        onChanged: { addListener() {} },
      },
      tabs: { getCurrent(cb) { cb(undefined); }, query(q, cb) { cb([]); }, onActivated: { addListener() {} } },
    };
  }, data);
  await page.goto(POPUP);
}
const button = page => page.getByRole('button', { name: /^Colour/ });
const list = page => page.getByRole('listbox', { name: 'Colour' });
const option = (page, name) => page.getByRole('option', { name });
const saved = page => page.evaluate(() => window.__saved);
const accent = page => page.evaluate(() => document.documentElement.style.getPropertyValue('--accent'));

test('the list shows every colour, fits the popup, and a click picks one', async ({ page }) => {
  await open(page, { byte_accent: 'violet' });
  await expect(button(page)).toHaveAccessibleName('Colour Violet');
  await expect(list(page)).toBeHidden();
  await button(page).click();
  await expect(list(page).getByRole('option')).toHaveText(Core.PALETTES.map(p => p.name));
  await expect(option(page, 'Violet')).toHaveAttribute('aria-selected', 'true');
  await expect(list(page)).toBeInViewport({ ratio: 1 });
  await option(page, 'Mint').click();
  await expect(list(page)).toBeHidden();
  await expect(button(page)).toHaveAccessibleName('Colour Mint');
  await expect(button(page)).toBeFocused();
  expect(await accent(page)).toBe('#2DD4A7');
  expect(await saved(page)).toEqual([{ byte_accent: 'mint' }]);
});

test('the keyboard opens, moves, picks and closes', async ({ page }) => {
  await open(page);
  await button(page).focus();
  await page.keyboard.press('ArrowDown');
  await expect(option(page, 'Lime')).toBeFocused();
  await page.keyboard.press('End');
  await expect(option(page, 'Cocoa')).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(option(page, 'Cocoa')).toBeFocused();
  await page.keyboard.press('m');
  await expect(option(page, 'Mint')).toBeFocused();
  await page.keyboard.press('m');
  await expect(option(page, 'Magenta')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(list(page)).toBeHidden();
  await expect(button(page)).toBeFocused();
  expect(await saved(page)).toEqual([]);
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(list(page)).toBeHidden();
  expect(await saved(page)).toEqual([{ byte_accent: 'cobalt' }]);
});

test('clicking elsewhere or tabbing away closes it without picking', async ({ page }) => {
  await open(page);
  await button(page).click();
  await page.locator('.brand').click();
  await expect(list(page)).toBeHidden();
  await button(page).click();
  await page.keyboard.press('Tab');
  await expect(list(page)).toBeHidden();
  await expect(page.locator('#theme')).toBeFocused();
  expect(await saved(page)).toEqual([]);
});
