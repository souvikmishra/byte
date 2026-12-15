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
  TOOLBAR: { 16: Mark.markSVG(16, ACCENT), 32: Mark.markSVG(32, ACCENT) },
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
  // The toolbar icon as the extension ships it (icons/icon16.png, icon32.png): the mark sampled
  // on 16 cells at 16px and 32 cells at 32px (Mark.markSVG, the generator's markPixels geometry).
  toolbar: TOOLBAR,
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
}
// Storyboard v3: you're halfway through a baking tutorial and search a baking
// question. The tutorial (an invented loaf picture, in the thumbnails' style),
// the results for that search on the page's own channels, and YouTube's mini
// player playing the tutorial.
{
  const vd = v => ({ title: v.title, ch: v.ch.name, photo: v.ch.photo, thumb: v.thumb, dur: v.dur, views: v.views, age: v.age });
  const loaf = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice">'
    + '<defs><linearGradient id="b" x1="0" y1="0" x2="0" y2="1"><stop stop-color="hsl(34,32%,40%)"/><stop offset="1" stop-color="hsl(26,34%,18%)"/></linearGradient>'
    + '<radialGradient id="c" cx=".42" cy=".3" r=".75"><stop stop-color="hsl(36,66%,62%)"/><stop offset="1" stop-color="hsl(22,58%,30%)"/></radialGradient>'
    + '<radialGradient id="l" cx=".4" cy=".22" r=".8"><stop stop-color="#fff" stop-opacity=".22"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>'
    + '<rect width="320" height="180" fill="url(#b)"/><rect y="126" width="320" height="54" fill="hsl(26,36%,22%)"/>'
    + '<ellipse cx="150" cy="140" rx="124" ry="22" fill="hsl(32,44%,46%)"/><ellipse cx="150" cy="132" rx="98" ry="12" fill="#000" opacity=".28"/>'
    + '<path d="M62 130c0-46 40-78 88-78s88 32 88 78z" fill="url(#c)"/>'
    + '<path d="M98 96c26-26 76-30 110-8" stroke="hsl(40,72%,84%)" stroke-width="8" fill="none" stroke-linecap="round"/>'
    + '<path d="M104 104c26-18 64-20 96-6" stroke="hsl(24,52%,24%)" stroke-width="3" fill="none" opacity=".55"/>'
    + [[118, 70], [150, 62], [176, 74], [132, 84], [196, 92], [110, 112], [168, 112]].map(([x, y]) => '<circle cx="' + x + '" cy="' + y + '" r="2.2" fill="#fff" opacity=".55"/>').join('')
    + '<path d="M252 116a30 20 0 0 0 60 0z" fill="hsl(200,8%,80%)"/><ellipse cx="282" cy="116" rx="30" ry="7" fill="hsl(40,30%,94%)"/>'
    + '<rect width="320" height="180" fill="url(#l)"/></svg>';
  const playing = { ch: CH['Juniper Bakes'], title: 'Sourdough 101: your first loaf', dur: '22:47', views: '1.2M', age: '3 weeks ago',
    thumb: "url('data:image/svg+xml;utf8," + encodeURIComponent(loaf) + "') center / cover" };
  const results = [
    ['Second Breakfast', 'Cups to grams: the flour chart on my fridge', 'One cup of all-purpose flour is about 120 g if you spoon and level it. Here is the whole chart, printable.'],
    ['Northbound Kitchen', 'Why bakers weigh flour (a cup is never just a cup)', 'Scoop straight from the bag and the same cup weighs 150 g. Why a scale beats every cup in your drawer.'],
    ['Sundial Science', 'We weighed 50 cups of flour. Here is what we got', 'Fifty cups, five people, one kitchen scale. The spread surprised all of us.'],
  ].map(([n, t, d], i) => ({ ...vd(makeVideo(CH[n], rng(401 + i), () => t)), desc: d }));
  const shorts = ['A cup of flour in grams, fast', 'Spoon and level, or scoop?', 'Is your measuring cup lying?', 'Kitchen scale in 30 seconds', 'Cups vs grams, side by side']
    .map((title, i) => ({ title, views: ['2.3M views', '418K views', '1.1M views', '96K views', '640K views'][i], thumb: thumbCSS(hash(title) ^ 7919) }));
  if (!miniPlayerHTML().includes(PLAYING.thumb)) throw new Error('mini player markup changed');
  const miniPlayer = miniPlayerHTML().split(PLAYING.thumb).join(playing.thumb)
    .replace('<div class="mp-t">' + esc(PLAYING.title), '<div class="mp-t">' + esc(playing.title))
    .replace('<div class="mp-c">' + esc(PLAYING.ch.name), '<div class="mp-c">' + esc(playing.ch.name));
  out.v3 = { playing: vd(playing), upNext: out.r7.upNext, results, shorts, miniPlayer, query: 'how much is a cup of flour in grams' };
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
for (const k of ['mp-t', 'mp-c']) if (!out.v3.miniPlayer.includes(`<div class="${k}">${k === 'mp-t' ? 'Sourdough' : 'Juniper'}`)) throw new Error(`v3 mini player: ${k} not replaced`);
console.log(`page.json: ${out.cards.length} cards · popup "${out.copy.feed.join(' / ')}"`);
