'use strict';
// Pictures for BYTE's page at byte.avgweb.dev, written to design/store/site/:
//   feed-{before,after}-{dark,light}.webp  the same YouTube Home without and with BYTE
//   film-poster.webp                      a still from launch film v4
//   card-1280x640.png                      the link preview card in the portfolio's style
// The feed comes from the round 5 review page's own copy of YouTube (no real creators).
// Usage: npm run site-assets   (dev-only; needs Playwright's Chromium, ffmpeg and cwebp)
//        npm run site-assets -- card   only the card, after the popup's screenshot changed
// Type is the system font, so render on macOS to match the store images.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const { chromium } = require('@playwright/test');
const Mark = require('../lib/mark.js');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'design', 'store', 'site');
const ROUND5 = pathToFileURL(path.join(ROOT, 'design', 'reviews', '2026-12-08-round-5-store-images.html')).href;
const FILM = path.join(ROOT, 'design', 'store', 'film', 'byte-launch-v4-1080p60.mp4');
const W = 1120, H = 630;
const onlyCard = process.argv[2] === 'card';

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const tmp = onlyCard ? null : fs.mkdtempSync(path.join(os.tmpdir(), 'byte-site-'));
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
    for (const theme of onlyCard ? [] : ['dark', 'light']) {
      for (const side of ['before', 'after']) {
        // Shot 3 is the feed with BYTE. "Before" is the same feed with the Shorts shelf and
        // tab that shot 1's Before half shows, in place of BYTE's channel bar.
        const grab = async (shot, selectors) => {
          await page.goto(`${ROUND5}?theme=${theme}&accent=lime&logo=1&shot=${shot}`);
          return page.evaluate(sel => sel.map(s => document.querySelector(`[data-gal="3"] [data-main] ${s}`).outerHTML), selectors);
        };
        const [shelf, tabs] = side === 'before' ? await grab(1, ['.half.a .sh-shelf', '.half.a .yt-mini']) : [];
        const [feed] = await grab(3, ['.yt']);
        await page.evaluate(({ W, H, feed, shelf, tabs }) => {
          const host = document.createElement('div');
          host.id = 'site-feed';
          host.style.cssText = `position:fixed;left:0;top:0;z-index:2147483647;width:${W}px;height:${H}px;overflow:hidden`;
          host.innerHTML = `<div class="cv" style="width:${W}px;height:${H}px">${feed}</div>`;
          const yt = host.querySelector('.yt');
          yt.style.width = `${W}px`;
          yt.style.height = `${H}px`;
          if (shelf) {
            yt.querySelector('.bb').outerHTML = shelf;
            yt.querySelector('.yt-mini').outerHTML = tabs;
          }
          document.body.append(host);
        }, { W, H, feed, shelf, tabs });
        await page.evaluate(() => document.fonts.ready);
        const png = path.join(tmp, `${side}-${theme}.png`);
        await (await page.$('#site-feed')).screenshot({ path: png, animations: 'disabled' });
        execFileSync('cwebp', ['-quiet', '-q', '84', '-resize', '1600', '0', png, '-o', path.join(OUT, `feed-${side}-${theme}.webp`)]);
      }
    }

    const popup = `data:image/png;base64,${fs.readFileSync(path.join(ROOT, 'design', 'screenshots', 'popup', 'rest-dark.png')).toString('base64')}`;
    await page.close();
    const card = await browser.newPage({ viewport: { width: 1280, height: 640 }, deviceScaleFactor: 1 });
    await card.setContent(`<!doctype html><style>
      body{margin:0;width:1280px;height:640px;overflow:hidden;position:relative;background:#0c0c0c;color:#e5e7eb;font-family:-apple-system,system-ui,sans-serif;-webkit-font-smoothing:antialiased}
      .site{position:absolute;left:80px;top:64px;display:flex;align-items:center;gap:14px;font-size:24px;font-weight:600;letter-spacing:.1em}
      .site i{width:28px;height:28px;border-radius:50%;background:#fe9839}
      .copy{position:absolute;left:80px;bottom:72px}
      .copy svg{display:block}
      h1{margin:48px 0 10px;font-size:46px;line-height:1.1;letter-spacing:-.02em;font-weight:700;color:#fff}
      p{margin:0;font-size:26px;color:#a1a1aa}
      img{position:absolute;right:80px;top:64px;width:400px;border-radius:16px;box-shadow:0 0 0 1px #2a2a2e}
    </style><div class="site"><i></i>BYTE.AVGWEB.DEV</div>
    <div class="copy">${Mark.logoSVG(96, '#C6F135', '#F4F4F5')}<h1>Hide Shorts for YouTube</h1><p>And see which channels fill your feed.</p></div>
    <img src="${popup}">`);
    await card.waitForFunction(() => document.querySelector('img').complete);
    await card.screenshot({ path: path.join(OUT, 'card-1280x640.png') });
  } finally {
    await browser.close();
  }

  if (onlyCard) return;
  const ff = args => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args]);
  ff(['-ss', '2.5', '-i', FILM, '-frames:v', '1', '-vf', 'scale=1280:-2', path.join(tmp, 'poster.png')]);
  execFileSync('cwebp', ['-quiet', '-q', '84', path.join(tmp, 'poster.png'), '-o', path.join(OUT, 'film-poster.webp')]);
  fs.rmSync(tmp, { recursive: true });
  for (const f of fs.readdirSync(OUT)) console.log(f, fs.statSync(path.join(OUT, f)).size);
})().catch(e => { console.error(e); process.exit(1); });
