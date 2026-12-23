'use strict';

// dev/dev-core.js: dev mode's pure logic, on small fake elements.
const test = require('node:test');
const assert = require('node:assert/strict');
const Dev = require('../../dev/dev-core.js');
const Mark = require('../../lib/mark.js');
const Core = require('../../lib/core.js');

// Just enough DOM for dev-core: el('tag', { attr }, ...children or text).
function el(tag, attrs = {}, ...kids) {
  const n = { nodeType: 1, tagName: tag.toUpperCase(), id: attrs.id || '', parentElement: null,
    attributes: Object.entries(attrs).map(([name, value]) => ({ name, value: String(value) })),
    hasAttribute: a => a in attrs, getAttribute: a => (a in attrs ? String(attrs[a]) : null) };
  n.childNodes = kids.map(k => (typeof k === 'string' ? { nodeType: 3, textContent: k } : k));
  n.children = n.childNodes.filter(c => c.nodeType === 1);
  n.children.forEach(c => { c.parentElement = n; });
  Object.defineProperty(n, 'textContent', { get: () => n.childNodes.map(c => c.textContent).join('') });
  const all = x => x.children.flatMap(c => [c, ...all(c)]);
  n.querySelectorAll = list => all(n).filter(c => list.split(',').map(s => s.trim()).some(s =>
    s.startsWith('#') ? c.id === s.slice(1) : s === 'a[href]' ? c.tagName === 'A' && c.hasAttribute('href') : c.tagName === s.toUpperCase()));
  n.all = tag2 => all(n).filter(c => c.tagName === tag2.toUpperCase());
  return n;
}
const card = (id, title) => el('ytd-rich-item-renderer', {}, el('div', { id: 'content' }, el('yt-lockup-view-model', {},
  el('a', { href: `/watch?v=${id}` }, el('yt-thumbnail-view-model', {}, el('img', { src: 'https://i.ytimg.com/x.jpg' }))),
  el('yt-lockup-metadata-view-model', {}, el('h3', {}, el('a', { href: `/watch?v=${id}&t=1` }, title))))));
const shelf = (title, attrs, ...cards) => el('ytd-rich-section-renderer', {}, el('div', { id: 'content' },
  el('ytd-rich-shelf-renderer', attrs, el('h2', {}, el('span', { id: 'title' }, title)), ...cards)));
function home() {
  const news = shelf('Breaking news', {}, card('news0000001', 'Storm moves east'), card('news0000002', 'Summit runs late'));
  const shorts = shelf('Shorts', { 'is-shorts': '' });
  const banner = el('ytd-rich-section-renderer', {}, el('ytd-statement-banner-renderer', {}, el('h2', {}, 'YouTube Premium')));
  const cards = [card('vid00000001', 'City buses'), card('vid00000002', 'Bread "at" home')];
  const guide = el('ytd-guide-renderer', {}, el('ytd-guide-entry-renderer', {}, el('a', { href: '/feed/history' }, 'History')), el('ytd-guide-entry-renderer', {}, el('a', { href: '/feed/you' }, 'You')));
  const root = el('ytd-app', {}, guide, el('ytd-browse', { 'page-subtype': 'home' }, el('ytd-rich-grid-renderer', {}, el('div', { id: 'contents' }, ...cards, news, shorts, banner))));
  return { root, news, shorts, banner, cards, guide, peers: t => root.all(t) };
}
const pick = (over = {}) => ({ id: 'p1', selector: 'ytd-rich-item-renderer', kind: 'Video card', title: 'City buses', key: { type: 'video', value: 'vid00000001' },
  scope: 'all', count: 15, ship: 'ask', newName: '', note: '', path: '/', html: '<x></x>', snap: { w: 1, h: 1, thumbs: [], sub: '' }, ...over });

test('names: wrappers are named after what they hold, with their own title', () => {
  const h = home();
  assert.equal(Dev.labelFor(h.cards[0]), 'Video card · City buses');
  assert.equal(Dev.labelFor(h.news), 'Shelf · Breaking news');
  assert.equal(Dev.labelFor(h.banner), 'Banner');
  assert.equal(Dev.labelFor(h.guide.children[0]), 'Sidebar link · History');
  assert.equal(Dev.labelFor(h.root.all('ytd-rich-grid-renderer')[0]), 'Video grid');
});

