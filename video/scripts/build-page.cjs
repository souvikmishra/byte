// Builds the film's YouTube copy and BYTE popup markup from the approved
// round-5 store-images review page, running that page's own generator
// functions and CSS unchanged, plus the logo from lib/mark.js.
// Output: src/gen/page.json (git-ignored; `npm run studio` and `npm run render` run this first).
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const REPO = path.join(__dirname, '..', '..');
const Mark = require(path.join(REPO, 'lib', 'mark.js'));
const REVIEW = path.join(REPO, 'design', 'reviews', '2026-12-08-round-5-store-images.html');
const OUT = path.join(__dirname, '..', 'src', 'gen', 'page.json');

const ACCENT = '#C6F135', WORD = '#F4F4F5';
const html = fs.readFileSync(REVIEW, 'utf8');
const css = html.slice(html.indexOf('<style>') + 7, html.indexOf('</style>'));
const start = html.indexOf('const PALETTES'), end = html.indexOf('// ── The five shots');
if (start < 0 || end < 0) throw new Error('round-5 review page changed: generator markers not found');
// The page draws the logo through <use href="#logo">/#mark24 symbols made by lib/mark.js;
// here the same lib/mark.js output is inlined.
const js = html.slice(start, end)
  .replace(/const markSVG = [^\n]*\n/, 'const markSVG = () => MARK24;\n')
  .replace(/const logoHTML = [^\n]*\n/, 'const logoHTML = h => LOGO(h);\n');

const ctx = {
  MARK24: Mark.logoMarkSVG(24, ACCENT).replace('<svg ', '<svg class="m24" '),
  LOGO: h => Mark.logoSVG(h, ACCENT, WORD).replace('<svg ', '<svg class="logo" '),
  out: null,
};
vm.createContext(ctx);
vm.runInContext(js + `
const F = FEEDS.loop;
// Same 48 videos; two swapped so the first row shows a channel twice.
const videos = F.videos.slice();
[videos[2], videos[6]] = [videos[6], videos[2]];
const bar = barHTML(F, true);
const cut = bar.indexOf('<div class="bb-panel-in">');
out = {
  mast: mastHTML(),
  icons: { lock: icon('lock', ''), home: icon('home'), short: icon('short'), subs: icon('subs'), you: icon('you') },
  chips: '<div class="yt-chips">' + CHIPS.map((c, i) => '<span class="chip' + (i ? '' : ' on') + '">' + c + '</span>').join('') + '</div>',
  barRow: bar.slice(bar.indexOf('<div class="bb-row">'), cut),
  barPanel: bar.slice(cut, bar.length - '</div>'.length),
  shelf: '<div class="sh-h">Shorts</div><div class="sh-row">' + [0, 1, 2, 3, 5, 6].map(i => SHORTS[i]).map(v =>
    '<div class="sc"><span class="sc-thumb" style="background:' + v.thumb + '"></span><div class="sc-t">' + esc(v.title) + '</div><div class="sc-v">' + v.views + '</div></div>').join('') + '</div>',
  cards: videos.slice(0, 36).map(cardHTML),
  channels: videos.slice(0, 36).map(v => v.ch.name),
  // The mini player plays a video from this feed: the card with the review page's
  // PLAYING title, so its channel and picture match that card.
  miniPlayer: (() => {
    const v = videos.slice(0, 36).find(x => x.title === PLAYING.title);
    if (!v) throw new Error('mini player video is not in the feed');
    return miniPlayerHTML().split(PLAYING.thumb).join(v.thumb).replace('<div class="mp-c">' + esc(PLAYING.ch.name), '<div class="mp-c">' + esc(v.ch.name));
  })(),
  popup: {
    idle: popupHTML({ feed: 'loop', per: 4 }),
    shorts: popupHTML({ feed: 'loop', per: 4, hover: 'shorts' }),
    grid4: popupHTML({ feed: 'loop', per: 4, hover: 'grid' }),
    grid5: popupHTML({ feed: 'loop', per: 5, hover: 'grid' }),
    grid6: popupHTML({ feed: 'loop', per: 6, hover: 'grid' }),
    promos: popupHTML({ feed: 'loop', per: 6, hover: 'promos' }),
    thumbs: popupHTML({ feed: 'loop', per: 6, hover: 'thumbs' }),
    channelBar: popupHTML({ feed: 'loop', per: 6, hover: 'channelBar' }),
    miniplayer: popupHTML({ feed: 'loop', per: 6, hover: 'miniplayer' }),
  },
  copy: { feed: feedCopy(F.stat), stat: F.stat },
  mark24: MARK24,
};
// Round 7 (storyboard v2): a watch page, a search and its results. The playing
// video is the feed's own card (as the film's mini player); the results are
// invented titles from the page's own channels and thumbnail maker.
{
  const vd = v => ({ title: v.title, ch: v.ch.name, photo: v.ch.photo, thumb: v.thumb, dur: v.dur, views: v.views, age: v.age });
  const playing = videos.slice(0, 36).find(x => x.title === PLAYING.title);
  const results = [
    ['Juniper Bakes', 'Sourdough starter from scratch, day by day'],
    ['Second Breakfast', 'Why my starter smelled like nail polish (and the fix)'],
    ['Northbound Kitchen', 'A week of sourdough: what actually matters'],
    ['Copper & Clay', 'Feeding a starter on a schedule that fits work'],
  ].map(([n, t], i) => vd(makeVideo(CH[n], rng(301 + i), () => t)));
  const shorts = ['Sourdough scoring in 30 seconds', 'Is my starter ready? The float test', 'Starter jar, day 7', 'One fold, three loaves', 'Rye or white for a starter?']
    .map((title, i) => ({ title, views: ['5.1M views', '742K views', '1.3M views', '208K views', '96K views'][i], thumb: (SHORTS.find(s => s.title === title) || { thumb: thumbCSS(hash(title) ^ 7919) }).thumb }));
  // Keep playing's hover picture: the page's wireframe plus the popup's corner player (popup/wireframe.js).
  const mini = popupHTML({ feed: 'loop', per: 4, hover: 'miniplayer' }).replace('<div class="wf"', '<div class="wf has-mp"');
  out.r7 = {
    playing: vd(playing),
    upNext: videos.slice(14, 30).filter(v => v !== playing).slice(0, 7).map(vd),
    results, shorts,
    popup: { idle: popupHTML({ feed: 'loop', per: 4 }), shorts: popupHTML({ feed: 'loop', per: 4, hover: 'shorts' }), miniplayer: mini },
    compare: PP_ICONS.compare,
    allOn: popupHTML({ feed: 'loop', per: 6 }),
  };
}`, ctx);

