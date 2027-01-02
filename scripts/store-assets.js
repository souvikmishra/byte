'use strict';
// Store images for design/store/. Every file is a 24-bit RGB PNG (no alpha): the stores reject alpha.
//   Screenshots, marquee, GitHub and Product Hunt: round 42, layout B and banner 1
//     (design/reviews/2027-01-02-round-42-store-images.html), composed here from pictures of the
//     real extension in design/store/captures/.
//   Small tile: design/reviews/2026-12-08-round-6-promo-tile-type.html (tile T1), opened unchanged.
// Usage: npm run store-assets   (dev-only; needs `npx playwright install chromium`)
// Type is the system font, so render on macOS to match the review page.
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { pathToFileURL } = require('node:url');
const { chromium } = require('@playwright/test');
const Mark = require('../lib/mark.js');
const Core = require('../lib/core.js');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'design', 'store');
const review = name => pathToFileURL(path.join(ROOT, 'design', 'reviews', name)).href;
const ROUND6 = review('2026-12-08-round-6-promo-tile-type.html');
const ACCENT = 'lime'; // the store default (design/README.md)
const ACCENT_HEX = Core.PALETTES.find(p => p.id === ACCENT).accent;
const INK = '#141416'; // the tiles' background in the review pages

// ── PNG: decode Chromium's screenshot, write 24-bit RGB (colour type 2) ──
function chunk(type, data) {
  const head = Buffer.alloc(4);
  head.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(zlib.crc32(body));
  return Buffer.concat([head, body, crc]);
}

function encodeRgbPng(width, height, rgb) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB, no alpha
  const stride = width * 3;
  const raw = Buffer.alloc((stride + 1) * height); // filter byte 0 per row
  for (let y = 0; y < height; y++) rgb.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// Decodes an 8-bit, non-interlaced RGB or RGBA PNG (what Chromium writes) to RGBA.
function decodePng(buf) {
  let pos = 8, width = 0, height = 0, type = -1;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos), kind = buf.toString('latin1', pos + 4, pos + 8), data = buf.subarray(pos + 8, pos + 8 + len);
    if (kind === 'IHDR') {
      width = data.readUInt32BE(0); height = data.readUInt32BE(4); type = data[9];
      if (data[8] !== 8 || (type !== 2 && type !== 6) || data[12] !== 0) throw new Error(`unexpected PNG format (depth ${data[8]}, type ${type}, interlace ${data[12]})`);
    } else if (kind === 'IDAT') idat.push(data);
    pos += 12 + len;
  }
  const bpp = type === 6 ? 4 : 3, stride = width * bpp, raw = zlib.inflateSync(Buffer.concat(idat));
  const px = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)], src = y * (stride + 1) + 1, row = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? px[row + x - bpp] : 0, b = y ? px[row - stride + x] : 0, c = x >= bpp && y ? px[row - stride + x - bpp] : 0;
      let v = raw[src + x];
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      px[row + x] = v & 255;
    }
  }
  const rgba = Buffer.alloc(width * height * 4, 255);
  for (let i = 0; i < width * height; i++) {
    px.copy(rgba, i * 4, i * bpp, i * bpp + 3);
    if (bpp === 4) rgba[i * 4 + 3] = px[i * 4 + 3];
  }
  return { width, height, rgba };
}

function writeRgb(file, png, w, h) {
  const { width, height, rgba } = decodePng(png);
  if (width !== w || height !== h) throw new Error(`${file}: rendered ${width}×${height}, expected ${w}×${h}`);
  const rgb = Buffer.alloc(w * h * 3);
  for (let i = 0; i < w * h; i++) {
    if (rgba[i * 4 + 3] !== 255) throw new Error(`${file}: pixel ${i % w},${Math.floor(i / w)} is not opaque`);
    rgba.copy(rgb, i * 3, i * 4, i * 4 + 3);
  }
  const out = path.join(OUT, file);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, encodeRgbPng(w, h, rgb));
  console.log(`${path.relative(ROOT, out)}  ${w}×${h}`);
}

// ── Render one canvas at 1:1 ──
// The review pages scale each canvas to fit its frame; this style undoes that for the
// host marked data-store-render, pins it to the viewport's top-left corner so it lands
// on whole pixels, and hides the pages' sticky switch bar. The host keeps its place in
// the page, so the canvas inherits exactly what it does in the review.
const RENDER_CSS = `
.switches { display: none !important; }
.fit[data-store-render] { position: fixed !important; left: 0 !important; top: 0 !important; z-index: 2147483647;
  width: var(--store-w) !important; height: var(--store-h) !important; max-width: none !important;
  aspect-ratio: auto !important; border-radius: 0 !important; box-shadow: none !important; }
.fit[data-store-render] > .cv { transform: none !important; }`;

