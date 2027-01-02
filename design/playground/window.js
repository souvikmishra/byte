'use strict';
// The playground's browser window. It holds two frames, a made-up YouTube page and BYTE's real
// popup, and stands in for the parts of `chrome` they use, so BYTE's own code runs unchanged.
// Nothing is stored: a reload starts over.
// Address options: ?tour=1 (tour.js), ?theme=light, ?popup=closed, ?start=on (BYTE is on from the start). The embedding
// page can post { byteTheme: 'light' }; it is sent { byteHeight } whenever the window's height
// changes, and { byteReady } once everything in the window has been drawn.
const S = ByteCore.STORAGE;
const el = id => document.getElementById(id);
const opts = new URLSearchParams(location.search);
let theme = opts.get('theme') === 'light' ? 'light' : 'dark';

// BYTE starts paused, and switches itself on once the window is on screen (at the end).
const startOn = opts.get('start') === 'on';
const data = { [S.PAUSED]: !startOn, [S.GRID]: innerWidth < 560 ? 3 : 4 };
const contexts = {}; // 'page' | 'popup' -> its listeners

const event = () => {
  const list = new Set();
  return { addListener: f => list.add(f), removeListener: f => list.delete(f), emit: (...a) => list.forEach(f => f(...a)) };
};
function pick(keys) {
  if (keys == null) return { ...data };
  return Object.fromEntries([].concat(keys).filter(k => k in data).map(k => [k, data[k]]));
}
function write(values) {
  const changes = {};
  for (const [k, v] of Object.entries(values)) {
    if (data[k] === v) continue;
    changes[k] = { oldValue: data[k], newValue: v };
    data[k] = v;
  }
  if (!Object.keys(changes).length) return;
  for (const c of Object.values(contexts)) c.changed.emit(changes, 'local');
  if (S.ACCENT in changes) drawIcon();
}
const later = (value, cb) => { const p = Promise.resolve(value); if (cb) p.then(cb); return p; };
const tab = () => ({ id: 1, windowId: 1, active: true, url: `https://www.youtube.com${el('page').contentWindow.fakeLocation?.pathname || '/'}` });

function connect(info) {
  const a = { name: info.name, onMessage: event(), onDisconnect: event() };
  const b = { name: info.name, onMessage: event(), onDisconnect: event() };
  let open = true;
  for (const [me, other] of [[a, b], [b, a]]) {
    me.postMessage = m => { if (open) later().then(() => other.onMessage.emit(m)); };
    me.disconnect = () => { if (open) { open = false; other.onDisconnect.emit(other); } };
  }
  popupPort = a;
  contexts.page?.connected.emit(b);
  return a;
}
let popupPort = null;

// Told once, when the popup has filled in its numbers, so the embedding page can fade the window in whole.
let told = false;
function ready() {
  if (told) return;
  told = true;
  setTimeout(() => parent.postMessage({ byteReady: true }, '*'), 300);
}

window.bytePlayground = {
  chromeFor(name) {
    const c = contexts[name] = { changed: event(), message: event(), connected: event() };
    return {
      runtime: {
        lastError: undefined,
        getManifest: () => ({ version: VERSION }),
        onMessage: c.message,
        onConnect: c.connected,
        sendMessage(msg, cb) { contexts.popup?.message.emit(msg, { tab: tab() }, () => {}); return later(undefined, cb); },
      },
      storage: {
        local: { get: (keys, cb) => later(pick(keys), cb), set: (values, cb) => later(undefined, () => { write(values); if (cb) cb(); }) },
        onChanged: c.changed,
      },
      tabs: {
        getCurrent: cb => later(undefined, cb),
        query: (q, cb) => later([tab()], cb),
        get: (id, cb) => later(tab(), cb),
        sendMessage(id, msg, cb) { later().then(() => contexts.page?.message.emit(msg, {}, cb || (() => {}))); },
        connect: (id, info) => connect(info),
        onActivated: event(),
      },
    };
  },
  // The page changed: a real popup would be opened again, so this one is re-read.
  navigated() { if (!el('pop').hidden) openPopup(); },
};

