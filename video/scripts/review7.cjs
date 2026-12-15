// Design review round 7: renders the caption-treatment stills and clips from the
// R7 composition, then writes design/reviews/2026-12-08-round-7-film-captions.html
// with them embedded (self-contained).
//
//   node scripts/review7.cjs          render, then write the page
//   node scripts/review7.cjs page     write the page from what out/r7/ has
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const VIDEO = path.join(__dirname, '..');
const REPO = path.join(VIDEO, '..');
const OUT = path.join(VIDEO, 'out', 'r7');
const PAGE = path.join(REPO, 'design', 'reviews', '2026-12-08-round-7-film-captions.html');
const Mark = require(path.join(REPO, 'lib', 'mark.js'));

// Phone: X shows a 16:9 feed video about 390 CSS px wide, so 1080p type shrinks by 390/1920.
const PHONE = 390 / 1920;
const px = n => `${n}px → ${(n * PHONE).toFixed(1)}px`;

// [still id, props, frame]
const STILLS = [
  ['split-stopped', { tr: 'split', shot: 'stopped' }, 45],
  ['split-kept', { tr: 'split', shot: 'kept' }, 45],
  ['split-toggle', { tr: 'split', shot: 'toggle' }, 35],
  ['split-end', { tr: 'split', shot: 'end' }, 45],
  ['cards-card-stopped', { tr: 'cards', shot: 'card-stopped' }, 45],
  ['cards-stopped', { tr: 'cards', shot: 'stopped' }, 45],
  ['cards-card-kept', { tr: 'cards', shot: 'card-kept' }, 45],
  ['cards-kept', { tr: 'cards', shot: 'kept' }, 45],
  ['cards-card-toggle', { tr: 'cards', shot: 'card-toggle' }, 45],
  ['cards-toggle', { tr: 'cards', shot: 'toggle' }, 35],
  ['cards-end', { tr: 'cards', shot: 'end' }, 45],
  ['callouts-stopped', { tr: 'callouts', shot: 'stopped' }, 45],
  ['callouts-kept', { tr: 'callouts', shot: 'kept' }, 45],
  ['callouts-toggle', { tr: 'callouts', shot: 'toggle' }, 35],
  ['callouts-end', { tr: 'callouts', shot: 'end' }, 45],
];
const CLIPS = ['split', 'cards', 'callouts'];

async function render() {
  execFileSync(process.execPath, [path.join(__dirname, 'build-page.cjs')], { cwd: VIDEO, stdio: 'inherit' });
  const { bundle } = require('@remotion/bundler');
  const { renderStill, renderMedia, selectComposition } = require('@remotion/renderer');
  fs.mkdirSync(OUT, { recursive: true });
  const serveUrl = await bundle({ entryPoint: path.join(VIDEO, 'src', 'index.ts') });
  for (const [id, props, frame] of STILLS) {
    const composition = await selectComposition({ serveUrl, id: 'R7', inputProps: props });
    await renderStill({ composition, serveUrl, inputProps: props, frame, output: path.join(OUT, `${id}.jpg`), imageFormat: 'jpeg', jpegQuality: 90 });
    console.log(`still ${id}`);
  }
  for (const tr of CLIPS) {
    const props = { tr, shot: 'toggle', clip: true };
    const composition = await selectComposition({ serveUrl, id: 'R7', inputProps: props });
    await renderMedia({ composition, serveUrl, inputProps: props, codec: 'h264', crf: 26, scale: 0.5, muted: true, pixelFormat: 'yuv420p', colorSpace: 'bt709', outputLocation: path.join(OUT, `clip-${tr}.mp4`) });
    console.log(`clip ${tr}`);
  }
}