const out = ctx.out;
out.css = css;
// Hide thumbnails: BYTE hides the thumbnail and appends the video's length to
// the last metadata row (content.js injectDurations), in the copy's own separator.
out.cardsNoThumb = out.cards.map(h => {
  const dur = (h.match(/<span class="vc-dur">([^<]+)<\/span>/) || [])[1];
  const i = h.lastIndexOf('</div></div></div></div>');
  if (!dur || i < 0) throw new Error('card markup changed: no duration or metadata row');
  return h.slice(0, i) + ' · ' + dur + h.slice(i);
});
// The popup's real hover picture (popup/wireframe.js builds it, popup.css styles it): its CSS,
// renamed .wf → .rwf so the round 5 page's simplified .wf rules don't touch it. Dark theme values.
{
  const pc = fs.readFileSync(path.join(REPO, 'popup', 'popup.css'), 'utf8');
  const a = pc.indexOf('/* ── Wireframe'), b = pc.indexOf('/* ── Setting rows');
  if (a < 0 || b < 0) throw new Error('popup.css: wireframe section markers not found');
  out.wireframeCSS = `.rwf { --b1: #2a2a2e; --b2: #34343a; --b3: #44444c; --ink: #f4f4f5; --accent: ${ACCENT}; --ease: cubic-bezier(.2, .8, .2, 1); }\n`
    + pc.slice(a, b).replace(/\.wf\b/g, '.rwf').replace(/\.wf-/g, '.rwf-');
}
// The popup's play icon (shown on the pause button while BYTE is paused), from popup/popup.html.
{
  const ph = fs.readFileSync(path.join(REPO, 'popup', 'popup.html'), 'utf8');
  const m = ph.match(/<svg class="icon icon-play"[\s\S]*?<\/svg>/);
  if (!m) throw new Error('popup.html: icon-play not found');
  out.playIcon = m[0].replace('class="icon icon-play"', 'class="pp-ico"');
}
out.logo = {};
for (const h of [48, 72, 96]) out.logo[h] = Mark.logoSVG(h, ACCENT, WORD);
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(out));
console.log(`page.json: ${out.cards.length} cards · popup "${out.copy.feed.join(' / ')}"`);