function drawIcon() {
  el('byte').innerHTML = ByteMark.logoMarkSVG(24, ByteCore.paletteFor(data[S.ACCENT]).accent);
}
const dress = html => html.replace('__DARK__', theme === 'dark' ? ' dark' : '').replace('__SCHEME__', theme);

function closePopup() {
  popupPort?.disconnect();
  popupPort = null;
  delete contexts.popup;
}
function hidePopup() {
  closePopup();
  el('pop').replaceChildren();
  el('pop').hidden = true;
  label(false);
}
function openPopup() {
  closePopup();
  const old = el('pop').firstChild; // stays up until the new one has loaded
  const f = document.createElement('iframe');
  f.title = 'BYTE popup';
  if (old) f.className = 'next';
  f.onload = () => {
    const body = f.contentDocument.body;
    const fit = () => { const h = Math.ceil(body.getBoundingClientRect().height); if (h) f.style.height = `${h}px`; };
    new f.contentWindow.ResizeObserver(fit).observe(body);
    fit();
    setTimeout(() => {
      if (f !== el('pop').lastElementChild) return; // a newer one is loading
      f.className = '';
      while (f.previousSibling) f.previousSibling.remove();
      ready();
    }, 60);
  };
  f.srcdoc = dress(FRAMES.popup);
  el('pop').append(f);
  el('pop').hidden = false;
  label(true);
}
function label(open) {
  el('byte').setAttribute('aria-expanded', open);
  el('byte').setAttribute('aria-label', open ? 'Close BYTE' : 'Open BYTE');
  layout();
}
el('byte').onclick = () => { (el('pop').hidden ? openPopup : hidePopup)(); };

// The page is laid out as on a laptop and scaled to fit the window.
function layout() {
  if (TOUR) return tour.size();
  const w = el('view').clientWidth, tall = el('win').clientWidth < 560;
  el('win').classList.toggle('tall', tall);
  const h = el('view').clientHeight, k = Math.min(1, w / (tall ? 640 : w < 800 ? 940 : 1160));
  Object.assign(el('page').style, { width: `${w / k}px`, height: `${h / k}px`, transform: `scale(${k})` });
  // The mini player stays clear of the open popup.
  el('page').contentDocument?.documentElement?.style.setProperty('--popup', !tall && !el('pop').hidden ? `${332 / k}px` : '0px');
}
__TOUR__

new ResizeObserver(layout).observe(el('view'));
new ResizeObserver(() => parent.postMessage({ byteHeight: Math.ceil(el('win').getBoundingClientRect().height) }, '*')).observe(el('win'));

function setTheme(t) {
  theme = t === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = theme;
  el('page').contentDocument?.documentElement?.toggleAttribute('dark', theme === 'dark');
  for (const f of el('pop').children) if (f.contentDocument?.documentElement) f.contentDocument.documentElement.dataset.site = theme;
}
addEventListener('message', e => { if (e.source === parent && e.data && e.data.byteTheme) setTheme(e.data.byteTheme); });

// Plain YouTube first, then BYTE comes on with its own animation.
if (!startOn) new IntersectionObserver((entries, io) => {
  if (!entries.some(e => e.isIntersecting)) return;
  io.disconnect();
  setTimeout(() => write({ [S.PAUSED]: false }), 1400);
}, { threshold: 0.4 }).observe(el('view'));

setTheme(theme);
drawIcon();
label(false);
// The popup connects to the page as it opens, so the page comes first.
el('page').onload = () => { if (el('page').contentWindow.fakeLocation && opts.get('popup') !== 'closed' && !TOUR) openPopup(); else ready(); layout(); if (TOUR) tour.show(-1); };
el('page').srcdoc = dress(FRAMES.page);
layout();