// ── What reads at phone size, per still (type sizes at 1080p) ──
const POPUP_ROW = `popup rows (14px at 2x = 28px → ${(28 * PHONE).toFixed(1)}px): no`;
const PAGE_TXT = 'YouTube page text (about 9–20px in the frame): no, only shapes read (the frozen player, the corner player, the shelf)';
const READS = {
  'split-stopped': [`Headline ${px(84)}: yes`, `Sub ${px(36)}: no, a grey smudge`, `Logo 48 → ${(48 * PHONE).toFixed(1)}px: the mark reads, the word barely`, PAGE_TXT],
  'split-kept': [`Headline ${px(84)}: yes`, `Sub ${px(36)}: no`, 'The corner player reads as a shape (about 80px wide)', PAGE_TXT],
  'split-toggle': [`Headline ${px(84)}: yes`, `Sub ${px(36)}: no`, POPUP_ROW, 'The fading shelf reads as a change, just'],
  'split-end': [`Logo 96 → ${(96 * PHONE).toFixed(1)}px: yes, “BYTE” reads`, `Headline ${px(88)}: yes`, `“Free for Chrome and Firefox” ${px(40)}: borderline`],
  'cards-card-stopped': [`Words ${px(168)}: yes, easily`, `Kicker ${px(56)}: yes`],
  'cards-stopped': ['No caption by design', POPUP_ROW, 'The frozen, grey player with its play button reads as a shape'],
  'cards-card-kept': [`Words ${px(168)}: yes, easily`, `Lime kicker ${px(56)}: yes`],
  'cards-kept': ['No caption by design', POPUP_ROW, 'The corner player reads as a shape'],
  'cards-card-toggle': [`Words ${px(168)}: yes, easily`],
  'cards-toggle': ['No caption by design', POPUP_ROW, 'The fading shelf reads as a change'],
  'cards-end': [`Logo 96 → ${(96 * PHONE).toFixed(1)}px: yes`, `Line ${px(120)}: yes`, `“Free for Chrome and Firefox” ${px(44)}: borderline`],
  'callouts-stopped': [`Label words ${px(72)}: yes`, `Feature name (lime) ${px(44)}: borderline`, POPUP_ROW, 'The frozen player is twice the size it is in split, so it reads'],
  'callouts-kept': [`Label words ${px(72)}: yes`, `Feature name ${px(44)}: borderline`, 'The corner player is large (about 100px wide): reads'],
  'callouts-toggle': [`Label words ${px(72)}: yes`, `Feature name ${px(44)}: borderline`, 'Shelf thumbnails are big enough to see them dim'],
  'callouts-end': [`Logo 96: yes`, `Headline ${px(88)}: yes`, `“Free for Chrome and Firefox” ${px(40)}: borderline`, `${POPUP_ROW.replace(': no', '')}: no (the switches read as lime dots)`],
};