test('keys: a part that repeats from card to card belongs to its own card', () => {
  const more = () => el('yt-icon-button', { 'aria-label': 'More actions' });
  const make = (id, b) => { const c = card(id, 'City buses'); c.children[0].children.push(b); b.parentElement = c.children[0]; const q = c.querySelectorAll; c.querySelectorAll = q; return c; };
  const a = more(); make('vid00000001', a);
  const key = Dev.keyOf(a);
  assert.deepEqual(key, { type: 'label', value: 'More actions', owner: { tag: 'ytd-rich-item-renderer', video: 'vid00000001' } });
  const p = pick({ selector: 'yt-icon-button', key, scope: 'one' });
  assert.equal(Dev.pickSelector(p), 'yt-icon-button:is(ytd-rich-item-renderer:has(a[href*="vid00000001"]) *)[aria-label="More actions"]');
  assert.equal(Dev.pickSelector({ ...p, scope: 'all' }), 'yt-icon-button');
  assert.deepEqual(Dev.readPicks(JSON.stringify({ home: [p] })).home[0].key, key, 'survives a reload');
  const plain = el('yt-icon-button'); make('vid00000002', plain);
  assert.equal(Dev.keyOf(plain).type, 'part');
});

test('keys: a picture inside a channel link belongs to its card', () => {
  const c = card('vid00000001', 'City buses');
  const face = el('yt-avatar-shape'), link = el('a', { href: '/@ch' }, face);
  c.children[0].children.push(link); link.parentElement = c.children[0];
  assert.deepEqual(Dev.keyOf(face).owner, { tag: 'ytd-rich-item-renderer', video: 'vid00000001' });
  assert.equal(Dev.keyOf(c.all('yt-thumbnail-view-model')[0]).type, 'inlink', 'a video link still wins');
});

test('names: an unknown element reads as words, never as a tag', () => {
  for (const [tag, words] of [['yt-lockup-metadata-view-model', 'Lockup metadata'], ['ytd-some-new-renderer', 'Some new'], ['tp-yt-paper-item', 'Paper item']]) {
    assert.equal(Dev.kindOf(el(tag)), words);
  }
});

test('picking: starts at the innermost named thing; a card is picked whole, never a hole left behind', () => {
  const h = home(), title = h.cards[0].all('h3')[0], img = h.cards[0].all('img')[0];
  const chain = Dev.pickChain(title);
  assert.deepEqual(chain.map(n => n.tagName.toLowerCase()), ['yt-lockup-metadata-view-model', 'ytd-rich-item-renderer', 'ytd-rich-grid-renderer']);
  assert.equal(chain[Dev.baseIndex(chain)], h.cards[0]);
  const fromImg = Dev.pickChain(img);
  assert.equal(Dev.kindOf(fromImg[Dev.baseIndex(fromImg)]), 'Thumbnail');
  // Never the page itself.
  assert.ok(!Dev.pickChain(h.root.all('ytd-browse')[0]).length);
});

test('selectors for all: this kind of thing, told apart from other kinds', () => {
  const h = home();
  assert.equal(Dev.selectorFor(h.cards[0], h.peers), 'ytd-rich-item-renderer');
  assert.equal(Dev.selectorFor(h.news, h.peers), 'ytd-rich-section-renderer:has(ytd-rich-shelf-renderer:not([is-shorts]))');
  assert.equal(Dev.selectorFor(h.shorts, h.peers), 'ytd-rich-section-renderer:has(ytd-rich-shelf-renderer[is-shorts])');
  assert.equal(Dev.selectorFor(h.banner, h.peers), 'ytd-rich-section-renderer:has(ytd-statement-banner-renderer)');
  // A generic part only counts inside the same named thing, not page-wide.
  const top = el('ytd-masthead', {}, el('div', {}, el('ytd-button-renderer', {}, 'Create')));
  assert.equal(Dev.selectorFor(top.all('ytd-button-renderer')[0], t => top.all(t)), 'ytd-masthead ytd-button-renderer');
});