async function open(page, url) {
  await page.goto(url);
  await page.addStyleTag({ content: RENDER_CSS });
  await page.evaluate(() => document.fonts.ready);
}

async function capture(page, hostSel, w, h, file) {
  await page.evaluate(({ hostSel, w, h }) => {
    document.querySelectorAll('[data-store-render]').forEach(e => e.removeAttribute('data-store-render'));
    const host = document.querySelector(hostSel);
    if (!host) throw new Error(`no canvas host ${hostSel}`);
    host.dataset.storeRender = '';
    host.style.setProperty('--store-w', `${w}px`);
    host.style.setProperty('--store-h', `${h}px`);
  }, { hostSel, w, h });
  // Whole-pixel placement keeps the pixel logo sharp: check the canvas and every logo in it.
  const geo = await page.evaluate(hostSel => new Promise(done => requestAnimationFrame(() => {
    const cv = document.querySelector(hostSel).firstElementChild, c = cv.getBoundingClientRect();
    const logos = [...cv.querySelectorAll('svg.logo, svg.m24')].filter(s => !s.closest('.pp, .lap, .ba-p')).map(s => { const r = s.getBoundingClientRect(); return [r.x - c.x, r.y - c.y, r.width, r.height]; });
    done({ c: [c.x, c.y, c.width, c.height, cv.offsetWidth, cv.offsetHeight], logos });
  })), hostSel);
  const [cx, cy, cw, ch, ow, oh] = geo.c;
  if (!Number.isInteger(cx) || !Number.isInteger(cy)) throw new Error(`${file}: canvas sits at a fractional position ${cx},${cy}`);
  if (cw !== w || ch !== h || ow !== w || oh !== h) throw new Error(`${file}: canvas is ${cw}×${ch}, expected ${w}×${h}`);
  // Only the canvas's own logo is checked: the popup, the laptop's window and the before–after label are pictures drawn at a scale.
  for (const l of geo.logos) if (l.some(v => !Number.isInteger(v))) throw new Error(`${file}: a logo sits at a fractional position ${l.join(',')}`);
  const handle = await page.$(`${hostSel} > .cv`);
  writeRgb(file, await handle.screenshot({ animations: 'disabled', caret: 'hide' }), w, h);
}

// ── Round 42: layout B (words on top, the page large below) and banner 1 ──
const pic = name => pathToFileURL(path.join(OUT, 'captures', `${name}.webp`)).href;
const SHOTS = [
  { title: 'Shorts, gone.', line: 'The Shorts shelf and the Shorts tab disappear. A real off-switch.', page: 'before', after: 'after' },
  { title: 'Your feed, as a list.', line: 'One video per row. Sort by newest, shortest, most viewed and more.', page: 'list' },
  { title: 'See what fills your feed.', line: 'Analyze feed draws a map of it, one block for each video.', page: 'map' },
  { title: 'Clear out what you don’t want.', line: 'Pick videos and channels. BYTE tells YouTube for you, and you stay subscribed.', page: 'curate' },
  { title: 'All in one small popup.', line: 'More videos per row, calm titles, no promos, and your video keeps playing.', page: 'grid', popup: true },
];
const SHOT_CSS = `*{box-sizing:border-box;margin:0}body{background:#000;font-family:-apple-system,'SF Pro Display',system-ui,sans-serif;color:#f4f4f5;-webkit-font-smoothing:antialiased}
.cv{position:relative;overflow:hidden;background:radial-gradient(1100px 700px at 62% 40%,#26262b 0,#1a1a1d 55%,#141416 100%)}
.cv>*{position:absolute}.logo{line-height:0}h1{font-weight:700;letter-spacing:-.032em}p{color:#a1a1aa;letter-spacing:-.01em;font-size:24px;line-height:32px;margin-top:10px}
.words h1{font-size:60px;line-height:66px}.line h1{font-size:46px;line-height:54px}
.win{width:1120px;border-radius:16px 16px 0 0;overflow:hidden;background:#0f0f0f;box-shadow:0 0 0 1px rgba(255,255,255,.11),0 40px 90px -20px rgba(0,0,0,.75)}
.win img{position:absolute;left:0;top:0;width:1120px}.win .after{clip-path:inset(0 0 0 50%)}.win i{position:absolute;left:50%;top:0;bottom:0;width:2px;background:#fff}
.pill{height:40px;padding:0 18px;border-radius:20px;background:#1c1c1f;box-shadow:0 0 0 1px rgba(255,255,255,.14);font-size:18px;line-height:40px;font-weight:600;letter-spacing:-.01em}.pill.q{color:#a1a1aa}
.pop{border-radius:14px;overflow:hidden;box-shadow:0 0 0 1px rgba(255,255,255,.14),0 30px 70px -10px rgba(0,0,0,.8)}.pop img{display:block;width:100%}`;
const logo = (x, y, h) => `<div class="logo" style="left:${x}px;top:${y}px">${Mark.logoSVG(h, ACCENT_HEX, '#F4F4F5')}</div>`;
const popup = (x, y, w) => `<div class="pop" style="left:${x}px;top:${y}px;width:${w}px"><img src="${pic('popup')}"></div>`;

