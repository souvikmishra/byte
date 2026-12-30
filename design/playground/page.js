'use strict';
// A made-up YouTube: just enough of its elements, links and page changes for BYTE's real
// content.js to work on. content.js gets `fakeLocation`, because this page's own address isn't "/".
var fakeLocation = {
  origin: 'https://www.youtube.com',
  pathname: '/',
  search: '',
  get href() { return this.origin + this.pathname + this.search; },
  set href(url) { const u = new URL(url, this.origin); go(u.pathname + u.search); },
};
const $ = s => document.querySelector(s);
const app = $('ytd-app'), pages = $('#page-manager'), mini = $('ytd-miniplayer');
const esc = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const handle = name => '/@' + name.toLowerCase().replace(/[^a-z0-9]/g, '');
const byId = new Map();

function card(v, i, feed) {
  const id = feed + i, m = ByteCore.monogram(v.ch.name), ch = handle(v.ch.name);
  byId.set(id, v);
  return `<ytd-rich-item-renderer><a class="ytLockupViewModelContentImage th" href="/watch?v=${id}" tabindex="-1" aria-hidden="true" style="background:${esc(v.thumb)}"><span class="ytBadgeShapeText">${v.dur}</span></a>`
    + `<div class="meta"><span class="av" style="--h:${m.hue * 30}" aria-hidden="true">${esc(m.letters)}</span><div class="tx"><a class="ti" href="/watch?v=${id}">${esc(v.title)}</a>`
    + `<div class="ytContentMetadataViewModelMetadataRow"><a href="${ch}">${esc(v.ch.name)}</a></div>`
    + `<div class="ytContentMetadataViewModelMetadataRow"><span class="ytContentMetadataViewModelMetadataText">${v.views} views • ${v.age}</span></div></div></div></ytd-rich-item-renderer>`;
}
const PROMO = `<ytd-rich-section-renderer><ytd-brand-video-shelf-renderer><div class="promo"><span><b>Watch without ads</b>Try a month of membership for free</span><i>Try it free</i></div></ytd-brand-video-shelf-renderer></ytd-rich-section-renderer>`;
const SHELF = `<ytd-rich-section-renderer><ytd-rich-shelf-renderer is-shorts><p class="sh">Shorts</p><div class="srow">${SHORTS.slice(0, 5).map((s, i) =>
  `<ytm-shorts-lockup-view-model><a href="/shorts/s${i}"><span class="st" style="background:${esc(s.thumb)}"></span><span class="ti">${esc(s.title)}</span></a><div class="ytContentMetadataViewModelMetadataRow">${s.views}</div></ytm-shorts-lockup-view-model>`).join('')}</div></ytd-rich-shelf-renderer></ytd-rich-section-renderer>`;
function grid(subtype, feed, head) {
  const cards = FEEDS[feed].videos.map((v, i) => card(v, i, feed));
  return `<ytd-browse page-subtype="${subtype}" hidden><ytd-rich-grid-renderer><div id="contents">${head}${cards.slice(0, 3).join('')}${SHELF}${cards.slice(3).join('')}</div></ytd-rich-grid-renderer></ytd-browse>`;
}
pages.innerHTML = grid('home', 'loop', PROMO) + grid('subscriptions', 'varied', '') + '<ytd-watch-flexy hidden></ytd-watch-flexy>'
  + '<ytd-browse page-subtype="channels" hidden><h1 class="ch"></h1><ytd-rich-grid-renderer><div id="contents"></div></ytd-rich-grid-renderer></ytd-browse>';

// A channel's page: its name and the videos it has in either feed, each once.
const CHANNEL = 'ytd-browse[page-subtype=channels]';
function channelCards(path) {
  const seen = new Map();
  for (const feed in FEEDS) FEEDS[feed].videos.forEach((v, i) => {
    if (handle(v.ch.name) === path && !seen.has(v.title)) seen.set(v.title, { name: v.ch.name, html: card(v, i, feed) });
  });
  return [...seen.values()];
}

