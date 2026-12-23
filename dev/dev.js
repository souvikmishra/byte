// BYTE dev mode, the page side. Never ships (see dev/README.md).
// Option-click YouTube's logo turns it on: point at things and click to hide them, see what
// you hid, copy a prompt that builds it for real. The pure logic is in
// dev-core.js; the look is review round 12, map N1.
//
// It adds nothing inside ytd-app: one host element under <html> with a closed
// shadow root, and up to three <style id="byte-dev-…">. Off means all gone.
(function () {
  'use strict';

  const Core = globalThis.ByteCore, Mark = globalThis.ByteMark, Dev = globalThis.ByteDev;
  if (!Core || !Mark || !Dev) return;

  const ON_KEY = 'byte-dev', PICKS_KEY = 'byte-dev-picks';
  const HOST_ID = 'byte-dev-host', HIDE_ID = 'byte-dev-hide', BITE_ID = 'byte-dev-bite', CURSOR_ID = 'byte-dev-cursor';
  const EASE = 'cubic-bezier(.2, .8, .2, 1)';
  const MS = { HIDE: 200, SHOW: 260, CHOMP: 110, FLASH: 1700, FOLD: 180, POP: 150, CARD: 120, TIP: 450, TIP_WARM: 400, DRAW: 150 };
  const FADE_MAX = 60; // elements animated at once; the rest just switch
  const SIDE_TOP = 68, SIDE_BOTTOM = 14; // px: the marks' strip, below the top bar

  const S = {
    on: false, picking: false, peeking: false, tool: 'hide',
    page: 'home', picks: [], store: {}, // the picks of this kind of page, and of all of them
    chain: [], level: 0, target: null,
    menuOpen: false, trayOpen: false, openRow: null, hot: null, hotFrom: null, flash: null,
    palette: Core.paletteFor(Core.DEFAULT_ACCENT),
  };
  let host = null, root = null, ui = null, side = null, card = null, tip = null, outline = null, label = null;
  let session = null; // AbortController: every listener of this "on"
  let watchers = [];
  let flashTimer = 0, flashTurn = 0, drawTimer = 0, frame = 0, tipTimer = 0, tipEl = null, tipHiddenAt = 0;

  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (_) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (_) { /* full or blocked: lives until reload */ } },
  };

  // ── DOM helpers (no innerHTML: YouTube enforces Trusted Types) ──
  const SVG = 'http://www.w3.org/2000/svg';
  function h(tag, attrs = {}, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) if (v !== false && v != null) el.setAttribute(k, v === true ? '' : v);
    el.append(...kids.flat().filter(k => k != null && k !== false));
    return el;
  }
  const ICONS = {
    eyeoff: ['M3 3l18 18', 'M10.6 5.1A9.7 9.7 0 0 1 12 5c5 0 8.5 4.5 9.5 7a13 13 0 0 1-2.4 3.7M6.6 6.6C4.6 8 3.2 10 2.5 12c1 2.5 4.5 7 9.5 7 1.9 0 3.6-.6 5-1.6', 'M9.9 9.9a3 3 0 0 0 4.2 4.2'],
    eye: ['M2.5 12C3.8 8.6 7.4 5 12 5s8.2 3.6 9.5 7c-1.3 3.4-4.9 7-9.5 7s-8.2-3.6-9.5-7z', 'M9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0'],
    up: ['m6 15 6-6 6 6'], x: ['M6 6l12 12M18 6 6 18'], check: ['m5 12.5 4.5 4.5L19 7.5'],
    undo: ['M9 14 4 9l5-5', 'M4 9h10.5a5.5 5.5 0 0 1 0 11H11'],
    more: ['M5.5 12h.01M12 12h.01M18.5 12h.01'],
  };
  function icon(name, cls = '') {
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', `ic ${name} ${cls}`.trim());
    for (const d of ICONS[name]) { const p = document.createElementNS(SVG, 'path'); p.setAttribute('d', d); svg.append(p); }
    return svg;
  }
  // The logo's mark, from its own cells.
  function markIcon(px) {
    const N = Mark.LOGO.grid, svg = document.createElementNS(SVG, 'svg'), p = document.createElementNS(SVG, 'path');
    let d = '';
    Mark.markGrid(N).forEach((row, y) => { for (const m of row.matchAll(/#+/g)) d += `M${m.index} ${y}h${m[0].length}v1h-${m[0].length}z`; });
    p.setAttribute('d', d);
    for (const [k, v] of Object.entries({ viewBox: `0 0 ${N} ${N}`, width: px, height: px, 'shape-rendering': 'crispEdges', fill: S.palette.accent })) svg.setAttribute(k, v);
    svg.append(p);
    return svg;
  }
  // Adds, updates or (with no css) removes one of dev mode's <style>s.
  function setStyle(id, css) {
    let el = document.getElementById(id);
    if (!css) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement('style'); el.id = id; (document.head || document.documentElement).append(el); }
    if (el.textContent !== css) el.textContent = css;
  }
  function animate(el, frames, duration, opts = {}) {
    if (reduced() || document.hidden) return null;
    const a = el.animate(frames, { duration, easing: 'ease-out', ...opts });
    a.id = 'byte-dev-motion';
    return a;
  }
  // Fades elements out, then runs `then` (always; at once without motion).
  function fadeOut(els, from, ms, then) {
    const anims = els.slice(0, FADE_MAX).map(el => animate(el, [{ opacity: from }, { opacity: 0 }], ms, { fill: 'forwards' })).filter(Boolean);
    const end = () => { then(); anims.forEach(a => a.cancel()); };
    if (anims.length) setTimeout(end, ms); else end();
  }

  // ── Picks ─────────────────────────────────────────────
  const live = el => !el.closest('[hidden]'); // YouTube keeps the pages you left, hidden
  const rendered = el => el.getClientRects().length > 0;
  function matches(p) {
    const byTitle = p.scope === 'one' && p.key && p.key.type === 'title';
    try {
      return [...document.querySelectorAll(byTitle ? Dev.scopedSelector(p) : Dev.pickSelector(p))]
        .filter(el => live(el) && (!byTitle || Dev.titleOf(el) === p.key.value));
    } catch (_) { return []; }
  }
  // "Only this one", when nothing but the title tells it apart: mark whichever
  // element carries that title now. Writes only what changed.
  function tagTitles() {
    for (const p of S.picks) {
      const on = p.scope === 'one' && p.key && p.key.type === 'title';
      if (!on) { document.querySelectorAll(`[${Dev.TAG_ATTR}="${p.id}"]`).forEach(el => el.removeAttribute(Dev.TAG_ATTR)); continue; }
      let els = []; // only in its own card: a twin elsewhere may carry another pick's id
      try { els = [...document.querySelectorAll(Dev.scopedSelector(p))].filter(el => Dev.titleOf(el) === p.key.value); } catch (_) { /* stored by an older version */ }
      document.querySelectorAll(`[${Dev.TAG_ATTR}="${p.id}"]`).forEach(el => { if (!els.includes(el)) el.removeAttribute(Dev.TAG_ATTR); });
      for (const el of els) if (el.getAttribute(Dev.TAG_ATTR) !== p.id) el.setAttribute(Dev.TAG_ATTR, p.id);
    }
  }
  const clearTags = id => document.querySelectorAll(id ? `[${Dev.TAG_ATTR}="${id}"]` : `[${Dev.TAG_ATTR}]`).forEach(el => el.removeAttribute(Dev.TAG_ATTR));

  // Showing a pick also opens whatever other picks hid around it.
  function openParents() {
    const open = new Set();
    const p = S.on && S.flash && S.picks.find(x => x.id === S.flash);
    if (p) {
      const hidden = new Set(S.picks.filter(x => x !== p).flatMap(matches));
      for (const el of matches(p)) for (let n = el.parentElement; n; n = n.parentElement) if (hidden.has(n)) open.add(n);
    }
    document.querySelectorAll(`[${Dev.OPEN_ATTR}]`).forEach(el => { if (!open.has(el)) el.removeAttribute(Dev.OPEN_ATTR); });
    open.forEach(el => { if (!el.hasAttribute(Dev.OPEN_ATTR)) el.setAttribute(Dev.OPEN_ATTR, ''); });
  }

  function applyHide() {
    openParents();
    if (!S.on) { setStyle(HIDE_ID, ''); return; }
    tagTitles();
    setStyle(HIDE_ID, S.peeking ? '' : Dev.hideCSS(S.picks, new Set(S.flash ? [S.flash] : []), S.palette.accent));
  }
  function save() {
    if (S.picks.length) S.store[S.page] = S.picks; else delete S.store[S.page];
    store.set(PICKS_KEY, JSON.stringify(S.store));
  }
  function loadPage() {
    S.store = Dev.readPicks(store.get(PICKS_KEY));
    S.page = Core.pageKind(location.pathname);
    S.picks = S.store[S.page] || [];
  }
  const total = () => Object.values(S.store).reduce((n, l) => n + l.length, 0);

  // What the preview card is drawn from, read while the thing is still there.
  function snapshot(el, title) {
    const r = el.getBoundingClientRect(), thumbs = [];
    for (const img of el.querySelectorAll('img')) {
      const b = img.getBoundingClientRect(), src = img.currentSrc || img.src;
      if (b.width < 60 || b.height < 40 || !/^https:\/\//.test(src)) continue;
      thumbs.push({ src, ratio: b.width / b.height });
      if (thumbs.length === 5) break;
    }
    const byline = el.querySelector('#channel-name, ytd-channel-name, a[href^="/@"], #body, #subtitle');
    const sub = byline ? byline.textContent.trim().replace(/\s+/g, ' ').slice(0, 80) : '';
    return { w: Math.round(r.width), h: Math.round(r.height), thumbs, sub: sub === title ? '' : sub };
  }

  function addPick(el) {
    const selector = Dev.selectorFor(el, tag => document.getElementsByTagName(tag));
    const title = Dev.titleOf(el).slice(0, 200);
    const p = { id: 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), selector, kind: Dev.kindOf(el), title,
      key: Dev.keyOf(el), scope: 'all', count: 1, ship: 'ask', newName: '', note: '', path: location.pathname, html: Dev.trimHTML(el), snap: snapshot(el, title) };
    p.count = Math.max(1, matches(p).filter(rendered).length);
    // Only the thing clicked, unless nothing tells it apart (the label said so).
    if (p.key) p.scope = 'one';
    S.picks = [...S.picks, p];
    tagTitles();
    const els = matches(p).filter(rendered);
    save();
    clearTarget();
    render();
    fadeOut(els, 1, MS.HIDE, () => { applyHide(); draw(); });
  }
  function removePicks(ids) {
    const gone = S.picks.filter(p => ids.includes(p.id));
    const els = gone.flatMap(matches);
    S.picks = S.picks.filter(p => !ids.includes(p.id));
    if (ids.includes(S.hot)) setHot(null);
    if (ids.includes(S.openRow)) S.openRow = null;
    if (ids.includes(S.flash)) S.flash = null;
    save();
    applyHide();
    ids.forEach(clearTags);
    els.filter(rendered).slice(0, FADE_MAX).forEach(el => animate(el, [{ opacity: 0 }, { opacity: 1 }], MS.SHOW));
    render();
    draw();
  }

  // Scrolls to a hidden thing, shows it in place for a moment, folds it away.
  function goTo(id, el) {
    const p = S.picks.find(x => x.id === id);
    if (!p) return;
    clearTimeout(flashTimer);
    const turn = ++flashTurn; // a fold still running from before must not end this one
    S.flash = id;
    applyHide();
    const at = el && el.isConnected && live(el) ? el : matches(p)[0];
    if (at && at.closest('ytd-page-manager') && rendered(at)) {
      scrollTo({ top: at.getBoundingClientRect().top + scrollY - 150, behavior: reduced() ? 'auto' : 'smooth' });
    }
    draw();
    flashTimer = setTimeout(() => fadeOut(S.peeking ? [] : matches(p).filter(rendered), 0.55, MS.FOLD, () => {
      if (turn !== flashTurn) return;
      if (S.flash === id) S.flash = null;
      applyHide();
      draw();
    }), MS.FLASH);
  }

  // ── Picking ───────────────────────────────────────────
  function pointAt(e) {
    let el = e.target instanceof Element ? e.target : null;
    // The hover player floats above the cards: take what is under it.
    if (el && el.closest('ytd-video-preview')) el = document.elementsFromPoint(e.clientX, e.clientY).find(n => !n.closest('ytd-video-preview')) || null;
    if (!el || el.closest('[id^="byte-"], [data-byte-notice]')) return clearTarget();
    const chain = Dev.pickChain(el);
    if (!chain.length) return clearTarget();
    if (chain[0] !== S.chain[0]) S.level = Dev.baseIndex(chain);
    S.chain = chain;
    S.level = Math.min(S.level, chain.length - 1);
    if (S.target !== chain[S.level]) aim();
  }
  function aim() {
    const t = S.target = S.chain[S.level];
    const r = t.getBoundingClientRect();
    if (!r.width || !r.height) return clearTarget();
    const probe = { id: '', scope: 'all', selector: Dev.selectorFor(t, tag => document.getElementsByTagName(tag)) };
    const n = matches(probe).filter(rendered).length, key = Dev.keyOf(t);
    const hides = key ? matches({ ...probe, scope: 'one', key }).filter(rendered).length : n; // by a click
    label.replaceChildren(Dev.labelFor(t), ...(n > 1 ? [h('i', {}, hides > 1 ? ` · hides ${hides === n ? 'all ' : ''}${hides}` : ` · ${n} like it`)] : []));
    placeOutline();
  }
  function placeOutline() {
    if (!S.target) return;
    const r = S.target.getBoundingClientRect();
    Object.assign(outline.style, { display: 'block', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
    label.style.display = 'block';
    const w = label.offsetWidth, top = r.top - 30;
    Object.assign(label.style, { left: Math.max(4, Math.min(r.left, host.clientWidth - w - 4)) + 'px',
      top: Math.max(60, Math.min(top < 60 ? r.bottom + 6 : top, host.clientHeight - 32)) + 'px' });
  }
  function clearTarget() {
    S.target = null; S.chain = [];
    if (outline) { outline.style.display = 'none'; label.style.display = 'none'; }
  }
  function step(dir) {
    const next = S.level + dir;
    if (!S.target || next < 0 || next >= S.chain.length) return;
    S.level = next;
    aim();
  }
  function setPicking(on) {
    S.picking = on;
    if (!on) clearTarget();
    setStyle(CURSOR_ID, on ? 'html, html * { cursor: crosshair !important; }' : '');
    render();
  }

  // ── Tools and popovers ────────────────────────────────
  const api = { setPicking };
  const toolOf = id => Dev.DEV_TOOLS.find(t => t.id === id);
  function chooseTool(id) {
    if (S.tool !== id) toolOf(S.tool).stop(api);
    S.tool = id;
    S.menuOpen = false;
    toolOf(id).start(api);
  }
  function setMenu(open) {
    S.menuOpen = open;
    if (open) { S.trayOpen = false; S.openRow = null; setHot(null); clearTarget(); }
    render(open ? 'menu' : null);
    if (open) root.querySelector('.menu .mi[aria-checked="true"]').focus({ preventScroll: true });
    else root.querySelector('.tool').focus({ preventScroll: true });
  }
  function setTray(open) {
    S.trayOpen = open;
    S.menuOpen = false;
    if (!open) { S.openRow = null; setHot(null); }
    render(open ? 'tray' : null);
  }
  function setPeek(on) {
    if (S.peeking === on) return;
    S.peeking = on;
    applyHide();
    draw();
    const b = root && root.querySelector('[data-act="peek"]');
    if (b) b.dataset.held = on;
  }

  // ── Rendering ─────────────────────────────────────────
  function barEl() {
    const n = S.picks.length, all = total(), t = toolOf(S.tool);
    return h('div', { class: 'surface bar', role: 'toolbar', 'aria-label': 'BYTE dev mode' },
      h('span', { class: 'mark', 'aria-hidden': 'true' }, markIcon(16)),
      h('button', { class: 'q tool', 'data-act': 'menu', 'aria-haspopup': 'menu', 'aria-expanded': String(S.menuOpen), 'data-tip': 'Tools' }, icon(t.icon), h('span', {}, t.label), icon('up', 'chev')),
      h('span', { class: 'sep' }),
      h('button', { class: 'q pick-t', 'data-act': 'picking', 'aria-pressed': String(S.picking), 'data-tip': S.picking ? 'Stop picking' : 'Click things on the page to hide them', 'data-key': S.picking ? 'Esc' : 'H' }, h('span', { class: 'dot' }), S.picking ? 'Picking' : 'Pick'),
      h('button', { class: 'q count', 'data-act': 'tray', 'aria-expanded': String(S.trayOpen), 'data-tip': 'What you hid' }, h('span', { class: 'n' }, String(n)), 'hidden', icon('up', 'chev')),
      h('button', { class: 'q icon', 'data-act': 'peek', 'aria-label': 'Hold to see them all', 'data-tip': 'Hold to see them all', disabled: !n }, icon('eye')),
      h('span', { class: 'sep' }),
      h('button', { class: 'primary', 'data-act': 'copy', disabled: !all, 'data-tip': all > n ? `All ${all} picks, from every page` : null }, 'Copy prompt'),
      h('button', { class: 'q icon', 'data-act': 'exit', 'aria-label': 'Leave dev mode', 'data-tip': 'Leave dev mode' }, icon('x')));
  }
  function menuEl() {
    return h('div', { class: 'surface menu', role: 'menu', 'aria-label': 'Dev tools' },
      Dev.DEV_TOOLS.map(t => h('button', { class: 'mi', role: 'menuitemradio', 'aria-checked': String(t.id === S.tool), 'data-act': 'tool', 'data-v': t.id },
        icon(t.icon), h('span', { class: 'grow' }, t.label), h('kbd', {}, t.key), t.id === S.tool ? icon('check', 'tick') : h('span', { class: 'tick' }))),
      h('div', { class: 'mf' }, h('kbd', {}, '⌥'), 'click the logo to leave'));
  }
  function optsEl(p) {
    const seg = (v, text) => h('button', { 'data-act': 'scope', 'data-v': v, 'aria-pressed': String(p.scope === v) }, text);
    const select = h('select', { id: 'ship', 'data-act': 'ship' }, Dev.SHIP.map(([v, t]) => h('option', { value: v, selected: p.ship === v }, t)));
    return h('div', { class: 'opts' },
      p.count > 1 && p.key ? [h('span', { class: 'ol' }, 'Hide'), h('span', { class: 'seg', role: 'group', 'aria-label': 'What to hide' }, seg('all', `All ${p.count}`), seg('one', 'Only this one'))] : null,
      h('label', { class: 'ol', for: 'ship' }, 'Ship as'), select,
      p.ship === 'new' ? [h('label', { class: 'ol', for: 'newname' }, 'Name'), h('input', { id: 'newname', class: 'p-in', 'data-act': 'newname', placeholder: 'e.g. Hide breaking news', value: p.newName })] : null,
      h('label', { class: 'ol', for: 'note' }, 'Note'), h('input', { id: 'note', class: 'p-in', 'data-act': 'note', placeholder: 'For the next session (optional)', value: p.note }));
  }
  function rowEl(p) {
    const nm = Dev.rowName(p), open = S.openRow === p.id;
    return h('li', { class: `row${open ? ' open' : ''}${S.hot === p.id ? ' hot' : ''}`, 'data-id': p.id },
      h('div', { class: 'row-main' },
        h('button', { class: 'go', 'data-act': 'go', 'aria-label': `Go to ${nm.name} on the page` }, h('span', { class: 'name' }, nm.name), nm.kind ? h('span', { class: 'kind' }, nm.kind) : null),
        p.ship !== 'ask' ? h('span', { class: 'tag' }, Dev.shipShort(p)) : null,
        h('span', { class: 'acts' },
          h('button', { class: 'q icon sm', 'data-act': 'more', 'aria-expanded': String(open), 'aria-label': `Options for ${nm.name}`, 'data-tip': 'Options' }, icon('more')),
          h('button', { class: 'q icon sm', 'data-act': 'undo', 'aria-label': `Show ${nm.name} again`, 'data-tip': 'Show it again' }, icon('undo')))),
      open ? optsEl(p) : null);
  }
  function trayEl() {
    const n = S.picks.length;
    return h('div', { class: 'surface tray', role: 'region', 'aria-label': 'What you hid' },
      h('div', { class: 'tray-h' }, h('span', { class: 't' }, `Hidden on ${Dev.PAGE_NAMES[S.page]}`), h('span', { class: 'n' }, String(n)), h('span', { class: 'grow' }), n ? h('button', { class: 'link', 'data-act': 'undoall' }, 'Undo all') : null),
      n ? h('ul', { class: 'rows' }, S.picks.map(rowEl))
        : h('div', { class: 'empty' }, 'Nothing hidden yet. ', S.picking ? 'Click anything on the page to hide it.' : h('button', { class: 'link', 'data-act': 'picking' }, 'Start picking')));
  }
  function render(opening) {
    if (!S.on || !ui) return;
    hideTip();
    // Redrawing must not drop the keyboard's place, or the list's scroll.
    const f = root.activeElement, at = f && f.dataset.act ? { act: f.dataset.act, v: f.dataset.v, id: f.closest('.row')?.dataset.id } : null;
    const scrolled = ui.querySelector('.rows')?.scrollTop || 0;
    ui.replaceChildren(...[S.trayOpen && trayEl(), S.menuOpen && menuEl(), barEl()].filter(Boolean));
    const rows = ui.querySelector('.rows');
    if (rows) rows.scrollTop = scrolled;
    placeBar();
    if (at) {
      const scope = at.id ? ui.querySelector(`.row[data-id="${at.id}"]`) : ui;
      scope?.querySelector(`[data-act="${at.act}"]${at.v ? `[data-v="${at.v}"]` : ''}`)?.focus({ preventScroll: true });
    }
    if (S.hot && S.hotFrom === 'row') { // the preview says what the row now says
      const row = ui.querySelector(`.row[data-id="${S.hot}"]`);
      if (row) setHot(S.hot, 'row', row); else setHot(null);
    }
    const pop = opening && ui.querySelector('.' + opening);
    if (pop) animate(pop, [{ opacity: 0, transform: 'translateY(6px) scale(.98)' }, { opacity: 1, transform: 'none' }], MS.POP);
  }
  // Centred, but clear of YouTube's mini player (bottom right) when it's open.
  function placeBar() {
    const bar = ui.querySelector('.bar'), W = host.clientWidth, half = bar.offsetWidth / 2;
    let x = W / 2;
    if (document.querySelector('ytd-app[miniplayer-is-active]')) {
      const mini = [...document.querySelectorAll('ytd-miniplayer, ytd-miniplayer .miniplayer')].map(el => el.getBoundingClientRect()).find(r => r.width > 0 && r.width < W * 0.9 && r.height > 0);
      if (mini) x = Math.min(x, mini.left - 12 - half);
    }
    x = Math.max(half + 8, x);
    ui.style.setProperty('--cx', x.toFixed(1) + 'px');
    const menu = ui.querySelector('.menu');
    if (menu) menu.style.left = Math.max(8, ui.querySelector('.tool').getBoundingClientRect().left - 4) + 'px';
  }

  // ── Pointing at a pick: what it was ───────────────────
  function setHot(id, from, anchor) {
    S.hot = id; S.hotFrom = id ? from : null;
    if (!root) return;
    ui.querySelectorAll('.row').forEach(r => r.classList.toggle('hot', r.dataset.id === id));
    side.classList.toggle('has-hot', !!id);
    side.querySelectorAll('[data-id]').forEach(m => m.classList.toggle('hot', m.dataset.id === id));
    const p = id && S.picks.find(x => x.id === id);
    if (p) showCard(p, from, anchor); else { card.classList.remove('on'); }
  }
  function showCard(p, from, anchor) {
    const s = p.snap, fresh = !card.classList.contains('on');
    card.replaceChildren(...[
      h('div', { class: 'pk' }, h('span', {}, p.kind), h('span', {}, p.scope === 'all' && p.count > 1 ? `all ${p.count} hidden` : 'hidden')),
      s.thumbs.length ? h('div', { class: 'thumbs', style: `grid-template-columns:repeat(${s.thumbs.length},1fr)` }, s.thumbs.map(t => h('img', { src: t.src, alt: '', style: `aspect-ratio:${t.ratio.toFixed(3)}` }))) : null,
      p.title ? h('div', { class: 'tt' }, p.title) : null,
      s.sub ? h('div', { class: 'ts' }, s.sub) : null,
      !s.thumbs.length && !p.title ? h('div', { class: 'ts' }, `No picture or text · ${s.w} × ${s.h}`) : null,
      h('div', { class: 'go-hint' }, 'Click to go there')].filter(Boolean));
    card.classList.add('on');
    const a = anchor.getBoundingClientRect(), box = (from === 'row' ? ui.querySelector('.tray') : side.querySelector('.ruler')).getBoundingClientRect();
    const y = from === 'row' ? a.top - 8 : a.top + a.height / 2 - card.offsetHeight / 2;
    let x = box.left - card.offsetWidth - 10;
    if (x < 8 && from === 'row') x = Math.min(box.right + 10, host.clientWidth - card.offsetWidth - 8);
    Object.assign(card.style, { left: Math.max(8, x) + 'px', top: Math.max(64, Math.min(y, host.clientHeight - card.offsetHeight - 72)) + 'px' });
    if (fresh) animate(card, [{ opacity: 0, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }], MS.CARD);
  }

  // ── The map (N1): thin marks on the right edge ────────
  let marks = [];
  // Where each hidden thing folded away: just after the nearest box before it
  // that still shows. A run of hidden cards shares one answer.
  function spotFinder() {
    const seen = new Map();
    const beside = el => {
      const walked = [];
      let y = null, s = el;
      for (; s; s = s.previousElementSibling) {
        if (seen.has(s)) { y = seen.get(s); break; }
        if (rendered(s)) { y = s.getBoundingClientRect().bottom + scrollY + 12; break; }
        walked.push(s);
      }
      if (y == null) for (s = el.nextElementSibling; s; s = s.nextElementSibling) if (rendered(s)) { y = s.getBoundingClientRect().top + scrollY - 12; break; }
      walked.forEach(w => seen.set(w, y));
      return y;
    };
    return el => {
      for (let n = el; n && n.localName !== 'ytd-page-manager'; n = n.parentElement) { const y = beside(n); if (y != null) return y; }
      return null;
    };
  }
  function draw() {
    if (!S.on || !side) return;
    const H = Math.max(document.documentElement.scrollHeight, innerHeight), room = innerHeight - SIDE_TOP - SIDE_BOTTOM, spot = spotFinder();
    const found = new Map();
    for (const p of S.picks) for (const el of matches(p)) {
      if (!el.closest('ytd-page-manager')) continue; // the top bar and sidebar don't scroll
      const r = rendered(el) ? el.getBoundingClientRect() : null;
      const y = r ? r.top + scrollY : spot(el);
      if (y == null) continue;
      const k = `${p.id}:${Math.round(y / 24)}`;
      if (!found.has(k)) found.set(k, { id: p.id, el, y, h: r ? r.height : 0 });
    }
    marks = [...found.values()];
    let ruler = side.querySelector('.ruler');
    if (!ruler) { ruler = h('div', { class: 'ruler', role: 'group', 'aria-label': 'Where you hid things' }); side.append(ruler); }
    ruler.replaceChildren(h('span', { class: 'thumb' }), ...marks.map((m, i) => {
      const top = Math.min(m.y / H, 1) * room, tall = m.h / H * room;
      return h('span', { class: `tick${S.hot === m.id ? ' hot' : ''}`, 'data-id': m.id, 'data-i': i, style: `top:${top.toFixed(1)}px${tall > 3 ? `;height:${tall.toFixed(1)}px;margin-top:0` : ''}` });
    }));
    drawView();
    placeBar();
  }
  function drawView() {
    const thumb = side && side.querySelector('.thumb');
    if (!thumb) return;
    const H = Math.max(document.documentElement.scrollHeight, innerHeight), room = innerHeight - SIDE_TOP - SIDE_BOTTOM;
    thumb.style.top = (scrollY / H * room).toFixed(1) + 'px';
    thumb.style.height = (innerHeight / H * room).toFixed(1) + 'px';
  }
  // YouTube changed the page: re-mark titles and redraw, at most once per DRAW.
  function drawSoon() {
    if (drawTimer) return;
    drawTimer = setTimeout(() => { drawTimer = 0; if (S.on) { tagTitles(); draw(); } }, MS.DRAW);
  }

  // ── Tooltips ──────────────────────────────────────────
  function hideTip() { clearTimeout(tipTimer); if (tip) tip.classList.remove('on'); tipEl = null; }
  function showTip(el) {
    tip.replaceChildren(el.dataset.tip, ...(el.dataset.key ? [h('kbd', {}, el.dataset.key)] : []));
    tip.classList.add('on');
    const r = el.getBoundingClientRect(), w = tip.offsetWidth;
    Object.assign(tip.style, { left: Math.max(6, Math.min(r.left + r.width / 2 - w / 2, host.clientWidth - w - 6)) + 'px', top: r.top - tip.offsetHeight - 8 + 'px' });
  }

  // ── Wiring ────────────────────────────────────────────
  async function copyPrompt(btn) {
    let said = 'Copied';
    try { await navigator.clipboard.writeText(Dev.buildPrompt(S.store)); } catch (_) { said = 'Copy failed'; }
    if (!btn.isConnected) btn = root && root.querySelector('[data-act="copy"]');
    if (!btn) return;
    btn.textContent = said;
    setTimeout(() => { btn.textContent = 'Copy prompt'; }, 1400);
  }
  function wireUI(signal) {
    const pickOf = el => S.picks.find(p => p.id === el.closest('.row')?.dataset.id);
    const on = (el, type, fn) => el.addEventListener(type, fn, { signal });
    on(ui, 'click', e => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      const p = pickOf(b);
      switch (b.dataset.act) {
        case 'menu': setMenu(!S.menuOpen); break;
        case 'tool': chooseTool(b.dataset.v); root.querySelector('.tool').focus({ preventScroll: true }); break;
        case 'picking': setPicking(!S.picking); break;
        case 'tray': setTray(!S.trayOpen); break;
        case 'copy': copyPrompt(b); break;
        case 'exit': setDev(false); break;
        case 'undoall': removePicks(S.picks.map(x => x.id)); break;
        case 'undo': if (p) removePicks([p.id]); break;
        case 'go': if (p) goTo(p.id); break;
        case 'more': if (p) { S.openRow = S.openRow === p.id ? null : p.id; render(); } break;
        case 'scope': if (p) { p.scope = b.dataset.v; save(); applyHide(); render(); draw(); } break;
      }
    });
    on(ui, 'change', e => {
      const p = pickOf(e.target);
      if (!p || e.target.dataset.act !== 'ship') return;
      p.ship = e.target.value;
      save();
      render();
      if (p.ship === 'new') ui.querySelector('[data-act="newname"]').focus({ preventScroll: true });
    });
    on(ui, 'input', e => {
      const p = pickOf(e.target), act = e.target.dataset.act;
      if (!p || (act !== 'note' && act !== 'newname')) return;
      p[act === 'note' ? 'note' : 'newName'] = e.target.value.trim();
      save();
    });
    // From moves, not enter/leave: a row redrawn under the pointer never gets its leave.
    on(root, 'pointermove', e => {
      const row = e.target.closest('.row'), mark = e.target.closest('.tick');
      const hit = row || mark, from = row ? 'row' : 'mark';
      if (!hit) { if (S.hot) setHot(null); return; }
      if (S.hot !== hit.dataset.id || S.hotFrom !== from) setHot(hit.dataset.id, from, hit);
    });
    on(ui, 'pointerover', e => {
      const el = e.target.closest('[data-tip]');
      if (!el || el === tipEl || el.getAttribute('aria-expanded') === 'true') return;
      const warm = tip.classList.contains('on') || performance.now() - tipHiddenAt < MS.TIP_WARM;
      hideTip();
      tipEl = el;
      tipTimer = setTimeout(() => { if (el.isConnected) showTip(el); }, warm ? 0 : MS.TIP);
    });
    on(ui, 'pointerout', e => {
      const el = e.target.closest('[data-tip]');
      if (!el || (e.relatedTarget && el.contains(e.relatedTarget))) return;
      if (tip.classList.contains('on')) tipHiddenAt = performance.now();
      hideTip();
    });
    on(ui, 'focusin', e => { const el = e.target.closest('[data-tip]'); if (el && el.matches(':focus-visible') && el.getAttribute('aria-expanded') !== 'true') { tipEl = el; showTip(el); } });
    on(ui, 'focusout', hideTip);
    on(ui, 'pointerdown', e => {
      hideTip();
      const b = e.target.closest('[data-act="peek"]:not(:disabled)');
      if (b && e.button === 0) { b.setPointerCapture(e.pointerId); setPeek(true); }
    });
    on(ui, 'pointerup', () => setPeek(false));
    on(ui, 'pointercancel', () => setPeek(false));
    on(window, 'blur', () => setPeek(false));
    // The strip: a mark goes to its pick, anywhere else drags the page.
    on(side, 'pointerdown', e => {
      if (e.button !== 0) return;
      const ruler = e.target.closest('.ruler'), tick = e.target.closest('.tick');
      if (!ruler) return;
      e.preventDefault();
      if (tick) { const m = marks[tick.dataset.i]; if (m) goTo(m.id, m.el); return; }
      const drag = ev => { const r = ruler.getBoundingClientRect(); scrollTo({ top: (ev.clientY - r.top) / r.height * document.documentElement.scrollHeight - innerHeight / 2, behavior: 'instant' }); };
      const end = new AbortController();
      ruler.setPointerCapture(e.pointerId);
      drag(e);
      ruler.addEventListener('pointermove', drag, { signal: end.signal });
      for (const t of ['pointerup', 'pointercancel']) ruler.addEventListener(t, () => end.abort(), { signal: end.signal });
    });
  }

  // While picking, YouTube hears nothing from the pointer: no hover players, no
  // opened links. Listeners sit on window, ahead of the page's and content.js's.
  const PRESS = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'dblclick', 'auxclick'];
  const HOVER = ['pointerover', 'mouseover', 'pointerenter', 'mouseenter', 'pointermove', 'mousemove'];
  function wirePage(signal) {
    const opts = { capture: true, signal };
    for (const type of [...PRESS, ...HOVER]) window.addEventListener(type, e => {
      if (e.target === host) { if (type === 'pointermove') clearTarget(); return; }
      if (type === 'pointermove' && S.hot) setHot(null);
      if (type === 'pointerdown' && S.menuOpen) setMenu(false);
      if (!S.picking) return;
      const press = PRESS.includes(type);
      if (press && e.button === 2) return; // the browser's own menu still opens
      e.stopImmediatePropagation();
      if (press) e.preventDefault();
      if (type === 'pointermove') pointAt(e);
      else if (type === 'click') { pointAt(e); if (S.target) addPick(S.target); }
    }, opts);
    window.addEventListener('scroll', () => {
      if (frame) return;
      frame = requestAnimationFrame(() => { frame = 0; if (!S.on) return; drawView(); placeOutline(); });
    }, { ...opts, passive: true });
    window.addEventListener('resize', drawSoon, opts);
    window.addEventListener('keyup', e => {
      if (e.target !== host) return;
      if (S.peeking) setPeek(false);
      e.stopImmediatePropagation();
    }, opts);
    window.addEventListener('keypress', e => { if (e.target === host) e.stopImmediatePropagation(); }, opts);
    // Another tab changed the picks.
    window.addEventListener('storage', e => { if (e.key === PICKS_KEY) pageChanged(); }, { signal });
    document.addEventListener('yt-navigate-finish', pageChanged, { signal });
  }
  function pageChanged() {
    clearTimeout(flashTimer);
    S.flash = null; S.openRow = null;
    setHot(null);
    clearTarget();
    clearTags();
    loadPage();
    applyHide();
    render();
    draw();
  }

  const FIELD = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';
  // Handles a key; true when it was dev mode's.
  function onKey(e, el) {
    const typing = !!(el && el.closest && el.closest(FIELD)), plain = !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey;
    if (!plain) return false;
    if (e.key === 'Escape') {
      if (typing && e.target !== host) return false; // YouTube's own field
      if (S.menuOpen) setMenu(false);
      else if (S.trayOpen) { setTray(false); root.querySelector('.count').focus({ preventScroll: true }); }
      else if (S.picking) setPicking(false);
      else return false;
      return true;
    }
    if (typing) return false;
    const arrow = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
    if (S.menuOpen && arrow) {
      const items = [...root.querySelectorAll('.menu .mi')];
      items[(items.indexOf(root.activeElement) + arrow + items.length) % items.length].focus({ preventScroll: true });
      return true;
    }
    const act = e.target === host && el ? el.dataset.act : null;
    if (act === 'peek' && (e.key === ' ' || e.key === 'Enter')) { setPeek(true); return true; }
    if (arrow && S.picking && S.target) { step(-arrow); return true; }
    const tool = Dev.DEV_TOOLS.find(t => t.key.toLowerCase() === e.key.toLowerCase());
    if (tool) { chooseTool(tool.id); return true; }
    return false;
  }
  window.addEventListener('keydown', e => {
    const mine = !!host && e.target === host;
    const el = mine ? root.activeElement : e.target;
    if (!S.on || e.isComposing) { if (mine) e.stopImmediatePropagation(); return; }
    if (onKey(e, el)) { e.preventDefault(); e.stopImmediatePropagation(); return; }
    // Typing a note must not press YouTube's one-key shortcuts.
    if (mine) e.stopImmediatePropagation();
  }, true);

  // Option-click on YouTube's logo turns dev mode on and off. Registered
  // before picking's listeners, so picking can't eat it.
  window.addEventListener('click', e => {
    if (!e.altKey || e.button !== 0 || !(e.target instanceof Element) || !e.target.closest('ytd-topbar-logo-renderer')) return;
    e.preventDefault(); // the browser would download the link
    e.stopImmediatePropagation();
    setDev(!S.on);
  }, true);

  // ── The bitten logo ───────────────────────────────────
  function bite(chomp) {
    const icons = [...document.querySelectorAll('ytd-topbar-logo-renderer #logo-icon')].filter(rendered);
    if (!chomp || reduced() || !icons.length) { setStyle(BITE_ID, Dev.biteCSS(Mark)); return; }
    const squash = (from, to, ms) => icons.forEach(el => animate(el, [{ transform: `scale(${from})` }, { transform: `scale(${to})` }], ms, { easing: EASE }));
    setStyle(BITE_ID, Dev.biteCSS(Mark, { frac: 0.55, crumbs: false }));
    squash(1, 0.95, MS.CHOMP);
    setTimeout(() => {
      if (!S.on) return;
      setStyle(BITE_ID, Dev.biteCSS(Mark, { crumbs: false }));
      squash(0.95, 1, MS.SHOW);
      setTimeout(() => { if (S.on) setStyle(BITE_ID, Dev.biteCSS(Mark)); }, 40);
    }, MS.CHOMP);
  }

  // ── On and off ────────────────────────────────────────
  function paint() {
    if (!host) return;
    const { accent, onAccent } = S.palette;
    host.dataset.theme = document.documentElement.hasAttribute('dark') ? 'dark' : 'light';
    for (const [k, v] of [['--accent', accent], ['--on-accent', onAccent], ['--accent-text-fill', Dev.textFill(accent, onAccent)]]) host.style.setProperty(k, v);
  }
  function mount() {
    host = h('div', { id: HOST_ID });
    root = host.attachShadow({ mode: 'closed' });
    side = h('div', { class: 'side' });
    ui = h('div', { class: 'ui' });
    outline = h('div', { class: 'pick-outline' });
    label = h('div', { class: 'pick-label' });
    card = h('div', { class: 'surface peek-card' });
    tip = h('div', { class: 'tip', role: 'tooltip' });
    root.append(h('style', {}, CSS_TEXT), outline, label, side, ui, card, tip);
    document.documentElement.append(host);
  }
  function setDev(on, { restored = false } = {}) {
    if (S.on === on) return;
    S.on = on;
    store.set(ON_KEY, on ? '1' : '0');
    if (!on) {
      session.abort();
      watchers.forEach(w => w.disconnect());
      for (const t of [flashTimer, drawTimer, tipTimer]) clearTimeout(t);
      drawTimer = 0;
      Object.assign(S, { picking: false, peeking: false, menuOpen: false, trayOpen: false, openRow: null, hot: null, flash: null, target: null, chain: [] });
      for (const id of [HIDE_ID, BITE_ID, CURSOR_ID]) setStyle(id, '');
      clearTags();
      host.remove();
      host = root = ui = side = card = tip = outline = label = null;
      return;
    }
    session = new AbortController();
    mount();
    paint();
    loadPage();
    wireUI(session.signal);
    wirePage(session.signal);
    const page = new MutationObserver(drawSoon);
    page.observe(document.documentElement, { childList: true, subtree: true });
    const theme = new MutationObserver(paint);
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['dark'] });
    watchers = [page, theme];
    applyHide();
    bite(!restored);
    // Turned on by hand, it starts picking. After a reload it doesn't, so the page works as usual.
    if (restored) render(); else toolOf(S.tool).start(api);
    draw();
  }

  const CSS_TEXT = `
:host { all: initial; position: fixed; inset: 0; z-index: 2147483000; pointer-events: none; cursor: default !important;
  --paper: #18181b; --paper-a: rgba(24,24,27,.9); --ink: #f4f4f5; --ink2: #a1a1aa; --ink3: #8b8b94;
  --line: rgba(255,255,255,.07); --line2: rgba(255,255,255,.12); --wash: rgba(255,255,255,.06); --wash2: rgba(255,255,255,.1); --field: rgba(0,0,0,.28);
  --hi: inset 0 1px 0 rgba(255,255,255,.06); --shadow: 0 1px 2px rgba(0,0,0,.3), 0 10px 28px -8px rgba(0,0,0,.6);
  color-scheme: dark; font: 400 13px/1.4 -apple-system, BlinkMacSystemFont, 'Inter', 'Segoe UI', Roboto, sans-serif; color: var(--ink); font-variant-numeric: tabular-nums; }
:host([data-theme="light"]) { --paper: #fff; --paper-a: rgba(255,255,255,.9); --ink: #18181b; --ink2: #52525b; --ink3: #71717a;
  --line: rgba(0,0,0,.06); --line2: rgba(0,0,0,.1); --wash: rgba(0,0,0,.04); --wash2: rgba(0,0,0,.07); --field: rgba(0,0,0,.03);
  --hi: inset 0 1px 0 rgba(255,255,255,.7); --shadow: 0 1px 2px rgba(0,0,0,.06), 0 10px 28px -10px rgba(0,0,0,.22); color-scheme: light; }
*, *::before, *::after { box-sizing: border-box; }
/* No specificity, so each button's own class sets its colour */
:where(button) { font: inherit; color: inherit; }
button, select { cursor: pointer; } input { cursor: text; }
:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
kbd { display: inline-block; min-width: 18px; height: 18px; padding: 0 4px; border: 1px solid var(--line2); border-radius: 5px; background: var(--wash); color: var(--ink2); font: 500 11px/16px ui-monospace, SFMono-Regular, Menlo, monospace; text-align: center; }
/* z-index: 15 outline · 16 label · 20 bar, list, marks · 22 menu · 24 preview · 26 tooltip */
.surface { position: absolute; z-index: 20; pointer-events: auto; background: var(--paper-a); -webkit-backdrop-filter: blur(16px) saturate(1.4); backdrop-filter: blur(16px) saturate(1.4); border: 1px solid var(--line2); box-shadow: var(--hi), var(--shadow); }
.ic { width: 15px; height: 15px; flex: none; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.ic.more { stroke-width: 3; }
.q { display: inline-flex; align-items: center; gap: 7px; height: 32px; padding: 0 10px; border: 0; border-radius: 8px; background: none; color: var(--ink2); font-weight: 500; white-space: nowrap; user-select: none; -webkit-user-select: none; }
.q:hover:not(:disabled), .q[aria-expanded="true"] { background: var(--wash); color: var(--ink); }
.q:disabled, .primary:disabled { opacity: .35; cursor: default; }
.q .chev { width: 12px; height: 12px; color: var(--ink3); stroke-width: 2; }
.q.icon { width: 32px; padding: 0; justify-content: center; }
.q.sm { width: 28px; height: 28px; border-radius: 7px; }
.q[data-held="true"] { background: var(--ink) !important; color: var(--paper) !important; }
.primary { height: 32px; padding: 0 13px; border: 0; border-radius: 8px; background: var(--accent-text-fill, var(--accent)); color: var(--on-accent); font-weight: 600; white-space: nowrap; }
.primary:hover:not(:disabled) { filter: brightness(1.05); }
.link { height: 26px; padding: 0 8px; border: 0; border-radius: 6px; background: none; color: var(--ink2); font-size: 12.5px; font-weight: 500; }
.link:hover { background: var(--wash); color: var(--ink); }
.bar { left: var(--cx, 50%); bottom: 16px; transform: translateX(-50%); display: flex; align-items: center; gap: 2px; padding: 5px; border-radius: 13px; white-space: nowrap; }
.bar .mark { display: grid; place-items: center; width: 28px; height: 32px; }
.bar .sep { width: 1px; height: 18px; background: var(--line2); margin: 0 5px; }
.bar .tool, .bar .count, .bar .pick-t[aria-pressed="true"] { color: var(--ink); }
.bar .dot { width: 7px; height: 7px; border-radius: 50%; background: var(--ink3); }
.bar .pick-t[aria-pressed="true"] .dot { background: var(--accent); }
.bar .count .n { min-width: 9px; text-align: right; }
.bar .count[aria-expanded="true"] .chev { transform: rotate(180deg); }
.menu { z-index: 22; bottom: 68px; width: 236px; padding: 4px; border-radius: 11px; transform-origin: 0 100%; }
.mi { display: flex; align-items: center; gap: 10px; width: 100%; height: 34px; padding: 0 8px; border: 0; border-radius: 7px; background: none; text-align: left; color: var(--ink); font-weight: 500; }
.mi:hover, .mi:focus-visible { background: var(--wash2); outline: none; }
.mi .ic { color: var(--ink2); } .mi .grow { flex: 1; } .mi .tick { width: 14px; height: 14px; color: var(--ink); }
.mf { display: flex; align-items: center; gap: 6px; margin: 4px -4px -4px; padding: 7px 12px 8px; border-top: 1px solid var(--line); color: var(--ink3); font-size: 12px; }
.tray { left: clamp(8px, calc(var(--cx, 50%) - 200px), calc(100% - 408px)); bottom: 68px; width: 400px; max-width: calc(100% - 16px); max-height: min(340px, calc(100% - 140px)); border-radius: 13px; display: flex; flex-direction: column; transform-origin: 50% 100%; }
.tray-h { display: flex; align-items: center; gap: 8px; min-height: 40px; padding: 10px 8px 4px 14px; flex: none; }
.tray-h .t { font-weight: 600; } .tray-h .n { color: var(--ink3); } .tray-h .grow { flex: 1; }
.rows { list-style: none; margin: 0; padding: 2px 4px 4px; overflow: auto; min-height: 0; overscroll-behavior: contain; }
.row-main { display: flex; align-items: center; gap: 6px; height: 38px; padding: 0 4px 0 10px; border-radius: 8px; }
.row.hot .row-main, .row.open .row-main { background: var(--wash); }
.go { flex: 1; min-width: 0; display: flex; align-items: center; gap: 8px; height: 100%; padding: 0; border: 0; background: none; text-align: left; }
.name { color: var(--ink); font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
.kind { color: var(--ink3); white-space: nowrap; flex: none; }
.tag { flex: none; max-width: 120px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding: 1px 7px; border-radius: 6px; background: var(--wash2); color: var(--ink2); font-size: 11.5px; font-weight: 500; }
.acts { display: flex; opacity: 0; } .row.hot .acts, .row:focus-within .acts, .row.open .acts { opacity: 1; } .acts .ic { width: 14px; height: 14px; }
.opts { display: grid; grid-template-columns: 58px 1fr; gap: 8px 10px; align-items: center; padding: 8px 10px 12px; }
.ol { color: var(--ink3); font-size: 12px; }
.opts select, .p-in { height: 28px; width: 100%; padding: 0 8px; border: 1px solid var(--line2); border-radius: 7px; background: var(--field); color: var(--ink); font: inherit; font-size: 12.5px; }
.seg { display: inline-flex; padding: 2px; gap: 2px; border-radius: 8px; background: var(--wash); justify-self: start; }
.seg button { height: 24px; padding: 0 9px; border: 0; border-radius: 6px; background: none; color: var(--ink2); font-size: 12.5px; font-weight: 500; }
.seg button[aria-pressed="true"] { background: var(--paper); color: var(--ink); box-shadow: 0 1px 2px rgba(0,0,0,.2); }
.empty { padding: 2px 14px 14px; color: var(--ink2); text-wrap: pretty; } .empty .link { color: var(--ink); }
.peek-card { z-index: 24; width: 256px; padding: 10px; border-radius: 12px; pointer-events: none; visibility: hidden; }
.peek-card.on { visibility: visible; }
.pk { display: flex; justify-content: space-between; gap: 8px; margin: 0 0 8px; color: var(--ink3); font-size: 11.5px; }
.thumbs { display: grid; gap: 4px; } .thumbs img { display: block; width: 100%; object-fit: cover; border-radius: 6px; background: var(--wash2); }
.tt { margin-top: 8px; font-weight: 500; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; text-wrap: pretty; }
.ts { margin-top: 2px; color: var(--ink2); font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.go-hint { margin-top: 8px; color: var(--ink3); font-size: 11.5px; }
.tip { position: absolute; z-index: 26; display: flex; align-items: center; gap: 8px; padding: 5px 8px; border-radius: 7px; background: var(--ink); color: var(--paper); font-size: 12px; font-weight: 500; white-space: nowrap; visibility: hidden; }
.tip.on { visibility: visible; } .tip kbd { background: transparent; border-color: color-mix(in srgb, var(--paper) 30%, transparent); color: inherit; opacity: .75; }
.ruler { position: absolute; z-index: 20; top: ${SIDE_TOP}px; bottom: ${SIDE_BOTTOM}px; right: 3px; width: 16px; pointer-events: auto; cursor: pointer; touch-action: none; }
.ruler::before { content: ""; position: absolute; top: 0; bottom: 0; right: 4px; width: 6px; border-radius: 3px; background: var(--wash); }
.thumb { position: absolute; right: 4px; width: 6px; border-radius: 3px; background: var(--wash2); box-shadow: inset 0 0 0 1px var(--line2); }
.ruler .tick { position: absolute; right: 2px; width: 10px; height: 3px; margin-top: -1.5px; border-radius: 2px; background: var(--accent); }
.ruler .tick::after { content: ""; position: absolute; inset: -5px -3px; }
.has-hot .tick:not(.hot) { opacity: .3; }
.pick-outline { position: absolute; z-index: 15; border: 2px solid var(--accent); border-radius: 6px; background: color-mix(in srgb, var(--accent) 10%, transparent); display: none; }
.pick-label { position: absolute; z-index: 16; display: none; padding: 4px 8px; border-radius: 7px; background: var(--ink); color: var(--paper); font-size: 12px; font-weight: 500; white-space: nowrap; box-shadow: var(--shadow); }
.pick-label i { font-style: normal; opacity: .65; }
`;

  // The accent chosen in the popup.
  function readAccent(stored) {
    S.palette = Core.paletteFor(Core.readSettings(stored || {}).accent);
    paint();
    if (S.on) { render(); applyHide(); }
  }
  try {
    chrome.storage.local.get(null, readAccent);
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && Core.STORAGE.ACCENT in changes) chrome.storage.local.get(null, readAccent);
    });
  } catch (_) { /* the default accent */ }

  if (store.get(ON_KEY) === '1') setDev(true, { restored: true });
})();