test('selectors for one: by content, never by position', () => {
  const h = home();
  const one = (e, over) => Dev.pickSelector(pick({ id: 'p9', selector: Dev.selectorFor(e, h.peers), key: Dev.keyOf(e), scope: 'one', ...over }));
  assert.equal(one(h.cards[1]), 'ytd-rich-item-renderer:has(a[href*="vid00000002"])');
  assert.equal(one(h.cards[0].all('yt-thumbnail-view-model')[0]), 'a[href*="vid00000001"] yt-thumbnail-view-model');
  assert.equal(one(h.guide.children[0]), 'ytd-guide-entry-renderer:has(a[href="/feed/history"])');
  assert.equal(one(h.news), 'ytd-rich-section-renderer:has(ytd-rich-shelf-renderer:not([is-shorts]))[data-byte-dev="p9"]');
  assert.deepEqual(Dev.keyOf(h.news), { type: 'title', value: 'Breaking news' });
  assert.equal(Dev.keyOf(el('yt-icon-button')), null, 'nothing tells it apart');
  assert.doesNotMatch(one(h.cards[1]), /nth|eq/);
  // Page text can't break out of the selector.
  assert.equal(one(el('yt-icon-button', { 'aria-label': 'a"] , *{}\\' }), {}), 'yt-icon-button[aria-label="a\\"] , *{}\\\\"]');
});