const TREATMENTS = [
  { id: 'split', n: '1', name: 'Split', hint: 'a caption column on the left, the product on the right, like the store shots',
    lede: 'Store-shot scale: headline 84px, sub 36px, the logo at 48 in the top-left (logo 1, as decided for the shots). The laptop sits right; for the toggle the popup overlaps its top-right at 2x, as in the store shots.',
    moments: [
      { k: 'a', t: 'Keep playing: without, then with', shots: [['split-stopped', 'Without BYTE: search, and the video stops'], ['split-kept', 'With BYTE: it keeps playing in the corner']] },
      { k: 'b', t: 'A feature toggle: Hide Shorts', shots: [['split-toggle', 'Hide Shorts on, the shelf leaving']], clip: 'split' },
      { k: 'c', t: 'End card', shots: [['split-end', 'Logo, the v2 line, where it runs']] },
    ],
    why: [['Good', 'The words and the product share every frame, so nothing is lost on mute. It matches the store screenshots, so the film and the listing look like one set.'],
      ['Costs', 'The caption column takes a third of the frame, so the page shrinks (laptop at 0.72–0.79). At phone size only the headline reads. For Keep playing the popup can’t join at a readable size without covering the corner player, so it is left out there.']] },
  { id: 'cards', n: '2', name: 'Title cards', hint: 'full-screen type cards between beats; the product shots carry no text',
    lede: 'Ink (#141416), words at 168px, a grey or lime kicker at 56px. Lime is used once in the set: “With BYTE”. Each card would hold about 0.6–0.9s and cut hard to its shot.',
    moments: [
      { k: 'a', t: 'Keep playing: without, then with', shots: [['cards-card-stopped', 'Card'], ['cards-stopped', 'Its shot'], ['cards-card-kept', 'Card'], ['cards-kept', 'Its shot']] },
      { k: 'b', t: 'A feature toggle: Hide Shorts', shots: [['cards-card-toggle', 'Card'], ['cards-toggle', 'Its shot']], clip: 'cards' },
      { k: 'c', t: 'End card', shots: [['cards-end', 'The type end card']] },
    ],
    why: [['Good', 'By far the most legible on a phone: 168px words are 34px there. The product shots stay full size and clean.'],
      ['Costs', 'Each card is time with no product: seven cards at about 0.7s add 5s, which breaks the 18–20s budget. Text and proof never share a frame, so a viewer who scrolls in mid-way sees a page with no explanation.']] },
  { id: 'callouts', n: '3', name: 'Callouts', hint: 'a large label beside the switch being flipped, with a push-in on the page',
    lede: 'The popup at 2x (logo on the 48px grid) beside a pushed-in page. The label sits at the flipped row’s height, just left of the popup: the feature name in lime (44px), then 3–5 words in white (72px).',
    moments: [
      { k: 'a', t: 'Keep playing: without, then with', shots: [['callouts-stopped', 'Keep playing off: the video stopped'], ['callouts-kept', 'Keep playing on: the corner player']] },
      { k: 'b', t: 'A feature toggle: Hide Shorts', shots: [['callouts-toggle', 'Hide Shorts on, the shelf leaving']], clip: 'callouts' },
      { k: 'c', t: 'End card', shots: [['callouts-end', 'Logo and the v2 line, beside the popup with every switch on']] },
    ],
    why: [['Good', 'The text sits where the eye already is: between the switch and what it changed. The push-in makes the page itself bigger, so the effect reads on a phone too. It costs no extra time.'],
      ['Costs', 'Every beat needs its own framing (where the change is on the page, and which row). The label covers a little of the page each time, and the lime name is borderline on a phone.']] },
];

