'use strict';
// Screenshots of the on-page channel bar (#byte-insight), collapsed and
// expanded, in YouTube's light and dark themes, for design/screenshots/page/.
// Loads this folder as an unpacked extension in Playwright's Chromium and hits
// LIVE youtube.com once per theme (signed out; dark via the PREF cookie).
// Usage: npm run screenshots:page   (dev-only; needs `npx playwright install chromium`)
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('@playwright/test');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'design', 'screenshots', 'page');
const URL = 'https://www.youtube.com/podcasts'; // CHANNEL_GRID_PAGE in test/e2e/youtube.js

const cookies = (extra = []) => ['.youtube.com', '.google.com'].map(domain => ({
  name: 'SOCS', value: 'CAI', domain, path: '/', secure: true, sameSite: 'Lax',
})).concat(extra);

async function shoot(theme) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'byte-shot-'));
  const ctx = await chromium.launchPersistentContext(dir, {
    channel: 'chromium',
    args: [`--disable-extensions-except=${ROOT}`, `--load-extension=${ROOT}`, '--mute-audio'],
    viewport: { width: 1400, height: 900 },
    locale: 'en-US',
    deviceScaleFactor: 2,
  });
  try {
    await ctx.addCookies(cookies(theme === 'dark'
      ? [{ name: 'PREF', value: 'f6=400', domain: '.youtube.com', path: '/', secure: true, sameSite: 'Lax' }]
      : []));
    const page = ctx.pages()[0] || await ctx.newPage();
    await page.goto(URL, { waitUntil: 'domcontentloaded' });
    if (/\/sorry\//.test(page.url())) throw new Error('Google is rate-limiting this network; retry in 30-60 minutes.');
    const bar = page.locator('#byte-insight');
    await bar.locator('.byte-ib-summary').waitFor({ state: 'visible', timeout: 30000 });
    const dark = await page.evaluate(() => document.documentElement.hasAttribute('dark'));
    if (dark !== (theme === 'dark')) throw new Error(`expected ${theme} YouTube, got ${dark ? 'dark' : 'light'}`);
    await page.mouse.move(5, 5);
    await page.waitForTimeout(600);
    await bar.screenshot({ path: path.join(OUT, `bar-${theme}-collapsed.png`) });
    await bar.locator('.byte-ib-toggle').click();
    await page.locator('#byte-insight-rest').waitFor({ state: 'visible' });
    await page.mouse.move(5, 5);
    await page.waitForTimeout(600); // let the unfold settle
    await bar.screenshot({ path: path.join(OUT, `bar-${theme}-expanded.png`) });
  } finally {
    await ctx.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  for (const theme of ['light', 'dark']) await shoot(theme);
  console.log(`4 screenshots in ${path.relative(ROOT, OUT)}/`);
})().catch(e => { console.error(e.message); process.exit(1); });