// The window keeps its real size and runs off the bottom; `w` only moves the left margin.
function shot(s, w) {
  const x = (w - 1120) / 2, mid = x + 560;
  return `${logo(x, 52, 24)}<div class="words" style="left:${x}px;top:92px"><h1>${s.title}</h1><p>${s.line}</p></div>
    <div class="win" style="left:${x}px;top:232px;bottom:0"><img src="${pic(s.page)}">${s.after ? `<img class="after" src="${pic(s.after)}"><i></i>` : ''}</div>
    ${s.after ? `<span class="pill q" style="right:${w - mid + 14}px;bottom:24px">Before</span><span class="pill" style="left:${mid + 14}px;bottom:24px">With BYTE</span>` : ''}
    ${s.popup ? popup(x + 816, 120, 320) : ''}`;
}
const banner = (x, y, pop) => `${logo(x, y, 96)}<div class="line" style="left:${x}px;top:${y + 138}px"><h1>YouTube without the Shorts,<br>and with a mirror.</h1></div>${pop}`;

async function compose(page, html, w, h, file) {
  await page.evaluate(({ html, css, w, h }) => {
    document.head.innerHTML = `<style>${css}</style>`;
    document.body.innerHTML = `<div class="cv" style="width:${w}px;height:${h}px">${html}</div>`;
    return Promise.all([...document.images].map(i => i.decode()));
  }, { html, css: SHOT_CSS, w, h });
  const box = await page.$eval('.cv > .logo svg', e => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; });
  if (box.some(v => !Number.isInteger(v))) throw new Error(`${file}: the logo sits at a fractional position ${box.join(',')}`);
  writeRgb(file, await page.locator('.cv').screenshot(), w, h);
}

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => { if (!/^(file|data|about):/.test(r.url())) errors.push(`network request: ${r.url()}`); });
  try {
    // Small promo tile: tile T1 (always ink).
    await open(page, `${ROUND6}?theme=dark&accent=${ACCENT}`);
    await capture(page, '[data-host="T1-1"]', 440, 280, 'chrome/tile-440x280.png');
    // The rest starts from an empty file:// page, so it may load the pictures beside it.
    await page.goto(pathToFileURL(path.join(OUT, 'captures', 'blank.html')).href);
    for (const [i, s] of SHOTS.entries()) {
      await compose(page, shot(s, 1280), 1280, 800, `chrome/shot-${i + 1}.png`);
      await compose(page, shot(s, 1270), 1270, 760, `producthunt/gallery-${i + 1}-1270x760.png`);
    }
    await compose(page, banner(96, 150, popup(960, 48, 330)), 1400, 560, 'chrome/marquee-1400x560.png');
    // GitHub's picture shows the whole popup, centred.
    await compose(page, banner(80, 190, popup(880, 33, 320)), 1280, 640, 'github/social-preview-1280x640.png');
    // Product Hunt thumbnail: the logo's 24-cell mark at 144px (6px a cell), centred on ink.
    await page.setContent(`<!doctype html><html><body style="margin:0"><div id="ph" style="width:240px;height:240px;background:${INK};display:grid;place-items:center">${Mark.logoMarkSVG(144, ACCENT_HEX)}</div></body></html>`);
    const ph = await page.$('#ph');
    const svgBox = await page.$eval('#ph svg', s => { const r = s.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; });
    if (svgBox.join() !== '48,48,144,144') throw new Error(`thumbnail mark at ${svgBox}, expected 48,48,144,144`);
    writeRgb('producthunt/thumbnail-240x240.png', await ph.screenshot(), 240, 240);
    if (errors.length) throw new Error(`the pages reported:\n${errors.join('\n')}`);
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e.message); process.exit(1); });