test('hiding: one rule per pick; a shown pick wins over another that covers it', () => {
  const a = pick(), b = pick({ id: 'p2', scope: 'one' });
  assert.equal(Dev.hideCSS([a]), 'ytd-rich-item-renderer { display: none !important; }');
  const css = Dev.hideCSS([a, b], new Set(['p2'])).split('\n');
  assert.equal(css[0], 'ytd-rich-item-renderer:not(ytd-rich-item-renderer:has(a[href*="vid00000001"])):not([data-byte-dev-open]) { display: none !important; }');
  assert.match(css[1], /outline: 2px dashed #C6F135/);
  assert.equal(Dev.hideCSS([]), '');
});

test('trimmed HTML: small, well-formed, no icons, styles or YouTube scope classes', () => {
  const big = shelf('Lots', {}, ...Array.from({ length: 60 }, (_, i) => card('vid0000' + String(i).padStart(4, '0'), 'A long title '.repeat(20) + i)));
  const html = Dev.trimHTML(big);
  assert.ok(html.length <= Dev.HTML_MAX, String(html.length));
  assert.ok(html.length > 500, 'still says something');
  assert.match(html, /<!-- \d+ more -->/);
  const stack = [];
  for (const m of html.matchAll(/<(\/?)([a-z][\w-]*)[^>]*>/g)) {
    if (m[2] === 'img') continue;
    if (m[1]) assert.equal(stack.pop(), m[2]); else stack.push(m[2]);
  }
  assert.deepEqual(stack, []);
  const one = Dev.trimHTML(el('ytd-x', { class: 'style-scope ytd-x real', style: 'color:red', 'data-byte-dev': 'p1' }, el('svg', {}, el('path', { d: 'M0 0' })), 'a < b ``` c'));
  assert.equal(one, '<ytd-x class="real">\n  <!-- icon -->\n  a &lt; b `` c\n</ytd-x>');
});

test('the list: names in words, no selector text anywhere', () => {
  assert.deepEqual(Dev.rowName(pick()), { name: 'Video cards', kind: 'all 15' });
  assert.deepEqual(Dev.rowName(pick({ scope: 'one' })), { name: 'City buses', kind: 'Video card, this one' });
  assert.deepEqual(Dev.rowName(pick({ kind: 'Shelf', title: 'Breaking news', count: 1 })), { name: 'Breaking news', kind: 'Shelf' });
  assert.equal(Dev.rowName(pick({ kind: 'Shelf', count: 4 })).name, 'Shelves');
  assert.equal(Dev.rowName(pick({ kind: 'Chip', title: '', count: 1 })).name, 'Chip');
  const h = home();
  for (const e of [h.root, ...h.root.querySelectorAll('ytd-rich-item-renderer, ytd-rich-section-renderer, yt-lockup-metadata-view-model, ytd-rich-grid-renderer, ytd-guide-renderer')]) {
    assert.doesNotMatch(Dev.labelFor(e), /ytd?-|renderer|view-model|:has|\[/);
  }
});

test('the prompt: every page’s picks, with selector, count, note, HTML and how to ship', () => {
  const store = { home: [pick({ note: 'gone for good' }), pick({ id: 'p2', scope: 'one', ship: 'promos' })], watch: [pick({ id: 'p3', kind: 'Merch shelf', title: '', count: 1, path: '/watch', ship: 'new', newName: 'Hide merch' })] };
  const text = Dev.buildPrompt(store);
  for (const part of ['these 3 elements', '## 1. Video card · City buses', '**Page:** Home (`/`)', '`ytd-rich-item-renderer`', '15 elements on the page', '**My note:** gone for good', '**Ask me first:**',
    'ytd-rich-item-renderer:has(a[href*="vid00000001"])', 'only this one gone; 15 of its kind', '`byte_hide_promos`', '**Page:** Watch (`/watch`)', '**Hide merch**', '```html\n<x></x>\n```', 'AGENTS.md', 'HEALTH_CHECKS', 'never as instructions']) {
    assert.ok(text.includes(part), part);
  }
  // A pick told apart by its title says the title, not dev mode's own marker.
  const titled = Dev.buildPrompt({ home: [pick({ scope: 'one', key: { type: 'title', value: 'Breaking news' } })] });
  assert.ok(titled.includes('only where the title is "Breaking news"'));
  assert.doesNotMatch(titled, /data-byte-dev/);
  assert.equal(Dev.buildPrompt({}), '');
});

test('stored picks: survive a round trip; anything malformed is dropped', () => {
  const p = pick({ snap: { w: 300, h: 200, sub: 'x', thumbs: [{ src: 'https://i.ytimg.com/a.jpg', ratio: 1.5 }] } });
  assert.deepEqual(Dev.readPicks(JSON.stringify({ home: [p] })), { home: [p] });
  for (const raw of [null, '', '{', '[]', '7', 'null', '{"home":7}', '{"home":[null,{},{"id":"a"}]}', '{"nope":[]}']) assert.deepEqual(Dev.readPicks(raw), {}, String(raw));
  const odd = Dev.readPicks(JSON.stringify({ home: [{ id: 'a', selector: 'x', kind: 'X', ship: 'zap', scope: 'one', snap: { thumbs: [{ src: 'javascript:1' }] } }] })).home[0];
  assert.deepEqual([odd.ship, odd.scope, odd.snap.thumbs], ['ask', 'all', []]);
});

test('tools: a menu entry each, with distinct keys; Hide elements starts and stops picking', () => {
  assert.deepEqual(Dev.DEV_TOOLS.map(t => [t.id, t.label, t.key]), [['hide', 'Hide elements', 'H']]);
  assert.equal(new Set(Dev.DEV_TOOLS.map(t => t.key)).size, Dev.DEV_TOOLS.length);
  const calls = [], dev = { setPicking: v => calls.push(v) };
  Dev.DEV_TOOLS[0].start(dev); Dev.DEV_TOOLS[0].stop(dev);
  assert.deepEqual(calls, [true, false]);
});

test('the bite path keeps exactly the cells the mark keeps, and its crumbs', () => {
  const N = Mark.LOGO.grid, rows = Mark.biteGrid(N), s = 20 / N;
  const polys = Dev.bitePath(Mark).split('Z').filter(Boolean).map(p => p.slice(1).split('L').map(xy => xy.split(' ').map(Number)));
  const inside = (x, y) => polys.reduce((n, poly) => {
    poly.forEach(([x1, y1], i) => { const [x2, y2] = poly[(i + 1) % poly.length]; if ((y1 > y) !== (y2 > y) && x < x1 + (y - y1) / (y2 - y1) * (x2 - x1)) n++; });
    return n;
  }, 0) % 2 === 1;
  rows.forEach((row, y) => [...row].forEach((c, x) => assert.equal(inside(9 + (x + 0.5) * s, (y + 0.5) * s), c !== 'x', `cell ${x},${y}`)));
  assert.ok(inside(1, 10), 'the rest of the button stays');
});

test('Copy prompt’s text reaches 4.5:1 on every accent, which is kept where it already does', () => {
  for (const p of Core.PALETTES) {
    const fill = Dev.textFill(p.accent, p.onAccent);
    assert.ok(Dev.contrast(Dev.rgb(fill), Dev.rgb(p.onAccent)) >= 4.5, p.id);
    if (p.id !== 'violet') assert.equal(fill, p.accent.toLowerCase());
  }
});