const TABS = [['Home', '/', '<path d="M4 10.5 12 4l8 6.5V20h-5.5v-6h-5v6H4z"/>'],
  ['Shorts', '/shorts/', '<rect x="7" y="3" width="10" height="18" rx="2.5"/><path d="M10 18h4"/>'],
  ['Subscriptions', '/feed/subscriptions', '<rect x="3" y="8" width="18" height="13" rx="2.5"/><path d="M6 5h12M8.5 2h7"/>']];
$('#guide').innerHTML = TABS.map(([n, href, d]) => `<ytd-mini-guide-entry-renderer><a href="${href}" title="${n}"><svg class="i" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>${n}</a></ytd-mini-guide-entry-renderer>`).join('');

const PAGES = { '/': 'ytd-browse[page-subtype=home]', '/feed/subscriptions': 'ytd-browse[page-subtype=subscriptions]', '/watch': 'ytd-watch-flexy' };
let playing = null; // the video on the watch page or in the mini player
const player = v => `<div id="movie_player" class="html5-video-player"><div class="pic" style="background:${esc(v.thumb)}"></div><div class="pr"><i></i></div></div>`;

function closeMini() {
  app.removeAttribute('miniplayer-is-active');
  mini.hidden = true;
  mini.replaceChildren();
}
// YouTube's order: navigate-start with the old page still up, then the new page, then finish.
function go(url) {
  const u = new URL(url, fakeLocation.origin);
  const cards = u.pathname.startsWith('/@') ? channelCards(u.pathname) : [];
  const sel = cards.length ? CHANNEL : PAGES[u.pathname];
  if (!sel || u.pathname + u.search === fakeLocation.pathname + fakeLocation.search) return;
  const v = u.pathname === '/watch' ? byId.get(u.searchParams.get('v')) : null;
  if (u.pathname === '/watch' && !v) return;
  fakeLocation.pathname = u.pathname;
  fakeLocation.search = u.search;
  document.dispatchEvent(new CustomEvent('yt-navigate-start'));
  const watch = $('ytd-watch-flexy');
  if (v) {
    playing = v;
    closeMini();
    watch.innerHTML = `${player(v)}<h1 id="watch-title">${esc(v.title)}</h1><div class="ytContentMetadataViewModelMetadataRow">${esc(v.ch.name)}</div><p class="hint">Now press Home on the left.</p>`;
  } else watch.replaceChildren(); // the video stops, unless it is in the mini player
  if (cards.length) {
    $(`${CHANNEL} .ch`).textContent = cards[0].name;
    $(`${CHANNEL} #contents`).innerHTML = cards.map(c => c.html).join('');
    // As on YouTube, the videos here don't repeat the channel, so BYTE shows no channel bar.
    for (const n of document.querySelectorAll(`${CHANNEL} .av, ${CHANNEL} .ytContentMetadataViewModelMetadataRow:has(a)`)) n.remove();
  }
  for (const p of pages.children) p.hidden = !p.matches(sel);
  for (const a of document.querySelectorAll('#guide a')) a.toggleAttribute('aria-current', a.getAttribute('href') === u.pathname);
  scrollTo(0, 0);
  document.dispatchEvent(new CustomEvent('yt-navigate-finish'));
  parent.bytePlayground.navigated();
}
// YouTube's "i" shortcut, which content.js presses: the video moves to the corner and Home opens.
document.addEventListener('keydown', e => {
  if (e.key !== 'i' || fakeLocation.pathname !== '/watch' || !playing) return;
  mini.innerHTML = `${player(playing)}<div class="mi"><span>${esc(playing.title)}</span><button aria-label="Close the mini player"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>`;
  mini.querySelector('button').onclick = closeMini;
  mini.hidden = false;
  app.setAttribute('miniplayer-is-active', '');
  go('/');
});
document.addEventListener('click', e => {
  const a = e.target.closest('a[href]');
  if (!a) return;
  e.preventDefault();
  go(a.getAttribute('href'));
});
$(PAGES['/']).hidden = false;
$('#guide a').setAttribute('aria-current', '');