function writePage() {
  const data = {};
  for (const [id] of STILLS) data[id] = 'data:image/jpeg;base64,' + fs.readFileSync(path.join(OUT, `${id}.jpg`)).toString('base64');
  for (const tr of CLIPS) data[`clip-${tr}`] = 'data:video/mp4;base64,' + fs.readFileSync(path.join(OUT, `clip-${tr}.mp4`)).toString('base64');
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const mark24 = Mark.logoMarkSVG(24, '#C6F135');

  const still = (id, cap) => `<figure class="shot">
      <div class="big"><div class="sc1"><img data-src="${id}" alt="${esc(cap)}" width="1920" height="1080"></div></div>
      <figcaption class="gal-cap"><b>${esc(cap)}</b><span>1920 × 1080</span><button type="button" class="one" data-act="one">View at 1:1</button></figcaption>
      <div class="phone"><div class="ph-scr"><img data-src="${id}" alt="" width="390" height="219"></div><p class="ph-l">Phone · 390px wide (an X feed)</p>
        <ul class="reads">${READS[id].map(r => `<li>${esc(r)}</li>`).join('')}</ul></div>
    </figure>`;
  const clip = tr => `<figure class="shot clip">
      <div class="big"><video data-src="clip-${tr}" muted loop playsinline autoplay width="960" height="540"></video></div>
      <figcaption class="gal-cap"><b>Motion</b><span>3s loop, 960 × 540, BYTE’s motion at 1.3x</span></figcaption>
      <div class="phone"><div class="ph-scr"><video data-src="clip-${tr}" muted loop playsinline autoplay width="390" height="219"></video></div><p class="ph-l">Phone · 390px wide</p></div>
    </figure>`;
  const sections = TREATMENTS.map(t => `
  <section class="sec" id="${t.id}" aria-labelledby="${t.id}-h">
    <div class="sec-h"><h2 id="${t.id}-h"><span class="k">${t.n}</span>${esc(t.name)}</h2><span class="vhint">${esc(t.hint)}</span></div>
    <p class="sec-lede">${esc(t.lede)}</p>
    ${t.moments.map(m => `<div class="moment"><h3><span class="vtag">${t.n}${m.k}</span>${esc(m.t)}</h3>
      ${m.shots.map(([id, cap]) => still(id, cap)).join('')}${m.clip ? clip(m.clip) : ''}</div>`).join('')}
    <div class="why">${t.why.map(([h, p]) => `<p><b>${esc(h)}</b>${esc(p)}</p>`).join('')}</div>
  </section>`).join('');
  const strip = (title, ids) => `<div class="strip"><h3>${esc(title)}</h3><div class="strip-row">${ids.map(([id, label]) =>
    `<div class="ph-s"><div class="ph-scr"><img data-src="${id}" alt="" width="390" height="219"></div><p class="ph-l">${esc(label)}</p></div>`).join('')}</div></div>`;

  const html = `<!doctype html>
<html lang="en" data-yt="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>BYTE · Round 7: film captions</title>
<style>
:root { --byte-accent: #C6F135; --ease: cubic-bezier(.2, .8, .2, 1); --tint: 350ms; --snap: 150ms;
  --sys: -apple-system, BlinkMacSystemFont, Inter, "Segoe UI", Roboto, sans-serif; }
:root[data-yt="dark"] { color-scheme: dark; --page: #0b0b0c; --paper: #161618; --ink: #f4f4f5; --ink2: #a1a1aa; --ink3: #71717a; --line: #2a2a2e; --wash: #202024;
  --frame-shadow: 0 0 0 1px #ffffff14, 0 24px 48px -24px #000000cc; }
:root[data-yt="light"] { color-scheme: light; --page: #f4f4f5; --paper: #ffffff; --ink: #18181b; --ink2: #52525b; --ink3: #a1a1aa; --line: #e4e4e7; --wash: #f4f4f5;
  --frame-shadow: 0 0 0 1px #0000001a, 0 24px 48px -28px #00000040; }
* { box-sizing: border-box; }
body { margin: 0; background: var(--page); color: var(--ink); font: 14px/1.55 var(--sys); -webkit-font-smoothing: antialiased;
  transition: background-color var(--tint) var(--ease), color var(--tint) var(--ease); }
button { font: inherit; color: inherit; }
.wrap { max-width: 1480px; margin: 0 auto; padding: 0 24px 96px; }
.switches { position: sticky; top: 0; z-index: 50; display: flex; align-items: center; gap: 20px; flex-wrap: wrap; margin: 0 -24px; padding: 12px 24px;
  background: color-mix(in srgb, var(--page) 86%, transparent); backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px); border-bottom: 1px solid var(--line); }
.brand { display: flex; align-items: center; gap: 10px; font-weight: 600; letter-spacing: -.01em; }
.brand svg { width: 24px; height: 24px; }
.brand span { color: var(--ink2); font-weight: 400; }
.switches .sp { flex: 1; }
.ctl { display: flex; align-items: center; gap: 10px; color: var(--ink2); font-size: 13px; }
.seg { display: inline-flex; padding: 3px; gap: 2px; border-radius: 999px; background: var(--paper); border: 1px solid var(--line); }
.seg button { border: 0; background: none; border-radius: 999px; height: 28px; padding: 0 12px; font-size: 13px; font-weight: 500; color: var(--ink2); cursor: pointer;
  transition: background-color var(--snap) var(--ease), color var(--snap) var(--ease); }
.seg button:hover { color: var(--ink); }
.seg button[aria-checked="true"] { background: var(--ink); color: var(--paper); }
.seg button:focus-visible, .one:focus-visible { outline: 2px solid var(--ink); outline-offset: 2px; }
.jump { display: flex; gap: 4px; flex-wrap: wrap; }
.jump a { text-decoration: none; color: var(--ink2); font-size: 13px; padding: 4px 8px; border-radius: 6px; }
.jump a:hover { color: var(--ink); background: var(--wash); }
.intro { padding: 48px 0 8px; }
.intro h1, .intro > p { max-width: 82ch; }
.eyebrow { font-size: 12px; font-weight: 500; color: var(--ink3); letter-spacing: .02em; margin: 0 0 10px; }
.intro h1 { font-size: 30px; line-height: 36px; letter-spacing: -.022em; font-weight: 650; margin: 0 0 14px; }
.intro > p { margin: 0 0 10px; color: var(--ink2); font-size: 15px; line-height: 1.6; }
.intro strong { color: var(--ink); font-weight: 600; }
.changed { display: flex; flex-wrap: wrap; gap: 8px; margin: 18px 0 0; padding: 0; list-style: none; }
.changed li { font-size: 13px; color: var(--ink2); padding: 5px 11px; border: 1px solid var(--line); border-radius: 999px; background: var(--paper); }
.changed li b { color: var(--ink); font-weight: 600; }
.board { margin: 22px 0 0; padding: 0; list-style: none; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
.board li { border: 1px solid var(--line); border-radius: 12px; background: var(--paper); padding: 10px 14px 12px; font-size: 13px; color: var(--ink2); line-height: 1.45; }
.board b { display: block; color: var(--ink); font-weight: 600; font-size: 13.5px; }
.sec { padding-top: 64px; }
.sec-h { display: flex; align-items: baseline; gap: 16px; flex-wrap: wrap; margin-bottom: 8px; }
.sec-h h2 { font-size: 22px; line-height: 28px; letter-spacing: -.016em; font-weight: 650; margin: 0; }
.sec-h h2 .k { color: var(--ink3); font-weight: 500; margin-right: 8px; }
.vhint { color: var(--ink3); font-size: 13px; }
.sec-lede { margin: 6px 0 20px; color: var(--ink2); max-width: 90ch; }
.moment { margin: 28px 0 0; }
.moment h3 { display: flex; align-items: center; gap: 10px; margin: 0 0 12px; font-size: 16px; font-weight: 600; letter-spacing: -.01em; }
.vtag { display: inline-grid; place-items: center; min-width: 30px; height: 22px; padding: 0 8px; border-radius: 6px; background: var(--ink); color: var(--paper); font-size: 12px; font-weight: 650; }
.shot { display: grid; grid-template-columns: minmax(0, 1fr) 390px; grid-template-areas: "big phone" "cap phone"; gap: 10px 28px; margin: 0 0 28px; align-items: start; }
.shot .big { grid-area: big; min-width: 0; overflow: hidden; border-radius: 8px; box-shadow: var(--frame-shadow); background: #121214; }
.shot .big img, .shot .big video { display: block; width: 100%; height: auto; }
.shot .big.at1 { overflow-x: auto; }
.shot .big.at1 img { width: 1920px; max-width: none; }
.gal-cap { grid-area: cap; display: flex; align-items: baseline; gap: 10px; margin: 0; font-size: 12.5px; color: var(--ink3); }
.gal-cap b { color: var(--ink); font-weight: 600; }
.one { margin-left: auto; border: 1px solid var(--line); background: var(--paper); border-radius: 999px; padding: 2px 10px; font-size: 12px; color: var(--ink2); cursor: pointer; }
.one:hover { color: var(--ink); }
.phone { grid-area: phone; }
.ph-scr { width: 390px; max-width: 100%; border-radius: 10px; overflow: hidden; box-shadow: var(--frame-shadow); background: #121214; line-height: 0; }
.ph-scr img, .ph-scr video { width: 100%; height: auto; display: block; }
.ph-l { margin: 8px 0 0; font-size: 12px; font-weight: 600; color: var(--ink3); }
.reads { margin: 6px 0 0; padding: 0 0 0 16px; color: var(--ink2); font-size: 13px; line-height: 1.5; }
.reads li { margin: 2px 0; }
.why { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 40px; margin-top: 8px; max-width: 1100px; }
.why p { margin: 0; color: var(--ink2); font-size: 14px; line-height: 1.6; }
.why b { color: var(--ink); font-weight: 600; display: block; font-size: 13px; margin-bottom: 2px; }
.strip { margin: 20px 0 0; }
.strip h3 { margin: 0 0 10px; font-size: 14px; font-weight: 600; }
.strip-row { display: flex; gap: 20px; overflow-x: auto; padding: 2px 2px 8px; }
.ph-s { flex: none; width: 390px; }
.cards { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 20px; }
.card { border: 1px solid var(--line); border-radius: 14px; background: var(--paper); padding: 18px 22px 20px; }
.card h3 { margin: 0 0 10px; font-size: 15px; font-weight: 600; }
.card ul { margin: 0; padding: 0 0 0 18px; color: var(--ink2); font-size: 13.5px; line-height: 1.55; }
.card li { margin: 0 0 8px; }
.card b { color: var(--ink); font-weight: 600; }
.answer { display: flex; align-items: center; gap: 10px; margin-top: 24px; padding: 14px 18px; border: 1px solid var(--line); border-radius: 12px; background: var(--paper); color: var(--ink2); }
.answer i { width: 8px; height: 8px; border-radius: 50%; background: var(--byte-accent); flex: none; }
.answer b { color: var(--ink); }
code { font: 12.5px ui-monospace, SFMono-Regular, Menlo, monospace; padding: 1px 5px; border-radius: 4px; background: var(--wash); color: var(--ink); }
@media (max-width: 980px) {
  .shot { grid-template-columns: minmax(0, 1fr); grid-template-areas: "big" "cap" "phone"; }
  .board, .cards, .why { grid-template-columns: minmax(0, 1fr); }
}
@media (prefers-reduced-motion: reduce) { body { transition: none; } }
</style>
</head>
<body>
<div class="wrap">
  <div class="switches" role="group" aria-label="Review switches">
    <div class="brand">${mark24.replace('<svg ', '<svg aria-hidden="true" ')}BYTE <span>design review · round 7</span></div>
    <nav class="jump" aria-label="Sections"><a href="#split">1 · Split</a><a href="#cards">2 · Title cards</a><a href="#callouts">3 · Callouts</a><a href="#phone">At phone size</a><a href="#notes">Notes</a></nav>
    <span class="sp"></span>
    <div class="ctl">Page
      <div class="seg" role="radiogroup" aria-label="Page theme (the film frames are always dark)">
        <button type="button" role="radio" data-act="theme" data-v="light" aria-checked="false">Light</button>
        <button type="button" role="radio" data-act="theme" data-v="dark" aria-checked="true">Dark</button>
      </div>
    </div>
  </div>

  <header class="intro">
    <p class="eyebrow">8 December 2026 · nothing in the extension has changed</p>
    <h1>Round 7: three ways to put words on the launch film</h1>
    <p>Your notes on the first film: the text wasn’t really visible, it should start with everything off and show it all, <strong>Keep playing</strong> deserves the emphasis (YouTube stops your video when you search; BYTE doesn’t), and the end line becomes <strong>“Hide Shorts for YouTube, and much more.”</strong> Before rebuilding the film, this round picks how its words are shown.</p>
    <p>Each treatment is applied to the same three moments of storyboard v2: <strong>(a)</strong> the Keep playing contrast (the stopped video, then the corner player), <strong>(b)</strong> a feature toggle (Hide Shorts), and <strong>(c)</strong> the end card. Every frame is rendered by the film’s own Remotion project at 1920 × 1080, and shown again at <strong>phone size</strong>, 390px wide, which is how X shows a video in the feed. Under each phone copy is what still reads there.</p>
    <ul class="board" aria-label="Storyboard v2">
      <li><b>1 · Watch page</b>A video playing, BYTE’s popup with every switch off.</li>
      <li><b>2 · Keep playing</b>Search: the video stops. Keep playing on, the same search: it plays on in the corner.</li>
      <li><b>3–7 · Features</b>Hide Shorts, Hide promos, videos per row 4 → 6, Channel bar, Hide thumbnails (short).</li>
      <li><b>8 · End card</b>Logo, “Hide Shorts for YouTube, and much more.”, “Free for Chrome and Firefox”.</li>
    </ul>
    <ul class="changed">
      <li>The film frames are always <b>dark YouTube, lime</b>; <b>Page</b> at the top only changes this page</li>
      <li>Logos are <b>logoSVG</b> at <b>48</b> and <b>96</b>; the popup is at exactly <b>2x</b> (its logo at 48)</li>
      <li>Popup copy is BYTE’s own: <b>“Keep playing is on”</b> on a watch page, the rows’ hover captions</li>
      <li>New scenes: a <b>watch page</b>, a <b>search</b>, its <b>results</b>, the <b>stopped</b> player, the <b>corner player</b></li>
    </ul>
  </header>
${sections}

  <section class="sec" id="phone" aria-labelledby="phone-h">
    <div class="sec-h"><h2 id="phone-h"><span class="k">≡</span>At phone size, side by side</h2></div>
    <p class="sec-lede">The same moment from each treatment at 390px, the way a phone shows it in the X feed. For title cards, the card is what a viewer reads; its shot follows it.</p>
    ${strip('(a) With BYTE: it keeps playing', [['split-kept', '1 · Split'], ['cards-card-kept', '2 · Title card'], ['callouts-kept', '3 · Callout']])}
    ${strip('(b) Hide Shorts', [['split-toggle', '1 · Split'], ['cards-card-toggle', '2 · Title card'], ['callouts-toggle', '3 · Callout']])}
    ${strip('(c) End card', [['split-end', '1 · Split'], ['cards-end', '2 · Title card'], ['callouts-end', '3 · Callout']])}
  </section>

  <section class="sec" id="notes" aria-labelledby="notes-h">
    <div class="sec-h"><h2 id="notes-h"><span class="k">N</span>Notes, and how to answer</h2></div>
    <div class="cards">
      <div class="card"><h3>My lean</h3><ul>
        <li><b>3 · Callouts</b> for the feature beats (3–7). The words land where the change happens, the push-in makes the page itself legible on a phone, and it adds no time to a film that has to fit 8 beats into about 20s.</li>
        <li>Borrow <b>two title cards</b> from 2 for the one beat that needs a sentence: “Without BYTE / Search, and it stops.” and “With BYTE / It keeps playing.” That’s the emphasis you asked for, and 2’s type end card is the strongest end card at phone size.</li>
        <li><b>1 · Split</b> matches the store shots, but at phone size only its headline survives and the product gets small.</li>
      </ul></div>
      <div class="card"><h3>Calls I made for this round</h3><ul>
        <li><b>“Without BYTE”</b> is really <b>Keep playing off</b>: BYTE is installed and its popup shows the switch off. The popup there shows the Keep playing row hovered (its real picture and caption); “With BYTE” shows the watch page’s real face, “Keep playing is on”.</li>
        <li><b>The stopped video</b> is shown as the watch page’s player gone grey with its play button, the search typed in. YouTube really just leaves the page; the freeze is a 2–3 frame dramatisation so the stop can be seen.</li>
        <li><b>Split, moment (a)</b> has no popup: at a readable size it would cover the corner player, which is the proof.</li>
        <li><b>The search</b> is “sourdough starter”; results and Shorts are invented titles on the round 5 channels. With Hide Shorts still off, YouTube’s Shorts shelf and Shorts tab show on the results, which matches the popup.</li>
        <li>Motion in the clips is BYTE’s at <b>1.3x</b>, as v2 asks.</li>
      </ul></div>
    </div>
    <div class="cards" style="margin-top:20px">
      <div class="card"><h3>Storyboard v2: what I’d push back on</h3><ul>
        <li><b>“Everything off” isn’t how BYTE arrives.</b> On install, Hide Shorts, Hide promos, Keep playing and Channel bar are already on (only Hide thumbnails is off). A film that switches them on one by one suggests setup work. Either say so once (e.g. a sub line “On from the first click”) or start from the popup’s Pause and unpause.</li>
        <li><b>Videos per row has no “off”.</b> BYTE always sets a count (3 at install). “Off” in the film means 4, YouTube’s usual. And 4 → 6 must be two clicks: a 1.5x jump fades the cards in instead of moving them.</li>
        <li><b>Check Keep playing’s real path before filming it.</b> The repo notes say turning on the mini player makes YouTube go to Home first. If a search from a watch page passes through Home before the results, the film has to show that, or a viewer who tries it will see something else.</li>
        <li><b>Time.</b> Eight beats in 18–20s at 1.3x is tight with no cards; title cards between every beat add about 5s. I’d drop or fold Hide thumbnails (off by default, least on-message), or give promos and videos per row one shared beat.</li>
        <li><b>The popup can’t be open while typing</b> (a click in the page closes it). The film keeps the popup as a floating panel beside the laptop, which is fine as a convention, but for Keep playing it should leave while the search is typed and come back for the switch.</li>
      </ul></div>
      <div class="card"><h3>Mixing</h3><ul>
        <li>Mixes are welcome, e.g. “3 with 2’s cards for Keep playing”, “3 with 1’s end card”, or “2 but only for beats 2 and 8”.</li>
        <li>Whatever you pick, the film is rebuilt in <code>video/</code> from storyboard v2 and rendered by <code>npm run film</code>.</li>
      </ul></div>
    </div>
    <div class="answer"><i></i><span><b>How to answer:</b> tell me <code>1</code>, <code>2</code> or <code>3</code>, mixes allowed, plus any change to storyboard v2.</span></div>
  </section>
</div>

<script>
(() => {
'use strict';
const DATA = ${JSON.stringify(data)};
for (const el of document.querySelectorAll('[data-src]')) el.src = DATA[el.dataset.src];
const root = document.documentElement;
let theme = 'dark';
try { theme = localStorage.getItem('byte-review-theme') || 'dark'; } catch (e) {}
function applyTheme() {
  root.dataset.yt = theme;
  for (const b of document.querySelectorAll('[data-act="theme"]')) b.setAttribute('aria-checked', String(b.dataset.v === theme));
}
applyTheme();
document.addEventListener('click', e => {
  const b = e.target.closest('button[data-act]');
  if (!b) return;
  if (b.dataset.act === 'theme') { theme = b.dataset.v; try { localStorage.setItem('byte-review-theme', theme); } catch (e) {} applyTheme(); }
  if (b.dataset.act === 'one') {
    const big = b.closest('.shot').querySelector('.big');
    const on = big.classList.toggle('at1');
    b.textContent = on ? 'Fit to width' : 'View at 1:1';
  }
});
})();
</script>
</body>
</html>
`;
  fs.writeFileSync(PAGE, html);
  console.log(`${path.relative(REPO, PAGE)}  ${(fs.statSync(PAGE).size / 1024 / 1024).toFixed(2)} MB`);
}

(async () => {
  if (process.argv[2] !== 'page') await render();
  writePage();
})().catch(e => { console.error(e); process.exit(1); });
