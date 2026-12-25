(function () {
  'use strict';

  // Shared pure logic from lib/core.js (listed before this file in manifest.json).
  const Core = globalThis.ByteCore;

  // ── Constants ─────────────────────────────────────────

  const STYLE_ID        = 'byte-style';
  const GRID_STYLE_ID   = 'byte-grid-style';
  const THUMB_STYLE_ID  = 'byte-thumb-style';
  const PROMO_STYLE_ID  = 'byte-promo-style';
  const HIGHLIGHT_STYLE_ID = 'byte-highlight';
  const INSIGHT_CSS_ID  = 'byte-insight-css';
  const INSIGHT_BAR_ID  = 'byte-insight';
  const PROCESSED_ATTR  = 'data-byte-seen';
  const LIST_STYLE_ID   = 'byte-list-style';
  const TITLES_STYLE_ID = 'byte-titles-style';
  const SORT_STYLE_ID   = 'byte-sort-style';
  const GHOST_STYLE_ID  = 'byte-ghost-style';
  const STORAGE         = Core.STORAGE;

  // ── State ─────────────────────────────────────────────

  let settings         = Core.readSettings({});
  let comparing        = false; // set by the popup's compare hold (Task 4)
  let highlight        = null;  // feature id the popup is hovering, or null
  let state            = Core.effectiveState(settings, { comparing });
  let sessionBlocked   = 0;
  let observer         = null;
  let insightKey       = '';    // last HTML written to the channel bar
  let insightExpanded  = false; // channel bar panel open; reset on navigation
  let onesExpanded     = false; // its one-video names open; reset on navigation
  let barBusy          = false; // the channel bar is animating: hold its re-renders
  let pageHealth       = Core.emptyHealth(); // this page visit's health checks; reset on navigation
  let shortsCssTicks   = 0;     // observer ticks since the Shorts CSS went in (the shorts check waits for one)

  // One <style id="byte-…"> per visual feature; css null = off. No-op writes skipped.
  function setStyle(id, css) {
    let el = document.getElementById(id);
    if (css === null) { if (el) el.remove(); return; }
    if (!el) {
      el = document.createElement('style');
      el.id = id;
      (document.head || document.documentElement).appendChild(el);
    }
    if (el.textContent !== css) el.textContent = css;
  }

  // ── Shorts blocking ───────────────────────────────────

  const SELECTORS = Core.SHORTS_SELECTORS;

  const CSS_RULE = Core.buildShortsCSS();

  function injectCSS() {
    if (document.getElementById(STYLE_ID)) return;
    shortsCssTicks = 0;
    const el = document.createElement('style');
    el.id = STYLE_ID;
    el.textContent = CSS_RULE;
    (document.head || document.documentElement).appendChild(el);
  }

  function removeCSS() {
    const el = document.getElementById(STYLE_ID);
    if (el) el.remove();
    shortsCssTicks = 0;
  }

  function countNewElements() {
    if (!state.hideShorts) return;
    let newCount = 0;
    for (const sel of SELECTORS) {
      try {
        document.querySelectorAll(`${sel}:not([${PROCESSED_ATTR}])`).forEach(el => {
          el.setAttribute(PROCESSED_ATTR, '1');
          newCount++;
        });
      } catch (_) {}
    }
    if (newCount === 0) return;
    sessionBlocked += newCount;
    chrome.storage.local.get(STORAGE.COUNT, data => {
      chrome.storage.local.set({ [STORAGE.COUNT]: (data[STORAGE.COUNT] || 0) + newCount });
    });
  }

  // ── Promo sections ────────────────────────────────────

  // Hidden via CSS only and kept out of SELECTORS so they don't count as blocked.
  const PROMO_SELECTORS = Core.PROMO_SELECTORS.join(',\n');

  function applyPromoStyle(enabled) {
    let el = document.getElementById(PROMO_STYLE_ID);
    if (!enabled) {
      if (el) el.remove();
      return;
    }
    if (!el) {
      el = document.createElement('style');
      el.id = PROMO_STYLE_ID;
      el.textContent = PROMO_SELECTORS + ' { display: none !important; }';
      (document.head || document.documentElement).appendChild(el);
    }
  }

  // ── Grid density ──────────────────────────────────────

  function removeGridStyle() {
    const el = document.getElementById(GRID_STYLE_ID);
    if (el) el.remove();
  }

  function applyGridStyle(n) {
    let el = document.getElementById(GRID_STYLE_ID);
    if (!el) {
      el = document.createElement('style');
      el.id = GRID_STYLE_ID;
      (document.head || document.documentElement).appendChild(el);
    }
    const css = Core.buildGridCSS(n);
    if (el.textContent !== css) el.textContent = css;
  }

  // ── Load-more skeletons (KIV-11) ──────────────────────
  // The skeletons finish the grid's last row, then add one full row: BYTE's
  // own block of copies of YouTube's skeleton card, inside the load-more
  // element, which is pulled up by the last row's height (Core.ghostPlan,
  // Core.buildGhostCSS). Nothing is added to #contents or to YouTube's own
  // skeleton list. Anything unexpected leaves YouTube's skeletons as they are.

  let ghostWatch   = null; // ResizeObserver on a card of the last row
  let ghostWatched = null;
  const ghostResync = debounce(() => syncGhostCards(), 120);

  function syncGhostCards() {
    const columns = state.gridColumns;
    const pulls = [];
    let watch = null;
    for (const cont of document.querySelectorAll(Core.GHOST_SELECTORS.continuation)) {
      let plan = null;
      try { plan = state.listView || columns !== null ? ghostLayout(cont, columns) : null; } catch (_) { plan = null; }
      if (!plan) { clearGhosts(cont); continue; }
      renderGhosts(cont, plan);
      if (plan.pull) { pulls.push(plan.pull); watch = watch || plan.lastCard; }
    }
    setStyle(GHOST_STYLE_ID, state.listView || columns !== null ? Core.buildGhostCSS(pulls) : null);
    watchGhostRow(watch);
  }

  // What the skeletons need: the last row's card count and height, and
  // YouTube's own skeleton list to copy from. Layout boxes (offset*), so a
  // running FLIP transform is not measured. In List view: a screen of rows.
  function ghostLayout(cont, columns) {
    const S = Core.GHOST_SELECTORS;
    if (!cont.offsetHeight) return null; // on a page that isn't showing
    const holder = cont.querySelector(`:scope > ${S.holder}`);
    const host = holder && !holder.hidden && holder.querySelector(`:scope > ${S.host}`);
    if (!host || host.matches(S.shortsHost)) return null;
    if (state.listView) return { list: true, pull: 0, holder };
    const grid = host.firstElementChild;
    const template = grid && grid.firstElementChild;
    if (!template) return null;

    // Sorted, the last one on the page is not the last in YouTube's order.
    const items = seenOrder([...cont.parentElement.children].filter(el => el !== cont && el.offsetHeight)).reverse();
    const last = items[0];
    let partial = 0, line = 0;
    if (last && last.matches(S.card)) {
      const top = last.offsetTop;
      for (const el of items) {
        if (!el.matches(S.card) || el.offsetTop !== top) break;
        const cs = getComputedStyle(el);
        line = Math.max(line, el.offsetHeight + parseFloat(cs.marginTop) + parseFloat(cs.marginBottom));
        partial++;
      }
    }
    const plan = Core.ghostPlan({ partial, columns });
    if (!plan) return null;
    return { ...plan, pull: plan.spacers ? Math.round(line) : 0, lastCard: last, holder, host, grid, template };
  }

  function renderGhosts(cont, plan) {
    const key = plan.list ? 'list' : `${plan.spacers}/${plan.ghosts}`;
    let block = plan.holder.querySelector(`:scope > .${Core.GHOST_BLOCK}`);
    if (!block || block.getAttribute('data-plan') !== key) {
      // YouTube's own classes on plain copies: the same look, theme and shimmer.
      const next = document.createElement('div');
      next.className = plan.list ? `${Core.GHOST_BLOCK} ${Core.GHOST_LIST}` : `${plan.host.className} ${Core.GHOST_BLOCK}`;
      next.setAttribute('data-plan', key);
      next.setAttribute('aria-hidden', 'true');
      if (plan.list) next.append(...Core.GHOST_ROWS.map(ghostRow)); else next.appendChild(ghostGrid(plan));
      if (block) block.replaceWith(next); else plan.holder.appendChild(next);
    }
    const pull = String(plan.pull);
    if (cont.getAttribute(Core.GHOST_ATTR) !== pull) cont.setAttribute(Core.GHOST_ATTR, pull);
  }

  function ghostRow(width) {
    const row = el('div', null, [el('i'), el('i'), el('i'), el('i'), el('i')]);
    row.firstChild.style.setProperty('width', `${width}%`);
    return row;
  }

  function ghostGrid(plan) {
    const grid = plan.grid.cloneNode(false);
    for (let i = 0; i < plan.spacers + plan.ghosts; i++) {
      const card = plan.template.cloneNode(true);
      card.classList.add(Core.GHOST_CARD);
      if (i < plan.spacers) card.classList.add(Core.GHOST_SPACER);
      grid.appendChild(card);
    }
    return grid;
  }

  function clearGhosts(cont) {
    const block = cont.querySelector(`.${Core.GHOST_BLOCK}`);
    if (block) block.remove();
    if (cont.hasAttribute(Core.GHOST_ATTR)) cont.removeAttribute(Core.GHOST_ATTR);
  }

  // The last row's height changes without a DOM change: a resize, the
  // sidebar, a card that renders late (content-visibility). Measure again.
  function watchGhostRow(el) {
    if (el === ghostWatched) return;
    ghostWatched = el;
    if (ghostWatch) ghostWatch.disconnect();
    if (!el || typeof ResizeObserver !== 'function') return;
    if (!ghostWatch) ghostWatch = new ResizeObserver(() => ghostResync());
    ghostWatch.observe(el);
  }

  // ── List view and calm titles ─────────────────────────
  // List view is CSS (Core.buildListCSS); its rows only need how much of a
  // video is left. Calm titles puts its words in an attribute that CSS shows
  // (Core.buildTitlesCSS). YouTube reuses a card for another video when the
  // topic changes, so both are worked out again before the next frame whenever
  // the page changes: a card never shows another video's title or time.

  const LIST = Core.LIST_SELECTORS;
  const TITLES = Core.TITLE_LINKS.join(',');
  const calmed = new WeakMap(); // title link -> [YouTube's text, ours or null]
  let cardWatch = null;
  let cardFrame = 0;

  function applyListStyle(on) {
    setStyle(LIST_STYLE_ID, on ? Core.buildListCSS() : null);
    if (on) return;
    document.getElementById(Core.LIST_HEAD_ID)?.remove();
    for (const name of [Core.LEFT_ATTR, Core.DONE_ATTR, Core.CELL_ATTR]) document.querySelectorAll(`[${name}]`).forEach(el => el.removeAttribute(name));
  }

  function applyTitlesStyle(on) {
    setStyle(TITLES_STYLE_ID, on ? Core.buildTitlesCSS() : null);
    if (!on) document.querySelectorAll(`[${Core.TITLE_ATTR}]`).forEach(el => el.removeAttribute(Core.TITLE_ATTR));
  }

  function setAttr(el, name, value) {
    if (value === null) { if (el.hasAttribute(name)) el.removeAttribute(name); }
    else if (el.getAttribute(name) !== value) el.setAttribute(name, value);
  }

  function syncTitles() {
    for (const link of activePage().querySelectorAll(TITLES)) {
      const text = link.querySelector(':scope > span, :scope > yt-formatted-string')?.textContent || '';
      let known = calmed.get(link);
      if (!known || known[0] !== text) {
        const ours = globalThis.ByteTitles.calm(text);
        calmed.set(link, known = [text, ours && ours !== text.replace(/\s+/g, ' ').trim() ? ours : null]);
      }
      setAttr(link, Core.TITLE_ATTR, known[1]);
    }
  }

  // Seconds, and how much of them was watched (percent, or 0).
  function cardLength(card) {
    return {
      seconds: Core.parseLength(card.querySelector(LIST.length)?.textContent),
      percent: parseFloat(card.querySelector(LIST.watched)?.style.width) || 0,
    };
  }

  // The columns' names, beside #contents (never in it). Only over a feed of
  // videos: a page of shelves (Podcasts) starts with a shelf's own heading.
  function syncListHead() {
    const contents = activePage().querySelector(LIST.contents);
    const kids = contents ? [...contents.children] : [];
    const show = feedCards().length > 0 || (kids.length > 0 && !kids.some(k => k.matches('ytd-rich-section-renderer')));
    let head = document.getElementById(Core.LIST_HEAD_ID);
    if (!show) { if (head) head.remove(); return; }
    if (!head) head = el('div', { id: Core.LIST_HEAD_ID, 'aria-hidden': 'true' }, [el('div', null, Core.LIST_HEAD.map(name => el('span', null, [name])))]);
    if (head.nextElementSibling !== contents) contents.before(head);
  }

  function syncListCells() {
    for (const card of activePage().querySelectorAll(LIST.card)) {
      for (const text of card.querySelectorAll('.ytContentMetadataViewModelMetadataText')) {
        setAttr(text, Core.CELL_ATTR, text.querySelector('a') ? null : Core.listCell(text.textContent));
      }
      const badge = card.querySelector(LIST.length);
      if (!badge) continue;
      const { seconds, percent } = cardLength(card);
      const left = Core.timeLeft(seconds, percent);
      setAttr(badge, Core.LEFT_ATTR, left);
      setAttr(card, Core.DONE_ATTR, left === 'Watched' ? '' : null);
    }
  }

  function syncCards() {
    if (cardFrame) cancelAnimationFrame(cardFrame);
    cardFrame = 0;
    try {
      if (state.calmTitles) syncTitles();
      if (state.listView) { syncListHead(); syncListCells(); syncGhostCards(); }
    } catch (_) { /* fail safe: YouTube's own titles and lengths */ }
  }

  function watchCards(on) {
    if (on === !!cardWatch) return;
    if (!on) { cardWatch.disconnect(); cardWatch = null; if (cardFrame) cancelAnimationFrame(cardFrame); cardFrame = 0; return; }
    // At most once a frame, before it is painted. Attributes aren't watched, so our own writes don't count.
    cardWatch = new MutationObserver(() => { if (!cardFrame) cardFrame = requestAnimationFrame(syncCards); });
    cardWatch.observe(document.documentElement, { childList: true, characterData: true, subtree: true });
  }

  // ── Channel insight bar ───────────────────────────────

  // One quiet row (counts, share strip, callout, hairline chevron) that is a
  // single button, and a panel with the ranked list. Colours come from
  // YouTube's own theme variables (dark fallbacks), so the bar matches both of
  // YouTube's themes. The accent appears only on loop slices, loop names and
  // the rings of loop avatars. Port of design/reviews round 3 (toggle 3,
  // callout 1, one-video option 2) and round 2 (strip, A1 list).
  const INSIGHT_CSS = `
    #byte-insight {
      --byte-ink: var(--yt-sys-color-baseline--text-primary, #f1f1f1);
      --byte-ink2: var(--yt-sys-color-baseline--text-secondary, #aaa);
      --byte-line: var(--yt-sys-color-baseline--outline, rgba(255,255,255,.1));
      --byte-bg: var(--yt-sys-color-baseline--base-background, #0f0f0f);
      --byte-raised: var(--yt-sys-color-baseline--additive-background, rgba(255,255,255,.1));
      --byte-ink3: color-mix(in srgb, var(--byte-ink2) 70%, var(--byte-bg));
      --byte-tint: color-mix(in srgb, var(--byte-ink) 7%, transparent);
      --byte-tint2: color-mix(in srgb, var(--byte-ink) 12%, transparent);
      --byte-ring: var(--byte-accent);
      --byte-ease: cubic-bezier(.2, .8, .2, 1);
      /* The tooltip's containing block. */
      position: relative;
      box-sizing: border-box;
      /* Full width even where the grid's parent centres its children. */
      align-self: stretch;
      width: 100%;
      padding: 12px calc(var(--ytd-rich-grid-gutter-margin, 16px) + var(--ytd-rich-grid-item-margin, 16px) / 2);
      font: 400 13px/18px -apple-system, BlinkMacSystemFont, Inter, 'Segoe UI', Roboto, sans-serif;
      color: var(--byte-ink2);
    }
    html:not([dark]) #byte-insight {
      --byte-ring: color-mix(in srgb, var(--byte-accent) 82%, #000);
      --byte-tint: color-mix(in srgb, var(--byte-ink) 5%, transparent);
      --byte-tint2: color-mix(in srgb, var(--byte-ink) 9%, transparent);
    }
    #byte-insight:empty { display: none; }
    #byte-insight .byte-ib-row { position: relative; display: flex; align-items: center; gap: 4px; }
    #byte-insight[data-sorting] { z-index: 3; }
    #byte-insight .byte-ib-row .byte-ib-toggle { flex: 1 1 0; width: auto; min-width: 0; margin-right: 0; }
    /* Sort: 28px tall in a 22px row, so the bar keeps its height. */
    #byte-insight .byte-sort {
      flex: none;
      display: inline-flex;
      align-items: center;
      gap: 8px;
      height: 28px;
      margin: -3px -8px -3px 0;
      padding: 0 8px;
      border: 0;
      border-radius: 8px;
      background: none;
      color: var(--byte-ink);
      font: inherit;
      font-weight: 600;
      white-space: nowrap;
      cursor: pointer;
      outline: none;
    }
    #byte-insight .byte-sort[hidden] { display: none; }
    #byte-insight .byte-sort:hover, #byte-insight .byte-sort[aria-expanded="true"] { background: var(--byte-tint); }
    #byte-insight .byte-sort:active { background: var(--byte-tint2); }
    #byte-insight .byte-sort:focus-visible { box-shadow: 0 0 0 2px var(--byte-ink); }
    #byte-insight .byte-sort svg { display: block; width: 14px; height: 14px; fill: currentColor; }
    /* The dot: another order than YouTube's. The button never changes size. */
    #byte-insight .byte-sort-ic { position: relative; }
    #byte-insight .byte-sort-ic::after {
      content: "";
      position: absolute;
      top: -4px;
      right: -4px;
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: var(--byte-ring);
      box-shadow: 0 0 0 2px var(--byte-bg);
      transform: scale(.4);
      opacity: 0;
      transition: transform 260ms cubic-bezier(.34, 1.4, .64, 1), opacity 120ms ease;
    }
    #byte-insight .byte-sort[data-sorted] .byte-sort-ic::after { transform: none; opacity: 1; }
    #byte-insight .byte-sort-menu {
      position: absolute;
      z-index: 9;
      top: calc(100% + 6px);
      right: -8px;
      box-sizing: border-box;
      width: 216px;
      padding: 6px;
      border-radius: 14px;
      background: color-mix(in srgb, var(--byte-ink) 6%, var(--byte-bg));
      box-shadow: 0 0 0 1px var(--byte-line), 0 18px 44px -14px rgba(0, 0, 0, .55);
      transform-origin: calc(100% - 40px) 0;
    }
    html:not([dark]) #byte-insight .byte-sort-menu { background: var(--byte-bg); }
    #byte-insight .byte-sort-menu button {
      display: flex;
      align-items: center;
      justify-content: space-between;
      width: 100%;
      height: 36px;
      padding: 0 10px;
      border: 0;
      border-radius: 8px;
      background: none;
      color: var(--byte-ink);
      font: inherit;
      font-size: 14px;
      text-align: left;
      cursor: pointer;
      outline: none;
    }
    #byte-insight .byte-sort-menu button:is(:hover, :focus-visible) { background: var(--byte-tint2); }
    #byte-insight .byte-sort-menu button:focus-visible { box-shadow: inset 0 0 0 2px var(--byte-ink); }
    #byte-insight .byte-sort-menu button[aria-checked="true"] { font-weight: 500; }
    #byte-insight .byte-sort-menu button[aria-checked="true"]::after { content: "✓" / ""; }
    #byte-insight .byte-sort-say { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
    @media (max-width: 820px) { #byte-insight .byte-sort-t { display: none; } }

    /* The row is the button: 22px tall, 8px of air either side; tints on hover. */
    #byte-insight .byte-ib-toggle {
      display: flex;
      align-items: center;
      gap: 14px;
      box-sizing: border-box;
      width: calc(100% + 16px);
      height: 22px;
      margin: 0 -8px;
      padding: 0 8px;
      border: 0;
      border-radius: 6px;
      background: transparent;
      color: inherit;
      font: inherit;
      text-align: left;
      cursor: pointer;
      outline: none;
      transition: background-color 150ms var(--byte-ease), box-shadow 150ms var(--byte-ease);
    }
    #byte-insight .byte-ib-toggle:hover { background: var(--byte-tint); }
    #byte-insight .byte-ib-toggle:active { background: var(--byte-tint2); }
    #byte-insight .byte-ib-toggle:focus-visible { box-shadow: 0 0 0 2px var(--byte-ink); }
    #byte-insight .byte-ib-summary {
      flex: none;
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }
    #byte-insight .byte-ib-summary strong { color: var(--byte-ink); font-weight: 600; }

    /* The share strip grows to fill the row, so the callout sits by the chevron. */
    #byte-insight .byte-ib-strip {
      --byte-m1: 74%;
      --byte-m2: 50%;
      --byte-me: 24%;
      flex: 1 1 0;
      min-width: 48px;
      display: flex;
      gap: 2px;
      height: 8px;
      overflow-x: clip;
    }
    #byte-insight .byte-seg {
      position: relative;
      flex: 1 1 0;
      min-width: 3px;
      border-radius: 1.5px;
      background: var(--byte-c);
      transition: background-color 200ms var(--byte-ease), transform 150ms var(--byte-ease);
    }
    #byte-insight .byte-seg::after { content: ""; position: absolute; inset: -7px -1px; }
    #byte-insight .byte-seg:first-child { border-top-left-radius: 4px; border-bottom-left-radius: 4px; }
    #byte-insight .byte-seg:last-child { border-top-right-radius: 4px; border-bottom-right-radius: 4px; }
    #byte-insight .byte-seg:hover { transform: scaleY(1.6); }
    #byte-insight .byte-c-loop { --byte-c: var(--byte-ring); }
    #byte-insight .byte-c-g1 { --byte-c: color-mix(in srgb, var(--byte-ink2) var(--byte-m1), var(--byte-bg)); }
    #byte-insight .byte-c-g2 { --byte-c: color-mix(in srgb, var(--byte-ink2) var(--byte-m2), var(--byte-bg)); }
    #byte-insight .byte-c-else { --byte-c: color-mix(in srgb, var(--byte-ink2) var(--byte-me), var(--byte-bg)); }

    /* The callout. Counts live in the tooltip. The extra 4px below keeps the
       loop names' underline inside the clip. */
    #byte-insight .byte-ib-callout {
      flex: 0 1 auto;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      line-height: 22px;
      padding-bottom: 4px;
      margin-bottom: -4px;
    }
    #byte-insight .byte-nm,
    #byte-insight .byte-more { color: var(--byte-ink); font-weight: 600; font-variant-numeric: tabular-nums; }
    #byte-insight .byte-nm.is-loop {
      text-decoration-line: underline;
      text-decoration-thickness: 2px;
      text-decoration-color: var(--byte-ring);
      text-underline-offset: 5px;
      transition: text-decoration-color 350ms var(--byte-ease);
    }

    /* Chevrons: no circle, text colour, text height. */
    #byte-insight .byte-chv {
      flex: none;
      display: inline-grid;
      place-items: center;
      width: 14px;
      height: 14px;
      margin-left: auto;
      color: var(--byte-ink2);
      transition: color 150ms var(--byte-ease), transform 150ms var(--byte-ease);
    }
    #byte-insight .byte-cv {
      display: block;
      width: 14px;
      height: 14px;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.35;
      stroke-linecap: round;
      stroke-linejoin: round;
      transition: transform 200ms var(--byte-ease);
    }
    #byte-insight [aria-expanded="true"] > .byte-chv .byte-cv { transform: rotate(180deg); transition-duration: 280ms; }
    #byte-insight .byte-ib-toggle:hover .byte-chv,
    #byte-insight .byte-ib-toggle[aria-expanded="true"] .byte-chv,
    #byte-insight .byte-ib-ones-btn:hover .byte-chv { color: var(--byte-ink); }
    #byte-insight .byte-ib-toggle:active .byte-chv,
    #byte-insight .byte-ib-ones-btn:active .byte-chv { transform: translateY(1px); }

    /* The panel follows data-expanded (cleared only when the fold ends); the
       toggles follow aria-expanded (flipped at once). Its clip box leaves 16px
       either side, so hover and focus never get cut while it moves. */
    #byte-insight:not([data-expanded]) .byte-ib-rest { display: none; }
    #byte-insight .byte-ib-rest { margin: 0 -16px; padding: 14px 16px 6px; }

    /* A1: rank · avatar · name · count, in up to four columns. */
    #byte-insight .byte-ib-rank { columns: 4 220px; column-gap: 20px; margin: 0 -8px; }
    #byte-insight .byte-rk {
      display: grid;
      grid-template-columns: 20px 22px minmax(0, 1fr) auto;
      align-items: center;
      gap: 10px;
      box-sizing: border-box;
      height: 30px;
      padding: 0 10px 0 6px;
      border-radius: 8px;
      break-inside: avoid;
      color: var(--byte-ink);
      text-decoration: none;
      outline: none;
    }
    #byte-insight .byte-rk:hover { background: var(--byte-raised); }
    #byte-insight .byte-rk:focus-visible { box-shadow: inset 0 0 0 1.5px var(--byte-ink); }
    #byte-insight .byte-rk-n { font-size: 11.5px; color: var(--byte-ink3); text-align: right; font-variant-numeric: tabular-nums; }
    #byte-insight .byte-rk-name { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    #byte-insight .byte-rk-c { color: var(--byte-ink2); font-size: 12.5px; font-variant-numeric: tabular-nums; }
    #byte-insight .byte-rk.is-loop .byte-rk-c { color: var(--byte-ink); font-weight: 600; }

    #byte-insight .byte-av { display: inline-grid; width: 22px; height: 22px; border-radius: 50%; }
    #byte-insight .byte-av-img {
      display: block;
      box-sizing: border-box;
      width: 100%;
      height: 100%;
      border-radius: 50%;
      object-fit: cover;
      background: var(--byte-raised);
      transition: box-shadow 350ms var(--byte-ease);
    }
    #byte-insight .byte-av.is-loop .byte-av-img { box-shadow: 0 0 0 2px var(--byte-bg), 0 0 0 3.5px var(--byte-ring); }
    /* No picture: two letters on a soft tint taken from the name. */
    #byte-insight .byte-av-mono {
      display: grid;
      place-items: center;
      font-size: 8px;
      font-weight: 600;
      letter-spacing: .01em;
      background: hsl(var(--byte-h) 26% 24%);
      color: hsl(var(--byte-h) 45% 82%);
    }
    html:not([dark]) #byte-insight .byte-av-mono {
      background: hsl(var(--byte-h) 55% 92%);
      color: hsl(var(--byte-h) 38% 32%);
    }
    ${Array.from({ length: Core.MONO_HUES }, (_, i) => `#byte-insight .byte-h${i} { --byte-h: ${Math.round(i * 360 / Core.MONO_HUES)}; }`).join('\n    ')}

    /* One-video channels: the count unfolds a names-only list. */
    #byte-insight .byte-ib-ones { display: flex; align-items: center; min-height: 32px; }
    #byte-insight .byte-ib-rank + .byte-ib-ones { margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--byte-line); }
    #byte-insight .byte-ib-ones-btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      height: 22px;
      margin: 0 -8px;
      padding: 0 8px;
      border: 0;
      border-radius: 6px;
      background: none;
      color: var(--byte-ink2);
      font: inherit;
      white-space: nowrap;
      cursor: pointer;
      outline: none;
      transition: background-color 150ms var(--byte-ease), color 150ms var(--byte-ease), box-shadow 150ms var(--byte-ease);
    }
    #byte-insight .byte-ib-ones-btn strong { color: var(--byte-ink); font-weight: 600; font-variant-numeric: tabular-nums; }
    #byte-insight .byte-ib-ones-btn .byte-chv { margin-left: 0; }
    #byte-insight .byte-ib-ones-btn:hover { background: var(--byte-tint); color: var(--byte-ink); }
    #byte-insight .byte-ib-ones-btn:active { background: var(--byte-tint2); }
    #byte-insight .byte-ib-ones-btn:focus-visible { box-shadow: 0 0 0 2px var(--byte-ink); }
    #byte-insight:not([data-ones]) .byte-ib-ones-cols { display: none; }
    #byte-insight .byte-ib-ones-cols { margin: 0 -8px; padding: 8px 8px 2px; }
    #byte-insight .byte-ib-ones-cols ul { list-style: none; margin: 0; padding: 0; column-width: 168px; column-gap: 28px; }
    #byte-insight .byte-ib-ones-cols li { font-size: 12.5px; line-height: 24px; break-inside: avoid; }
    #byte-insight .byte-ib-ones-cols a {
      display: inline-block;
      max-width: 100%;
      vertical-align: top;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      border-radius: 3px;
      color: var(--byte-ink2);
      text-decoration: none;
      outline: none;
    }
    #byte-insight .byte-ib-ones-cols a:hover { color: var(--byte-ink); }
    #byte-insight .byte-ib-ones-cols a:focus-visible { box-shadow: 0 0 0 1.5px var(--byte-ink); }

    /* The one tooltip, placed by content.js inside the bar's width. */
    #byte-insight .byte-tip {
      position: absolute;
      left: 0;
      top: 0;
      z-index: 2100;
      pointer-events: none;
      padding: 5px 8px;
      border-radius: 6px;
      background: rgba(28, 28, 28, .94);
      color: #fff;
      box-shadow: 0 0 0 1px rgba(255, 255, 255, .08), 0 4px 14px rgba(0, 0, 0, .25);
      font: 500 12px/16px -apple-system, BlinkMacSystemFont, Inter, 'Segoe UI', Roboto, sans-serif;
      /* Never wider than the bar less tipPosition's 4px insets, so the clamp
         can keep both edges inside; long names wrap, even mid-name. Short
         tips stay on one line (shrink-to-fit). */
      box-sizing: border-box;
      max-width: calc(100% - 8px);
      overflow-wrap: anywhere;
    }

    @media (prefers-reduced-motion: reduce) {
      #byte-insight *, #byte-insight *::after { transition: none !important; }
    }
  `;

  function injectInsightCSS() {
    if (document.getElementById(INSIGHT_CSS_ID)) return;
    const el = document.createElement('style');
    el.id = INSIGHT_CSS_ID;
    el.textContent = INSIGHT_CSS;
    (document.head || document.documentElement).appendChild(el);
  }

  function channelHandle(href) {
    const handle = href.replace(/^\/@/, '');
    try { return decodeURIComponent(handle); } catch (_) { return handle; }
  }

  // YouTube keeps earlier pages in the DOM, hidden. Look only at the visible one.
  function activePage() {
    return document.querySelector(Core.ACTIVE_PAGE_SELECTOR) || document;
  }

  // Every channel picture seen on this page session, by handle. Fills
  // in channels whose current card has no picture yet (YouTube loads them
  // only near the screen). Never shrinks; part of the bar's no-op key via
  // the HTML, so the bar re-renders when new pictures arrive.
  const avatarMemory = new Map();
  const AVATAR_IMG = Core.AVATAR_IMG_SELECTORS.join(',');

  // The full page load's embedded feed data (<script>var ytInitialData =
  // {…}</script>) names the pictures of cards YouTube hasn't filled in yet.
  // Read once per document, on the first bar render that has cards; later
  // SPA pages leave that script stale, so it is never read again. Returns
  // whether it added any picture.
  let initialDataRead = false;
  function seedAvatarsFromInitialData() {
    initialDataRead = true;
    try {
      for (const script of document.scripts) {
        const text = script.text;
        if (!text.includes('ytInitialData')) continue;
        if (Core.seedAvatars(avatarMemory, Core.avatarsFromInitialData(text))) return true;
      }
    } catch (_) { /* fail safe: monograms until cards load their pictures */ }
    return false;
  }

  function countsAsVideo(card) {
    return !card.querySelector('ytm-shorts-lockup-view-model') && !(state.hidePromos && card.closest(PROMO_SELECTORS));
  }

  // { href, name } of the channel on a video's card, or null.
  function cardChannel(card) {
    if (!countsAsVideo(card)) return null;
    const links = [...card.querySelectorAll('a[href^="/@"]')];
    if (!links.length) return null;
    // The first link may be the avatar, with no text: prefer one that has a
    // name, and fall back to the handle only when none does.
    const link = links.find(a => a.textContent.trim()) || links[0];
    const href = link.getAttribute('href').split('?')[0];
    return { href, name: link.textContent.trim() || channelHandle(href) };
  }

  function collectChannelData() {
    const map = new Map();
    activePage().querySelectorAll('ytd-rich-item-renderer').forEach(card => {
      const from = cardChannel(card);
      if (!from) return;
      const { href, name } = from;
      const avatarSrc = card.querySelector(AVATAR_IMG)?.src || '';
      let ch = map.get(href);
      if (!ch) map.set(href, ch = { name, href, avatarSrc: '', count: 0 });
      if (!ch.avatarSrc && /^https?:/i.test(avatarSrc)) ch.avatarSrc = avatarSrc;
      ch.count++;
    });
    const channels = [...map.values()].sort((a, b) => b.count - a.count);
    Core.rememberAvatars(avatarMemory, channels);
    return Core.mergeAvatars(channels, avatarMemory);
  }

  // Sets a custom property on the bar only when it changes. A new accent
  // re-tints the strip, names and rings over 350ms instead of re-rendering.
  function setBarProperty(bar, name, value) {
    if (bar.style.getPropertyValue(name) !== value) bar.style.setProperty(name, value);
  }

  // The bar's two folds: the panel under the row, and the one-video names in it.
  // Their open state lives on the bar (attr), not in its HTML; the toggles'
  // aria-expanded flips at once, the attr only when a fold ends.
  const BAR_PARTS = Object.freeze({
    rest: Object.freeze({ toggle: '.byte-ib-toggle', panel: '.byte-ib-rest', attr: 'data-expanded' }),
    ones: Object.freeze({ toggle: '.byte-ib-ones-btn', panel: '.byte-ib-ones-cols', attr: 'data-ones' }),
  });
  const isOpen = part => (part === 'ones' ? onesExpanded : insightExpanded);
  function setOpen(part, open) {
    if (part === 'ones') onesExpanded = open; else insightExpanded = open;
  }

  // No-op writes skipped.
  function syncToggles(bar) {
    for (const part of Object.keys(BAR_PARTS)) {
      const toggle = bar.querySelector(BAR_PARTS[part].toggle);
      const value = String(isOpen(part));
      if (toggle && toggle.getAttribute('aria-expanded') !== value) toggle.setAttribute('aria-expanded', value);
    }
  }

  function syncExpanded(bar) {
    for (const part of Object.keys(BAR_PARTS)) {
      const { attr } = BAR_PARTS[part];
      if (bar.hasAttribute(attr) !== isOpen(part)) bar.toggleAttribute(attr, isOpen(part));
    }
    syncToggles(bar);
  }

  function onInsightClick(e) {
    if (!(e.target instanceof Element)) return;
    const bar = e.currentTarget;
    for (const part of Object.keys(BAR_PARTS)) {
      if (!e.target.closest(BAR_PARTS[part].toggle)) continue;
      if (isOpen(part)) foldInsight(bar, part); else unfoldInsight(bar, part);
      return;
    }
  }

  // ── The bar's one tooltip ──
  // Appended to the bar while a [data-byte-tip] target is hovered, placed
  // below it and clamped inside the bar's width, removed on leave. Only the
  // tooltip's text and transform are written, and only on a new target.
  let tipTarget = null;

  function showTip(bar, target) {
    if (target === tipTarget) return;
    const text = target.getAttribute('data-byte-tip');
    // Names in the ranked list have a tooltip only when they're cut off.
    if (!text || (target.hasAttribute('data-byte-tip-clip') && target.scrollWidth <= target.clientWidth)) {
      hideTip(bar);
      return;
    }
    let tip = bar.querySelector(':scope > .byte-tip');
    if (!tip) {
      tip = document.createElement('div');
      tip.className = 'byte-tip';
      tip.setAttribute('aria-hidden', 'true');
      tip.appendChild(document.createTextNode(''));
      bar.appendChild(tip);
    }
    // Through its one text node: a characterData write, which the observer
    // (childList only) never sees.
    if (tip.firstChild.data !== text) tip.firstChild.data = text;
    tipTarget = target;
    const { x, y } = Core.tipPosition(bar.getBoundingClientRect(), target.getBoundingClientRect(), { width: tip.offsetWidth });
    tip.style.setProperty('transform', `translate(${x}px, ${y}px)`);
  }

  function hideTip(bar) {
    tipTarget = null;
    const tip = bar.querySelector(':scope > .byte-tip');
    if (tip) tip.remove();
  }

  function tipTargetOf(bar, e) {
    const t = e.target instanceof Element ? e.target.closest('[data-byte-tip]') : null;
    return t && bar.contains(t) ? t : null;
  }

  function listenForTips(bar) {
    bar.addEventListener('pointerover', e => {
      try {
        const t = tipTargetOf(bar, e);
        if (t) showTip(bar, t); else if (tipTarget) hideTip(bar);
      } catch (_) { /* fail safe: no tooltip */ }
    });
    bar.addEventListener('pointerleave', () => hideTip(bar));
    bar.addEventListener('focusin', e => {
      try {
        const t = tipTargetOf(bar, e);
        if (t && t === e.target && t.matches(':focus-visible')) showTip(bar, t);
      } catch (_) { /* fail safe: no tooltip */ }
    });
    bar.addEventListener('focusout', () => { if (tipTarget) hideTip(bar); });
  }

  // Links in the panel that keep keyboard focus across a re-render, by href.
  // A channel can move from one list to the other (a second video), so the
  // link is found again in either.
  const BAR_LINKS = Object.freeze(['.byte-rk', '.byte-ib-ones-cols a']);

  // The bar's toggle or panel link that has keyboard focus (:focus-visible),
  // as a selector that finds it again in the new markup.
  function focusedControl(bar) {
    const active = document.activeElement;
    if (!active || !bar.contains(active)) return null;
    try {
      if (!active.matches(':focus-visible')) return null;
      for (const part of Object.keys(BAR_PARTS)) {
        if (active.matches(BAR_PARTS[part].toggle)) return BAR_PARTS[part].toggle;
      }
      const href = active.getAttribute('href');
      if (!href || !BAR_LINKS.some(sel => active.matches(sel))) return null;
      return BAR_LINKS.map(sel => `${sel}[href="${CSS.escape(href)}"]`).join(', ');
    } catch (_) { return null; }
  }

  // Focuses the visible match for `selector` after a re-render or, when the
  // channel left the visible lists, a visible bar toggle.
  function refocusBar(bar, selector) {
    try {
      const visible = el => el.getClientRects().length > 0;
      const el = [...bar.querySelectorAll(selector)].find(visible)
        || Object.values(BAR_PARTS).map(p => bar.querySelector(p.toggle)).find(t => t && visible(t));
      if (el) el.focus({ preventScroll: true });
    } catch (_) { /* fail safe: focus stays where the browser put it */ }
  }

  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v !== null && v !== undefined) node.setAttribute(k, String(v));
      }
    }
    if (children) {
      for (const child of children) {
        if (child === null || child === undefined) continue;
        node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
      }
    }
    return node;
  }

  function makeChevron() {
    const svg = svgEl('svg', { class: 'byte-cv', viewBox: '0 0 14 14', 'aria-hidden': 'true' });
    svg.appendChild(svgEl('path', { d: 'M3.5 5.25 7 8.75l3.5-3.5' }));
    return el('span', { class: 'byte-chv' }, [svg]);
  }

  function safeChannelHref(href) {
    const s = String(href || '');
    return s.startsWith('/') || /^https?:\/\//i.test(s) ? s : null;
  }

  function renderCallout(c) {
    const span = el('span', { class: 'byte-ib-callout' });
    const nm = (item, loop) => el('strong', { class: `byte-nm${loop ? ' is-loop' : ''}`, 'data-byte-tip': item.tip }, [item.short]);
    if (c.kind === 'none') {
      span.textContent = c.text;
      return span;
    }
    if (c.kind === 'leader') {
      span.append('Most from ', nm(c.leader, false));
      return span;
    }
    const [a, b] = c.named;
    span.append(nm(a, true));
    if (c.compact) {
      span.append(' ', el('span', { class: 'byte-more', 'data-byte-tip': c.othersTip }, [`+${c.othersCount}`]));
    } else if (b && c.othersCount) {
      span.append(', ', nm(b, true), ' and ', el('span', { class: 'byte-more', 'data-byte-tip': c.othersTip }, [`${c.othersCount} more`]));
    } else if (b) {
      span.append(' and ', nm(b, true));
    }
    span.append(` ${c.verb} `, el('span', { class: 'byte-share', 'data-byte-tip': c.shareTip }, [c.shareWords]), ' your feed');
    return span;
  }

  function renderInsightBar(bar, model) {
    if (!model) {
      bar.replaceChildren();
      return;
    }
    const summary = el('span', { class: 'byte-ib-summary' }, [
      el('strong', null, [String(model.channels)]),
      ` ${model.channels === 1 ? 'channel' : 'channels'} · ${model.videosText}`,
    ]);
    const strip = el('span', { class: 'byte-ib-strip', 'aria-hidden': 'true' }, model.strip.map(s => {
      const seg = el('span', { class: `byte-seg ${s.cls}`, 'data-byte-grow': s.grow, 'data-byte-tip': s.tip });
      // Strip slices are sized by videos, through CSSOM (no inline style=).
      seg.style.setProperty('flex-grow', String(s.grow));
      return seg;
    }));
    const toggle = el('button', {
      type: 'button',
      class: 'byte-ib-toggle',
      'aria-expanded': 'false',
      'aria-controls': 'byte-insight-rest',
      'aria-label': model.label,
    }, [summary, strip, renderCallout(model.callout), makeChevron()]);

    const rest = el('div', { class: 'byte-ib-rest', id: 'byte-insight-rest' });
    if (model.repeats.length) {
      rest.appendChild(el('div', { class: 'byte-ib-rank' }, model.repeats.map(ch => {
        const face = ch.avatarSrc
          ? el('img', { class: 'byte-av-img', loading: 'lazy', decoding: 'async', src: ch.avatarSrc, alt: '' })
          : el('span', { class: `byte-av-img byte-av-mono byte-h${ch.monogram.hue}`, 'aria-hidden': 'true' }, [ch.monogram.letters]);
        return el('a', {
          class: `byte-rk${ch.loop ? ' is-loop' : ''}`,
          href: safeChannelHref(ch.href),
          'aria-label': ch.ariaLabel,
        }, [
          el('span', { class: 'byte-rk-n' }, [String(ch.rank)]),
          el('span', { class: `byte-av${ch.loop ? ' is-loop' : ''}` }, [face]),
          el('span', { class: 'byte-rk-name', 'data-byte-tip': ch.name, 'data-byte-tip-clip': '' }, [ch.name]),
          el('span', { class: 'byte-rk-c' }, [String(ch.count)]),
        ]);
      })));
    }
    if (model.ones.length) {
      const n = model.ones.length;
      rest.appendChild(el('div', { class: 'byte-ib-ones' }, [
        el('button', {
          type: 'button',
          class: 'byte-ib-ones-btn',
          'aria-expanded': 'false',
          'aria-controls': 'byte-insight-ones',
        }, [
          el('span', { class: 'byte-ib-ones-t' }, [
            el('strong', null, [`+${n}`]),
            ` ${n === 1 ? 'channel with one video' : 'channels with one video each'}`,
          ]),
          makeChevron(),
        ]),
      ]));
      rest.appendChild(el('div', { class: 'byte-ib-ones-cols', id: 'byte-insight-ones' }, [
        el('ul', null, model.ones.map(ch => el('li', null, [
          el('a', { href: safeChannelHref(ch.href) }, [ch.name]),
        ]))),
      ]));
    }
    // The row stays: Sort in it keeps its focus and its open menu.
    const row = bar.querySelector(':scope > .byte-ib-row');
    if (!row) { bar.replaceChildren(el('div', { class: 'byte-ib-row' }, [toggle]), rest); return; }
    row.querySelector(':scope > .byte-ib-toggle').replaceWith(toggle);
    bar.querySelector(':scope > .byte-ib-rest').replaceWith(rest);
    const tip = bar.querySelector(':scope > .byte-tip');
    if (tip) tip.remove();
  }

  // `getChannels`: the tick's memoized walk, called only once the page has a grid.
  function updateInsightBar(getChannels = collectChannelData) {
    if (barBusy) return; // re-rendered when its animation ends (releaseBar)
    // Only show on pages that have the rich grid (homepage, subscriptions).
    const contentsEl = activePage().querySelector('ytd-rich-grid-renderer #contents');
    if (!contentsEl) {
      removeInsightBar();
      return;
    }
    let channels = getChannels();
    // After the walk, so pictures already on the cards were remembered first.
    if (!initialDataRead && channels.length && seedAvatarsFromInitialData()) {
      channels = Core.mergeAvatars(channels, avatarMemory);
    }

    // List view's header stays between the bar and the rows.
    const above = contentsEl.previousElementSibling, below = above?.id === Core.LIST_HEAD_ID ? above : contentsEl;
    let bar = document.getElementById(INSIGHT_BAR_ID);
    if (!bar) {
      bar = document.createElement('div');
      bar.id = INSIGHT_BAR_ID;
      bar.addEventListener('click', onInsightClick);
      listenForTips(bar);
      contentsEl.parentNode.insertBefore(bar, below);
      insightKey = '';
    } else if (bar.parentNode !== contentsEl.parentNode || bar.nextElementSibling !== below) {
      // Each browse page is its own element and earlier ones stay, hidden:
      // follow the grid of the page being shown. Moved only when misplaced.
      contentsEl.parentNode.insertBefore(bar, below);
    }

    const stat = Core.loopStat(channels.map(ch => ch.count));
    setBarProperty(bar, '--byte-accent', Core.paletteFor(settings.accent).accent);

    // Writing the bar re-triggers our own MutationObserver. Skip no-op writes or
    // it rebuilds every tick and keeps resetting YouTube's hover previews.
    const model = Core.insightModel(channels, stat);
    const key = model ? JSON.stringify(model) : '';
    if (key !== insightKey) {
      const refocus = focusedControl(bar);
      insightKey = key;
      tipTarget = null; // the tooltip goes with the old markup
      renderInsightBar(bar, model);
      if (refocus) refocusBar(bar, refocus);
    }
    syncExpanded(bar);
    syncSortButton(bar);
  }

  // ── Sorting (KIV-80) ──────────────────────────────────
  // The bar's Sort menu. Core.sortPlaces decides, Core.buildSortCSS shows; a
  // card carries its place in a custom property, set once per sort. Nothing
  // is moved or added in #contents. The order lasts while the feed does: per
  // row, List view, Shorts and promos keep it; compare and pause only take the
  // stylesheet out; another page, topic or no channel bar ends it.

  let sortId = '';
  let sortLate = 0;            // videos that came after the sort, waiting below it
  const sorted = new Map();    // card -> { place, video }
  const LATE_ID = 'byte-sort-late';

  function feedCards() {
    const contents = activePage().querySelector(LIST.contents);
    return contents ? [...contents.children].filter(el => el.matches('ytd-rich-item-renderer')) : [];
  }

  function cardVideo(card) {
    return /[?&]v=([\w-]+)/.exec(card.querySelector('a[href*="watch?v="]')?.getAttribute('href') || '')?.[1] || '';
  }

  // The grid's children the way they are seen.
  function seenOrder(els) {
    if (!sortId || !document.getElementById(SORT_STYLE_ID)) return els;
    const at = el => (sorted.has(el) ? sorted.get(el).place : el.matches('ytd-rich-item-renderer') ? 9000 : 8998);
    return els.map((el, i) => ({ el, i, at: at(el) })).sort((a, b) => a.at - b.at || a.i - b.i).map(x => x.el);
  }

  // What the card says. YouTube shortens on screen ("6.4M", "5h ago"); the
  // whole words are in aria-label where there is one.
  function cardFacts(card) {
    const facts = { age: null, views: null, length: null, channel: cardChannel(card)?.name || null };
    if (card.querySelector('.ytBadgeShapeThumbnailLive')) { facts.age = 0; return facts; }
    for (const n of card.querySelectorAll('.ytContentMetadataViewModelMetadataText')) {
      for (const text of [n.getAttribute('aria-label'), n.textContent]) {
        if (!text) continue;
        if (facts.age === null) facts.age = Core.ageMinutes(text);
        if (facts.views === null) facts.views = Core.parseViews(text);
      }
      if (facts.views === null && n.previousElementSibling?.matches('.ytContentMetadataViewModelLeadingIcon')) {
        facts.views = Core.parseViews(`${n.textContent} views`);
      }
    }
    // The number you see: the whole length in the grid, what's left in the list.
    const { seconds, percent } = cardLength(card);
    const left = state.listView ? Core.timeLeft(seconds, percent) : null;
    facts.length = left === 'Watched' ? null : left ? seconds * (1 - percent / 100) : seconds;
    return facts;
  }

  function sortFeed(id) {
    glide(() => {
      clearSort();
      const cards = feedCards();
      sortId = Core.sortById(id).id;
      if (sortId) {
        const places = Core.sortPlaces(cards.map(cardFacts), sortId);
        cards.forEach((card, i) => {
          sorted.set(card, { place: places[i], video: cardVideo(card) });
          card.style.setProperty(Core.ORDER_PROP, String(places[i]));
        });
      }
      applySort();
      syncGhostCards();
    });
    const bar = document.getElementById(INSIGHT_BAR_ID), say = bar && bar.querySelector('.byte-sort-say');
    if (say) say.textContent = Core.sortById(sortId).label;
  }

  function clearSort() {
    for (const card of sorted.keys()) card.style.removeProperty(Core.ORDER_PROP);
    sorted.clear();
    sortId = '';
    sortLate = 0;
  }

  function resetSort() {
    openSort(false);
    if (!sortId) return;
    clearSort();
    applySort();
  }

  const lateText = n => `${n} new ${n === 1 ? 'video' : 'videos'}, in YouTube’s order`;

  // The stylesheet, the line above late videos, and the button's dot.
  function applySort() {
    // Turned off for good, not held (compare) or paused: the order goes with it.
    if (sortId && !settings.channelBar) clearSort();
    const on = !!sortId && state.channelBar;
    setStyle(SORT_STYLE_ID, on ? Core.buildSortCSS({ list: state.listView, late: sortLate ? lateText(sortLate) : '' }) : null);
    renderLate(on ? sortLate : 0);
    const bar = document.getElementById(INSIGHT_BAR_ID);
    if (bar) syncSortButton(bar);
  }

  // Next to #contents, never in it: placed over the gap the stylesheet leaves.
  function renderLate(n) {
    let line = document.getElementById(LATE_ID);
    const contents = n ? activePage().querySelector(LIST.contents) : null;
    if (!contents) { if (line) line.remove(); return; }
    if (!line) {
      const button = el('button', { type: 'button' }, ['Sort them in']);
      button.addEventListener('click', () => {
        sortFeed(sortId); // takes this line away: the focus goes to Sort
        document.querySelector(`#${INSIGHT_BAR_ID} .byte-sort`)?.focus({ preventScroll: true });
      });
      line = el('div', { id: LATE_ID }, [el('span', null, ['']), button]);
    }
    if (line.previousElementSibling !== contents) contents.after(line);
    if (line.firstChild.textContent !== lateText(n)) line.firstChild.textContent = lateText(n);
  }

  // After the page changed: another feed ends the order, more videos wait.
  function syncSort() {
    if (!sortId || !state.channelBar) return;
    let same = 0;
    for (const [card, { video }] of sorted) if (card.isConnected && cardVideo(card) === video) same++;
    if (same < sorted.size / 2) { resetSort(); return; }
    const late = feedCards().filter(card => !sorted.has(card) && card.offsetHeight && countsAsVideo(card)).length;
    if (late === sortLate) { renderLate(late); return; }
    sortLate = late;
    applySort();
    syncGhostCards();
  }

  function syncSortButton(bar) {
    const row = bar.querySelector(':scope > .byte-ib-row');
    if (!row) return;
    let b = row.querySelector('.byte-sort');
    // A page of shelves only (e.g. Podcasts): nothing of the feed's own to sort.
    const none = feedCards().length < 2;
    if (b) b.hidden = none;
    if (none && !b) return;
    if (!b) {
      const icon = svgEl('svg', { viewBox: '0 0 16 16', 'aria-hidden': 'true' });
      icon.appendChild(svgEl('path', { d: 'M1 3h14v2H1zM1 7h9v2H1zM1 11h5v2H1z' }));
      b = el('button', { type: 'button', class: 'byte-sort', 'aria-haspopup': 'menu', 'aria-expanded': 'false' },
        [el('span', { class: 'byte-sort-ic' }, [icon]), el('span', { class: 'byte-sort-t' }, ['Sort'])]);
      b.addEventListener('click', () => openSort(!sortMenu(), true));
      b.addEventListener('keydown', e => { if (e.key === 'ArrowDown' && !sortMenu()) { stopKey(e); openSort(true); } });
      row.append(b, el('span', { class: 'byte-sort-say', role: 'status' }));
    }
    const { label } = Core.sortById(sortId);
    setAttr(b, 'aria-label', `Sort: ${label}`);
    setAttr(b, 'title', sortId ? label : null);
    setAttr(b, 'data-sorted', sortId ? '' : null);
  }

  const sortMenu = () => document.querySelector(`#${INSIGHT_BAR_ID} .byte-sort-menu`);
  function stopKey(e) { e.preventDefault(); e.stopPropagation(); } // or YouTube's shortcuts hear it

  function openSort(open, refocus = false) {
    const menu = sortMenu();
    if (!open && !menu) return;
    const bar = document.getElementById(INSIGHT_BAR_ID), b = bar.querySelector('.byte-sort');
    if (menu) menu.remove();
    b.setAttribute('aria-expanded', String(open));
    bar.toggleAttribute('data-sorting', open);
    if (!open) {
      document.removeEventListener('pointerdown', onSortOutside, true);
      if (refocus) b.focus({ preventScroll: true });
      return;
    }
    const items = Core.SORTS.map(o => {
      const item = el('button', { type: 'button', role: 'menuitemradio', tabindex: '-1', 'aria-checked': String(o.id === sortId) }, [o.label]);
      item.addEventListener('click', () => { openSort(false, true); if (o.id || sortId) sortFeed(o.id); });
      return item;
    });
    const next = el('div', { class: 'byte-sort-menu', role: 'menu', 'aria-label': 'Sort videos' }, items);
    next.addEventListener('keydown', e => {
      const at = items.indexOf(document.activeElement), n = items.length;
      if (e.key === 'Tab') { openSort(false, true); return; } // Tab goes on from the button
      if (e.key === 'Escape') { stopKey(e); openSort(false, true); return; }
      const to = { ArrowDown: (at + 1) % n, ArrowUp: (at - 1 + n) % n, Home: 0, End: n - 1 }[e.key];
      if (to !== undefined) { stopKey(e); items[to].focus({ preventScroll: true }); }
    });
    b.after(next);
    if (canAnimate()) next.animate([{ opacity: 0, transform: 'scale(.97)' }, { opacity: 1, transform: 'none' }], { id: M.ANIM_ID, duration: 140, easing: M.EASE });
    items.find(i => i.getAttribute('aria-checked') === 'true').focus({ preventScroll: true });
    document.addEventListener('pointerdown', onSortOutside, true);
  }

  function onSortOutside(e) {
    if (!(e.target instanceof Element) || !e.target.closest('.byte-sort-menu, .byte-sort')) openSort(false);
  }

  // ── Health checks ─────────────────────────────────────
  // After a commit or an observer tick, BYTE checks (reads only) that each
  // feature landed on this page (Core.HEALTH_CHECKS decide). A failure that
  // holds for Core.HEALTH.CONFIRM_MS puts that feature back to YouTube's layout
  // for this page visit only (pageHealth masks the state; the setting is
  // unchanged), shows a notice once, and tells background.js (outline icon on
  // this tab) and the popup (GET_STATUS health). Debug: localStorage
  // 'byte-debug-break' = "channelBar" (or a comma list) fails those checks.

  const HEALTH_SEL = Core.HEALTH_SELECTORS;
  let healthTimer = 0;
  let healthSent = '[]'; // the list background.js last heard

  const isShown = el => (el.checkVisibility ? el.checkVisibility() : el.getClientRects().length > 0);

  // Measurements for Core.HEALTH_CHECKS[feature].decide. Reads only; bounded.
  const HEALTH_MEASURES = {
    // offsetTop of the laid-out cards, in runs split by full-width rows
    // (sections, the continuation spinner).
    grid() {
      const runs = [];
      const contents = activePage().querySelector(HEALTH_SEL.grid);
      if (contents) {
        let run = [];
        let read = 0;
        for (const el of seenOrder([...contents.children])) {
          if (++read > Core.HEALTH.GRID_MAX_SCAN) break;
          if (!el.offsetWidth && !el.offsetHeight) continue; // hidden (by BYTE or YouTube): not in the layout
          if (el.matches(HEALTH_SEL.card)) { run.push(el.offsetTop); continue; }
          if (run.length) { runs.push(run); run = []; }
        }
        if (run.length) runs.push(run);
      }
      return { columns: state.gridColumns, runs };
    },
    // The feed's own cards as laid out. A card YouTube draws some other way (no lockup) isn't a row.
    list() {
      const rows = [];
      for (const card of feedCards()) {
        if (rows.length >= Core.HEALTH.GRID_MAX_SCAN) break;
        const lockup = card.offsetHeight && card.querySelector(LIST.lockup);
        if (!lockup) continue;
        rows.push({ top: card.offsetTop, height: card.offsetHeight, title: !!card.querySelector(LIST.title)?.offsetHeight });
      }
      return { rows };
    },
    titles() {
      const cards = feedCards().filter(c => c.offsetHeight && c.querySelector(LIST.lockup));
      return { cards: cards.length > 0, titles: cards.some(c => c.querySelector(TITLES)) };
    },
    // Shorts links shown on the page being viewed (never the guide or the
    // mini player). One is enough.
    shorts() {
      const root = activePage();
      if (root === document) return { cssTicks: 0, visible: 0 }; // can't tell the page apart: no verdict
      let visible = 0;
      for (const a of root.querySelectorAll(Core.SHORTS_LINK_SELECTOR)) {
        if (isShown(a)) { visible++; break; }
      }
      return { cssTicks: shortsCssTicks, visible };
    },
    // Promos shown that Core.PROMO_SELECTORS should have hidden: a statement
    // banner with a listed title, or a Playables game card on Home.
    promos() {
      const root = activePage();
      let visible = 0;
      for (const b of root.querySelectorAll(HEALTH_SEL.promoBanner)) {
        if (isShown(b) && [...b.querySelectorAll('*')].some(el => Core.isPromoBannerTitle(el.textContent))) { visible++; break; }
      }
      if (!visible) {
        for (const p of root.querySelectorAll(HEALTH_SEL.promoPlayable)) {
          if (isShown(p)) { visible++; break; }
        }
      }
      return { visible };
    },
    channelBar() {
      const root = activePage();
      return { cards: !!root.querySelector(HEALTH_SEL.card), grid: !!root.querySelector(HEALTH_SEL.grid) };
    },
  };

  function debugBreaks() {
    try { return Core.debugBreaks(localStorage.getItem('byte-debug-break')); } catch (_) { return new Set(); }
  }

  // At most one run pending; it runs DELAY_MS after the first request.
  function scheduleHealth() {
    if (healthTimer) return;
    healthTimer = setTimeout(runHealth, Core.HEALTH.DELAY_MS);
  }

  function runHealth() {
    healthTimer = 0;
    if (navigating) return; // yt-navigate-finish commits again, and that schedules a run
    // A hidden tab may not render or lay out as it should: nothing is judged
    // there. Suspicions start over, and visibilitychange schedules the next run.
    if (document.hidden) { pageHealth = Core.healthReduce(pageHealth, { type: 'calm' }); return; }
    if (motion || barBusy) { scheduleHealth(); return; } // mid-animation: look once it's settled
    const fresh = [];
    let pending = false;
    try {
      const page = Core.pageKind(location.pathname);
      // No check runs on this kind of page (a watch page ticks all the time): nothing to read.
      if (!Object.values(Core.HEALTH_CHECKS).some(c => c.pages.includes(page))) { reportHealth(); return; }
      const forced = debugBreaks();
      const now = Date.now();
      for (const feature of Object.keys(Core.HEALTH_CHECKS)) {
        if (pageHealth.failed[feature]) continue;
        let verdict = 'skip';
        try {
          verdict = Core.healthVerdict(feature, { page, state, forced: forced.has(feature), measure: HEALTH_MEASURES[feature] });
        } catch (_) { /* a check that throws says nothing */ }
        pageHealth = Core.healthReduce(pageHealth, { type: 'result', feature, verdict, check: Core.HEALTH_CHECKS[feature].check, now });
        if (pageHealth.failed[feature]) fresh.push(feature);
        else if (feature in pageHealth.suspect) pending = true;
      }
    } catch (_) { return; }
    if (fresh.length) {
      applyAll('instant'); // the failed features go back to YouTube's layout, at once
      for (const f of fresh) showNotice(f);
    }
    if (pending) scheduleHealth(); // confirm (or clear) without waiting for the page to change
    reportHealth();
  }

  // What GET_STATUS, the icon and the popup see: failures whose setting is on.
  function currentHealth() {
    return Core.healthList(pageHealth, Core.effectiveState(settings));
  }

  // Tells background.js when the list changes (it draws the tab's icon).
  // The page goes with the list, for the popup's report link; an empty list
  // is the same on every page, so navigating alone sends nothing.
  function reportHealth() {
    const list = currentHealth();
    const page = Core.pageKind(location.pathname);
    const key = list.length ? JSON.stringify([page, list]) : '[]';
    if (key === healthSent) return;
    healthSent = key;
    try {
      chrome.runtime.sendMessage({ type: 'HEALTH', health: list, page }, () => void chrome.runtime.lastError);
    } catch (_) { /* the extension was reloaded: this page's script is orphaned */ }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pageHealth = Core.healthReduce(pageHealth, { type: 'calm' });
    else scheduleHealth();
  });

  function resetHealth() {
    pageHealth = Core.emptyHealth();
    clearTimeout(healthTimer);
    healthTimer = 0;
    removeNotices();
  }

  // ── The on-page notice (round 2, Notice 1) ──
  // A quiet bar where the feature was (above the grid, before the channel
  // bar), once per page visit and feature. "Turn off …" writes the setting,
  // "Report" opens the prefilled issue, × or Esc folds it away. It appears
  // without animating (page loads never do); dismissing folds it in FOLD_MS.

  const NOTICE_CSS_ID = 'byte-notice-css';
  const NOTICE_ATTR = 'data-byte-notice';
  // The status region goes in empty and gets its words this long after, so
  // screen readers hear them as a change (a region inserted full is often silent).
  const NOTICE_ANNOUNCE_MS = 100;
  // What can take focus when the notice goes (focus moves to the next one).
  const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]';
  const FOCUS_MAX_SCAN = 2000;
  const notices = new Map(); // feature -> { wrap, mode, quiet }

  const NOTICE_CSS = `
    .byte-note-wrap {
      --byte-ink: var(--yt-sys-color-baseline--text-primary, #f1f1f1);
      --byte-ink2: var(--yt-sys-color-baseline--text-secondary, #aaa);
      --byte-line: var(--yt-sys-color-baseline--outline, rgba(255,255,255,.1));
      --byte-bg: var(--yt-sys-color-baseline--base-background, #0f0f0f);
      --byte-raised: var(--yt-sys-color-baseline--additive-background, rgba(255,255,255,.1));
      --byte-line2: color-mix(in srgb, var(--byte-ink) 20%, transparent);
      --byte-ring: var(--byte-accent);
      --byte-ease: cubic-bezier(.2, .8, .2, 1);
      align-self: stretch;
      box-sizing: border-box;
      width: 100%;
      padding: 16px calc(var(--ytd-rich-grid-gutter-margin, 16px) + var(--ytd-rich-grid-item-margin, 16px) / 2) 0;
      font: 400 14px/20px -apple-system, BlinkMacSystemFont, Inter, 'Segoe UI', Roboto, sans-serif;
    }
    html:not([dark]) .byte-note-wrap {
      --byte-ring: color-mix(in srgb, var(--byte-accent) 82%, #000);
      --byte-line2: color-mix(in srgb, var(--byte-ink) 10%, transparent);
    }
    .byte-note-wrap .byte-note {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 10px 16px;
      padding: 10px 10px 10px 14px;
      border: 1px solid var(--byte-line);
      border-radius: 12px;
      background: color-mix(in srgb, var(--byte-ink) 3%, transparent);
    }
    .byte-note-wrap .byte-note-mk { flex: none; display: block; width: 16px; height: 16px; color: var(--byte-ring); }
    .byte-note-wrap .byte-note-msg { flex: 1 1 360px; min-width: 0; color: var(--byte-ink2); }
    .byte-note-wrap .byte-note-msg strong { color: var(--byte-ink); font-weight: 600; }
    .byte-note-wrap .byte-note-acts { display: flex; align-items: center; gap: 6px; margin-left: auto; }
    .byte-note-wrap .byte-nbtn {
      display: inline-flex;
      align-items: center;
      box-sizing: border-box;
      height: 28px;
      padding: 0 12px;
      border: 1px solid var(--byte-line2);
      border-radius: 14px;
      background: transparent;
      color: var(--byte-ink);
      font: 500 12.5px/1 -apple-system, BlinkMacSystemFont, Inter, 'Segoe UI', Roboto, sans-serif;
      white-space: nowrap;
      text-decoration: none;
      cursor: pointer;
      outline: none;
      transition: background-color 150ms var(--byte-ease);
    }
    .byte-note-wrap .byte-nbtn:hover { background: var(--byte-raised); }
    .byte-note-wrap .byte-nbtn.byte-quiet { border-color: transparent; color: var(--byte-ink2); }
    .byte-note-wrap .byte-nbtn.byte-quiet:hover { color: var(--byte-ink); }
    .byte-note-wrap .byte-nbtn:focus-visible,
    .byte-note-wrap .byte-nx:focus-visible { box-shadow: 0 0 0 2px var(--byte-bg), 0 0 0 3.5px var(--byte-ink); }
    .byte-note-wrap .byte-nx {
      display: grid;
      place-items: center;
      width: 28px;
      height: 28px;
      padding: 0;
      border: 0;
      border-radius: 50%;
      background: none;
      color: var(--byte-ink2);
      cursor: pointer;
      outline: none;
      transition: background-color 150ms var(--byte-ease), color 150ms var(--byte-ease);
    }
    .byte-note-wrap .byte-nx:hover { background: var(--byte-raised); color: var(--byte-ink); }
    .byte-note-wrap .byte-nx svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; }
    .byte-note-wrap [hidden] { display: none !important; }
    @media (prefers-reduced-motion: reduce) {
      .byte-note-wrap * { transition: none !important; }
    }
  `;

  const SVG_NS = 'http://www.w3.org/2000/svg';

  function svgEl(tag, attrs) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    return el;
  }

  // BYTE's 16-grid mark (lib/mark.js), one path of pixel runs.
  function noticeMark() {
    const Mark = globalThis.ByteMark;
    if (!Mark) return null;
    let d = '';
    Mark.markGrid(16).forEach((row, y) => {
      for (const m of row.matchAll(/#+/g)) d += `M${m.index} ${y}h${m[0].length}v1h-${m[0].length}z`;
    });
    const svg = svgEl('svg', { class: 'byte-note-mk', viewBox: '0 0 16 16', 'shape-rendering': 'crispEdges', 'aria-hidden': 'true' });
    svg.appendChild(svgEl('path', { fill: 'currentColor', d }));
    return svg;
  }

  function extensionVersion() {
    try { return chrome.runtime.getManifest().version; } catch (_) { return ''; }
  }

  function reportLink(feature) {
    return Core.reportURL({
      feature,
      check: pageHealth.failed[feature],
      page: Core.pageKind(location.pathname),
      version: extensionVersion(),
      browser: Core.browserFamily(navigator.userAgent),
    });
  }

  // Above the active page's grid (before the channel bar) or results list,
  // else at the top of the page.
  function noticePlace() {
    const root = activePage();
    if (root === document) return null;
    for (const sel of HEALTH_SEL.noticeBefore) {
      const list = root.querySelector(sel);
      if (!list || !list.parentNode) continue;
      const bar = document.getElementById(INSIGHT_BAR_ID);
      return { parent: list.parentNode, before: bar && bar.nextElementSibling === list ? bar : list };
    }
    return { parent: root, before: root.firstChild };
  }

  function buildNotice(feature) {
    const wrap = document.createElement('div');
    wrap.className = 'byte-note-wrap';
    wrap.setAttribute(NOTICE_ATTR, feature);
    wrap.style.setProperty('--byte-accent', Core.paletteFor(settings.accent).accent);
    const note = document.createElement('div');
    note.className = 'byte-note';
    note.setAttribute('role', 'status');
    const msg = document.createElement('span');
    msg.className = 'byte-note-msg';
    const acts = document.createElement('span');
    acts.className = 'byte-note-acts';
    const off = document.createElement('button');
    off.type = 'button';
    off.className = 'byte-nbtn';
    off.setAttribute('data-byte-act', 'off');
    const report = document.createElement('a');
    report.className = 'byte-nbtn byte-quiet';
    report.textContent = 'Report';
    report.href = reportLink(feature);
    report.target = '_blank';
    report.rel = 'noopener noreferrer'; // no YouTube URL goes along as the referrer
    const x = document.createElement('button');
    x.type = 'button';
    x.className = 'byte-nx';
    x.setAttribute('data-byte-act', 'dismiss');
    x.setAttribute('aria-label', 'Dismiss');
    const xs = svgEl('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' });
    xs.appendChild(svgEl('path', { d: 'M6 6l12 12M18 6 6 18' }));
    x.appendChild(xs);
    acts.append(off, report, x);
    const mark = noticeMark();
    if (mark) note.appendChild(mark);
    note.append(msg, acts);
    wrap.appendChild(note);
    wrap.addEventListener('click', e => {
      const act = e.target instanceof Element && e.target.closest('[data-byte-act]');
      if (!act) return;
      if (act.getAttribute('data-byte-act') === 'dismiss') { dismissNotice(feature); return; }
      const key = Core.HEALTH_CHECKS[feature].storageKey;
      if (!key) return;
      x.focus({ preventScroll: true }); // the button goes; focus stays in the notice (round 2)
      try {
        chrome.storage.local.set({ [key]: false }); // the notice turns to "… are off" on the change
      } catch (_) { /* the extension was updated: this page's script is orphaned until a reload */ }
    });
    wrap.addEventListener('keydown', e => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      dismissNotice(feature);
    });
    return wrap;
  }

  // 'broken' while the setting is on (paused counts as on), 'off' once it's
  // switched off. Rewrites only on a change of mode.
  function noticeMode(feature) {
    const on = Core.HEALTH_CHECKS[feature].on(Core.effectiveState({ ...settings, paused: false }));
    return on ? 'broken' : 'off';
  }

  function syncNotice(feature) {
    const n = notices.get(feature);
    if (!n) return;
    const mode = noticeMode(feature);
    if (mode === n.mode) return;
    n.mode = mode;
    const copy = Core.noticeCopy(feature, mode);
    if (!n.quiet) writeNoticeText(n.wrap, copy); // the first words wait for showNotice's timer
    const off = n.wrap.querySelector('[data-byte-act="off"]');
    off.textContent = copy.turnOff || '';
    off.hidden = !copy.turnOff;
    n.wrap.querySelector('.byte-nbtn.byte-quiet').hidden = mode === 'off';
  }

  function writeNoticeText(wrap, copy) {
    const msg = wrap.querySelector('.byte-note-msg');
    const strong = document.createElement('strong');
    strong.textContent = copy.lead;
    msg.replaceChildren(strong, document.createTextNode(` ${copy.rest}`));
  }

  function syncNotices() {
    for (const feature of notices.keys()) {
      try { syncNotice(feature); } catch (_) {}
    }
  }

  function showNotice(feature) {
    if (pageHealth.noticed[feature]) return;
    pageHealth = Core.healthReduce(pageHealth, { type: 'noticed', feature });
    try {
      const place = noticePlace();
      if (!place) return;
      if (!document.getElementById(NOTICE_CSS_ID)) {
        const css = document.createElement('style');
        css.id = NOTICE_CSS_ID;
        css.textContent = NOTICE_CSS;
        (document.head || document.documentElement).appendChild(css);
      }
      const wrap = buildNotice(feature);
      const n = { wrap, mode: null, quiet: true };
      notices.set(feature, n);
      syncNotice(feature); // the buttons; the message stays empty for now
      place.parent.insertBefore(wrap, place.before);
      setTimeout(() => {
        if (notices.get(feature) !== n) return; // dismissed, or a new page visit
        n.quiet = false;
        try { writeNoticeText(wrap, Core.noticeCopy(feature, n.mode)); } catch (_) { /* fail safe */ }
      }, NOTICE_ANNOUNCE_MS);
    } catch (_) { notices.delete(feature); /* fail safe: no notice; the icon and popup still tell */ }
  }

  // The first element after `el` (outside it) that keyboard focus can land on,
  // or null. Bounded walk in document order.
  function focusableAfter(el) {
    const walker = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_ELEMENT);
    walker.currentNode = el;
    let node = walker.nextSibling();
    while (!node && walker.parentNode()) node = walker.nextSibling();
    for (let read = 0; node && read < FOCUS_MAX_SCAN; read++, node = walker.nextNode()) {
      if (node.matches(FOCUSABLE) && node.tabIndex >= 0 && !node.closest('[inert], [aria-hidden="true"]')
        && (node.checkVisibility ? node.checkVisibility({ visibilityProperty: true }) : node.getClientRects().length > 0)) return node;
    }
    return null;
  }

  // Folds away (Web Animations, ends on a timer), then goes. Not shown again on this visit.
  function dismissNotice(feature) {
    const n = notices.get(feature);
    notices.delete(feature);
    if (!n) return;
    const { wrap } = n;
    if (wrap.contains(document.activeElement)) {
      // Focus goes on to what follows the notice; nowhere (the page) only if nothing does.
      let next = null;
      try { next = focusableAfter(wrap); } catch (_) { next = null; }
      if (next) next.focus({ preventScroll: true });
      if (wrap.contains(document.activeElement)) document.activeElement.blur();
    }
    let folding = false;
    try {
      if (wrap.isConnected && canAnimate()) {
        wrap.animate(Core.collapseKeyframes(measureBox(wrap)), { id: M.ANIM_ID, duration: M.FOLD_MS, easing: M.EASE, fill: 'forwards' });
        folding = true;
      }
    } catch (_) { folding = false; }
    if (folding) setTimeout(() => wrap.remove(), M.FOLD_MS);
    else wrap.remove();
  }

  function removeNotices() {
    notices.clear();
    document.querySelectorAll(`[${NOTICE_ATTR}]`).forEach(el => el.remove());
  }

  // ── Feed memory ───────────────────────────────────────
  // The last feed BYTE measured, for the popup's channel-share face. Local only.

  let feedMemory = null; // the shared value as this tab last saw it (its own write or another tab's)
  let lastFeedCheck = 0;  // the last check that found the feed
  let feedPage = null;    // the feed page element seen at the last tick, and its kind
  let feedKind = null;
  let navigating = false; // yt-navigate-start..finish: location already names the next page

  function measureFeed(kind, channels, now) {
    const counts = {};
    let total = 0;
    for (const ch of channels) {
      const key = Core.normalizeHandle(ch.href) || ch.href;
      counts[key] = (counts[key] || 0) + ch.count;
      total += ch.count;
    }
    return { source: kind, at: now, total, counts };
  }

  function writeFeed(next, throttle) {
    if (!Core.shouldWriteFeedMemory(feedMemory, next, next.at, { throttle })) return;
    feedMemory = next;
    chrome.storage.local.set({ [STORAGE.FEED_MEMORY]: next });
  }

  // getChannels is the tick's shared, memoized walk, so a due check costs no extra pass.
  function rememberFeed(getChannels) {
    if (navigating) return;
    const kind = Core.pageKind(location.pathname);
    if (kind !== 'home' && kind !== 'subscriptions') { feedPage = null; return; }
    feedPage = activePage();
    feedKind = kind;
    const now = Date.now();
    // Throttle the check itself (before any DOM walk), not just the write. Only
    // a check that found the feed counts: the first ticks run before the grid renders.
    if (now - lastFeedCheck < Core.FEED_MEMORY_MIN_MS) return;
    const next = measureFeed(kind, getChannels(), now);
    if (!next.total) return;
    lastFeedCheck = now;
    writeFeed(next, true);
  }

  // Leaving the feed: write what it shows now, without the time throttle. At
  // yt-navigate-start the location already names the next page but the page
  // being left is still the active one (checked live), so it is read by
  // reference. If YouTube has swapped it already, nothing is written.
  function rememberFeedOnLeave() {
    const page = feedPage;
    feedPage = null;
    if (!page || activePage() !== page) return;
    writeFeed(measureFeed(feedKind, collectChannelData(), Date.now()), false);
  }

  // The channel page's canonical /@handle (lowercase), or null when not found.
  function channelHandleOnPage() {
    const fromPath = Core.normalizeHandle(location.pathname);
    if (fromPath) return fromPath;
    const root = activePage();
    for (const sel of Core.CHANNEL_HANDLE_SELECTORS) {
      try {
        for (const el of root.querySelectorAll(sel)) {
          const h = Core.normalizeHandle(el.getAttribute('href') || el.textContent);
          if (h) return h;
        }
      } catch (_) {}
    }
    return null;
  }

  // What BYTE is hiding on the page now, computed on demand: distinct Shorts
  // videos (Core.countHiddenShorts) and promo shelves (outermost matches).
  function hiddenCounts() {
    const root = activePage();
    let shorts = 0, promos = 0;
    if (state.hideShorts) {
      try {
        const nav = Core.SHORTS_NAV_SELECTORS.join(',');
        shorts = Core.countHiddenShorts(Core.outermost(root.querySelectorAll(Core.SHORTS_SELECTORS.join(','))).map(el => ({
          nav: el.matches(nav),
          hrefs: [...el.querySelectorAll(Core.SHORTS_LINK_SELECTOR)].map(a => a.getAttribute('href')),
        })));
      } catch (_) { shorts = 0; }
    }
    if (state.hidePromos) {
      try { promos = Core.outermost(root.querySelectorAll(Core.PROMO_SELECTORS.join(','))).length; } catch (_) { promos = 0; }
    }
    return { shorts, promos };
  }

  // ── Helpers ───────────────────────────────────────────

  function debounce(fn, ms) {
    let t;
    return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
  }

  function startObserver() {
    if (observer) return;
    const tick = debounce(() => {
      countNewElements();
      if (state.hideShorts && document.getElementById(STYLE_ID)) shortsCssTicks++;
      let walked = null;
      const getChannels = () => walked || (walked = collectChannelData());
      if (state.channelBar && !barBusy) updateInsightBar(getChannels);
      syncGhostCards();
      syncSort();
      rememberFeed(getChannels);
      scheduleHealth();
    }, 120);
    observer = new MutationObserver(tick);
    observer.observe(document.documentElement, { childList: true, subtree: true });
  }

  function stopObserver() {
    if (!observer) return;
    observer.disconnect();
    observer = null;
  }

  // ── Mini player on browse ─────────────────────────────
  // On /watch, a search or a click to a list page (home, channel, feed, …)
  // first moves the video into YouTube's own mini player, then replays the
  // action through YouTube's in-app navigation. Timeouts replay it anyway, and
  // errors fall back to a normal page load. Spec: docs/miniplayer-on-browse.md

  const MINI = Core.MINIPLAYER_SELECTORS;
  const MINI_TIMEOUT_MS = 2500; // YouTube hasn't reacted at all: replay the action
  // YouTube has started moving to the mini player (it navigates to / first,
  // which took ~1.8s signed in). Replaying before it's on stops the video, so
  // wait this much longer.
  const MINI_SLOW_TIMEOUT_MS = 8000;
  const MINI_RETRY_MS   = 800;  // press again if YouTube ignored the first press
  const MINI_SETTLE_MS  = 1000; // mini player on and no navigation running: replay

  let miniplayerEnabled = true;
  let replaying         = false;
  let pendingAction     = null; // { kind: 'search', query } | { kind: 'link', anchor, href }
  let stopWaiting       = null; // clears the timers and listeners of the current wait

  function isMiniplayerActive() {
    return !!document.querySelector(MINI.active);
  }

  function miniplayerSkipReason() {
    // Getters keep this cheap: the checks stop at the first reason.
    return Core.miniplayerSkipReason({
      enabled: miniplayerEnabled,
      get onWatch()          { return Core.isWatchPath(location.pathname); },
      replaying,
      get miniplayerActive() { return isMiniplayerActive(); },
      get fullscreen()       { return !!document.fullscreenElement; },
      get adShowing()        { return !!document.querySelector(MINI.adShowing); },
      get hasPlayer()        { return !!document.querySelector(MINI.player); },
    });
  }

  // While an action is waiting for the mini player, newer actions replace it.
  function shouldIntercept() {
    return !replaying && (pendingAction !== null || miniplayerSkipReason() === null);
  }

  // Runs fn with `replaying` set so our listeners let the action through.
  // Dispatching click/submit is synchronous, so the flag covers it exactly.
  function replay(fn) {
    replaying = true;
    try { fn(); } finally { replaying = false; }
  }

  function actionUrl(action) {
    return action.kind === 'search'
      ? '/results?search_query=' + encodeURIComponent(action.query)
      : new URL(action.href, location.href).href;
  }

  function replaySearch(query) {
    const input  = document.querySelector(MINI.searchInput);
    const button = document.querySelector(MINI.searchButton);
    if (!input || !button) {
      location.href = actionUrl({ kind: 'search', query });
      return;
    }
    input.value = query;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    replay(() => button.click());
  }

  function replayLink(anchor, href) {
    const url = new URL(href, location.href);
    if (url.pathname + url.search === location.pathname + location.search) return; // already there
    let target = anchor && anchor.isConnected ? anchor : null;
    if (!target) target = document.querySelector(`a[href="${CSS.escape(href)}"]`);
    if (target) replay(() => target.click());
    else location.href = url.href;
  }

  function replayAction(action) {
    try {
      if (action.kind === 'search') replaySearch(action.query);
      else replayLink(action.anchor, action.href);
    } catch (_) {
      location.href = actionUrl(action);
    }
  }

  // Current players have no mini player button; the "i" shortcut works and
  // YouTube accepts it from a script.
  function pressMiniplayer() {
    const button = document.querySelector(MINI.button);
    if (button && button.checkVisibility && button.checkVisibility()) {
      button.click();
      return;
    }
    document.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'i', code: 'KeyI', keyCode: 73, which: 73, bubbles: true, cancelable: true,
    }));
  }

  // The user chose something else (another video): drop the waiting
  // action so it can't replace that choice later.
  function cancelPendingAction() {
    if (stopWaiting) stopWaiting();
    pendingAction = null;
  }

  // Turns the mini player on (YouTube then navigates to /) and replays
  // pendingAction once the mini player is on and that navigation is done.
  function moveToMiniplayerThen(action) {
    if (pendingAction) {
      pendingAction = action;
      return;
    }
    pendingAction = action;

    let navStarted  = false;
    let navFinished = false;
    let done        = false;
    let settleTimer = null;
    let timeoutTimer = null;
    let retryTimer   = null;
    let appObserver  = null;
    const app = document.querySelector('ytd-app');

    const stop = () => {
      done = true;
      if (stopWaiting === stop) stopWaiting = null;
      clearTimeout(timeoutTimer);
      clearTimeout(retryTimer);
      clearTimeout(settleTimer);
      if (appObserver) appObserver.disconnect();
      document.removeEventListener('yt-navigate-start', onStart, true);
      document.removeEventListener('yt-navigate-finish', onFinish, true);
    };
    stopWaiting = stop;
    const finish = () => {
      if (done) return;
      stop();
      const next = pendingAction;
      pendingAction = null;
      replayAction(next);
    };
    // While YouTube's navigation to / is still running, replaying would stop
    // the video: leave it to yt-navigate-finish (onFinish) or the slow timeout.
    const settle = () => {
      if (navStarted && !navFinished) return;
      finish();
    };
    const check = () => {
      if (!isMiniplayerActive()) return;
      if (navFinished) finish();
      else if (!settleTimer) settleTimer = setTimeout(settle, MINI_SETTLE_MS);
    };
    const onStart  = () => { navStarted = true; };
    const onFinish = () => { navFinished = true; check(); };

    document.addEventListener('yt-navigate-start', onStart, true);
    document.addEventListener('yt-navigate-finish', onFinish, true);
    if (app) {
      appObserver = new MutationObserver(check);
      appObserver.observe(app, { attributes: true, attributeFilter: ['miniplayer-is-active'] });
    }
    timeoutTimer = setTimeout(() => {
      if (navStarted && !done) timeoutTimer = setTimeout(finish, MINI_SLOW_TIMEOUT_MS);
      else finish();
    }, MINI_TIMEOUT_MS);
    // A second press while the mini player is on would close it, so only
    // retry when nothing happened at all.
    retryTimer = setTimeout(() => {
      if (!done && !navStarted && !isMiniplayerActive()) pressMiniplayer();
    }, MINI_RETRY_MS);

    try {
      pressMiniplayer();
    } catch (_) {
      finish();
    }
  }

  function intercept(e, action) {
    e.preventDefault();
    e.stopImmediatePropagation();
    try {
      moveToMiniplayerThen(action);
    } catch (_) {
      cancelPendingAction();
      location.href = actionUrl(action);
    }
  }

  function currentSearchQuery() {
    const input = document.querySelector(MINI.searchInput);
    return input ? input.value.trim() : '';
  }

  function blurSearch() {
    const el = document.activeElement;
    if (el && el.matches && el.matches(MINI.searchInput)) el.blur();
  }

  // Picks a suggestion from the search dropdown. YouTube searches on press
  // (pointerdown/mousedown), before any click, so this runs for all three;
  // repeats for the same press just replace the pending action.
  // The row a press landed in: the listbox child containing the target.
  function suggestionRow(target) {
    const list = target.closest(MINI.searchSuggestionList);
    if (!list) return null;
    let row = target;
    while (row && row.parentElement !== list) row = row.parentElement;
    return row;
  }

  function onSuggestionPress(e) {
    if (!Core.isPlainLeftClick(e) || !(e.target instanceof Element)) return false;
    const row = suggestionRow(e.target);
    if (!row) return false;
    const option = row.matches('[role="option"]') ? row : row.querySelector('[role="option"]');
    if (!option) return false;
    // Other controls in the row (e.g. "Remove" on a history entry) keep
    // their own behavior.
    const control = e.target.closest('button, a, [role="button"]');
    if (control && !option.contains(control)) return false;
    if (!shouldIntercept()) return false;
    const query = (option.getAttribute('aria-label') || option.textContent || '').trim();
    if (!query) return false;
    blurSearch();
    intercept(e, { kind: 'search', query });
    return true;
  }

  // Capture phase on document runs before YouTube's own handlers.
  document.addEventListener('pointerdown', onSuggestionPress, true);
  document.addEventListener('mousedown', onSuggestionPress, true);

  document.addEventListener('click', e => {
    if (!Core.isPlainLeftClick(e) || !(e.target instanceof Element)) return;
    if (!shouldIntercept()) return;

    if (e.target.closest(MINI.searchButton)) {
      const query = currentSearchQuery();
      if (!query) return;
      blurSearch();
      intercept(e, { kind: 'search', query });
      return;
    }

    if (onSuggestionPress(e)) return;

    const anchor = e.target.closest('a[href]');
    if (!anchor || Core.targetOpensNewContext(anchor.getAttribute('target'))) return;
    const href = anchor.getAttribute('href');
    if (Core.classifyLink(href, location.href) !== 'list') {
      // Another video etc. while an action waits: YouTube opens it, and the
      // waiting action must not navigate away from it afterwards.
      if (pendingAction && Core.cancelsPendingAction(href, location.href)) cancelPendingAction();
      return;
    }
    intercept(e, { kind: 'link', anchor, href });
  }, true);

  document.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || e.isComposing || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
    if (!(e.target instanceof Element) || !e.target.matches(MINI.searchInput)) return;
    if (!shouldIntercept()) return;
    const query = e.target.value.trim();
    if (!query) return;
    blurSearch();
    intercept(e, { kind: 'search', query });
  }, true);

  document.addEventListener('submit', e => {
    if (!(e.target instanceof Element) || !e.target.closest(MINI.searchbox)) return;
    if (!shouldIntercept()) return;
    const query = currentSearchQuery();
    if (!query) return;
    blurSearch();
    intercept(e, { kind: 'search', query });
  }, true);

  // ── Lifecycle ─────────────────────────────────────────

  // Outline for the feature the popup is hovering. Rewrites only on change.
  function applyHighlight() {
    const css = highlight ? Core.buildHighlightCSS(highlight, Core.paletteFor(settings.accent).accent) : '';
    let el = document.getElementById(HIGHLIGHT_STYLE_ID);
    if (!css) {
      if (el) el.remove();
      return;
    }
    if (!el) {
      el = document.createElement('style');
      el.id = HIGHLIGHT_STYLE_ID;
      (document.head || document.documentElement).appendChild(el);
    }
    if (el.textContent !== css) el.textContent = css;
  }

  // Applies everything from the effective state. Every step is idempotent, so
  // this is cheap to call on storage changes and on each navigation.
  // `trigger` says where the change came from ('init' | 'storage' | 'compare' |
  // 'navigate' | 'instant'); only 'storage' may animate (Core.motionMode).
  function applyAll(trigger = 'instant') {
    // A change during phase B (e.g. + + on the stepper): the cards' rects now
    // include the running FLIP, so the next FLIP starts where they are seen.
    let seen = null;
    if (trigger === 'storage' && motion && !motion.commit) {
      try { seen = cardRects(); } catch (_) { /* start from the layout */ }
    }
    settleMotion();
    // A feature whose health check failed stays on YouTube's layout for this page.
    const target = Core.applyHealth(Core.effectiveState(settings, { comparing }), pageHealth);
    miniplayerEnabled = target.miniplayer;
    let mode = 'instant';
    if (trigger === 'storage') {
      try {
        mode = Core.motionMode({ trigger, reducedMotion: reducedMotion(), hidden: document.hidden });
      } catch (_) { /* fail safe: instant */ }
    }
    const changes = Core.diffState(state, target);
    if (mode === 'animate' && changes.length) transition(target, changes, seen);
    else commitState(target);
    syncNotices();
    reportHealth();
  }

  // ── Motion ────────────────────────────────────────────
  // A settings change from the popup ('storage') moves the page instead of
  // jumping: leaving content fades or collapses (phase A), then the state is
  // committed, the grid cards FLIP to their new places and arrivals fade or
  // expand (phase B). Web Animations only: nothing writes inline styles or
  // attributes, so the observer never sees an animation. Every phase ends on a
  // timer (animation.finished rejects when cancelled), and any failure commits
  // instantly. One mover per transaction: when the grid FLIPs, everything in
  // it only fades. Spec: design-detail "Task 9".

  const M = Core.MOTION;
  let motion = null; // { anims, commit: fn|null, bar: bool, timer }

  function reducedMotion() {
    return matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function canAnimate() {
    try {
      return typeof document.documentElement.animate === 'function' && !reducedMotion();
    } catch (_) { return false; }
  }

  // Ends the running motion at once: commit first, then cancel, in the same
  // task, so no frame shows hidden content coming back.
  function settleMotion() {
    const m = motion;
    if (!m) return;
    motion = null;
    clearTimeout(m.timer);
    try {
      if (m.commit) m.commit();
    } finally {
      for (const a of m.anims) { try { a.cancel(); } catch (_) {} }
      if (m.bar) releaseBar();
    }
  }

  function releaseBar() {
    barBusy = false;
    try { if (state.channelBar) updateInsightBar(); } catch (_) {}
  }

  function startMotion(commit) {
    settleMotion();
    return (motion = { anims: [], commit, bar: false, timer: null });
  }

  // Ends `m` after `ms` (plus a frame of slack: an animation starts on the next frame).
  function endMotion(m, ms, next = settleMotion) {
    if (!m.anims.length) { if (motion === m) motion = null; return false; }
    if (m.bar) barBusy = true;
    m.timer = setTimeout(next, ms);
    return true;
  }

  function play(m, el, keyframes, duration, fill = 'none', delay = 0) {
    m.anims.push(el.animate(keyframes, { id: M.ANIM_ID, duration, delay, easing: M.EASE, fill }));
    if (el.id === INSIGHT_BAR_ID) m.bar = true;
  }

  // The border-box height and the computed vertical box (collapse/expandKeyframes' contract).
  function measureBox(el, cs = getComputedStyle(el)) {
    const px = v => parseFloat(v) || 0;
    return {
      height: el.offsetHeight ?? el.getBoundingClientRect().height,
      marginTop: px(cs.marginTop), marginBottom: px(cs.marginBottom),
      paddingTop: px(cs.paddingTop), paddingBottom: px(cs.paddingBottom),
      borderTopWidth: px(cs.borderTopWidth), borderBottomWidth: px(cs.borderBottomWidth),
    };
  }

  // In-view, outermost matches of the features' selectors: { el, r, feature }.
  // `skip` drops targets before the MAX_FADE cap counts them. Reads only.
  function motionTargets(features, skip = () => false) {
    const found = new Map(); // element -> feature
    for (const f of features) {
      for (const sel of Core.HIGHLIGHT_SELECTORS[f] || []) {
        try { document.querySelectorAll(sel).forEach(el => { if (!found.has(el)) found.set(el, f); }); } catch (_) {}
      }
    }
    const out = [];
    for (const [el, feature] of found) {
      if (out.length >= M.MAX_FADE) break;
      let p = el.parentElement;
      while (p && !found.has(p)) p = p.parentElement;
      if (p || skip(el)) continue;
      const r = el.getBoundingClientRect();
      if (Core.inView(r, innerHeight, M.VIEW_MARGIN_PX)) out.push({ el, r, feature });
    }
    return out;
  }

  // { el, box, row }: `row` = full width (a fade lifts instead of scaling);
  // `box` = collapse/expand it. A feature's rows collapse only outside the
  // FLIPping grid, and only when all of them can (at
  // most MAX_COLLAPSE); otherwise that feature's targets all fade.
  function planRows(targets, flip) {
    const plans = targets.map(({ el, r, feature }) => {
      let p = el.parentElement;
      while (p && !p.getBoundingClientRect().width) p = p.parentElement;
      const cs = getComputedStyle(el);
      const row = !!p && r.width >= M.ROW_RATIO * p.getBoundingClientRect().width && cs.display !== 'inline';
      const collapsible = row && !(flip && el.closest('ytd-rich-grid-renderer'));
      return { el, feature, row, box: collapsible ? measureBox(el, cs) : null };
    });
    const count = {};
    for (const p of plans) if (p.box) count[p.feature] = (count[p.feature] || 0) + 1;
    return plans.map(({ el, feature, row, box }) =>
      ({ el, row, box: count[feature] > M.MAX_COLLAPSE ? null : box }));
  }

  function gridCards() {
    try { return seenOrder([...activePage().querySelectorAll(Core.MOTION_SELECTORS.flip.join(','))]); } catch (_) { return []; }
  }

  // Grid card rects in DOM order from the top of the band to 2 viewports down.
  function cardRects() {
    const rects = new Map();
    for (const el of gridCards()) {
      if (rects.size >= M.MAX_FLIP) break;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height || r.bottom < -M.VIEW_MARGIN_PX) continue;
      if (r.top > 2 * innerHeight) break;
      rects.set(el, r);
    }
    return rects;
  }

  // Phase A: leaving content fades (or collapses, for rows), then phase B.
  // `seen`: card rects read during a running phase B (see applyAll), or null.
  function transition(target, changes, seen) {
    try {
      if (!canAnimate()) { commitState(target); return; }
      if (changes.some(c => c.feature === 'list')) { settleIn(target); return; }
      // Every feature diffState reports can move the grid's cards.
      const inView = r => Core.inView(r, innerHeight, M.VIEW_MARGIN_PX);
      const flip = [...cardRects().values(), ...(seen ? seen.values() : [])].some(inView);
      const leaving = planRows(motionTargets(changes.filter(c => c.dir === 'hide').map(c => c.feature)), flip);
      const m = startMotion(() => commitState(target));
      for (const { el, box, row } of leaving) {
        play(m, el, box ? Core.collapseKeyframes(box) : Core.fadeKeyframes('out', { row }), M.HIDE_MS, 'forwards');
      }
      if (endMotion(m, M.HIDE_MS, () => arrive(target, changes, flip, null))) return;
      arrive(target, changes, flip, seen); // nothing left first: the seen rects are still true
    } catch (_) {
      fallback(target);
    }
  }

  // Phase B: commit, FLIP the grid cards to their new places, bring arrivals in.
  function arrive(target, changes, flip, seen) {
    try {
      const vh = innerHeight, band = M.VIEW_MARGIN_PX;
      const before = !flip ? new Map() : seen || cardRects();
      settleMotion(); // commits phase A and cancels its animations
      if (state !== target) commitState(target);

      // Reads: new card rects, then the arrivals.
      const scale = changes.some(c => c.feature === 'grid');
      const flips = [], fadeIns = [], moved = new Set();
      if (flip) {
        for (const el of gridCards()) {
          if (flips.length + fadeIns.length >= M.MAX_FLIP) break;
          const b = before.get(el), a = el.getBoundingClientRect();
          if (!b && a.top > vh + band) break;
          const shownAfter = Core.inView(a, vh, band);
          if (!shownAfter && !(b && Core.inView(b, vh, band))) continue;
          const d = b && b.width > 0 ? Core.flipDelta(b, a, { scale }) : null;
          if (d && !Core.flipScaleTooLarge(d.s)) flips.push({ el, d });
          else if (shownAfter && (d || !(b && b.width > 0))) fadeIns.push(el);
          else continue;
          moved.add(el);
        }
      }
      const inMoved = el => { for (let p = el; p; p = p.parentElement) if (moved.has(p)) return true; return false; };
      const shows = changes.filter(c => c.dir === 'show').map(c => c.feature);
      const arrivals = planRows(motionTargets(shows, inMoved), flip);

      // Writes.
      const m = startMotion(null);
      for (const { el, d } of flips) {
        play(m, el, [{ transform: `translate(${d.dx}px, ${d.dy}px) scale(${d.s})`, transformOrigin: '0 0' },
          { transform: 'none', transformOrigin: '0 0' }], M.FLIP_MS);
      }
      for (const el of fadeIns) {
        play(m, el, Core.fadeKeyframes('in', { row: el.matches('ytd-rich-section-renderer') }), M.SHOW_MS);
      }
      for (const { el, box, row } of arrivals) {
        play(m, el, box ? Core.expandKeyframes(box) : Core.fadeKeyframes('in', { row }), M.SHOW_MS);
      }
      endMotion(m, Math.max(flips.length ? M.FLIP_MS : 0, M.SHOW_MS) + 32);
    } catch (_) {
      fallback(target);
    }
  }

  // Between grid and list: the new layout is there at once, and what's on
  // screen settles into it, the top first.
  function settleIn(target) {
    commitState(target);
    const m = startMotion(null);
    endMotion(m, land(m, null, cardsSeen()) + 32);
  }

  const onScreen = r => !!r && r.width > 0 && r.bottom > M.TOP_PX && r.top < innerHeight + M.TOP_PX;

  // Where the feed's cards and sections are seen, mid-move too. All of them:
  // a sort can bring any card on screen.
  function cardsSeen() {
    return new Map(gridCards().map(el => [el, el.getBoundingClientRect()]));
  }

  // The second half of a move, from `before` (null = no way to tell: all of
  // them settle in). Returns how long it takes.
  function land(m, before, after) {
    const here = [...after].filter(([, r]) => onScreen(r)).sort(([, a], [, b]) => a.top - b.top || a.left - b.left);
    const lines = [...new Set(here.map(([, r]) => Math.round(r.top)))];
    const step = state.listView ? M.STEP_LIST_MS : M.STEP_GRID_MS;
    let total = 0;
    const run = (el, frames, ms, delay = 0) => { play(m, el, frames, ms, 'backwards', delay); total = Math.max(total, ms + delay); };
    for (const [el, a] of here) {
      const b = before && before.get(el);
      const wait = Math.min(lines.indexOf(Math.round(a.top)), M.MAX_STEPS) * step;
      const near = b && b.width && b.top < a.top ? -M.NEAR_PX : M.NEAR_PX;
      if (!before) { run(el, [{ transform: `translateY(${M.NEAR_PX}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], M.ARRIVE_MS, wait); continue; }
      if (!onScreen(b)) { run(el, [{ transform: `translateY(${near}px) scale(.97)`, opacity: 0 }, { transform: 'none', opacity: 1 }], M.ARRIVE_MS, wait / 2); continue; }
      const d = Core.flipDelta(b, a);
      if (!d) continue;
      run(el, [{ transform: `translate(${d.dx}px, ${d.dy}px)` }, { transform: 'none' }], M.GLIDE_MS);
      // Rows pass over each other, not through each other.
      if (state.listView) run(el, [{ backgroundColor: PAGE_COLOUR }, { backgroundColor: PAGE_COLOUR }], M.GLIDE_MS - 40);
    }
    return total;
  }

  const PAGE_COLOUR = 'var(--yt-sys-color-baseline--base-background, #0f0f0f)';

  // Sorting (A. Glide, design/reviews round 27). `change` puts the videos in
  // their new places. Those that leave the screen fade where they were while
  // the others hold still; then those that stay glide to their new places and
  // new ones come in from the side they were on.
  function glide(change) {
    let before = null;
    try { if (canAnimate() && !document.hidden) before = cardsSeen(); } catch (_) { /* no motion */ }
    settleMotion();
    const y = scrollY;
    change();
    if (scrollY !== y) scrollTo({ top: y, behavior: 'instant' }); // before measuring where things are
    if (!before) return;
    try {
      const after = cardsSeen();
      const leaving = new Set([...before].filter(([el, b]) => onScreen(b) && !onScreen(after.get(el))).map(([el]) => el));
      const second = () => {
        settleMotion();
        try { const m = startMotion(null); endMotion(m, land(m, before, after) + 32); } catch (_) { settleMotion(); }
      };
      if (!leaving.size) { second(); return; }
      const m = startMotion(null);
      for (const [el, b] of before) {
        const a = after.get(el), was = onScreen(b);
        if (!a?.width || (!was && !onScreen(a))) continue;
        const at = `translate(${b.left - a.left}px, ${b.top - a.top}px)`, out = leaving.has(el);
        play(m, el, was ? [{ transform: at, opacity: 1 }, { transform: at + (out ? ' scale(.97)' : ''), opacity: out ? 0 : 1 }]
          : [{ opacity: 0 }, { opacity: 0 }], M.LEAVE_MS, 'both');
      }
      endMotion(m, M.LEAVE_MS, second);
    } catch (_) {
      settleMotion();
    }
  }

  function fallback(target) {
    try { settleMotion(); } catch (_) {}
    if (state !== target) commitState(target);
  }

  // Channel bar folds (part: 'rest', the panel; 'ones', the one-video names):
  // unfold expands one, fold collapses it and then hides it. The toggle flips
  // at once; barBusy holds re-renders while the fold moves.
  function unfoldInsight(bar, part = 'rest') {
    settleMotion();
    setOpen(part, true);
    syncExpanded(bar);
    try {
      const panel = bar.querySelector(BAR_PARTS[part].panel);
      if (!panel || !canAnimate()) return;
      const m = startMotion(null);
      m.bar = true;
      play(m, panel, Core.expandKeyframes(measureBox(panel)), M.UNFOLD_MS);
      endMotion(m, M.UNFOLD_MS + 32);
    } catch (_) {
      settleMotion();
    }
  }

  function foldInsight(bar, part = 'rest') {
    const panel = bar.querySelector(BAR_PARTS[part].panel);
    let box = null;
    // Measured before settling: a fold during the unfold starts at the height seen.
    try { if (panel && canAnimate()) box = measureBox(panel); } catch (_) {}
    settleMotion();
    setOpen(part, false);
    if (part === 'rest') setOpen('ones', false); // it opens again folded
    try {
      // Settling can re-render the bar (releaseBar): fold the panel shown now.
      const live = box && bar.isConnected ? bar.querySelector(BAR_PARTS[part].panel) : null;
      if (!live) { syncExpanded(bar); return; }
      syncToggles(bar);
      const m = startMotion(() => syncExpanded(bar));
      m.bar = true;
      play(m, live, Core.collapseKeyframes(box), M.FOLD_MS, 'forwards');
      endMotion(m, M.FOLD_MS);
    } catch (_) {
      settleMotion();
      syncExpanded(bar);
    }
  }

  // Makes `target` the committed state (what the observer, counters and
  // GET_STATUS read) and runs every applier.
  function commitState(target) {
    state = target;

    if (state.hideShorts) injectCSS(); else removeCSS();
    applyPromoStyle(state.hidePromos);
    if (state.gridColumns === null) removeGridStyle(); else applyGridStyle(state.gridColumns);
    setStyle(THUMB_STYLE_ID, state.hideThumbs ? 'a.ytLockupViewModelContentImage { display: none !important; }' : null);
    applyListStyle(state.listView);
    applyTitlesStyle(state.calmTitles);
    watchCards(state.listView || state.calmTitles);
    syncCards();
    applyHighlight();

    if (state.channelBar) {
      injectInsightCSS();
      updateInsightBar();
    } else {
      removeInsightBar();
    }

    applySort();

    const visualOn = state.hideShorts || state.hidePromos || state.hideThumbs
      || state.calmTitles || state.channelBar || state.gridColumns !== null;
    if (visualOn) {
      startObserver();
      countNewElements();
      syncGhostCards();
    } else {
      stopObserver();
      syncGhostCards(); // restores skeleton cards
    }
    scheduleHealth();
  }

  function removeInsightBar() {
    const bar = document.getElementById(INSIGHT_BAR_ID);
    if (bar) { openSort(false); bar.remove(); }
    insightKey = '';
    tipTarget = null;
  }

  function readAndApply(trigger) {
    chrome.storage.local.get(null, data => {
      settings = Core.readSettings(data);
      applyAll(trigger);
    });
  }

  function init() {
    readAndApply('init');
  }

  // byte_count and byte_feed_memory change on their own, so they must not trigger a re-apply.
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    // Another tab may have replaced the remembered feed: compare the next
    // write against the shared value, not this tab's last write.
    if (STORAGE.FEED_MEMORY in changes) feedMemory = changes[STORAGE.FEED_MEMORY].newValue || null;
    if (Object.keys(changes).some(k => k !== STORAGE.COUNT && k !== STORAGE.FEED_MEMORY && k.startsWith('byte_'))) readAndApply('storage');
  });

  // ── YouTube SPA navigation ────────────────────────────

  document.addEventListener('yt-navigate-start', () => {
    try { rememberFeedOnLeave(); } catch (_) { /* fail safe: keep the last memory */ }
    navigating = true;
  });

  // A new page starts with the channel bar folded.
  document.addEventListener('yt-navigate-finish', () => {
    navigating = false;
    resetHealth(); // a new page visit: every feature is tried again
    resetSort();
    onesExpanded = false;
    insightExpanded = false;
    applyAll('navigate');
  });

  // ── Messages from popup ───────────────────────────────

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg.type === 'GET_STATUS') {
      const page = Core.pageKind(location.pathname);
      const feed = page === 'home' || page === 'subscriptions';
      const channelCounts = feed ? collectChannelData().map(ch => ch.count) : [];
      const channel = page === 'channel' ? channelHandleOnPage() : null;
      sendResponse({ sessionBlocked, page, channelCounts, hidden: hiddenCounts(), channel, health: currentHealth() });
      return;
    }
  });

  // The popup holds a port open while it is showing. Hold-to-compare and hover
  // outlines last only as long as the port; any disconnect resets them.
  chrome.runtime.onConnect.addListener(port => {
    if (port.name !== 'byte-popup') return;
    port.onMessage.addListener(msg => {
      if (msg.type === 'COMPARE') {
        comparing = msg.on === true;
        applyAll('compare');
      } else if (msg.type === 'HIGHLIGHT') {
        highlight = typeof msg.feature === 'string' ? msg.feature : null;
        applyHighlight();
      }
    });
    // Closing the popup mid-animation must not cut it: re-apply only if a
    // compare was held.
    port.onDisconnect.addListener(() => {
      const wasComparing = comparing;
      comparing = false;
      highlight = null;
      if (wasComparing) applyAll('compare'); else applyHighlight();
    });
  });

  init();
})();
