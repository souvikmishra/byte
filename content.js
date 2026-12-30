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
  const LOAD_STYLE_ID   = 'byte-fullload-style';
  const PROCESSED_ATTR  = 'data-byte-seen';
  const LIST_STYLE_ID   = 'byte-list-style';
  const TITLES_STYLE_ID = 'byte-titles-style';
  const SORT_STYLE_ID   = 'byte-sort-style';
  const GLASS_STYLE_ID  = 'byte-glass-style';
  const GHOST_STYLE_ID  = 'byte-ghost-style';
  const GONE            = 'data-byte-gone'; // a card removed with Curate; its value is the video's id
  const STORAGE         = Core.STORAGE;

  // ── State ─────────────────────────────────────────────

  let settings         = Core.readSettings({});
  let comparing        = false; // set by the popup's compare hold (Task 4)
  let highlight        = null;  // feature id the popup is hovering, or null
  let state            = Core.effectiveState(settings, { comparing });
  let sessionBlocked   = 0;
  let observer         = null;
  let load             = { phase: 'idle' }; // full load (Core.fullLoadStep)
  let insightKey       = '';    // last HTML written to the channel bar
  let insightExpanded  = false; // channel bar panel open; reset on navigation
  let onesExpanded     = false; // its one-video names open; reset on navigation
  let barBusy          = false; // the channel bar is animating: hold its re-renders
  let barHeld          = false; // one was held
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

  // One question to the page, not one per selector: :is() also skips any a browser can't read.
  const NEW_SHORTS = `:is(${Core.SHORTS_SELECTORS.join(',')}):not([${PROCESSED_ATTR}])`;

  const CSS_RULE = Core.buildShortsCSS();

  function applyShortsStyle(on) {
    if (on !== !!document.getElementById(STYLE_ID)) shortsCssTicks = 0;
    setStyle(STYLE_ID, on ? CSS_RULE : null);
  }

  function countNewElements() {
    if (!state.hideShorts) return;
    const fresh = document.querySelectorAll(NEW_SHORTS), newCount = fresh.length;
    if (newCount === 0) return;
    for (const el of fresh) el.setAttribute(PROCESSED_ATTR, '1');
    sessionBlocked += newCount;
    chrome.storage.local.get(STORAGE.COUNT, data => {
      chrome.storage.local.set({ [STORAGE.COUNT]: (data[STORAGE.COUNT] || 0) + newCount });
    });
  }

  // ── Promo sections ────────────────────────────────────

  // Hidden via CSS only and kept out of SHORTS_SELECTORS so they don't count as blocked.
  const PROMO_SELECTORS = Core.PROMO_SELECTORS.join(',\n');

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
    if (load.phase === 'busy') return; // the load-more element is out of the layout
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
    const items = seenOrder([...cont.parentElement.children]).reverse();
    let last = null, partial = 0, line = 0;
    for (const el of items) {
      if (el === cont || !el.offsetHeight) continue;
      if (!last) last = el;
      if (el.matches(S.card)) {
        if (el.offsetTop !== last.offsetTop) break;
        const cs = getComputedStyle(el);
        line = Math.max(line, el.offsetHeight + parseFloat(cs.marginTop) + parseFloat(cs.marginBottom));
        partial++;
      } else break;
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
  // topic changes, so both are worked out again before the next frame for every
  // card that changed: none ever shows another video's title or time.

  const LIST = Core.LIST_SELECTORS;
  const TITLES = Core.TITLE_LINKS.join(',');
  const calmed = new WeakMap(); // title link -> [YouTube's text, ours or null]
  const FRAME = `${LIST.contents}, ${Core.GHOST_SELECTORS.continuation}`; // the feed around the cards
  const UNIT = `${LIST.card}, ytd-video-renderer, yt-lockup-view-model`; // what one video's words are in
  let cardWatch = null;
  let cardFrame = 0;
  let changed = new Set();  // cards, or whole parts of the page, to read before the next frame
  let cardsAt = 0;          // when all of them were read
  const CARDS_MS = 2000;
  let cardsDue = 0;         // the timer for the next time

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

  const within = (root, sel) => (root.nodeType === 1 && root.matches(sel) ? [root, ...root.querySelectorAll(sel)] : root.querySelectorAll(sel));

  function syncTitles(root) {
    for (const link of within(root, TITLES)) {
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

  function syncListCells(root) {
    for (const card of within(root, LIST.card)) {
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

  // All cards, or only the parts that changed.
  function syncCards(parts) {
    if (cardFrame) cancelAnimationFrame(cardFrame);
    cardFrame = 0;
    changed = new Set();
    if (!parts) cardsAt = Date.now();
    try {
      for (const root of parts || [activePage()]) {
        if (!root.isConnected || (parts && root.matches(FRAME))) continue;
        if (state.calmTitles) syncTitles(root);
        if (state.listView) syncListCells(root);
      }
      if (state.listView && (!parts || [...parts].some(root => !root.matches(UNIT) || root.matches(LIST.card)))) { syncListHead(); syncGhostCards(); }
      if (parts) feedAt++;
    } catch (_) { /* fail safe: YouTube's own titles and lengths */ }
  }

  // Which cards the page's changes are about: the one something changed in, or
  // whatever was added outside of one.
  function noteCards(records) {
    for (const r of records) {
      if (ownRecord(r)) continue;
      const at = r.target.nodeType === 1 ? r.target : r.target.parentElement;
      const unit = at && (at.closest(LIST.card) || at.closest(UNIT) || at.closest(TITLES));
      if (unit) { changed.add(unit); continue; }
      for (const n of r.addedNodes) if (n.nodeType === 1 && (n.matches(UNIT) || n.querySelector(UNIT))) changed.add(n);
      if (at && at.closest(FRAME)) changed.add(at); // only for the list's header and the loading rows
    }
    if (changed.size && !cardFrame) cardFrame = requestAnimationFrame(() => syncCards(changed));
  }

  function watchCards(on) {
    if (on === !!cardWatch) return;
    if (!on) { cardWatch.disconnect(); cardWatch = null; if (cardFrame) cancelAnimationFrame(cardFrame); cardFrame = 0; changed = new Set(); return; }
    // At most once a frame, before it is painted. Attributes aren't watched, so our own writes don't count.
    cardWatch = new MutationObserver(noteCards);
    cardWatch.observe(document.documentElement, { childList: true, characterData: true, subtree: true });
  }

  // ── Channel insight bar ───────────────────────────────

  // An icon as a mask, so that a list of a hundred rows gets no nodes for it.
  const wayIcon = d => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='#000' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'><path d='${d}'/></svg>`)}")`;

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
    /* Sort: 28px tall in a 22px row, so the bar keeps its height. */
    #byte-insight .byte-sort {
      flex: none;
      display: inline-flex;
      align-items: center;
      gap: 8px;
      height: 28px;
      margin: -3px 0;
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
    /* New videos wait below the sorted ones: the dot turns red and a little bigger. */
    #byte-insight .byte-sort[data-late] .byte-sort-ic::after { transform: scale(1.25); background: #ff453a; }
    #byte-insight .byte-sort-note {
      position: absolute;
      z-index: 8;
      top: calc(100% + 10px);
      right: -8px;
      box-sizing: border-box;
      width: min(272px, 100% + 16px);
      padding: 13px 14px 12px;
      border-radius: 14px;
      background: #1f1f23;
      color: var(--byte-ink2);
      box-shadow: 0 0 0 1px var(--byte-line), 0 18px 44px -14px rgba(0, 0, 0, .55);
      white-space: normal;
    }
    html:not([dark]) #byte-insight .byte-sort-note { background: #fff; }
    #byte-insight .byte-sort-note::before { content: ""; position: absolute; top: -5px; right: calc(var(--byte-at, 90px) - 5px); width: 10px; height: 10px; background: inherit; box-shadow: -1px -1px 0 var(--byte-line); transform: rotate(45deg); }
    #byte-insight .byte-sort-note b { display: block; font-size: 14px; font-weight: 600; color: var(--byte-ink); }
    #byte-insight .byte-sort-note div { display: flex; gap: 6px; margin-top: 10px; }
    #byte-insight .byte-sort-note button { height: 30px; padding: 0 12px; border: 0; border-radius: 15px; background: var(--byte-tint2); color: var(--byte-ink); font: inherit; font-weight: 600; cursor: pointer; outline: none; }
    #byte-insight .byte-sort-note button:first-child { background: var(--byte-ink); color: var(--byte-bg); }
    #byte-insight .byte-sort-note button:focus-visible { box-shadow: 0 0 0 2px var(--byte-bg), 0 0 0 4px var(--byte-ink); }
    #byte-insight .byte-sort-menu {
      position: absolute;
      z-index: 9;
      top: calc(100% + 7px);
      right: var(--byte-sort-right, -8px);
      box-sizing: border-box;
      width: 216px;
      padding: 5px;
      border-radius: 14px;
      background: #1f1f23;
      box-shadow: 0 0 0 1px var(--byte-line), 0 18px 44px -14px rgba(0, 0, 0, .55);
      transform-origin: calc(100% - 28px) 0;
    }
    html:not([dark]) #byte-insight .byte-sort-menu { background: #fff; }
    #byte-insight .byte-sort-menu button {
      display: flex;
      align-items: center;
      justify-content: space-between;
      width: 100%;
      height: 34px;
      padding: 0 10px;
      border: 0;
      border-radius: 8px;
      background: none;
      color: var(--byte-ink);
      font: inherit;
      font-size: 13.5px;
      text-align: left;
      cursor: pointer;
      outline: none;
    }
    #byte-insight .byte-sort-menu button[aria-checked="true"] { background: var(--byte-tint); font-weight: 600; }
    #byte-insight .byte-sort-menu button:is(:hover, :focus-visible) { background: var(--byte-tint2); }
    #byte-insight .byte-sort-menu button:focus-visible { box-shadow: inset 0 0 0 2px var(--byte-ink); }
    #byte-insight .byte-sort-menu button[aria-checked="true"]::after { content: "✓" / ""; }
    #byte-insight .byte-sort-menu .byte-sort-in { justify-content: flex-start; gap: 10px; height: 50px; margin-bottom: 6px; background: var(--byte-tint); font-weight: 600; }
    #byte-insight .byte-sort-in::before { content: ""; flex: none; width: 8px; height: 8px; border-radius: 50%; background: #ff453a; }
    #byte-insight .byte-sort-in small { display: block; font-size: 12px; font-weight: 400; color: var(--byte-ink2); }
    #byte-insight .byte-sort-say { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
    @media (max-width: 820px) { #byte-insight .byte-sort-t { display: none; } }

    /* The row is two buttons of one height, 8px of air inside and past the edges.
       Hover answers at once: no transition. */
    #byte-insight .byte-ib-toggle {
      display: flex;
      align-items: center;
      gap: 14px;
      box-sizing: border-box;
      width: calc(100% + 16px);
      height: 28px;
      margin: -3px -8px;
      padding: 0 8px;
      border: 0;
      border-radius: 8px;
      background: transparent;
      color: inherit;
      font: inherit;
      text-align: left;
      cursor: pointer;
      outline: none;
    }
    #byte-insight .byte-ib-row { position: relative; display: flex; align-items: center; gap: 4px; }
    #byte-insight:is([data-tools], [data-sorting], [data-noting]) { z-index: 3; }
    #byte-insight:is([data-tools], [data-sorting], [data-noting]) > .byte-ib-row { z-index: 2; } /* the menu, over the open list and its sliding rows */
    /* Scrolled past: the row stays under YouTube's header, where it can be reached.
       The bar keeps its place and its height, so nothing in the feed moves. */
    #byte-insight .byte-ib-edge { position: absolute; top: 0; left: 0; width: 1px; height: 1px; pointer-events: none; }
    /* Layers: YouTube's glass is 2018, its topics 2019, its header 2020. The row goes
       between; the bar itself has no layer then, so its open list, scrolled half
       away, stays under the glass. The solid ground is for when there is no glass
       (Core.buildGlassCSS takes it away). */
    #byte-insight[data-stuck][data-stuck] { z-index: auto; padding-top: calc(12px + var(--byte-row)); }
    #byte-insight[data-stuck] > .byte-tip { z-index: 2019; }
    #byte-insight[data-stuck] > .byte-ib-row { position: fixed; z-index: 2019; top: calc(var(--byte-top) + 12px); left: calc(var(--byte-left) + var(--byte-gut)); width: calc(var(--byte-wide) - 2 * var(--byte-gut)); }
    #byte-insight[data-stuck] > .byte-ib-row::before { content: ''; position: absolute; z-index: -1; inset: -12px calc(-1 * var(--byte-gut)); background: var(--byte-bg); box-shadow: 0 1px var(--byte-line); }
    #byte-insight[data-stuck][data-peek] > .byte-ib-rest { display: block; position: fixed; z-index: 2018; top: calc(var(--byte-top) + var(--byte-row) + 24px); left: var(--byte-left); box-sizing: border-box; width: var(--byte-wide); max-height: min(60vh, calc(100vh - var(--byte-top) - 160px)); margin: 0; padding: 14px var(--byte-gut) 16px; overflow-y: auto; overscroll-behavior: contain; background: var(--byte-bg); box-shadow: 0 1px var(--byte-line), 0 24px 32px -20px rgba(0, 0, 0, .5); }
    #byte-insight .byte-ib-row .byte-ib-toggle { flex: 1 1 0; width: auto; min-width: 0; margin-right: 0; }
    #byte-insight .byte-ib-row .byte-ib-toggle:last-of-type { margin-right: -8px; }
    #byte-insight .byte-ib-load {
      flex: none;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      height: 28px;
      margin: -3px -8px -3px 0;
      padding: 0 8px;
      border: 0;
      border-radius: 8px;
      background: none;
      color: var(--byte-ink);
      font: inherit;
      font-weight: 600;
      box-sizing: border-box;
      justify-content: center;
      overflow: hidden;
      white-space: nowrap;
      cursor: pointer;
      outline: none;
    }
    #byte-insight .byte-ib-load:hover, #byte-insight .byte-ib-load[aria-expanded="true"] { background: var(--byte-tint); }
    #byte-insight .byte-ib-load:active { background: var(--byte-tint2); }
    #byte-insight .byte-ib-load:focus-visible { box-shadow: 0 0 0 2px var(--byte-ink); }
    #byte-insight .byte-tiles { flex: none; width: 14px; height: 14px; margin-right: 2px; overflow: visible; fill: currentColor; }
    #byte-insight .byte-tile-loose { fill: var(--byte-ring); transform: translate(1.6px, -1.6px); transition: transform 220ms var(--byte-ease); }
    #byte-insight .byte-ib-load:is(:hover, [aria-expanded="true"], [data-busy], [data-ok], [data-curating], [data-paused]) .byte-tile-loose { transform: none; }
    /* Loading: the tiles light up in turn, menu open or closed. All lit at the end. */
    #byte-insight .byte-ib-load[data-busy] .byte-tiles path,
    #byte-insight .byte-ib-load[data-curating] .byte-tiles path { animation: byte-tile 1.2s linear infinite; animation-delay: calc(var(--i) * .3s); }
    #byte-insight .byte-ib-load[data-ok] .byte-tiles path { fill: var(--byte-ring); }
    #byte-insight .byte-ib-load[data-paused] .byte-tile-loose { fill: #f0b84a; }
    @keyframes byte-tile { 0%, 70%, 100% { fill: currentColor; opacity: .35; } 20%, 40% { fill: var(--byte-ring); opacity: 1; } }
    #byte-insight .byte-ib-say { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
    #byte-insight[data-loading] .byte-seg:last-child { animation: byte-live 1.1s ease-in-out infinite alternate; }
    @keyframes byte-live { to { opacity: .4; } }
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

    /* A1: avatar · name · count, in up to four columns. */
    #byte-insight .byte-ib-rank { columns: 4 220px; column-gap: 20px; margin: 0 -8px; }
    #byte-insight .byte-rk {
      position: relative;
      display: grid;
      grid-template-columns: 22px minmax(0, 1fr) auto;
      align-items: center;
      gap: 10px;
      box-sizing: border-box;
      height: 30px;
      padding: 0 10px 0 8px;
      border-radius: 8px;
      break-inside: avoid;
      color: var(--byte-ink);
      text-decoration: none;
      outline: none;
    }
    #byte-insight .byte-rk:hover { background: var(--byte-raised); }
    #byte-insight .byte-rk:focus-visible { box-shadow: inset 0 0 0 1.5px var(--byte-ink); }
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
    }
    #byte-insight .byte-ib-ones-btn strong { color: var(--byte-ink); font-weight: 600; font-variant-numeric: tabular-nums; }
    #byte-insight .byte-ib-ones-btn .byte-chv { margin-left: 0; }
    #byte-insight .byte-ib-ones-btn:hover { background: var(--byte-tint); color: var(--byte-ink); }
    #byte-insight .byte-ib-ones-btn:active { background: var(--byte-tint2); }
    #byte-insight .byte-ib-ones-btn:focus-visible { box-shadow: 0 0 0 2px var(--byte-ink); }
    #byte-insight:not([data-ones]) .byte-ib-ones-cols { display: none; }
    #byte-insight .byte-ib-ones-cols { margin: 0 -8px; padding: 8px 8px 2px; }
    #byte-insight .byte-ib-ones-cols ul { list-style: none; margin: 0; padding: 0; column-width: 168px; column-gap: 28px; }
    #byte-insight .byte-ib-ones-cols li { position: relative; height: 24px; margin: 0 -8px; padding: 0 8px; border-radius: 6px; font-size: 12.5px; line-height: 24px; break-inside: avoid; }
    #byte-insight .byte-ib-ones-cols li > a {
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
    #byte-insight .byte-ib-ones-cols li:hover { background: var(--byte-raised); }
    #byte-insight .byte-ib-ones-cols li:hover > a { color: var(--byte-ink); }
    #byte-insight .byte-ib-ones-cols li > a:focus-visible { box-shadow: 0 0 0 1.5px var(--byte-ink); }
    /* A row's two ways out, there while you are on it: the channel, and its video in
       this feed. A long name ends earlier meanwhile; its start stays put. Not while
       picking in Curate: there a click on a channel picks it. */
    #byte-insight .byte-ways { position: absolute; right: 0; top: 0; display: flex; opacity: 0; } /* see-through, not hidden: Tab would skip what appears only once it is there */
    #byte-insight .byte-ib-ones-cols li:is(:hover, :has(:focus-visible)) > .byte-ways { opacity: 1; }
    html[data-byte-curate] #byte-insight .byte-ways { display: none; }
    html:not([data-byte-curate]) #byte-insight .byte-ib-ones-cols li:is(:hover, :has(:focus-visible)) > .byte-one { max-width: calc(100% - 46px); } /* by class: a bare link tag here made every link on the page restyle when Curate starts */
    #byte-insight .byte-ways > * { box-sizing: border-box; width: 26px; height: 24px; margin: 0; padding: 0; border: 0; border-radius: 6px; background: none; color: var(--byte-ink2); cursor: pointer; outline: none; }
    #byte-insight .byte-ways > *::before { content: ''; display: block; width: 16px; height: 16px; margin: auto; background: currentColor; mask: var(--byte-way) 50% / contain no-repeat; }
    #byte-insight .byte-ways > a { display: grid; --byte-way: ${wayIcon('M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18zM12 7.2a2.9 2.9 0 1 0 0 5.8a2.9 2.9 0 0 0 0-5.8M6.4 18.6c.8-2.2 2.9-3.3 5.6-3.3s4.8 1.1 5.6 3.3')}; }
    #byte-insight .byte-ways > button { --byte-way: ${wayIcon('M5.5 5h13a2.5 2.5 0 0 1 2.5 2.5v9a2.5 2.5 0 0 1-2.5 2.5h-13a2.5 2.5 0 0 1-2.5-2.5v-9a2.5 2.5 0 0 1 2.5-2.5zM10.3 9.2v5.6l4.6-2.8z')}; }
    #byte-insight .byte-ways > :is(:hover, :focus-visible) { background: var(--byte-tint2); color: var(--byte-ink); }
    #byte-insight .byte-ways > :focus-visible { box-shadow: inset 0 0 0 1.5px var(--byte-ink); }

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
      #byte-insight *, #byte-insight *::after { transition: none !important; animation: none !important; }
    }
  `;

  function channelHandle(href) {
    const handle = href.replace(/^\/(@|channel\/)/, '');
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

  // Not Shorts, not in a hidden promo shelf, not removed with Curate. The cheap look
  // first: only a card in a section can be in a promo.
  const inPromo = card => state.hidePromos && !!card.closest('ytd-rich-section-renderer, ytd-rich-shelf-renderer, ytd-brand-video-shelf-renderer, ytd-brand-video-singleton-renderer') && !!card.closest(PROMO_SELECTORS);
  const countsAsVideo = card => !card.hasAttribute(GONE) && !card.querySelector('ytm-shorts-lockup-view-model') && !inPromo(card);

  // Whose card this is, or null for one the bar doesn't count. The link is found
  // once; as long as it is there and says the same, so does the card.
  const owned = new WeakMap(); // card -> { link, raw, text, from }
  function cardChannel(card) {
    const had = owned.get(card);
    if (had && card.contains(had.link) && had.link.getAttribute('href') === had.raw && had.link.textContent === had.text) return card.hasAttribute(GONE) || inPromo(card) ? null : had.from;
    owned.delete(card);
    if (!countsAsVideo(card)) return null;
    const links = [...card.querySelectorAll(Core.CARD_OWNER.LINK)];
    if (!links.length) return null;
    // The first link may be the avatar, with no text: prefer one that has a
    // name, and fall back to the handle only when none does.
    const link = links.find(a => a.textContent.trim()) || links[0];
    const raw = link.getAttribute('href'), text = link.textContent, href = raw.split('?')[0], from = { href, name: text.trim() || channelHandle(href), pic: '' };
    if (text.trim()) owned.set(card, { link, raw, text, from }); // without a name yet, one may still come
    return from;
  }

  // Whose every card is: card -> { href, name, several }, without the ones the bar
  // doesn't count. A video made by several channels is its first one's; that one
  // has a link only if it has another video here, else href is ''.
  function cardOwners(cards) {
    const of = new Map(), links = new Map(), several = [];
    for (const card of cards) {
      const from = cardChannel(card);
      if (from) { of.set(card, from); links.set(from.name, links.has(from.name) && links.get(from.name) !== from.href ? '' : from.href); } // two channels of one name: neither
      else if (card.querySelector(Core.CARD_OWNER.SEVERAL) && countsAsVideo(card)) several.push(card);
    }
    const known = several.length ? [...links.keys()] : [];
    for (const card of several) {
      const name = Core.firstOwner(card.querySelector(Core.CARD_OWNER.NAMES)?.textContent, known, document.documentElement.lang);
      if (name) of.set(card, { href: links.get(name) || '', name, several: true });
    }
    return of;
  }

  function collectChannelData() {
    const map = new Map(), cards = [...activePage().querySelectorAll('ytd-rich-item-renderer')], owners = cardOwners(cards);
    cards.forEach(card => {
      const from = owners.get(card);
      if (!from || !from.href) return;
      const { href, name } = from;
      if (!from.several && !from.img?.isConnected) from.img = card.querySelector(AVATAR_IMG); // read each time: YouTube may change it after the link
      const avatarSrc = from.several ? '' : from.img?.src || '';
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

  // What the toggle says. While the row is stuck and the panel is out of sight up
  // the page, the toggle drops the panel under the row instead (barPeek).
  const peeks = part => part === 'rest' && barStuck && !(insightExpanded && restSeen);
  const shownOpen = part => (peeks(part) ? !!barPeek : isOpen(part));

  // No-op writes skipped.
  function syncToggles(bar) {
    for (const part of Object.keys(BAR_PARTS)) {
      const toggle = bar.querySelector(BAR_PARTS[part].toggle);
      const value = String(shownOpen(part));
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
    if (e.target.closest('.byte-tools')) return; // its own listeners
    if (e.target.closest('.byte-ib-load')) { toggleTools(); return; }
    const way = e.target.closest('.byte-ways > button');
    if (way) { goToVideoOf(bar, way.closest('li').firstElementChild.getAttribute('href')); return; }
    for (const part of Object.keys(BAR_PARTS)) {
      if (!e.target.closest(BAR_PARTS[part].toggle)) continue;
      if (peeks(part)) setPeek(bar, !barPeek);
      else if (isOpen(part)) foldInsight(bar, part); else unfoldInsight(bar, part);
      return;
    }
  }

  // To the one video a channel has in this feed, as from the map.
  function goToVideoOf(bar, href) {
    const cards = [...activePage().querySelectorAll(L.CARD)], owners = cardOwners(cards);
    const card = cards.find(c => owners.get(c)?.href === href && c.getClientRects().length);
    if (!card) return;
    hideTip(bar);
    if (barPeek) setPeek(bar, false); // the list hangs over the feed
    goToCard(card);
  }

  // ── The row stays in reach ──
  // YouTube clips its page, so CSS sticky does nothing there. The browser says when
  // the bar passes under the header (no scroll listener); the row is fixed from
  // then on, while the bar holds its place in the page.
  let barStuck = false;
  let restSeen = false;  // the panel, in its place in the page, is on screen
  let barPeek = null;    // while the panel hangs under the stuck row: { off, ones }
  let stick = null;      // { bar, top, edge, watch, seen, size }

  function headerBottom() {
    let low = 0;
    for (const sel of Core.HEADER_SELECTORS) for (const node of document.querySelectorAll(sel)) {
      const r = node.getBoundingClientRect();
      if (r.height && getComputedStyle(node).position === 'fixed') low = Math.max(low, r.bottom);
    }
    return Math.round(low);
  }

  function dropStick() {
    if (!stick) return;
    for (const o of [stick.watch, stick.seen, stick.size, stick.mode]) o.disconnect();
    if (barPeek) setPeek(stick.bar, false);
    stick.bar.removeAttribute('data-stuck');
    stick = null;
    barStuck = restSeen = false;
    syncGlass();
  }

  // YouTube's header is a sheet of blurred glass. While the row is stuck, one sheet
  // covers both: on a page with topics YouTube's own grows down to the row's end;
  // elsewhere its glass is only as tall as the header and lies over the page's
  // layers, so BYTE's, of the same make, stands in for it. No glass: solid ground.
  let glassHigh = 0;
  function syncGlass() {
    let css = null, high = 0;
    try {
      if (barStuck && stick) {
        const G = Core.GLASS, row = stick.bar.querySelector(':scope > .byte-ib-row'), look = sel => { const n = document.querySelector(sel); return n && { n, cs: getComputedStyle(n) }; };
        const blurs = g => !!g && g.cs.display !== 'none' && (g.cs.backdropFilter || 'none') !== 'none';
        high = Math.round(barPeek ? stick.rest.getBoundingClientRect().bottom : stick.top + row.offsetHeight + 24);
        const topics = look(G.topics), plain = look(G.plain);
        if (blurs(topics)) css = Core.buildGlassCSS({ high });
        else if (blurs(plain)) css = Core.buildGlassCSS({ high, colour: plain.cs.backgroundColor, blur: plain.cs.backdropFilter });
      }
    } catch (_) { css = null; }
    setStyle(GLASS_STYLE_ID, css);
    glassHigh = css ? high : 0;
  }

  function syncStick(bar) {
    try {
      const top = headerBottom(), rest = bar.querySelector(':scope > .byte-ib-rest'), row = bar.querySelector(':scope > .byte-ib-row');
      if (!row || !rest) { dropStick(); return; }
      if (stick && stick.bar === bar && stick.top === top && stick.edge.isConnected && stick.rest === rest) { if (barStuck) syncGlass(); return; }
      dropStick();
      let edge = bar.querySelector(':scope > .byte-ib-edge');
      if (!edge) bar.appendChild(edge = el('span', { class: 'byte-ib-edge', 'aria-hidden': 'true' }));
      const place = () => {
        const r = bar.getBoundingClientRect();
        if (!r.width) return;
        for (const [name, v] of [['--byte-top', top], ['--byte-left', r.left], ['--byte-wide', r.width], ['--byte-gut', parseFloat(getComputedStyle(bar).paddingLeft) || 0]]) setBarProperty(bar, name, `${v}px`);
      };
      const watch = new IntersectionObserver(all => {
        const e = all[all.length - 1], on = e.boundingClientRect.height > 0 && e.boundingClientRect.top < top;
        if (on === barStuck) return;
        if (!on && barPeek) setPeek(bar, false);
        if (on) { place(); setBarProperty(bar, '--byte-row', `${row.offsetHeight}px`); }
        barStuck = on;
        bar.toggleAttribute('data-stuck', on);
        syncGlass();
        hideTip(bar);
        syncToggles(bar);
        // At a slow scroll it is already in place; only a fast one skips there.
        if (on && top - e.boundingClientRect.top > 24) move(row, [{ opacity: 0 }, { opacity: 1 }], { duration: 140 });
      }, { rootMargin: `${-top}px 0px 0px 0px` });
      const seen = new IntersectionObserver(all => { restSeen = all[all.length - 1].isIntersecting; if (barStuck && !barPeek) syncToggles(bar); }, { rootMargin: `${-top - 46}px 0px 0px 0px` });
      const size = new ResizeObserver(() => { if (barStuck) { place(); syncGlass(); } });
      const mode = new MutationObserver(() => { if (barStuck) syncGlass(); }); // YouTube changes the glass's class with the page
      stick = { bar, top, edge, rest, watch, seen, size, mode };
      watch.observe(edge);
      seen.observe(rest);
      size.observe(bar);
      size.observe(rest);
      for (const sel of [Core.GLASS.topicsAny, Core.GLASS.header]) { const n = document.querySelector(sel); if (n) mode.observe(n, { attributes: true, attributeFilter: ['class', 'frosted-glass-mode', 'dark'] }); }
    } catch (_) { dropStick(); /* fail safe: the bar scrolls away with the page */ }
  }

  // The channel list, hanging under the stuck row; the page under it stays put.
  function setPeek(bar, on, refocus) {
    if (on === !!barPeek) return;
    if (on) {
      const off = new AbortController(), o = { signal: off.signal, capture: true };
      barPeek = { off, ones: onesExpanded };
      bar.style.setProperty('min-height', `${bar.offsetHeight}px`);
      document.addEventListener('pointerdown', e => { if (!e.composedPath().includes(bar)) setPeek(bar, false); }, o);
      window.addEventListener('keydown', e => { if (e.isTrusted && e.key === 'Escape' && !tools && !sortMenu() && !sortNote()) { e.preventDefault(); e.stopImmediatePropagation(); setPeek(bar, false, true); } }, o);
      closeTools();
      openSort(false);
      dropNote();
    } else {
      barPeek.off.abort();
      onesExpanded = barPeek.ones;
      barPeek = null;
      bar.style.removeProperty('min-height');
    }
    bar.toggleAttribute('data-peek', on);
    syncExpanded(bar);
    const from = glassHigh;
    syncGlass();
    if (on) {
      move(bar.querySelector(':scope > .byte-ib-rest'), [{ opacity: 0, transform: 'translateY(-6px)' }, { opacity: 1, transform: 'none' }], { duration: 180 });
      const topics = document.querySelector(Core.GLASS.topics), grow = [{ height: `${from}px` }, { height: `${glassHigh}px` }];
      if (from && glassHigh) { if (topics) move(topics, grow, { duration: 180 }); else move(bar, grow, { duration: 180, pseudoElement: '::before' }); }
    }
    else if (refocus) bar.querySelector('.byte-ib-toggle')?.focus({ preventScroll: true });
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
  const BAR_LINKS = Object.freeze(['.byte-rk', '.byte-ib-ones-cols li > a']);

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
      if (active.matches('.byte-ib-load')) return null; // never re-rendered, keeps its focus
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

  function renderInsightBar(bar, model, withList = true) {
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
          el('a', { class: 'byte-one', href: safeChannelHref(ch.href), 'data-byte-tip': ch.name, 'data-byte-tip-clip': '' }, [ch.name]),
          el('span', { class: 'byte-ways' }, [
            // The name is the same link: one is enough for Tab and screen readers.
            el('a', { href: safeChannelHref(ch.href), 'data-byte-tip': 'Open channel', tabindex: '-1', 'aria-hidden': 'true' }),
            el('button', { type: 'button', 'data-byte-tip': 'Show its video in the feed', 'aria-label': `Show the video from ${ch.name} in the feed` }),
          ]),
        ]))),
      ]));
    }
    // Patched in place, never rebuilt: a click or a focus is not lost halfway,
    // channel pictures don't blink, and rows can slide to their new places.
    const row = bar.querySelector(':scope > .byte-ib-row');
    if (!row) { bar.replaceChildren(el('div', { class: 'byte-ib-row' }, [toggle]), rest); return; }
    morph(row.querySelector('.byte-ib-toggle'), toggle);
    if (withList) glideList(bar.querySelector('.byte-ib-rest'), rest);
  }

  // A row of the panel's two lists, by its channel.
  const rowKey = n => (n.nodeType !== 1 ? null : n.matches('.byte-rk') ? n.getAttribute('href') : n.matches('li') ? n.firstElementChild?.getAttribute('href') : null);

  // Makes `a` look like `b`, reusing a's nodes. List rows are matched by channel,
  // the rest by position. aria-expanded is syncToggles' to write.
  function morph(a, b) {
    if (a.nodeName !== b.nodeName) { a.replaceWith(b); return b; }
    if (a.nodeType === 3) { if (a.data !== b.data) a.data = b.data; return a; }
    for (const { name } of [...a.attributes]) if (name !== 'style' && !b.hasAttribute(name)) a.removeAttribute(name);
    for (const { name, value } of b.attributes) if (name !== 'style' && name !== 'aria-expanded' && a.getAttribute(name) !== value) a.setAttribute(name, value);
    if (a.style.cssText !== b.style.cssText) a.style.cssText = b.style.cssText;
    const rows = new Map();
    for (const n of a.childNodes) { const k = rowKey(n); if (k) rows.set(k, n); }
    let at = a.firstChild;
    for (const n of [...b.childNodes]) {
      const old = rowKey(n) ? rows.get(rowKey(n)) : at && !rowKey(at) ? at : null;
      const next = old ? morph(old, n) : n;
      if (old && old === at) at = next.nextSibling;
      else a.insertBefore(next, at);
    }
    while (at) { const gone = at; at = at.nextSibling; gone.remove(); }
    return a;
  }

  // The strip's slices grow and shrink to their new sizes while the feed loads: laid
  // out once, then only transforms. Their widths moving would paint the page every frame.
  function glideStrip(bar, update) {
    const slices = () => (load.phase === 'busy' && canAnimate() ? [...bar.querySelectorAll('.byte-seg')].map(n => [n, n.getBoundingClientRect()]) : []), was = new Map(slices());
    update();
    if (!was.size) return;
    for (const [n, b] of slices()) {
      const a = was.get(n);
      if (a && a.width && b.width && (Math.abs(a.left - b.left) > 0.5 || Math.abs(a.width - b.width) > 0.5)) n.animate([{ transformOrigin: '0 0', transform: `translateX(${a.left - b.left}px) scaleX(${a.width / b.width})` }, { transformOrigin: '0 0', transform: 'none' }], { id: M.ANIM_ID, duration: 450, easing: M.EASE });
    }
  }

  // Patches the panel; when it is open and on screen, its rows slide to their
  // new places, new ones fade in, and what is below the panel slides instead of jumping.
  function glideList(rest, fresh) {
    const shown = (insightExpanded || barPeek) && canAnimate() && !document.hidden && rest.getClientRects().length > 0 && Core.inView(rest.getBoundingClientRect(), innerHeight, 0);
    if (!shown) { morph(rest, fresh); return; }
    const rowsOf = () => [...rest.querySelectorAll('.byte-rk, .byte-ib-ones-cols li')].filter(n => Core.inView(n.getBoundingClientRect(), innerHeight, 0)).slice(0, L.GLIDE_MAX);
    const was = new Map(rowsOf().map(n => [n, n.getBoundingClientRect()])); // as seen, mid-slide included
    const bar = rest.parentNode, probe = belowBar(bar, 0, 0)[0], seen = probe && probe.getBoundingClientRect().top;
    for (const a of glides) a.cancel();
    glides = [];
    morph(rest, fresh);
    const away = probe ? seen - probe.getBoundingClientRect().top : 0;
    const run = (n, frames, ms) => glides.push(n.animate(frames, { id: M.ANIM_ID, duration: ms, easing: M.EASE }));
    for (const n of rowsOf()) {
      const a = was.get(n), b = n.getBoundingClientRect();
      if (!a) run(n, [{ opacity: 0 }, { opacity: 1 }], M.UNFOLD_MS);
      // Another column: rows crossing each other would be noise, so it fades over.
      else if (Math.abs(a.left - b.left) > 1) run(n, [{ opacity: 0.25 }, { opacity: 1 }], M.UNFOLD_MS);
      else if (Math.abs(a.top - b.top) > 0.5) {
        // A row moving up passes over the ones it overtakes, on a solid ground.
        const over = a.top > b.top ? { zIndex: 1, backgroundColor: 'var(--byte-bg)' } : { zIndex: 0 };
        run(n, [{ transform: `translateY(${a.top - b.top}px)`, ...over }, { transform: 'none', ...over }], L.GLIDE_MS);
      }
    }
    if (Math.abs(away) < 0.5) return;
    if (away < 0) run(rest, [{ clipPath: clipTo(-away) }, { clipPath: clipTo(0) }], L.GLIDE_MS);
    for (const n of belowBar(bar, away, 0)) run(n, [{ transform: `translateY(${away}px)` }, { transform: 'none' }], L.GLIDE_MS);
  }

  // `getChannels`: the tick's memoized walk, called only once the page has a grid.
  function updateInsightBar(getChannels = collectChannelData) {
    barHeld = barBusy; // re-rendered when its animation ends (releaseBar)
    if (barHeld) return;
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
      setStyle(INSIGHT_CSS_ID, INSIGHT_CSS); // only where there is a bar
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
    setBarProperty(bar, '--byte-on', Core.paletteFor(settings.accent).onAccent);

    // Writing the bar re-triggers our own MutationObserver. Skip no-op writes or
    // it rebuilds every tick and keeps resetting YouTube's hover previews.
    const model = Core.insightModel(channels, stat);
    const key = model ? JSON.stringify(model) : '';
    // While loading, the numbers move every tick but the list only now and then.
    const listDue = load.phase !== 'busy' || performance.now() - listAt >= L.LIST_MS;
    if (key !== insightKey || (listStale && listDue)) {
      const refocus = focusedControl(bar);
      insightKey = key;
      listStale = !listDue;
      if (listDue) listAt = performance.now();
      glideStrip(bar, () => renderInsightBar(bar, model, listDue));
      // The tooltip follows its target: gone with it, or with its new words.
      const tip = tipTarget;
      if (tip) { hideTip(bar); if (bar.contains(tip)) showTip(bar, tip); }
      if (refocus) refocusBar(bar, refocus);
    }
    syncExpanded(bar);
    syncSortButton(bar);
    syncStick(bar);
    if (curate) markChannels(bar);
    barTotals = { videos: channels.reduce((sum, ch) => sum + ch.count, 0), channels: channels.length };
    // A shorter feed than the one stopped at (excluding Curate's hidden cards): YouTube swapped it.
    if (load.phase !== 'busy' && load.phase !== 'idle' && barTotals.videos + gone.size < load.videos) { loadCols = 0; resetLoad(); }
    else syncLoad();
  }

  // ── Sorting (KIV-80) ──────────────────────────────────
  // The bar's Sort menu. Core.sortPlaces decides, Core.buildSortCSS shows; a
  // card carries its place in a custom property, set once per sort. Nothing
  // is moved or added in #contents. The order lasts while the feed does: per
  // row, List view, Shorts and promos keep it; compare and pause only take the
  // stylesheet out; another page, topic or no channel bar ends it.

  let sortId = '';
  let sortLate = 0;            // videos that came after the sort, waiting below it
  let noteTold = false;        // the note about them comes once per sort
  let noteTimer = 0;
  const sorted = new Map();    // card -> { place, video }
  const LATE_ID = 'byte-sort-late';

  function feedCards() {
    const contents = activePage().querySelector(LIST.contents);
    return contents ? [...contents.children].filter(el => el.matches('ytd-rich-item-renderer')) : [];
  }

  // The grid's children the way they are seen.
  function seenOrder(els) {
    if (!sortId || !document.getElementById(SORT_STYLE_ID)) return els;
    const at = el => (sorted.has(el) ? sorted.get(el).place : el.matches(`${LIST.contents} > ytd-rich-item-renderer`) ? 9000 : 8998);
    return els.map((el, i) => ({ el, i, at: at(el) })).sort((a, b) => a.at - b.at || a.i - b.i).map(x => x.el);
  }

  // What the card says. YouTube shortens on screen ("6.4M", "5h ago"); the
  // whole words are in aria-label where there is one.
  function cardFacts(card) {
    const owner = cardOwners([card]).get(card);
    const facts = { age: null, views: null, length: null, channel: owner?.name || cardChannel(card)?.name || null };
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
          sorted.set(card, { place: places[i], video: cardId(card) });
          card.style.setProperty(Core.ORDER_PROP, String(places[i]));
        });
      }
      applySort();
      syncGhostCards();
    });
    const bar = document.getElementById(INSIGHT_BAR_ID), say = bar && bar.querySelector('.byte-sort-say');
    if (say) say.textContent = Core.sortById(sortId).label;
    if (curate && curate.off) { curate.feed = curateFeed(); markPicks(); } // the check shows them in the new order
  }

  function clearSort() {
    for (const card of sorted.keys()) card.style.removeProperty(Core.ORDER_PROP);
    sorted.clear();
    sortId = '';
    sortLate = 0;
    noteTold = false;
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
    feedAt++;
    setStyle(SORT_STYLE_ID, on ? Core.buildSortCSS({ list: state.listView, late: sortLate ? lateText(sortLate) : '' }) : null);
    renderLate(on ? sortLate : 0);
    const bar = document.getElementById(INSIGHT_BAR_ID);
    if (bar) syncSortButton(bar);
    syncNote();
  }

  function sortThemIn() {
    sortFeed(sortId); // takes the line, the note and the red dot away: the focus goes to Sort
    document.querySelector(`#${INSIGHT_BAR_ID} .byte-sort`)?.focus({ preventScroll: true });
  }

  // The note under Sort when new videos start waiting: once per sort, for NOTE_MS,
  // longer while you point at it or are in another tab. The red dot, the menu's
  // first line and the line above the videos stay. It waits for an open menu and
  // for Analyze feed, which adds videos all the time.
  const NOTE_MS = 8000;
  const sortNote = () => document.querySelector(`#${INSIGHT_BAR_ID} .byte-sort-note`);

  function syncNote() {
    const note = sortNote(), n = sortId && state.channelBar ? sortLate : 0;
    if (note) {
      if (!n) dropNote();
      else if (note.firstChild.textContent !== Core.sortWaiting(n)) note.firstChild.textContent = Core.sortWaiting(n);
      return;
    }
    if (!n || noteTold || sortMenu() || tools || load.phase === 'busy') return;
    const bar = document.getElementById(INSIGHT_BAR_ID), b = bar && bar.querySelector('.byte-sort');
    if (!b || b.hidden) return;
    noteTold = true;
    hideTip(bar);
    const button = (label, run) => { const x = el('button', { type: 'button' }, [label]); x.addEventListener('click', run); return x; };
    const next = el('div', { class: 'byte-sort-note', role: 'group', 'aria-label': 'New videos' }, [el('b', null, [Core.sortWaiting(n)]), 'Your order stays as it is.', el('div', null, [button('Sort them in', sortThemIn), button('Leave them', () => { dropNote(); b.focus({ preventScroll: true }); })])]);
    next.addEventListener('keydown', e => { if (e.key === 'Escape') { stopKey(e); dropNote(); b.focus({ preventScroll: true }); } });
    b.after(next);
    bar.setAttribute('data-noting', '');
    const at = b.querySelector('.byte-sort-ic').getBoundingClientRect(), box = next.getBoundingClientRect();
    next.style.setProperty('--byte-at', `${Math.round(box.right - (at.left + at.right) / 2)}px`);
    bar.querySelector('.byte-sort-say').textContent = Core.sortWaiting(n);
    move(next, [{ opacity: 0, transform: 'translateY(-6px)' }, { opacity: 1, transform: 'none' }], { duration: 200 });
    const wait = () => { noteTimer = setTimeout(() => { if (document.hidden || next.matches(':hover, :focus-within')) wait(); else dropNote(); }, NOTE_MS); };
    wait();
  }

  function dropNote() {
    clearTimeout(noteTimer);
    sortNote()?.remove();
    document.getElementById(INSIGHT_BAR_ID)?.removeAttribute('data-noting');
  }

  // Next to #contents, never in it: placed over the gap the stylesheet leaves.
  function renderLate(n) {
    let line = document.getElementById(LATE_ID);
    const contents = n ? activePage().querySelector(LIST.contents) : null;
    if (!contents) { if (line) line.remove(); return; }
    if (!line) {
      const button = el('button', { type: 'button' }, ['Sort them in']);
      button.addEventListener('click', sortThemIn);
      line = el('div', { id: LATE_ID }, [el('span', null, ['']), button]);
    }
    if (line.previousElementSibling !== contents) contents.after(line);
    if (line.firstChild.textContent !== lateText(n)) line.firstChild.textContent = lateText(n);
  }

  // After the page changed: another feed ends the order, more videos wait.
  function syncSort() {
    if (!sortId || !state.channelBar) return;
    let same = 0;
    for (const [card, { video }] of sorted) if (card.isConnected && (card.hasAttribute(GONE) || cardId(card) === video)) same++; // YouTube empties a card Curate told it about
    if (same < sorted.size / 2) { resetSort(); return; }
    const late = feedCards().filter(card => !sorted.has(card) && card.offsetHeight && countsAsVideo(card)).length;
    if (late === sortLate) { renderLate(late); syncNote(); return; }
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
    if (none) { openSort(false); dropNote(); }
    if (none && !b) return;
    if (!b) {
      const icon = svgEl('svg', { viewBox: '0 0 16 16', 'aria-hidden': 'true' });
      icon.appendChild(svgEl('path', { d: 'M1 3h14v2H1zM1 7h9v2H1zM1 11h5v2H1z' }));
      b = el('button', { type: 'button', class: 'byte-sort', 'aria-haspopup': 'menu', 'aria-expanded': 'false' },
        [el('span', { class: 'byte-sort-ic' }, [icon]), el('span', { class: 'byte-sort-t' }, ['Sort'])]);
      b.addEventListener('click', () => openSort(!sortMenu(), true));
      b.addEventListener('keydown', e => { if (e.key === 'ArrowDown' && !sortMenu()) { stopKey(e); openSort(true); } });
      const say = el('span', { class: 'byte-sort-say', role: 'status' }), tools = row.querySelector('.byte-ib-load');
      if (tools) tools.before(b, say); else row.append(b, say);
    }
    const { label } = Core.sortById(sortId);
    const wait = sortId && sortLate ? Core.sortWaiting(sortLate) : '';
    setAttr(b, 'aria-label', `Sort: ${label}${wait ? `. ${wait}` : ''}`);
    setAttr(b, 'title', wait ? `${label}: ${wait}` : (sortId ? label : null));
    setAttr(b, 'data-sorted', sortId ? '' : null);
    setAttr(b, 'data-late', wait ? '' : null);
  }

  const sortMenu = () => document.querySelector(`#${INSIGHT_BAR_ID} .byte-sort-menu`);
  function stopKey(e) { e.preventDefault(); e.stopPropagation(); } // or YouTube's shortcuts hear it

  function openSort(open, refocus = false) {
    const menu = sortMenu();
    if (!open && !menu) return;
    const bar = document.getElementById(INSIGHT_BAR_ID), b = bar.querySelector('.byte-sort');
    if (menu) menu.remove();
    if (open) { closeTools(); dropNote(); if (barPeek) setPeek(bar, false); }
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
    if (sortId && sortLate) {
      const first = el('button', { type: 'button', class: 'byte-sort-in', role: 'menuitem', tabindex: '-1' }, [el('span', null, [`Sort in ${sortLate} new ${sortLate === 1 ? 'video' : 'videos'}`, el('small', null, [sortLate === 1 ? 'It\u2019s at the bottom now' : 'They\u2019re at the bottom now'])])]);
      first.addEventListener('click', () => { openSort(false); sortThemIn(); });
      items.unshift(first);
    }
    const next = el('div', { class: 'byte-sort-menu', role: 'menu', 'aria-label': 'Sort videos' }, items);
    next.addEventListener('keydown', e => {
      const at = items.indexOf(document.activeElement), n = items.length;
      if (e.key === 'Tab') { openSort(false, true); return; } // Tab goes on from the button
      if (e.key === 'Escape') { stopKey(e); openSort(false, true); return; }
      const to = { ArrowDown: (at + 1) % n, ArrowUp: (at - 1 + n) % n, Home: 0, End: n - 1 }[e.key];
      if (to !== undefined) { stopKey(e); items[to].focus({ preventScroll: true }); }
    });
    b.after(next);
    const host = next.offsetParent || bar;
    const hr = host.getBoundingClientRect(), br = b.getBoundingClientRect();
    const right = Math.max(-8, Math.min(Math.round(hr.width - next.offsetWidth), Math.round(hr.right - br.right)));
    next.style.setProperty('--byte-sort-right', `${right}px`);
    if (canAnimate()) next.animate([{ opacity: 0, transform: 'scale(.97)' }, { opacity: 1, transform: 'none' }], { id: M.ANIM_ID, duration: 140, easing: M.EASE });
    (sortId && sortLate ? items[0] : items.find(i => i.getAttribute('aria-checked') === 'true')).focus({ preventScroll: true });
    document.addEventListener('pointerdown', onSortOutside, true);
  }

  function onSortOutside(e) {
    if (!(e.target instanceof Element) || !e.target.closest('.byte-sort-menu, .byte-sort')) openSort(false);
  }

  // ── Full load (KIV-7) ─────────────────────────────────
  // Started, stopped and shown in Tools' Analyze card; the Tools button's tiles
  // show it going on once the menu is closed. How it loads:
  // Core.buildFullLoadCSS. Decisions and words: Core.fullLoadStep / View.

  const L = Core.FULL_LOAD;
  let loadTimer = 0;     // the look at the page every TICK_MS
  let loadRest = 0;      // ends "That's all"
  let barTotals = { videos: 0, channels: 0 };
  let listAt = 0;        // when the panel's list was last patched, and whether it is behind
  let listStale = false;
  let glides = [];       // the list's running slides
  let loadBegan = 0;     // when the load (last) started, how long it had run before a stop,
  let loadSpent = 0;     // and how long a finished one took
  let loadTook = null;   // { ms, videos }: true only for the feed it was measured on
  let loadCols = 0;      // columns used by the last Analyze load on this feed, so blocks never resize after loading

  const loadBar = () => document.getElementById(INSIGHT_BAR_ID);
  const hasMore = () => [...activePage().querySelectorAll(L.MORE)].some(c => !c.hidden);
  const loadedCards = () => activePage().querySelectorAll(L.CARD).length;

  function tilesIcon() {
    const svg = svgEl('svg', { class: 'byte-tiles', viewBox: '0 0 16 16', 'aria-hidden': 'true' });
    ['M1 1h6v6H1z', 'M9 1h6v6H9z', 'M9 9h6v6H9z', 'M1 9h6v6H1z'].forEach((d, i) => {
      const tile = svg.appendChild(svgEl('path', { d, ...(i === 1 ? { class: 'byte-tile-loose' } : {}) }));
      tile.style.setProperty('--i', String(i));
    });
    return svg;
  }

  function startLoad() {
    if (!loadBar() || !hasMore()) return;
    clearTimeout(loadRest);
    if (load.phase === 'idle') loadSpent = 0;
    if (tools) tools.flow = null;
    loadBegan = performance.now();
    loadTook = null;
    load = Core.fullLoadStart({ cards: loadedCards(), videos: barTotals.videos, now: Date.now() });
    setStyle(LOAD_STYLE_ID, Core.buildFullLoadCSS());
    listAt = performance.now();
    clearInterval(loadTimer);
    loadTimer = setInterval(lookAtLoad, L.TICK_MS);
    syncLoad();
  }

  function lookAtLoad() {
    try {
      if (settings.paused || comparing) return;
      const bar = loadBar();
      if (!bar) { resetLoad(); return; }
      // Not under a click in progress: a re-render would swallow it.
      if (!bar.matches(':active')) updateInsightBar();
      if (load.phase !== 'busy') return; // the bar went, and the load with it
      const next = Core.fullLoadStep(load, { cards: loadedCards(), videos: barTotals.videos, more: hasMore(), hidden: document.hidden, now: Date.now() });
      if (next.phase === 'busy') { load = next; syncLoad(); }
      else if (next.phase === 'idle') resetLoad();
      else endLoad(next.phase);
    } catch (_) { resetLoad(); /* fail safe: YouTube's own loading */ }
  }

  function unpin() {
    clearInterval(loadTimer);
    clearTimeout(loadRest);
    document.getElementById(LOAD_STYLE_ID)?.remove();
  }

  function endLoad(phase) {
    unpin();
    loadSpent += performance.now() - loadBegan;
    load = { ...load, phase };
    const channels = collectChannelData();
    updateInsightBar(() => channels);
    if (phase === 'done') loadTook = { ms: loadSpent, videos: barTotals.videos };
    load = { ...load, videos: barTotals.videos };
    syncLoad();
    syncGhostCards();
    rememberWholeFeed(channels);
    if (phase === 'done') loadRest = setTimeout(resetLoad, L.DONE_MS);
  }

  // Nothing loading: finished, a new page, a new feed, the bar turned off.
  function resetLoad() {
    if (load.phase === 'idle') return;
    unpin();
    load = { phase: 'idle' };
    syncLoad();
    syncGhostCards();
  }

  // The popup's channel share gets the whole feed at once, not at the next check.
  function rememberWholeFeed(channels) {
    const kind = Core.pageKind(location.pathname);
    if (navigating || (kind !== 'home' && kind !== 'subscriptions')) return;
    writeFeed(measureFeed(kind, channels, Date.now()), false);
  }

  const loadView = () => Core.fullLoadView(load.phase, barTotals);

  // Writes only what changed (the observer sees this subtree).
  function syncLoad() {
    const bar = loadBar();
    const row = bar && bar.querySelector(':scope > .byte-ib-row');
    if (!row) return;
    const busy = load.phase === 'busy';
    const pausedLoad = load.phase === 'paused' || load.phase === 'stalled';
    const curating = !!(curate && (curate.stage === 'hold' || curate.stage === 'work') && curate.quiet);
    let b = row.querySelector('.byte-ib-load');
    if (!b) row.appendChild(b = el('button', { type: 'button', class: 'byte-ib-load', 'aria-expanded': 'false' }, [tilesIcon(), el('span', null, ['Tools'])]));
    if (!b.byteWarm) { b.byteWarm = true; wearTools(); b.addEventListener('pointerenter', () => { if (!tools && load.phase !== 'busy') readFeed(); }); } // read before the click
    for (const [node, name, on] of [[b, 'data-busy', busy], [b, 'data-ok', load.phase === 'done'], [b, 'data-paused', pausedLoad], [b, 'data-curating', curating], [bar, 'data-loading', busy]]) if (node.hasAttribute(name) !== on) node.toggleAttribute(name, on);
    let live = bar.querySelector(':scope > .byte-ib-say');
    if (!live) bar.appendChild(live = el('span', { class: 'byte-ib-say', role: 'status' }));
    if (load.phase !== live.getAttribute('data-phase')) { live.setAttribute('data-phase', load.phase); live.textContent = loadView().say; }
    syncCard();
  }

  // ── Tools (KIV-7) ─────────────────────────────────────
  // The menu under the bar's Tools button. The list stays put on the right and
  // answers at once, naming the tools; the screen beside it is what moves, and
  // has the tool's button on it. Analyze feed: a moving picture, then the
  // blocks that arrive as videos load, then the same blocks as the feed's map.
  // Words: Core.analyzeItem, Core.fullLoadView and Core.feedLenses.

  const TOOLS_CSS_ID = 'byte-tools-css';
  const TOOLS_CSS = `
    .byte-tools {
      --byte-pop: #1f1f23;
      position: absolute;
      right: -8px;
      top: calc(100% + 7px);
      display: flex;
      flex-direction: row-reverse; /* the list comes first for the keyboard */
      align-items: flex-start;
      gap: 6px;
      transform-origin: 100% 0;
      color: var(--byte-ink);
    }
    html:not([dark]) .byte-tools { --byte-pop: #fff; }
    .byte-tools[data-narrow] { flex-direction: column; align-items: flex-end; }
    .byte-tools > div { box-sizing: border-box; flex: none; border-radius: 14px; background: var(--byte-pop); box-shadow: 0 0 0 1px var(--byte-line), 0 18px 44px -14px rgba(0, 0, 0, .55); }
    .byte-tools-list { display: grid; gap: 2px; width: 264px; padding: 6px; }
    .byte-tools button { box-sizing: border-box; border: 0; background: none; color: inherit; font: inherit; cursor: pointer; outline: none; }
    .byte-tools button:focus-visible { box-shadow: 0 0 0 2px var(--byte-ink); }
    .byte-tool { display: flex; gap: 10px; width: 100%; padding: 10px 12px 11px; border-radius: 9px; text-align: left; }
    .byte-tools .byte-tool[data-on] { background: var(--byte-tint); }
    .byte-tools .byte-tool:not([aria-disabled]):active { background: var(--byte-tint2); }
    .byte-tools .byte-tool[aria-disabled] { cursor: default; }
    .byte-tool b { display: block; font-weight: 600; }
    .byte-tool small { display: block; margin-top: 2px; font: 400 12.5px/17px -apple-system, BlinkMacSystemFont, Inter, 'Segoe UI', Roboto, sans-serif; color: var(--byte-ink2); text-wrap: pretty; }
    .byte-tool-i { flex: none; box-sizing: border-box; width: 16px; height: 16px; margin-top: 1px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
    .byte-tool-i[data-done] { padding: 2.5px; border-radius: 50%; background: var(--byte-ring); color: var(--byte-on, #000); stroke-width: 3; }

    /* The screen beside the list. Its faces sit in its top right corner, so it can
       grow and shrink to the left without anything on it moving. */
    .byte-see { position: relative; overflow: hidden; contain: strict; } /* its size is always set: what moves in it stays in it */
    .byte-tools { contain: layout style; will-change: transform; }
    .byte-face[hidden] { display: none; }
    .byte-face { position: absolute; right: 0; top: 0; box-sizing: border-box; }
    .byte-pre { padding: 18px 16px 66px; text-align: center; }
    .byte-clip { --byte-g0: color-mix(in srgb, var(--byte-ink2) 38%, var(--byte-pop)); --byte-g1: color-mix(in srgb, var(--byte-ink2) 85%, var(--byte-pop)); --byte-g3: color-mix(in srgb, var(--byte-ink2) 30%, var(--byte-pop)); display: block; width: 100%; }
    .byte-pre p { margin: 12px 0 0; font: 500 12.5px/17px -apple-system, BlinkMacSystemFont, Inter, 'Segoe UI', Roboto, sans-serif; }

    /* The card's one button: Analyze feed under the picture, then a clean round
       Stop button in the top-right corner, always visible while loading. */
    .byte-tools .byte-go { position: absolute; right: 73px; top: var(--byte-go-y); z-index: 1; display: flex; align-items: center; justify-content: center; gap: 6px; width: 146px; height: 36px; padding: 0 8px 0 0; overflow: hidden; border-radius: 18px; background: color-mix(in srgb, var(--byte-ring) 94%, #000); color: var(--byte-on, #000); font-weight: 600; white-space: nowrap; transition: opacity 160ms, background-color 220ms, color 220ms; }
    .byte-tools .byte-go:active { transform: scale(.97); }
    .byte-tools .byte-go:focus-visible { outline: 2px solid var(--byte-ink); outline-offset: 2px; box-shadow: none; }
    .byte-go svg { flex: none; width: 32px; height: 32px; margin-right: -10px; padding: 5px; box-sizing: border-box; fill: currentColor; }
    .byte-go path, .byte-go rect { transform-origin: 12px 12px; transition: opacity 180ms, transform 260ms var(--byte-ease); }
    .byte-go:not([data-s="busy"]) rect, .byte-go[data-s="busy"] path { opacity: 0; transform: scale(.4); }
    .byte-tools .byte-go:not([data-s="idle"]) { right: 13px; top: 16px; width: 32px; height: 32px; gap: 0; padding: 0; }
    .byte-go:not([data-s="idle"]) svg { margin: 0; }
    .byte-go:not([data-s="idle"]) span { display: none; }
    .byte-tools .byte-go[data-s="busy"] { background: var(--byte-tint2); color: var(--byte-ink); opacity: 1; }
    .byte-tools .byte-go[data-s="busy"]:hover { background: color-mix(in srgb, var(--byte-ink) 20%, transparent); }
    .byte-tools .byte-go[data-s="done"] { background: var(--byte-tint2); color: var(--byte-ink); opacity: 0; pointer-events: none; }

    /* Curate's screen: a moving picture and its button. */
    .byte-cu { padding: 16px 16px 14px; font: 400 12.5px/17px -apple-system, BlinkMacSystemFont, Inter, 'Segoe UI', Roboto, sans-serif; color: var(--byte-ink2); }
    /* The two choices side by side, alike: the one being shown gets the colour. */
    .byte-two { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    .byte-half { min-width: 0; padding: 12px 12px 13px; border-radius: 14px; background: var(--byte-tint); transition: background-color 200ms; }
    .byte-half[data-on] { background: var(--byte-tint2); }
    .byte-half > div { display: flex; align-items: center; gap: 9px; min-height: 34px; margin-top: 12px; }
    .byte-half .byte-sign { width: 28px; height: 28px; background: var(--byte-tint2); color: var(--byte-ink); transition: background-color 200ms, color 200ms; }
    .byte-half[data-on] .byte-sign { background: var(--byte-ring); color: var(--byte-on, #000); }
    .byte-half b { min-width: 0; font-weight: 600; font-size: 13.5px; line-height: 17px; color: var(--byte-ink); }
    .byte-cu p { margin: 8px 0 0; text-wrap: pretty; }
    .byte-again { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-top: 14px; }
    .byte-cu .byte-again p { margin: 0; }
    .byte-tools .byte-cta { flex: none; height: 36px; padding: 0 18px; border-radius: 18px; background: color-mix(in srgb, var(--byte-ring) 94%, #000); color: var(--byte-on, #000); font: 600 13px/18px -apple-system, BlinkMacSystemFont, Inter, 'Segoe UI', Roboto, sans-serif; }
    .byte-tools .byte-cta:active { transform: scale(.97); }
    .byte-tools .byte-cta:focus-visible { outline: 2px solid var(--byte-ink); outline-offset: 2px; box-shadow: none; }

    .byte-map { padding: 20px 18px 14px; }
    .byte-map-say { min-height: 24px; margin: 0; font: 500 17px/24px -apple-system, BlinkMacSystemFont, Inter, 'Segoe UI', Roboto, sans-serif; letter-spacing: -.005em; font-variant-numeric: tabular-nums; contain: layout style; }
    .byte-map-say b { font-weight: 600; color: color-mix(in srgb, var(--byte-ring) 72%, var(--byte-ink)); }
    html:not([dark]) .byte-map-say b { color: color-mix(in srgb, var(--byte-ring) 60%, var(--byte-ink)); } /* 4.5:1 or more in every colour */
    .byte-map-cells { --byte-cell: 12px; --c0: color-mix(in srgb, var(--byte-ink2) 30%, var(--byte-pop)); --c1: var(--byte-ring); --c2: color-mix(in srgb, var(--byte-ring) 55%, var(--c0)); display: grid; margin: 10px -2px 0; cursor: pointer; contain: layout style paint; }
    .byte-map-cells i { box-sizing: border-box; height: var(--byte-cell); border: calc(var(--byte-cell) / 6) solid transparent; border-radius: calc(var(--byte-cell) / 3); background-clip: padding-box; background-color: var(--c0); }
    .byte-map-cells i.b1 { background-color: var(--c1); }
    .byte-map-cells i.b2 { background-color: var(--c2); }
    .byte-map-cells i:hover, .byte-map-cells i[data-at] { background-color: var(--byte-ink); }
    .byte-map-cells:focus-visible { outline: 2px solid var(--byte-ink); outline-offset: 4px; border-radius: 4px; }
    @media (forced-colors: active) { .byte-map-cells { forced-color-adjust: none; } }
    .byte-load .byte-map-say { position: relative; display: flex; align-items: center; padding-right: 40px; white-space: pre; }
    /* The choices and action bar sit directly under the blocks, with no dead
       reserved vertical gap when a feed has fewer than 384 videos. */
    .byte-room .byte-map-foot { display: flex; flex-direction: column; }
    .byte-room .byte-map-actions, .byte-room .byte-map-pick { flex: none; margin-top: auto; }
    .byte-load .byte-map-cells { cursor: default; }
    .byte-tint { position: absolute; pointer-events: none; opacity: 0; }
    .byte-ghosts > span { padding: 9px 8px 7px; }
    .byte-ghosts i { display: block; border-radius: 5px; background: var(--byte-tint); }
    .byte-ghosts i:first-child { height: 30px; }
    .byte-ghosts i:last-child { width: 56%; height: 7px; margin: 12px 0 5px; }
    .byte-map-foot > .byte-ghosts:not(:only-of-type, :first-child) { position: absolute; inset: 0 0 auto; pointer-events: none; } /* leaving, over the choices */
    .byte-load .byte-map-cells i { pointer-events: none; }
    .byte-load-note { display: grid; place-items: center; height: 34px; margin: 12px 0 0; text-align: center; text-wrap: balance; font: 400 12.5px/17px -apple-system, BlinkMacSystemFont, Inter, 'Segoe UI', Roboto, sans-serif; color: var(--byte-ink2); }
    .byte-load .byte-ok { position: absolute; right: 0; top: 50%; translate: 0 -50%; box-sizing: border-box; width: 22px; height: 22px; margin: 0; padding: 3.5px; border-radius: 50%; background: var(--byte-ring); fill: none; stroke: var(--byte-on, #000); stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; stroke-dasharray: 1; }
    /* Under the map: a little map for each choice, and the button. The video you
       point at takes their place, so nothing moves. */
    .byte-map-foot { position: relative; min-height: 112px; margin-top: 14px; contain: layout style; }
    .byte-map-foot[data-at] > :not(.byte-map-info) { opacity: 0; }
    .byte-map-ways { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; margin: 0 -6px; contain: layout style; }
    .byte-map-ways button { padding: 9px 8px 7px; border-radius: 10px; color: var(--byte-ink2); font-weight: 500; font-size: 12.5px; line-height: 17px; text-align: left; white-space: nowrap; }
    .byte-map-ways svg { display: block; width: 100%; height: 30px; margin-bottom: 7px; }
    .byte-map-ways .byte-off { fill: color-mix(in srgb, var(--byte-ink2) 26%, var(--byte-pop)); }
    .byte-map-ways .byte-on { fill: color-mix(in srgb, var(--byte-ink) 82%, var(--byte-pop)); }
    .byte-map-ways button[data-look] { background: var(--byte-tint); color: var(--byte-ink); }
    .byte-map-ways button[aria-pressed="true"] { background: var(--byte-tint2); color: var(--byte-ink); }
    .byte-map-ways button:active { background: color-mix(in srgb, var(--byte-ink) 18%, transparent); }
    .byte-map-ways button:is([data-look], [aria-pressed="true"]) .byte-on { fill: var(--byte-ring); }
    .byte-tools .byte-map-pick { display: block; width: 100%; height: 34px; margin-top: 12px; border-radius: 10px; background: var(--byte-tint2); font-weight: 600; font-variant-numeric: tabular-nums; }
    .byte-tools .byte-map-pick:hover { background: color-mix(in srgb, var(--byte-ink) 18%, transparent); }
    .byte-tools .byte-map-actions { display: flex; gap: 6px; margin-top: 12px; }
    .byte-tools .byte-map-actions .byte-map-pick { margin-top: 0; flex: 1; }
    .byte-tools .byte-map-curate { flex: none; height: 34px; padding: 0 12px; border-radius: 10px; background: var(--byte-tint); color: var(--byte-ink2); font-weight: 500; font-size: 12.5px; white-space: nowrap; }
    .byte-tools .byte-map-curate:hover { background: var(--byte-tint2); color: var(--byte-ink); }
    .byte-map-ways[data-peeking] + .byte-map-actions > button { opacity: .45; }
    .byte-map-partial { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 8px; padding: 6px 10px; border-radius: 8px; background: var(--byte-tint); font: 400 12px/16px -apple-system, BlinkMacSystemFont, Inter, 'Segoe UI', Roboto, sans-serif; color: var(--byte-ink2); }
    .byte-map-partial strong { color: var(--byte-ink); font-weight: 600; }
    .byte-tools .byte-map-partial button { height: 24px; padding: 0 10px; border-radius: 12px; background: color-mix(in srgb, var(--byte-ring) 94%, #000); color: var(--byte-on, #000); font-weight: 600; font-size: 12px; white-space: nowrap; }
    .byte-map-info { position: absolute; inset: 0; display: flex; align-items: center; gap: 16px; visibility: hidden; pointer-events: none; font: 400 12.5px/17px -apple-system, BlinkMacSystemFont, Inter, 'Segoe UI', Roboto, sans-serif; color: var(--byte-ink2); }
    .byte-map-foot[data-at] .byte-map-info { visibility: visible; }
    .byte-map-info img { flex: none; height: min(133px, 100%); aspect-ratio: 16 / 9; border-radius: 10px; object-fit: cover; background: var(--byte-tint2); }
    .byte-map-info span { max-height: 100%; overflow: hidden; overflow-wrap: anywhere; }
    .byte-map-info b { display: block; margin-bottom: 4px; font-weight: 600; font-size: 14px; line-height: 19px; color: var(--byte-ink); text-wrap: pretty; }
    @media (prefers-reduced-motion: reduce) { .byte-map-cells i, .byte-go, .byte-go *, #byte-insight .byte-tile-loose, .byte-half, .byte-half .byte-sign { transition: none !important; } }
  `;

  let tools = null; // while open: { menu, see, off, tab, face: 'demo' | 'load' | 'map', cells }

  function toggleTools() { if (tools) closeTools(); else openTools(); }

  function closeTools(refocus) {
    if (!tools) return;
    const { menu, off } = tools;
    tools = null;
    off.abort();
    const bar = loadBar(), b = bar && bar.querySelector('.byte-ib-load');
    const away = () => { menu.remove(); if (bar && !tools) bar.removeAttribute('data-tools'); };
    menu.inert = true;
    if (bar && move(menu, [{ opacity: getComputedStyle(menu).opacity }, { opacity: 0 }], { duration: 110, fill: 'both' })) setTimeout(away, 110); else away();
    if (b) { b.setAttribute('aria-expanded', 'false'); b.removeAttribute('aria-controls'); }
    if (refocus && b) b.focus({ preventScroll: true });
    syncNote();
  }

  const toolIcon = (d, done) => {
    const svg = svgEl('svg', { class: 'byte-tool-i', viewBox: '0 0 24 24', 'aria-hidden': 'true' });
    if (done) svg.setAttribute('data-done', '');
    svg.append(svgEl('path', { d }));
    return svg;
  };
  const DONE_ICON = 'm5.5 12.5 4.2 4.2 8.8-9.6';
  const TOOL_ICONS = Object.freeze({ analyze: 'M5 20v-8M12 20V4M19 20v-5', curate: 'M20.3 11a8.5 8.5 0 1 1-4.6-6.7M8.5 11l3.2 3.2L20.5 5.5' });
  // Curate works through Home's card menu; other pages' menus say other things.
  const toolIds = () => Core.TOOLS.filter(id => id !== 'curate' || Core.pageKind(location.pathname) === 'home');
  const toolItem = id => {
    if (id !== 'curate') return Core.analyzeItem(load.phase, { videos: barTotals.videos, more: hasMore(), ms: loadTook && loadTook.videos === barTotals.videos ? loadTook.ms : 0 });
    if (curate && (curate.stage === 'hold' || curate.stage === 'work')) return { name: 'Curate', line: curate.stage === 'hold' ? 'Undo window open.' : 'Telling YouTube now.', done: false };
    return Core.curateItem({ more: hasMore(), removed: gone.size });
  };

  // BYTE's one motion helper for the menu: nothing under reduced motion.
  const move = (node, frames, o) => (canAnimate() ? node.animate(frames, { id: M.ANIM_ID, easing: M.EASE, fill: 'backwards', ...o }) : null);

  const wearTools = () => setStyle(TOOLS_CSS_ID, TOOLS_CSS);

  function openTools() {
    const bar = loadBar(), row = bar && bar.querySelector(':scope > .byte-ib-row'), b = row && row.querySelector('.byte-ib-load');
    if (!b) return;
    wearTools();
    hideTip(bar);
    openSort(false);
    dropNote();
    if (barPeek) setPeek(bar, false);
    if (load.phase === 'busy') updateInsightBar();
    warmTools();
    row.querySelector('.byte-tools')?.remove(); // the last one, still fading
    const ids = toolIds(), tabs = ids.map(id => el('button', { type: 'button', class: 'byte-tool', role: 'tab', id: `byte-tool-${id}`, 'aria-controls': 'byte-see' }, [toolIcon(TOOL_ICONS[id]), el('span', null, [el('b', null, ['']), el('small', null, [''])])]));
    const see = el('div', { class: 'byte-see', role: 'tabpanel', id: 'byte-see' }), width = Math.min(444, row.clientWidth + 16);
    const menu = el('div', { class: 'byte-tools', role: 'group', 'aria-label': 'Tools', id: 'byte-tools' }, [el('div', { class: 'byte-tools-list', role: 'tablist', 'aria-orientation': 'vertical', 'aria-label': 'Tools' }, tabs), see]);
    menu.toggleAttribute('data-narrow', row.clientWidth + 16 < 264 + 6 + 444);
    const off = new AbortController(), on = { signal: off.signal, capture: true };
    tools = { menu, see, off, ids, tabs, width, tab: null, face: null, cells: null, kept: new Map() };
    row.appendChild(menu);
    bar.setAttribute('data-tools', '');
    b.setAttribute('aria-expanded', 'true');
    b.setAttribute('aria-controls', 'byte-tools');
    showTool(ids[0]);
    // The row under the pointer lights up at once, always. The card follows when the
    // pointer comes to rest there, so a flick past never moves it. A pointer that
    // keeps wandering in the row gets it too, but not one heading left, for the card.
    let x = 0, by = 0, wait = 0;
    const later = (id, ms) => { clearTimeout(wait); wait = setTimeout(() => showTool(id), ms); };
    off.signal.addEventListener('abort', () => clearTimeout(wait));
    tabs.forEach((tab, i) => {
      const pickNow = () => { clearTimeout(wait); showTool(ids[i]); };
      tab.addEventListener('pointerenter', e => { x = e.clientX; by = performance.now() + TOOL_MOST; lightTool(ids[i]); later(ids[i], TOOL_REST); });
      tab.addEventListener('pointermove', e => {
        const left = e.clientX <= x - 1 && !menu.hasAttribute('data-narrow');
        x = e.clientX;
        if (tools && tools.tab !== ids[i]) later(ids[i], left ? TOOL_AIM : Math.max(0, Math.min(TOOL_REST, by - performance.now())));
      });
      tab.addEventListener('pointerleave', () => clearTimeout(wait));
      tab.addEventListener('click', pickNow);
      tab.addEventListener('focus', pickNow);
      tab.addEventListener('keydown', e => {
        const to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: ids.length - 1 }[e.key];
        if (to === undefined || e.altKey || e.ctrlKey || e.metaKey) return;
        e.preventDefault();
        e.stopPropagation(); // the same keys are YouTube's shortcuts
        tabs[(to + ids.length) % ids.length].focus({ preventScroll: true });
      });
    });
    menu.firstChild.addEventListener('pointerleave', () => { if (tools) lightTool(tools.tab); }); // the card's own row again
    document.addEventListener('pointerdown', e => { if (!e.composedPath().includes(menu) && !e.composedPath().includes(b)) closeTools(); }, on);
    document.addEventListener('keydown', e => { if (e.isTrusted && e.key === 'Escape') { e.stopImmediatePropagation(); closeTools(true); } }, on);
    menu.addEventListener('focusout', e => { if (e.relatedTarget && e.relatedTarget !== b && !menu.contains(e.relatedTarget)) closeTools(); });
    window.addEventListener('blur', () => closeTools(), { signal: off.signal });
    move(menu, [{ opacity: 0, transform: 'scale(.97) translateY(-4px)' }, { opacity: 1, transform: 'none' }], { duration: 180 });
  }

  // What the first look at Curate needs, made while nothing else is going on.
  const whenIdle = f => (window.requestIdleCallback ? requestIdleCallback(f, { timeout: 400 }) : setTimeout(f, 60));
  function warmTools() {
    setTimeout(() => whenIdle(() => {
      try {
        if (!tools || !tools.ids.includes('curate') || tools.tab === 'curate' || load.phase === 'busy') return;
        keptFace('curate', curateFace);
        curateFeed(); // read for its start, too
      } catch (_) { /* made when it is asked for */ }
    }), 260);
  }

  const TOOL_REST = 90;  // ms the pointer is still on a row before its card comes,
  const TOOL_MOST = 260; // at the latest, while it moves about in it,
  const TOOL_AIM = 140;  // and from its last step towards the card

  const lightTool = id => tools.tabs.forEach((tab, i) => { const on = tools.ids[i] === id; if (tab.hasAttribute('data-on') !== on) tab.toggleAttribute('data-on', on); });

  function showTool(id) {
    if (!tools) return;
    lightTool(id);
    if (tools.tab === id) return;
    tools.tab = id;
    tools.tabs.forEach((tab, i) => {
      const on = tools.ids[i] === id;
      tab.setAttribute('aria-selected', String(on));
      tab.setAttribute('tabindex', on ? '0' : '-1');
    });
    tools.see.setAttribute('aria-labelledby', `byte-tool-${id}`);
    tools.face = null;
    setStart(null);
    syncCard();
  }

  // The list's words. Rows have one height, so they can change while you look.
  function nameTools() {
    tools.ids.forEach((id, i) => {
      const item = toolItem(id), tab = tools.tabs[i], [name, line] = tab.lastChild.children;
      if (name.textContent !== item.name) { const again = name.textContent; name.textContent = item.name; if (again) move(name, [{ opacity: 0 }, { opacity: 1 }], { duration: 200 }); }
      if (line.textContent !== item.line) line.textContent = item.line;
      if (tab.firstChild.hasAttribute('data-done') !== item.done) tab.firstChild.replaceWith(item.done ? toolIcon(DONE_ICON, true) : toolIcon(TOOL_ICONS[id]));
    });
  }

  // Puts the open menu's card in step with the load.
  function syncCard() {
    if (!tools) return;
    nameTools();
    if (tools.tab === 'curate') {
      if (tools.face === 'curate') return;
      tools.face = 'curate';
      putFace(keptFace('curate', curateFace), tools.width);
      return;
    }
    const { phase } = load, { face } = tools;
    const partial = phase === 'stopped' || phase === 'paused' || phase === 'stalled';
    const want = phase === 'idle' ? (!hasMore() ? 'map' : face === 'map' ? 'map' : 'demo') : phase === 'done' && face !== 'load' ? 'map' : partial && barTotals.videos > 0 ? 'map' : 'load';
    const staleMap = want === 'map' && face === 'map' && (tools.partialPhase !== (partial ? phase : '') || (partial && tools.mapFeed !== feedAt));
    if (want === face && !staleMap) { if (want === 'load') tellLoad(); return; }
    const start = tools.start; // the button, when it stays from one face to the next
    const hadPartialBtn = tools.see.querySelector('.byte-map-partial button') === document.activeElement;
    tools.face = want;
    tools.partialPhase = partial ? phase : '';
    if (want === 'demo') { putFace(keptFace('demo', demoFace), 292); setStart('idle'); }
    else if (want === 'load') {
      putFace(loadFace(), tools.width);
      tellLoad();
      if (hadPartialBtn) tools.start?.focus({ preventScroll: true });
    }
    else {
      const held = start && start === document.activeElement;
      tools.mapFeed = feedAt;
      if (face === 'load') becomeMap(partial ? phase : '');
      else putFace(partial ? mapFace({ partialPhase: phase }) : keptFace('map', mapFace), tools.width);
      setStart(null);
      if (held) (partial ? tools.see.querySelector('.byte-map-partial button') : tools.see.querySelector('.byte-map-cells'))?.focus({ preventScroll: true });
    }
  }

  const CARD_MS = 280; // how long the card takes to change size

  // Swaps the screen's face: the box takes its size, the old face fades out, the new one in.
  function putFace(node, width) {
    const { see } = tools, was = see.querySelector(':scope > .byte-face:not([inert])'), w = see.offsetWidth, h = see.offsetHeight;
    if (was === node) return;
    // Drop any earlier non-kept faces still fading out so stale DOM never stacks up.
    const keptNodes = new Set([...tools.kept.values()].map(k => k.node));
    for (const old of see.querySelectorAll(':scope > .byte-face[inert]')) if (!keptNodes.has(old)) old.remove();
    // Where things stand now: a switch in the middle of another goes on from there.
    const seen = n => (n && n.isConnected && !n.hidden ? Number(getComputedStyle(n).opacity) : 0), wasAt = seen(was), nodeAt = seen(node);
    const still = n => { for (const a of n.getAnimations()) if (a.id === M.ANIM_ID) a.cancel(); };
    clearTimeout(node.byteAway);
    node.classList.add('byte-face');
    node.style.setProperty('width', `${width}px`);
    node.inert = false;
    node.hidden = false;
    if (node.parentNode !== see) see.append(node);
    const high = node.offsetHeight;
    see.style.setProperty('width', `${width}px`);
    see.style.setProperty('height', `${high}px`);
    for (const c of node.querySelectorAll('.byte-clip')) c.bytePlay(was ? CARD_MS : 180); // once the card, or the menu, has arrived
    if (!was) return;
    // Kept faces are put away, not thrown away: coming back is only a fade.
    was.inert = true;
    const away = () => { if (tools && [...tools.kept.values()].some(k => k.node === was)) was.hidden = true; else was.remove(); };
    for (const n of [was, node, see]) still(n);
    if (!canAnimate()) { away(); return; }
    move(was, [{ opacity: wasAt }, { opacity: 0 }], { duration: 130, fill: 'both' });
    was.byteAway = setTimeout(() => { away(); still(was); }, 130);
    move(node, [{ opacity: nodeAt }, { opacity: 1 }], { duration: 180 });
    if (w !== width || h !== high) move(see, [{ width: `${w}px`, height: `${h}px` }, { width: `${width}px`, height: `${high}px` }], { duration: CARD_MS });
  }

  // A face built once per feed: built again only when the page's videos changed.
  function keptFace(name, build) {
    const had = tools.kept.get(name);
    if (had && had.feed === feedAt) return had.node;
    if (had && had.node.inert) had.node.remove();
    const node = build();
    tools.kept.set(name, { node, feed: feedAt });
    return node;
  }

  // The card's button, leaving with its face.
  function dropStart() {
    const b = tools.start;
    tools.start = null;
    if (!b) return;
    const o = Number(getComputedStyle(b).opacity);
    b.inert = true;
    if (o && move(b, [{ opacity: o }, { opacity: 0 }], { duration: 130, fill: 'both' })) setTimeout(() => b.remove(), 130); else b.remove();
  }

  // The card's button: under the picture (idle), in the corner after (busy, stopped,
  // done), or gone (null). One button all along, so focus and the pointer stay on it.
  function setStart(s) {
    let b = tools.start;
    if (!s) { dropStart(); return; }
    const fresh = !b;
    if (fresh) {
      const icon = svgEl('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' });
      icon.append(svgEl('path', { d: 'M9 6.8v10.4a.6.6 0 0 0 .9.5l8.4-5.2a.6.6 0 0 0 0-1L9.9 6.3a.6.6 0 0 0-.9.5z' }), svgEl('rect', { x: 7.5, y: 7.5, width: 9, height: 9, rx: 2 }));
      b = tools.start = el('button', { type: 'button', class: 'byte-go' }, [icon, el('span', null, ['Analyze feed'])]);
      b.addEventListener('click', () => { if (load.phase === 'busy') endLoad('stopped'); else if (load.phase !== 'done') startLoad(); });
      tools.see.append(b);
    }
    if (b.getAttribute('data-s') === s) return;
    const was = fresh ? null : b.getBoundingClientRect(), idle = b.getAttribute('data-s') === 'idle';
    b.setAttribute('data-s', s);
    const label = s === 'idle' ? 'Analyze feed' : s === 'busy' ? 'Stop' : 'Keep going';
    b.setAttribute('aria-label', label);
    b.title = s === 'busy' ? 'Stop analyzing' : '';
    if (s === 'done') b.setAttribute('aria-disabled', 'true'); else b.removeAttribute('aria-disabled');
    if (s === 'idle') b.style.setProperty('--byte-go-y', `${tools.see.querySelector(':scope > .byte-face:not([inert])').offsetHeight - 52}px`);
    if (fresh && s === 'idle' && tools.see.querySelector(':scope > .byte-face[inert]:not([hidden])')) move(b, [{ opacity: 0 }, { opacity: 1 }], { duration: 180 }); // with its face
    if (!was || !idle) return;
    const to = b.getBoundingClientRect();
    move(b, [{ transform: `translate(${was.right - to.right}px, ${was.top - to.top}px)`, width: `${was.width}px`, height: `${was.height}px`, opacity: 1 }, { transform: 'none', width: `${to.width}px`, height: `${to.height}px`, opacity: 1 }], { duration: 420 });
  }

  // ── Moving pictures ──
  // One small canvas per picture, drawn once a frame, and only while it is on
  // screen: it stops by itself when its face is faded out, put away or removed.
  // (Endless Web Animations don't: on a removed element they run until the page
  // is reloaded. 267 of them per look at Curate once made the whole tab crawl.)
  // Put away, it stands still; back again, it goes on from there. bytePlay(wait)
  // shows that still at once and moves after `wait` ms, when its card has arrived.
  // byteHold(a, b) plays only that part, again and again; byteHold() all of it.
  // draw(g, t, colour): t in seconds, 0 to `seconds`; `rest`: the still for less
  // motion; `from`: the first still, one with something on it.
  function clip(width, height, seconds, rest, draw, from = 0) {
    const node = el('canvas', { class: 'byte-clip', 'aria-hidden': 'true' }), g = node.getContext('2d'), inks = {};
    node.style.setProperty('aspect-ratio', `${width} / ${height}`);
    let at = from, last = 0, frame = 0, wide = 0, timer = 0, only = null;
    const colour = name => inks[name] || (inks[name] = getComputedStyle(node).getPropertyValue(name).trim());
    const paint = t => {
      if (!wide) {
        wide = node.clientWidth;
        if (!wide) return;
        node.width = Math.round(wide * Math.min(2, devicePixelRatio || 1));
        node.height = Math.round(node.width * height / width);
      }
      g.setTransform(node.width / width, 0, 0, node.width / width, 0, 0);
      g.clearRect(0, 0, width, height);
      g.globalAlpha = 1;
      draw(g, t, colour);
    };
    const step = now => {
      frame = 0;
      if (!node.isConnected || node.closest('[inert]')) return;
      if (last) at = (at + (now - last) / 1000) % seconds;
      if (only && (at < only[0] || at >= only[1])) at = only[0];
      last = now;
      paint(at);
      frame = requestAnimationFrame(step);
    };
    node.byteHold = (a, b) => { only = b ? [a, b] : null; };
    node.bytePlay = (wait = 0) => {
      if (!canAnimate()) { paint(rest); return; }
      if (frame) return;
      paint(at);
      clearTimeout(timer);
      timer = setTimeout(() => { if (!frame) { last = 0; frame = requestAnimationFrame(step); } }, wait);
    };
    return node;
  }
  const smooth = x => (x < 0.5 ? 4 * x ** 3 : 1 - (2 - 2 * x) ** 3 / 2), out3 = x => 1 - (1 - x) ** 3;
  // How far t is from a to b, 0 to 1, eased.
  const part = (t, a, b, ease = smooth) => (t <= a ? 0 : t >= b ? 1 : ease((t - a) / (b - a)));

  // Before it does it, what it will do: a few blocks, then many.
  function demoFace() {
    const S = 5.2, picture = clip(260, 72, S, S * 0.8, (g, t, colour) => {
      for (let k = 0; k < 96; k++) {
        const x = t / S - (k < 6 ? 0 : k * 0.004), big = k < 6 ? 1 : 0.3 + 0.7 * part(x, 0.12, 0.19, out3);
        g.globalAlpha = k < 6 ? 1 : part(x, 0.12, 0.19, out3) * (1 - part(t / S, 0.9, 0.97));
        if (!g.globalAlpha) continue;
        g.fillStyle = colour(k < 6 ? '--byte-ring' : '--byte-g3');
        g.beginPath();
        g.roundRect(((k % 16) + 0.5) * 16.25 - 6.1 * big, (Math.floor(k / 16) + 0.5) * 12 - 4 * big, 12.2 * big, 8 * big, 2 * big);
        g.fill();
      }
    });
    return el('div', { class: 'byte-pre' }, [picture, el('p', null, ['YouTube shows you a few.', el('br'), 'See the whole feed at once.'])]);
  }

  // ── The loading screen ──
  function setColumns(cells, columns) {
    cells.style.setProperty('grid-template-columns', `repeat(${columns}, 1fr)`);
    cells.style.setProperty('--byte-cell', `${Core.mapCell(columns).toFixed(2)}px`);
  }

  function loadFace() {
    tools.cells = el('div', { class: 'byte-map-cells', 'aria-hidden': 'true' });
    layBlocks(barTotals.videos, true); // the videos that are there already
    return el('div', { class: 'byte-map byte-load byte-room' }, [el('p', { class: 'byte-map-say' }), tools.cells, el('div', { class: 'byte-map-foot' }, [
      el('div', { class: 'byte-map-ways byte-ghosts', 'aria-hidden': 'true' }, Array.from({ length: Core.FEED_MAP.WAYS }, () => el('span', null, [el('i'), el('i')]))),
      el('p', { class: 'byte-load-note' }),
    ])]);
  }

  // ── Colour over the blocks (KIV-146) ──
  // A colour that comes or goes over many blocks is a picture of them laid on top,
  // of which only the opacity moves: the compositor's work, so YouTube can't make
  // it stutter, and no block is styled, painted or given a layer of its own for it.
  // of(k): that block's colour, by its variable's name, or '' for none.
  // `place`: where the blocks are and what their colours are (placeOf), read once:
  // read for every tint, each would have the whole page laid out again.
  const placeOf = cells => { const looks = getComputedStyle(cells); return { left: cells.offsetLeft, top: cells.offsetTop, ...Object.fromEntries(['--c0', '--c1', '--c2', '--c3', '--c4'].map(c => [c, looks.getPropertyValue(c).trim()])) }; };
  function tint(cells, columns, of, from = 0, to = cells.childElementCount, place = placeOf(cells)) {
    const cell = Core.mapCell(columns), top = Math.floor(from / columns), rows = Math.ceil(to / columns) - top, wide = tools.width - 32, scale = Math.min(2, devicePixelRatio || 1);
    const node = el('canvas', { class: 'byte-tint', 'aria-hidden': 'true' });
    node.width = Math.round(wide * scale);
    node.height = Math.round(rows * cell * scale);
    for (const [name, v] of [['width', wide], ['height', rows * cell], ['left', place.left], ['top', place.top + top * cell]]) node.style.setProperty(name, `${v}px`);
    node.byteDraw = (look, alpha = 1) => {
      const g = node.getContext('2d'), shapes = new Map(), w = wide / columns, edge = cell / 6;
      for (let k = from; k < to; k++) {
        const c = look(k);
        if (!c) continue;
        if (!shapes.has(c)) shapes.set(c, new Path2D());
        shapes.get(c).roundRect((k % columns) * w + edge, (Math.floor(k / columns) - top) * cell + edge, w - 2 * edge, cell - 2 * edge, edge);
      }
      g.setTransform(scale, 0, 0, scale, 0, 0);
      g.globalAlpha = alpha;
      for (const [c, shape] of shapes) { g.fillStyle = place[c]; g.fill(shape); }
    };
    node.byteDraw(of);
    cells.after(node);
    return node;
  }
  const fade = (node, from, to, o) => move(node, [{ opacity: from }, { opacity: to }], { easing: 'ease-out', fill: 'both', ...o });

  function tellLoad() {
    const { phase } = load, view = loadView(), face = tools.cells.parentNode, say = face.firstChild, note = face.querySelector('.byte-load-note');
    layBlocks(barTotals.videos);
    setStart(phase === 'busy' || phase === 'done' ? phase : 'stopped');
    const words = view.lead.join('');
    if (say.textContent !== words) {
      const ended = phase === 'done';
      face.toggleAttribute('data-done', ended);
      const tick = ended ? [svgEl('svg', { class: 'byte-ok', viewBox: '0 0 24 24', 'aria-hidden': 'true' })] : [];
      say.replaceChildren(view.lead[0], el('b', null, [view.lead[1]]), view.lead[2], ...tick);
      if (note.textContent !== view.note) note.textContent = view.note;
      if (ended) {
        const path = tick[0].appendChild(svgEl('path', { d: DONE_ICON, pathLength: 1 }));
        move(path, [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 320, delay: 100 });
        move(say, [{ opacity: 0, transform: 'translateY(5px)' }, { opacity: 1, transform: 'none' }], { duration: 260 });
        wave(hurryBlocks());
      }
    }
  }

  // Videos arrive in batches, about one a second; their blocks come as one even
  // stream (KIV-114). Each block starts after the one before it, whatever batch
  // it is from, at the pace this feed has had so far (Core.flowGap). All
  // keyframes, and how a block comes in is for the compositor alone: YouTube
  // freezes the page for ~80 ms at a time while loading, and that can't make
  // it stutter. They come in the accent colour and cool down, a row at a time.
  function layBlocks(to, still) {
    const { cells } = tools, from = cells.childElementCount, now = performance.now();
    if (!from) tools.flow = { since: now, last: now, had: to, moves: [], cooling: new Set(), wave: [] };
    if (to <= from) return;
    tools.flow.place = null; // measured once a batch: the colours may have changed
    const { flow } = tools, fresh = Array.from({ length: to - from }, () => el('i')), columns = Core.loadColumns(to);
    const live = !still && canAnimate();
    if (live) for (const c of fresh) c.className = 'b1';
    cells.append(...fresh);
    if (columns !== flow.columns) {
      setColumns(cells, columns);
      for (const cool of flow.cooling) cool();
      if (flow.columns) move(cells, [{ opacity: 0 }, { opacity: 1 }], { duration: 260 }); // a new size, not blocks flying about
      flow.columns = columns;
      loadCols = columns;
    }
    growCard();
    if (!live) return;
    const gap = Core.flowGap({ fresh: fresh.length, laid: from - flow.had, spent: now - flow.since, waiting: flow.last - now });
    flow.moves = flow.moves.filter(m => m.end > now);
    fresh.forEach((c, i) => {
      flow.last = Math.max(now, flow.last + gap);
      const delay = flow.last - now, k = from + i;
      flow.moves.push({ end: flow.last + 320, run: move(c, [{ opacity: 0, transform: 'scale(.4)' }, { opacity: 1, transform: 'none' }], { duration: 320, delay }) });
      if (i === fresh.length - 1 || (k + 1) % columns === 0) coolDown(k - Math.min(i, k % columns), k + 1, delay + 160);
    });
  }

  // Grey over the blocks from..to, slowly; then the blocks are grey themselves.
  function coolDown(from, to, delay) {
    const { cells, flow } = tools, blocks = [...cells.children].slice(from, to), grey = tint(cells, flow.columns, () => '--c0', from, to, flow.place ||= placeOf(cells));
    const cool = () => { clearTimeout(timer); flow.cooling.delete(cool); for (const c of blocks) c.className = ''; grey.remove(); };
    const timer = setTimeout(cool, delay + 740);
    Object.assign(cool, { grey, from, to });
    flow.cooling.add(cool);
    fade(grey, 0, 1, { duration: 700, delay });
  }

  // The card is as high as what's in it: another row pushes the rest down, gently.
  function growCard() {
    const { cells, flow, see } = tools, face = cells.parentNode;
    if (!face) return;
    const rows = Math.ceil(cells.childElementCount / flow.columns) * Core.mapCell(flow.columns);
    if (flow.rest === undefined) flow.rest = face.offsetHeight - cells.offsetHeight;
    const h = Math.round(flow.rest + rows), was = parseFloat(see.style.height) || h;
    if (h === Math.round(was)) return;
    see.style.setProperty('height', `${h}px`);
    move(see, [{ height: `${was}px` }, { height: `${h}px` }], { duration: 260 });
    move(face.querySelector('.byte-map-foot'), [{ transform: `translateY(${was - h}px)` }, { transform: 'none' }], { duration: 260 });
  }

  // Loading ended: the blocks still to come hurry. Returns how long they take.
  function hurryBlocks() {
    const { flow } = tools, now = performance.now(), left = Math.max(0, flow.last - now), rate = Math.max(1, left / 300);
    if (rate > 1) for (const m of flow.moves) if (m.end > now && m.run) m.run.updatePlaybackRate(rate);
    flow.last = now + left / rate;
    return left / rate;
  }

  // All blocks there: the colour goes over them from the top left corner. Under it
  // they are made the map, which then only has to be uncovered (becomeMap).
  const WAVE = 8; // steps
  function wave(after) {
    const { cells, flow } = tools, { columns } = flow;
    if (!canAnimate()) return;
    const at = k => (k % columns) * 14 + Math.floor(k / columns) * 22, most = Math.max(1, at(Math.min(columns, cells.childElementCount) - 1), at(cells.childElementCount - 1)), span = Math.min(900, most);
    const step = k => Math.min(WAVE - 1, Math.floor(at(k) / most * WAVE));
    flow.wave = Array.from({ length: WAVE }, (_, b) => tint(cells, columns, k => (step(k) === b ? '--c1' : ''), 0, cells.childElementCount, flow.place ||= placeOf(cells)));
    cells.parentNode.querySelector('.byte-map-foot').before(...flow.wave); // over the strips that still cool
    flow.wave.forEach((n, b) => fade(n, 0, 1, { duration: 300, delay: after + b * span / WAVE }));
    const mine = tools, on = f => { if (tools === mine && tools.cells === cells && load.phase === 'done') whenIdle(() => { if (tools === mine && tools.cells === cells) f(); }); };
    setTimeout(() => on(() => readFeed()), after + 60);
    setTimeout(() => on(() => { for (const cool of flow.cooling) cool(); const off = new AbortController(); mine.next = { feed: feedAt, off, parts: mapParts({ cells, columns, signal: off.signal }) }; }), after + span + 320);
  }

  // The same blocks become the map: they never leave or change size, and neither does
  // the card. The choices and the button fade in where their places were.
  function becomeMap(partialPhase = '') {
    const { see, cells, flow, next } = tools, { columns } = flow, face = cells.parentNode, h = see.offsetHeight, was = face.querySelector('.byte-map-foot'), ghosts = was.querySelector('.byte-ghosts'), room = was.offsetHeight;
    let covers = flow.wave, parts = !partialPhase && next && next.feed === feedAt ? next.parts : null;
    if (!parts) {
      next?.off.abort(); // made for another feed
      if (canAnimate() && !covers.length) { // as they are now, half cooled too
        covers = [tint(cells, columns, k => (cells.children[k].className ? '--c1' : '--c0'))];
        for (const { grey, from, to } of flow.cooling) covers[0].byteDraw(k => (k >= from && k < to ? '--c0' : ''), Number(getComputedStyle(grey).opacity));
      }
      for (const cool of flow.cooling) cool();
      parts = mapParts({ cells, columns, partialPhase });
    }
    const { say, foot } = parts, some = !!foot.querySelector('.byte-map-ways'), sameRows = foot.querySelectorAll('.byte-map-ways > button').length > 4;
    for (const m of flow.moves) m.run?.cancel();
    face.firstChild.replaceWith(say);
    was.replaceWith(foot);
    face.classList.remove('byte-load');
    face.removeAttribute('data-done');
    face.classList.toggle('byte-room', some && sameRows);
    cells.removeAttribute('aria-hidden');
    cells.setAttribute('tabindex', '0');
    if (some && sameRows) foot.style.setProperty('min-height', `${room}px`);
    tools.cells = tools.next = null;
    if (!partialPhase) tools.kept.set('map', { node: face, feed: feedAt });
    const high = face.offsetHeight;
    see.style.setProperty('height', `${high}px`);
    if (h !== high) move(see, [{ height: `${h}px` }, { height: `${high}px` }], { duration: 280 });
    // The colour settles into the map's, in the order it came.
    covers.forEach((n, b) => { fade(n, 1, 0, { duration: 420, delay: b * 24 }); setTimeout(() => n.remove(), 440 + b * 24); });
    fade(say, 0, 1, { duration: 220 });
    if (!some) return;
    [...foot.querySelectorAll('.byte-map-ways > *, .byte-map-actions, .byte-map-partial')].forEach((n, i) => fade(n, 0, 1, { duration: 300, delay: 60 + i * 30, fill: 'backwards' }));
    foot.append(ghosts);
    if (fade(ghosts, 1, 0, { duration: 320, delay: 60 })) setTimeout(() => ghosts.remove(), 400); else ghosts.remove();
  }

  const cardId = card => /[?&]v=([\w-]{1,20})/.exec(card.querySelector(Core.CARD_FACTS.link)?.getAttribute('href') || '')?.[1] || '';
  // The small picture YouTube's own cards use, from YouTube's own host.
  const thumb = id => `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;

  // The channels of a video made by several, from YouTube's own data (lib/page.js
  // answers at once, in the same call): [{ key, name, id, pic }], or [] when it can't be told.
  function cardPeople(card) {
    let found = [];
    const hear = e => { try { found = Core.curatePeople(JSON.parse(e.detail)); } catch (_) { /* by the names on the card */ } };
    document.addEventListener('byte-people-are', hear, { once: true });
    card.dispatchEvent(new CustomEvent('byte-people', { bubbles: true }));
    document.removeEventListener('byte-people-are', hear);
    return found;
  }

  // The feed as the map needs it, in the order it is seen (sorted, that isn't
  // YouTube's), with the titles that are seen. What a card doesn't say is null.
  // `all`: also the videos whose channel can't be read (Curate can pick those).
  let feedAt = 0;             // goes up whenever the page's videos may have changed
  const feedRead = new Map(); // all -> { at, feed }
  function readFeed(all = false) {
    const had = feedRead.get(all);
    if (had && had.at === feedAt && had.feed.every(v => cardId(v.card) === v.id)) return had.feed;
    const feed = walkFeed(all);
    feedRead.set(all, { at: feedAt, feed });
    return feed;
  }

  function walkFeed(all) {
    const F = Core.CARD_FACTS, first = (list, parse) => {
      // On screen YouTube shortens ("6.4M", "4y ago"); the whole words are in aria-label.
      for (const n of list) for (const text of [n.getAttribute('aria-label'), n.textContent]) {
        const v = parse(text);
        if (v !== null) return { v, text: text.trim() };
      }
      return { v: null, text: '' };
    };
    const cards = seenOrder([...activePage().querySelectorAll(L.CARD)]), owners = cardOwners(cards);
    return cards.map(card => {
      const from = owners.get(card) || (all && countsAsVideo(card) ? { href: '', name: '' } : null);
      if (!from || (!all && !from.href)) return null;
      const meta = card.querySelectorAll(F.meta), length = first(card.querySelectorAll(F.length), Core.parseLength), views = first(meta, Core.parseViews), age = first(meta, Core.parseAge);
      const seen = parseFloat(card.querySelector(F.watched)?.style.width), h = card.querySelector(F.title);
      const people = all && from.several ? cardPeople(card) : [];
      return {
        // A channel without a link here is known by its name.
        card, channel: people.length ? people[0].key : from.href || (from.name && `by:${from.name}`), name: people.length ? people[0].name : from.name, several: !!from.several,
        ...(people.length ? { people, owners: people.map(p => p.key) } : {}),
        title: h?.querySelector(`[${Core.TITLE_ATTR}]`)?.getAttribute(Core.TITLE_ATTR) || (h && (h.getAttribute('title') || h.textContent).trim()) || '',
        id: cardId(card), length: length.text,
        rest: [from.name, length.text, views.text, age.text].filter(Boolean).join(' · '),
        seconds: length.v, views: views.v, days: age.v, watched: Number.isFinite(seen) ? seen : null,
      };
    }).filter(Boolean);
  }

  // One of the map's choices as a small picture: its videos where they are in the feed.
  function littleMap(lit) {
    const n = lit.length, columns = Math.ceil(Math.sqrt(n * 1.9)), of = new Map(); // strength -> its blocks
    lit.forEach((a, i) => of.set(a, `${of.get(a) || ''}M${(i % columns) * 17 + 1.6} ${Math.floor(i / columns) * 12 + 1.4}h13.8v9.2h-13.8z`));
    const svg = svgEl('svg', { viewBox: `0 0 ${columns * 17} ${Math.ceil(n / columns) * 12}`, preserveAspectRatio: 'xMinYMin', 'aria-hidden': 'true' });
    for (const [a, d] of of) svg.append(svgEl('path', { class: a ? 'byte-on' : 'byte-off', d, ...(a ? { opacity: Math.max(a, 0.55) } : {}) }));
    return svg;
  }

  let mapWay = ''; // the choice last clicked: it is there again next time

  // The map's three parts, one under the other. `cells`, `columns`: the loading screen's
  // blocks, which become the map's where they are.
  // `partialPhase`: 'stopped' | 'paused' | 'stalled' when showing loaded videos so far.
  function mapFace(o) {
    const { say, cells, foot } = mapParts(o);
    return el('div', { class: 'byte-map' }, [say, cells, foot]);
  }

  function mapParts({ cells = el('div', { class: 'byte-map-cells' }), columns = 0, partialPhase = '', signal } = {}) {
    const feed = readFeed(), had = cells.childElementCount;
    const above = feed.filter(v => { const r = v.card.getBoundingClientRect(); return r.height > 0 && r.top + scrollY + r.height / 2 < innerHeight; }).length;
    const ways = Core.feedLenses(feed, above);
    columns = columns || loadCols || Core.mapColumns(feed.length);
    const say = el('p', { class: 'byte-map-say', 'aria-live': 'polite' });
    // One stop for Tab; the arrows move from block to block, Enter goes to the video.
    for (const [k, x] of Object.entries({ role: 'listbox', tabindex: cells.hasAttribute('aria-hidden') ? '-1' : '0', 'aria-label': 'Videos in your feed. Enter goes to the video.' })) cells.setAttribute(k, x);
    while (cells.childElementCount > feed.length) cells.lastChild.remove();
    if (had < feed.length) cells.append(...Array.from({ length: feed.length - had }, () => el('i')));
    const blocks = [...cells.children];
    feed.forEach((v, i) => { for (const [k, x] of Object.entries({ role: 'option', id: `byte-map-${i}`, 'aria-selected': 'false', 'aria-label': [v.title, v.rest].filter(Boolean).join(', ') })) blocks[i].setAttribute(k, x); });
    const info = el('div', { class: 'byte-map-info', 'aria-hidden': 'true' });
    const canPick = toolIds().includes('curate');
    const curateLens = (w, keys) => {
      if (w.kind === 'stop' && Array.isArray(w.channels) && w.channels.length) {
        closeTools();
        startCurate([], keys, '', w.channels);
        return;
      }
      const ids = feed.filter((v, i) => w.lit[i] > 0 && v.id).map(v => v.id);
      closeTools();
      startCurate(ids, keys, C.GROUPS.includes(w.id) ? w.id : '');
    };
    const pick = el('button', { type: 'button', class: 'byte-map-pick' });
    const curateAlt = el('button', { type: 'button', class: 'byte-map-curate', hidden: '' }, ['Curate\u2026']);
    pick.addEventListener('click', e => {
      if (!chosen) return;
      if (chosen.kind === 'explore') {
        const idx = typeof chosen.focus === 'number' && feed[chosen.focus] ? chosen.focus : chosen.lit.findIndex(a => a > 0);
        if (idx >= 0 && feed[idx]) { closeTools(); goToCard(feed[idx].card); }
        return;
      }
      curateLens(chosen, !e.detail);
    });
    curateAlt.addEventListener('click', e => { if (chosen) curateLens(chosen, !e.detail); });
    const actions = el('div', { class: 'byte-map-actions' }, [pick, ...(canPick ? [curateAlt] : [])]);
    const buttons = ways.map(w => el('button', { type: 'button', 'aria-pressed': 'false' }, [littleMap(w.lit), w.name]));
    const choices = el('div', { class: 'byte-map-ways', role: 'group', 'aria-label': 'What the map shows' }, buttons);
    const partialBar = partialPhase && hasMore() ? (() => {
      const v = Core.fullLoadView(partialPhase, barTotals);
      const resume = el('button', { type: 'button', 'aria-label': 'Keep going' }, [partialPhase === 'stalled' ? 'Try again' : 'Load more']);
      resume.addEventListener('click', () => startLoad());
      return el('div', { class: 'byte-map-partial' }, [el('span', null, [el('strong', null, [v.lead.join('')]), ' Showing map so far.']), resume]);
    })() : null;
    const foot = el('div', { class: 'byte-map-foot' }, [...(ways.length ? [choices] : []), ...(ways.length ? [actions] : []), ...(partialBar ? [partialBar] : []), info]);
    setColumns(cells, columns);
    // Pointing at a choice is a look; a click makes it stay. After a look, the
    // map is the chosen one's again. The button is always for the chosen one.
    let now = null, chosen = null, veil = null;
    const look = a => (a >= 0.85 ? '--c1' : a > 0 ? '--c2' : '--c0');
    // The colours before, over the new ones, fading. In the middle of a fade: as seen.
    const soften = before => {
      if (!canAnimate() || !tools || !cells.offsetWidth) return;
      if (!veil) veil = tint(cells, columns, k => look(before.lit[k]));
      else veil.byteDraw(k => look(before.lit[k]), 1 - Number(getComputedStyle(veil).opacity));
      for (const a of veil.getAnimations()) a.cancel();
      fade(veil, 1, 0, { duration: 200 });
    };
    const show = w => {
      if (!w || w === now) return;
      const before = now;
      now = w;
      if (before) soften(before);
      buttons.forEach((b, k) => b.toggleAttribute('data-look', ways[k] === w));
      choices.toggleAttribute('data-peeking', !!chosen && w !== chosen);
      say.replaceChildren(w.say[0], el('b', null, [w.say[1]]), w.say[2]);
      for (let k = 0; k < blocks.length; k++) {
        const a = w.lit[k];
        if (before && before.lit[k] === a) continue;
        blocks[k].className = a >= 0.85 ? 'b1' : a > 0 ? 'b2' : '';
      }
    };
    const choose = w => {
      chosen = w;
      buttons.forEach((b, k) => b.setAttribute('aria-pressed', String(ways[k] === w)));
      choices.removeAttribute('data-peeking');
      if (w.kind === 'explore') {
        const jumpText = w.id === 'first' ? 'Jump past first screen' : w.id === 'hidden' ? 'See hidden gem' : w.id === 'huge' ? 'See biggest hit' : w.count === 1 ? 'Jump to video' : 'Jump to first match';
        pick.textContent = jumpText;
        pick.hidden = false;
        curateAlt.hidden = !canPick;
        curateAlt.setAttribute('aria-label', `Mark ${w.count === 1 ? 'this video' : `these ${w.count} videos`} in Curate`);
      } else if (w.kind === 'stop') {
        pick.hidden = !canPick;
        pick.textContent = `Curate these ${w.channels.length} channels`;
        curateAlt.hidden = true;
      } else {
        pick.hidden = !canPick;
        pick.textContent = w.count === 1 ? 'Curate it' : `Curate these ${w.count}`;
        curateAlt.hidden = true;
      }
      actions.hidden = pick.hidden && curateAlt.hidden;
      show(w);
    };
    buttons.forEach((b, i) => {
      for (const type of ['pointerenter', 'focus']) b.addEventListener(type, () => show(ways[i]));
      b.addEventListener('click', () => { mapWay = ways[i].id; choose(ways[i]); });
    });
    const back = () => show(chosen);
    choices.addEventListener('pointerleave', back);
    choices.addEventListener('focusout', e => { if (!choices.contains(e.relatedTarget)) back(); });
    let here = -1; // the keyboard's block
    const tell = i => {
      const v = feed[i];
      if (!v) { foot.removeAttribute('data-at'); return; }
      foot.setAttribute('data-at', '');
      info.replaceChildren(...(v.id ? [el('img', { src: thumb(v.id), alt: '' })] : []), el('span', null, [el('b', null, [v.title || v.name]), v.rest]));
    };
    const stand = i => {
      if (here >= 0) { blocks[here].removeAttribute('data-at'); blocks[here].setAttribute('aria-selected', 'false'); }
      here = i;
      if (i < 0) cells.removeAttribute('aria-activedescendant');
      else { blocks[i].setAttribute('data-at', ''); blocks[i].setAttribute('aria-selected', 'true'); cells.setAttribute('aria-activedescendant', blocks[i].id); }
      tell(i);
    };
    const visit = i => { const v = feed[i]; if (v) { closeTools(); goToCard(v.card); } };
    cells.addEventListener('pointerover', e => { const i = blocks.indexOf(e.target); if (i >= 0) tell(i); }, { signal });
    cells.addEventListener('pointerleave', () => tell(here), { signal });
    foot.addEventListener('pointerenter', () => tell(-1)); // what you point at is there, wherever the keyboard is
    foot.addEventListener('pointerleave', () => tell(here));
    cells.addEventListener('click', e => visit(blocks.indexOf(e.target)), { signal });
    cells.addEventListener('focus', () => { if (cells.matches(':focus-visible')) stand(Math.max(0, here)); }, { signal });
    cells.addEventListener('blur', () => stand(-1), { signal });
    cells.addEventListener('keydown', e => {
      const to = { ArrowRight: here + 1, ArrowLeft: here - 1, ArrowDown: here + columns, ArrowUp: here - columns, Home: 0, End: feed.length - 1 }[e.key];
      if (e.altKey || e.ctrlKey || e.metaKey || (to === undefined && e.key !== 'Enter' && e.key !== ' ')) return;
      e.preventDefault();
      e.stopPropagation(); // the same keys are YouTube's shortcuts
      if (to === undefined) visit(here); else if (feed[to]) stand(to);
    }, { signal });
    if (ways.length) choose(ways.find(w => w.id === mapWay) || ways[0]); else say.append('Every video in this feed, one block each.');
    return { say, cells, foot };
  }

  // Brings a card to the middle of the screen and rings it for a moment.
  function goToCard(card) {
    if (!card.isConnected) return;
    card.scrollIntoView({ block: 'center' });
    (card.querySelector(`h3 ${Core.CARD_FACTS.link}`) || card.querySelector(Core.CARD_FACTS.link))?.focus({ preventScroll: true }); // the picture's link has no box in List view
    const ring = o => ({ outline: `3px solid ${Core.paletteFor(settings.accent).accent}`, outlineOffset: '6px', borderRadius: '12px', opacity: 1, ...o });
    if (canAnimate()) card.animate([ring({}), ring({ offset: 0.8 }), ring({ outlineColor: 'transparent' })], { id: M.ANIM_ID, duration: 1800 });
  }

  // ── Curate (KIV-3) ────────────────────────────────────
  // Pick → review → gone, with 8 seconds to undo → tell YouTube through its own
  // card menu. There are two choices, YouTube's own: "Not interested" (less: one
  // video) and "Don't recommend channel" (stop). Each has one name, one icon and
  // one colour wherever it shows (KIV-104). Both show, by name, on the card you
  // point at (the ask, one element on the body laid over the card); the rest is in
  // a dock at the bottom. Nothing is added to a card or to #contents: picks and
  // removals are attributes, the rest is CSS.
  // Rules and words: Core.curate*, Core.undo*.

  const C = Core.CURATE;
  const CURATE_CSS_ID = 'byte-curate-css';
  const DOCK_ID = 'byte-curate';
  const PICK = 'data-byte-pick'; // 'less' or 'stop': what the card is picked for
  const NEAR = 'data-byte-near'; // the same, for what the choice you point at would take
  const ASK = 'data-byte-ask';   // the card whose choices show
  const CARD = `ytd-rich-grid-renderer ${L.CARD}`;
  const BAR_CHANNELS = BAR_LINKS.map(sel => `#${INSIGHT_BAR_ID} ${sel}`).join(', ');
  const FONT = `-apple-system, BlinkMacSystemFont, Inter, 'Segoe UI', Roboto, sans-serif`;
  const SIGNS = Object.freeze({
    less: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M5.8 5.8l12.4 12.4',
    stop: 'M9.5 4.4a3.6 3.6 0 1 0 0 7.2 3.6 3.6 0 0 0 0-7.2M2.8 19.5c.5-3.7 3.2-5.7 6.7-5.7 1.5 0 2.9.4 4 1.1M15.2 18.6h6.3',
  });
  const signCSS = (act, ink) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='${ink}' stroke-width='2.4' stroke-linecap='round'><path d='${SIGNS[act]}'/></svg>`)}")`;
  const ROW = `html[data-byte-curate] ${LIST.card}`;
  const NO_PICK = 'data-byte-nopick'; // a card with no video in it
  const REST = 'data-byte-rest'; // near the screen while picking: YouTube's hover previews rest
  // After `html[data-byte-curate]`, a rule must end in an attribute or class of our
  // own: `> *`, :has(), a tag or one of YouTube's classes would make the browser
  // style every such element on the page again when Curate starts and ends.
  const INSIDE = ':is(yt-lockup-view-model, #content)';
  const curateCSS = (accent, list) => `
    :root { --byte-pick: ${accent.accent}; --byte-pick-on: ${accent.onAccent}; --byte-pick-ink: color-mix(in srgb, ${accent.accent} 94%, #000); /* under words: violet alone is too light for its white */ --byte-stop-sign: ${signCSS('stop', accent.onAccent)}; }
    ${Core.buildGoneCSS(GONE)}
    [data-byte-dust] ${list ? '> *' : ':is(a.ytLockupViewModelContentImage, ytd-thumbnail)'} { visibility: hidden; } /* it falls to dust; the words fade */

    /* Picking: what's inside a card (links, hover previews) rests. A picked card says what for. */
    ${CARD}[${PICK}] { position: relative; }
    ${CARD}[${REST}] > ${INSIDE} { pointer-events: none; } /* handed down to all in a card, so only near the screen; onCurateClick guards the rest */
    ${CARD} > ${INSIDE} { transition: opacity 150ms; }
    html[data-byte-curate] ${CARD}[${PICK}]::before { position: absolute; left: 10px; top: 10px; z-index: 2; box-sizing: border-box; max-width: calc(100% - 20px); min-height: 28px; padding: 6px 11px 6px 30px; border-radius: 14px; background: var(--byte-pick-ink) 9px 50% / 16px no-repeat; color: var(--byte-pick-on); font: 600 12.5px/16px ${FONT}; pointer-events: none; }
    html[data-byte-curate] ${CARD}[${PICK}="less"]::before { content: ${Core.cssString(actName('less'))}; background-image: ${signCSS('less', accent.onAccent)}; }
    html[data-byte-curate] ${CARD}[${PICK}="stop"]::before { content: ${Core.cssString(actName('stop'))}; background-image: var(--byte-stop-sign); }
    html[data-byte-curate] ${CARD}[${ASK}]::before { visibility: hidden; }
    ${CARD}[${PICK}] > * { opacity: .45; }
    ${CARD}[${NO_PICK}] { opacity: .35; }
    ${CARD}[${REST}]:focus-within { outline: 3px solid var(--byte-pick); outline-offset: 4px; border-radius: 12px; }
    html[data-byte-curate] ${CARD}[${NEAR}] { outline: 3px solid var(--byte-pick); outline-offset: 4px; border-radius: 12px; }

    /* A choice's icon. The two are one set: the shape and the name tell them apart,
       and the colour says chosen (KIV-115). */
    .byte-sign { display: grid; place-items: center; flex: none; width: 30px; height: 30px; border-radius: 50%; background: var(--byte-pick); color: var(--byte-pick-on); }
    .byte-sign svg { display: block; width: 63%; height: 63%; margin: 0; fill: none; stroke: currentColor; stroke-width: 2.4; stroke-linecap: round; }

    /* The two choices, docked inside the bottom scrim of the thumbnail (Round 41, Section 1A).
       Under the header's glass (2018); outer box tracks the card while the choices stay clear of the title. */
    .byte-ask { position: absolute; z-index: 2010; box-sizing: border-box; display: flex; flex-direction: column; justify-content: flex-end; gap: 5px; padding: 6px calc(var(--byte-ask-r, 0px) + 6px) var(--byte-ask-pb, 6px) calc(var(--byte-ask-l, 0px) + 6px); container: byte-ask / inline-size; pointer-events: none; }
    .byte-ask::before { content: ''; position: absolute; left: var(--byte-ask-l, 0px); right: var(--byte-ask-r, 0px); top: max(0px, calc(var(--byte-thumb-h, 180px) - 116px)); height: min(var(--byte-thumb-h, 180px), 116px); border-radius: 0 0 12px 12px; background: linear-gradient(to top, rgba(12, 12, 14, .92) 48%, rgba(12, 12, 14, .54) 82%, transparent); pointer-events: none; }
    .byte-ask * { box-sizing: border-box; }
    .byte-ask button { position: relative; z-index: 1; display: flex; align-items: center; gap: 8px; min-height: 36px; margin: 0; padding: 4px 10px 4px 7px; border: 0; border-radius: 10px; background: rgba(24, 24, 28, .92); box-shadow: 0 0 0 1px rgba(255, 255, 255, .14); color: #fff; font: 600 12.5px/15px ${FONT}; text-align: left; cursor: pointer; pointer-events: auto; outline: none; }
    .byte-ask button[hidden] { display: none; }
    .byte-ask button + button::before { content: ''; position: absolute; left: 0; right: 0; bottom: 100%; height: 5px; } /* no gap for the pointer to fall into (KIV-119) */
    .byte-ask button:hover { background: #38383d; }
    .byte-ask button:focus-visible { box-shadow: 0 0 0 2px #111, 0 0 0 4px #fff; }
    .byte-ask .byte-sign { width: 22px; height: 22px; background: rgba(255, 255, 255, .16); color: inherit; }
    .byte-ask button > span:last-child { min-width: 0; }
    .byte-ask small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 11.5px; line-height: 14px; font-weight: 400; color: #c4c4ca; }
    /* Several channels: compact box with horizontal chip strip inside the thumbnail bottom. */
    .byte-many { position: relative; z-index: 1; padding: 6px 8px 7px; border-radius: 10px; background: rgba(24, 24, 28, .92); box-shadow: 0 0 0 1px rgba(255, 255, 255, .14); color: #fff; font: 600 12px/15px ${FONT}; pointer-events: auto; }
    .byte-many[hidden] { display: none; }
    .byte-many::before { content: ''; position: absolute; left: 0; right: 0; bottom: 100%; height: 5px; }
    .byte-many > div:first-child { display: flex; align-items: center; gap: 7px; }
    .byte-chips { display: flex; flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; gap: 5px; margin-top: 5px; }
    .byte-ask .byte-chips button { flex: none; min-width: 0; max-width: 100%; min-height: 28px; gap: 5px; padding: 0 10px 0 4px; border-radius: 14px; background: rgba(255, 255, 255, .13); box-shadow: 0 0 0 1px rgba(255, 255, 255, .1); font-size: 12px; }
    .byte-ask .byte-chips button + button::before { content: none; }
    .byte-ask .byte-chips button:hover { background: rgba(255, 255, 255, .24); }
    .byte-chips :is(img, .byte-mono) { display: grid; place-items: center; flex: none; width: 20px; height: 20px; border-radius: 50%; object-fit: cover; }
    .byte-chips .byte-mono { background: hsl(var(--h) 26% 30%); color: #fff; font-size: 9.5px; }
    .byte-chips button > span:last-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .byte-ask button[aria-pressed="true"], .byte-ask .byte-chips button[aria-pressed="true"] { background: var(--byte-pick-ink); color: var(--byte-pick-on); box-shadow: none; }
    .byte-ask [aria-pressed="true"] :is(small, .byte-sign) { background: none; color: inherit; }
    @container byte-ask (max-width: 215px) { .byte-ask button { min-height: 32px; gap: 6px; padding: 3px 7px; font-size: 11.5px; line-height: 14px; } .byte-ask small { display: none; } .byte-ask .byte-sign { width: 18px; height: 18px; } }

    /* The channel bar: a click on a channel is "Don't recommend channel". */
    #${INSIGHT_BAR_ID} [role="checkbox"] .byte-av { position: relative; }
    #${INSIGHT_BAR_ID} [role="checkbox"] .byte-av::before { content: ''; position: absolute; inset: 0; box-sizing: border-box; border: 1.5px solid rgba(255, 255, 255, .9); border-radius: 50%; background: rgba(0, 0, 0, .5); }
    #${INSIGHT_BAR_ID} [aria-checked="true"] .byte-av::before { inset: -1px; border: 0; background: var(--byte-pick) var(--byte-stop-sign) 50% / 17px no-repeat; }
    /* One-video names: the mark is on their left, in the space beside them, so no name moves. */
    #${INSIGHT_BAR_ID} .byte-ib-ones-cols [role="checkbox"] { position: relative; box-sizing: border-box; max-width: calc(100% + 21px); margin-left: -21px; padding-left: 21px; }
    #${INSIGHT_BAR_ID} .byte-ib-ones-cols [role="checkbox"]::before { content: ''; position: absolute; left: 0; top: 5px; box-sizing: border-box; width: 15px; height: 15px; border: 1.5px solid var(--byte-ink2); border-radius: 50%; }
    #${INSIGHT_BAR_ID} .byte-ib-ones-cols [aria-checked="true"] { color: var(--byte-ink); }
    #${INSIGHT_BAR_ID} .byte-ib-ones-cols [aria-checked="true"]::before { border: 0; background: var(--byte-pick) var(--byte-stop-sign) 50% / 12px no-repeat; }

    ${!list ? '' : `
    /* In List view the names sit at the row's right end, in place of its numbers. */
    ${ROW}[${PICK}]::before { left: auto; right: 12px; top: calc(50% - 14px); white-space: nowrap; }
    ${LIST.card}:is([${PICK}], [${ASK}]) :is(yt-thumbnail-bottom-overlay-view-model, .ytContentMetadataViewModelMetadataRow > :not(:first-child), .ytContentMetadataViewModelMetadataRow + .ytContentMetadataViewModelMetadataRow > *), ${LIST.card}[${REST}] .ytLockupMetadataViewModelMenuButton { visibility: hidden; }
    ${ROW}[${PICK}][${PICK}] { background: color-mix(in srgb, var(--byte-pick) 16%, transparent) !important; }
    ${LIST.card}[${PICK}][${PICK}] > * { opacity: .6; }
    ${ROW}[${NEAR}] { outline: none; border-radius: 0; background: color-mix(in srgb, var(--yt-sys-color-baseline--text-primary, #f1f1f1) 9%, transparent) !important; }
    ${ROW}[${NEAR}][${PICK}][${PICK}] { background: color-mix(in srgb, var(--byte-pick) 24%, transparent) !important; }
    ${LIST.card}[${REST}]:focus-within { outline-offset: -3px; border-radius: 6px; }
    .byte-ask { flex-direction: row; align-items: center; justify-content: flex-end; padding: 8px; }
    .byte-ask::before { content: none; }
    .byte-ask button { min-height: 34px; gap: 7px; padding: 0 11px 0 5px; border-radius: 17px; font-size: 12.5px; white-space: nowrap; box-shadow: 0 0 0 1px rgba(255, 255, 255, .14); }
    .byte-ask button + button::before, .byte-many::before { left: auto; right: 100%; top: 0; bottom: 0; width: 6px; height: auto; }
    .byte-ask small { display: none; }
    .byte-many { display: flex; align-items: center; gap: 10px; min-width: 0; padding: 2px 3px 2px 5px; border-radius: 17px; box-shadow: 0 0 0 1px rgba(255, 255, 255, .14); font-size: 12.5px; white-space: nowrap; }
    .byte-many > div:first-child { gap: 7px; }
    .byte-chips { flex-wrap: wrap; overflow: visible; min-width: 0; margin: 0; }
    .byte-ask .byte-chips button { min-height: 28px; }
    .byte-ask .byte-chips button:not(:focus-visible) { box-shadow: none; }`}

    /* YouTube's menu while BYTE uses it. */
    html[data-byte-quiet] ${C.POPUP} { opacity: 0 !important; pointer-events: none !important; }

    #byte-dust { position: fixed; inset: 0; z-index: 2018; width: 100vw; height: 100vh; pointer-events: none; }
    .byte-dock {
      --sh: #1f1f23; --i1: #f4f4f5; --i2: #a9a9b0; --ln: rgba(255, 255, 255, .12); --bt: rgba(255, 255, 255, .1); --ring: color-mix(in srgb, var(--byte-pick) 94%, #000); --on: var(--byte-pick-on); --warn: #f0b84a; --tip: #2c2c30; --ease: cubic-bezier(.2, .8, .2, 1);
      position: fixed; left: 50%; bottom: calc(20px + env(safe-area-inset-bottom, 0px)); z-index: 2019; /* under YouTube's header and menus */
      width: min(460px, calc(100vw - 24px)); translate: -50% 0; transition: opacity 160ms ease-out, transform 160ms ease-out;
    }
    html:not([dark]) .byte-dock { --sh: #fff; --i1: #18181b; --i2: #62626b; --ln: rgba(0, 0, 0, .1); --bt: rgba(0, 0, 0, .07); --warn: #8f5a00; --tip: #fff; --ring: color-mix(in srgb, var(--byte-pick) 82%, #000); }
    .byte-dock * { box-sizing: border-box; }
    .byte-sheet { position: relative; overflow: hidden; border-radius: 22px; background: var(--sh); color: var(--i1); box-shadow: 0 0 0 1px var(--ln), 0 18px 44px -12px rgba(0, 0, 0, .5); font: 400 13.5px/18px ${FONT}; }
    .byte-dk { position: absolute; left: 0; right: 0; bottom: 0; min-height: 52px; padding: 10px 10px 10px 18px; }
    .byte-dk:focus { outline: none; }
    .byte-dk p { margin: 0; color: var(--i2); font-variant-numeric: tabular-nums; }
    .byte-dk p, .byte-dk > small { text-wrap: pretty; }
    .byte-heard { position: absolute; width: 1px; height: 1px; margin: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
    .byte-dk p b { display: block; font-weight: 600; color: var(--i1); }
    .byte-dk a { color: var(--i1); text-underline-offset: 2px; border-radius: 3px; outline: none; }
    .byte-dk a:focus-visible { box-shadow: 0 0 0 2px var(--i1); }
    .byte-dk small { display: block; font: 400 12.5px/17px ${FONT}; color: var(--i2); }
    .byte-dk button { height: 32px; padding: 0 14px; border: 0; border-radius: 16px; background: var(--bt); color: inherit; font: 600 13px ${FONT}; cursor: pointer; outline: none; }
    .byte-dk button:active { transform: scale(.97); }
    .byte-dk button:disabled { opacity: .4; cursor: default; transform: none; }
    .byte-dk button:focus-visible { box-shadow: 0 0 0 2px var(--sh), 0 0 0 4px var(--i1); }
    .byte-dk button.byte-next { min-width: 82px; background: var(--i1); color: var(--sh); }
    .byte-dk svg { display: block; width: 18px; height: 18px; margin: auto; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
    /* After Remove: the clock, two lines, the buttons and the cross. */
    .byte-dk:has(> .byte-dk-ln) { padding: 12px 10px 12px 14px; }
    .byte-dk-ln { display: flex; align-items: center; gap: 6px; }
    .byte-dk-ln p { flex: 1; min-width: 0; padding-left: 7px; }
    .byte-dk-ln button { flex: none; white-space: nowrap; }
    .byte-dk .byte-x { width: 32px; padding: 0; background: none; color: var(--i2); }
    .byte-dk .byte-x:hover { background: var(--bt); color: var(--i1); }
    .byte-clock { position: relative; display: grid; place-items: center; flex: none; width: 36px; height: 36px; font: 600 13px/1 ${FONT}; font-variant-numeric: tabular-nums; }
    .byte-dk .byte-clock:not(.byte-ok) svg { position: absolute; inset: 0; width: 36px; height: 36px; stroke-width: 3; transform: rotate(-90deg); }
    .byte-clock circle:first-child { stroke: var(--ln); }
    .byte-clock circle:last-child { stroke: var(--ring); }
    .byte-d-work .byte-clock circle:last-child { transition: stroke-dashoffset 300ms ease-out; }
    .byte-d-hold .byte-clock circle:last-child { transition: stroke-dashoffset ${C.UNDO.TICK_MS}ms linear; }
    .byte-ok { border-radius: 50%; background: var(--ring); color: var(--on); }
    .byte-dk .byte-ok svg { width: 22px; height: 22px; stroke-width: 3; }
    .byte-dock[hidden] { display: none !important; }
    .byte-dock[data-quiet] { visibility: hidden; opacity: 0; transform: translateY(12px); transition: opacity 160ms ease-out, transform 160ms ease-out, visibility 0s 160ms; }
    /* Picking: the two choices, what each takes, and how many are picked for it. */
    .byte-dk.byte-d-pick { padding: 10px 12px 12px; }
    .byte-ch { display: flex; align-items: center; gap: 12px; padding: 8px 10px; border-radius: 14px; transition: background-color 120ms; }
    .byte-ch[data-lit] { background: var(--bt); }
    .byte-ch .byte-sign { transition: background-color 150ms, color 150ms; }
    .byte-ch:not([data-some]) .byte-sign { background: var(--bt); color: var(--i1); }
    .byte-ch > span:nth-child(2) { flex: 1; min-width: 0; }
    .byte-ch b { display: block; font: 600 14.5px/20px ${FONT}; color: var(--i1); }
    .byte-ch em { flex: none; font: 600 13.5px/20px ${FONT}; font-variant-numeric: tabular-nums; color: var(--i1); }
    .byte-dk-ft { display: flex; align-items: center; gap: 6px; margin-top: 8px; }
    .byte-dk .byte-dk-ft small { flex: 1; padding: 0 0 0 10px; }

    .byte-dk.byte-d-check { padding: 14px 14px 16px; text-align: center; }
    .byte-dk header { position: relative; height: 32px; }
    .byte-dk h2 { margin: 0; font: 600 17px/32px ${FONT}; color: var(--i1); font-variant-numeric: tabular-nums; }
    .byte-dk .byte-back { position: absolute; left: 0; top: 0; width: 32px; padding: 0; }
    /* The review: one box per choice. */
    .byte-mid { max-height: min(510px, calc(100vh - 250px)); min-height: 120px; margin: 0 -14px; padding: 0 14px; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin; text-align: left; }
    /* Two edges only: signs and pictures stand on one, all words on the other. */
    .byte-grp, .byte-row { display: grid; grid-template-columns: 34px minmax(0, 1fr); align-items: center; column-gap: 12px; }
    .byte-grp { margin-top: 12px; padding: 12px 14px; border-radius: 16px; background: color-mix(in srgb, var(--bt) 60%, transparent); }
    .byte-grp > .byte-sign { grid-row: 1 / 3; width: 34px; height: 34px; }
    .byte-grp h3 { margin: 0; font: 600 15px/20px ${FONT}; color: var(--i1); }
    .byte-grp-cnt { font-weight: 500; font-size: 13px; color: var(--i2); font-variant-numeric: tabular-nums; }
    .byte-dk .byte-grp > p { font-size: 12.5px; line-height: 17px; }
    .byte-dk .byte-grp .byte-keep { flex: none; height: 26px; padding: 0 11px; border-radius: 13px; background: var(--bt); color: var(--i1); box-shadow: inset 0 0 0 1px var(--ln); font-size: 12px; font-weight: 600; line-height: 1; white-space: nowrap; transition: background-color 120ms, color 120ms; }
    .byte-dk .byte-grp .byte-keep:hover { background: var(--i1); color: var(--sh); box-shadow: none; }
    .byte-film { position: relative; grid-column: 1 / -1; min-width: 0; margin: 10px -14px 0; overflow: clip; }
    .byte-film::after { content: ''; position: absolute; top: 0; right: 0; bottom: 0; width: 42px; pointer-events: none; opacity: 0; transition: opacity 160ms; background: linear-gradient(to left, color-mix(in srgb, var(--bt) 60%, var(--sh)) 18%, transparent); }
    .byte-film[data-more]::after { opacity: 1; }
    .byte-reel { display: flex; gap: 8px; padding: 2px 14px; overflow-x: auto; overscroll-behavior: contain; scrollbar-width: none; }
    .byte-vd { flex: none; width: 138px; }
    .byte-vd > div { position: relative; height: 78px; overflow: hidden; border-radius: 9px; background: var(--bt); }
    .byte-vd img { display: block; width: 100%; height: 100%; object-fit: cover; }
    .byte-dk .byte-vd .byte-keep { position: absolute; right: 6px; top: 6px; background: rgba(20, 20, 23, .82); color: #fff; box-shadow: inset 0 0 0 1px rgba(255, 255, 255, .18); }
    .byte-dk .byte-vd .byte-keep:hover { background: #fff; color: #111; box-shadow: none; }
    .byte-dk .byte-vd .byte-keep:focus-visible { box-shadow: 0 0 0 2px #fff; }
    .byte-vd small { display: -webkit-box; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 2; margin-top: 5px; font-size: 12px; line-height: 16px; }
    .byte-dk .byte-arrow { position: absolute; top: 25px; width: 32px; padding: 0; background: #fff; color: #111; box-shadow: 0 2px 10px rgba(0, 0, 0, .4); opacity: 0; }
    .byte-film:hover .byte-arrow { opacity: 1; }
    .byte-dk .byte-arrow:disabled { opacity: 0; pointer-events: none; }
    .byte-arrow[data-go="-1"] { left: 8px; }
    .byte-arrow[data-go="1"] { right: 8px; }
    .byte-row { grid-column: 1 / -1; grid-template-columns: 34px minmax(0, 1fr) auto; padding: 8px 0; }
    .byte-grp > p + .byte-row { margin-top: 6px; }
    .byte-row:last-child { padding-bottom: 2px; }
    .byte-row > :first-child { display: grid; place-items: center; width: 34px; height: 34px; border-radius: 50%; object-fit: cover; }
    .byte-row > span:first-child { background: hsl(var(--h) 26% 30%); color: #fff; font: 600 12px ${FONT}; }
    .byte-dk .byte-row a { text-decoration: none; }
    .byte-row b { display: block; overflow-wrap: anywhere; text-wrap: pretty; font: 600 14px/19px ${FONT}; color: var(--i1); }
    .byte-row b::after { content: ' \\2197'; color: var(--i2); opacity: 0; } /* opens a new tab; its room is always there */
    .byte-row a:is(:hover, :focus-visible) b::after { opacity: 1; }
    .byte-row small { text-wrap: pretty; }
    /* YouTube has no button for this channel here: the sign, and its note over the dock. */
    .byte-row:has(.byte-why) { grid-template-columns: 34px minmax(0, 1fr) auto auto; }
    .byte-dk .byte-why { width: 28px; height: 28px; margin-right: -6px; padding: 0; background: none; color: var(--warn); }
    .byte-dk .byte-why:is(:hover, [data-on]) { background: color-mix(in srgb, var(--warn) 16%, transparent); }
    .byte-because { position: absolute; width: min(264px, calc(100% - 16px)); padding: 10px 13px 11px; border-radius: 14px; background: var(--tip); color: var(--i2); box-shadow: 0 0 0 1px var(--ln), 0 12px 28px -8px rgba(0, 0, 0, .55); font: 400 12.5px/17px ${FONT}; text-wrap: pretty; }
    .byte-because b { display: block; margin-bottom: 2px; font-weight: 600; color: var(--i1); }
    .byte-because::before { content: ''; position: absolute; left: calc(var(--at) - 5px); bottom: -5px; width: 10px; height: 10px; border-radius: 0 0 3px; background: inherit; box-shadow: 1px 1px 0 var(--ln); transform: rotate(45deg); }
    .byte-because::after { content: ''; position: absolute; inset: 100% 0 auto; height: var(--gap); } /* the way from the sign to the note */
    .byte-row-vid { grid-column: 1 / -1; display: grid; grid-template-columns: 34px minmax(0, 1fr) auto; align-items: center; column-gap: 12px; padding: 7px 0; border-top: 1px solid color-mix(in srgb, var(--ln) 60%, transparent); }
    .byte-grp > p + .byte-row-vid { margin-top: 6px; border-top: 0; }
    .byte-row-vid:last-child { padding-bottom: 2px; }
    .byte-row-vid > span:first-child { display: grid; place-items: center; width: 34px; height: 22px; color: var(--i2); font: 600 12px/1 ${FONT}; font-variant-numeric: tabular-nums; }
    .byte-row-vid b { display: -webkit-box; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 2; font: 600 13.5px/18px ${FONT}; color: var(--i1); }
    .byte-row-vid small { margin-top: 1px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .byte-dk button.byte-big { width: 100%; min-height: 42px; height: auto; margin-top: 14px; padding: 10px 16px; border-radius: 21px; font-size: 14px; line-height: 18px; }
    .byte-dk button.byte-big { position: relative; overflow: hidden; touch-action: manipulation; user-select: none; -webkit-user-select: none; }
    .byte-dk button.byte-big:active { transform: none; }
    .byte-big span { position: relative; }
    .byte-big i { position: absolute; inset: 0; background: color-mix(in srgb, var(--byte-pick) 45%, var(--i1)); transform: scaleX(0); transform-origin: 0 50%; }
    .byte-hold-hint { margin-top: 6px; font: 500 12px/16px ${FONT}; color: var(--i1); }
    .byte-d-check > small { margin-top: 10px; font-size: 12px; line-height: 17px; }
    .byte-d-check > small > span { display: block; }
    .byte-d-check > small a { white-space: nowrap; }
    @media (prefers-reduced-motion: reduce) { .byte-dock, .byte-dock *, ${CARD} > ${INSIDE} { transition: none !important; } .byte-big[data-held] i { transform: scaleX(.5); } }
  `;

  // While Curate is on: { stage, picks: Core.curatePicks, feed: readFeed's videos,
  // note: a word on the last click, off }, then { jobs, ids }.
  let curate = null;
  const gone = new Set(); // videos hidden from Home in this tab
  let labels = null;      // YouTube's own words for the menu entries, { less, stop }
  function readLabels() {
    if (!labels) {
      const script = [...document.scripts].map(x => x.text).find(t => t.includes('ytInitialData') && t.includes('listItemViewModel'));
      const found = Core.curateLabels(script);
      if (script || Core.pageKind(location.pathname) === 'home') labels = found;
      return found;
    }
    return labels;
  }
  const actName = act => readLabels()[act].replace(/'/g, '\u2019');
  const strokes = d => { const svg = svgEl('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }); svg.append(svgEl('path', { d })); return svg; };
  const actSign = act => el('span', { class: 'byte-sign', 'data-act': act, 'aria-hidden': 'true' }, [strokes(SIGNS[act])]);

  const curateFeed = () => readFeed(true).filter(v => v.id);
  const homeCards = () => [...activePage().querySelectorAll(L.CARD)];
  const inScreen = r => r.height > 0 && r.bottom > 0 && r.top < innerHeight;

  let dressed = ''; // what the stylesheet was made for
  function dressCurate() {
    const now = [settings.accent, state.listView, actName('less'), actName('stop')].join('|');
    if (now === dressed && document.getElementById(CURATE_CSS_ID)) return;
    dressed = now;
    setStyle(CURATE_CSS_ID, curateCSS(Core.paletteFor(settings.accent), state.listView));
  }

  // Curate's screen in Tools: the two choices side by side, each with a moving
  // picture of what it takes, one after the other. Pointing at one keeps it playing.
  const HALF_S = 3.6;
  function curateFace() {
    dressCurate(); // the choices' icons are Curate's own
    const running = !!(curate && (curate.stage === 'hold' || curate.stage === 'work'));
    const start = el('button', { type: 'button', class: 'byte-cta' }, [running ? 'Show progress' : 'Start picking']);
    start.addEventListener('click', e => { closeTools(); startCurate([], !e.detail); });
    const halves = [['less', 'Takes one video away. Its channel stays.'], ['stop', 'All its videos leave Home. You stay subscribed.']].map(([act, line], i) => {
      const half = el('div', { class: 'byte-half' });
      half.append(curatePicture(act, i * HALF_S, half), el('div', null, [actSign(act), el('b', null, [actName(act)])]), el('p', null, [line]));
      return half;
    });
    const clips = halves.map(half => half.firstChild);
    halves.forEach((half, i) => {
      half.addEventListener('pointerenter', () => { for (const c of clips) c.byteHold(i * HALF_S, (i + 1) * HALF_S); });
      half.addEventListener('pointerleave', () => { for (const c of clips) c.byteHold(); });
    });
    return el('div', { class: 'byte-cu' }, [el('div', { class: 'byte-two' }, halves), el('div', { class: 'byte-again' }, [el('p', null, ['Your feed keeps filling up.', el('br'), 'Come back and clear it.']), start])]);
  }

  // Eight videos and what a choice does to them, from `begin` s on: what it takes
  // gets the colour and its sign, falls to dust, and the feed closes up. `half`
  // lights up while it plays; written only when that changes.
  function curatePicture(act, begin, half) {
    const W = 178, H = 72, w = 37.75, h = 21, taken = act === 'less' ? [2] : [0, 2, 4], stay = [...Array(8).keys()].filter(i => !taken.includes(i)), sign = new Path2D(SIGNS[act]);
    const spot = i => [(i % 4) * (w + 9), Math.floor(i / 4) * (H - h - 11)];
    let lit = false;
    return clip(W, H, 2 * HALF_S, begin + 1.1, (g, time, colour) => {
      const t = time - begin, on = t >= 0 && t < HALF_S, back = part(t, 3.15, 3.5);
      if (lit !== on) half.toggleAttribute('data-on', lit = on);
      const card = (x, y, fill) => { g.fillStyle = fill; g.beginPath(); g.roundRect(x, y, w, h, 4); g.fill(); };
      const video = (x, y, i) => { // a video, and under it its channel
        card(x, y, colour('--byte-g0'));
        g.beginPath();
        g.roundRect(x + 9.5, y + h + 5, w / 2, 3.6, 1.8);
        g.fill();
        if (act === 'stop' && taken.includes(i)) g.fillStyle = colour('--byte-ink2');
        g.beginPath();
        g.arc(x + 3.4, y + h + 6.8, 3.2, 0, 7);
        g.fill();
      };
      for (let i = 0; i < 8; i++) {
        const k = taken.indexOf(i), [x, y] = spot(i);
        if (k < 0) {
          const [u, v] = spot(stay.indexOf(i)), go = on ? part(t, 1.75 + i * 0.02, 2.35 + i * 0.02) * (1 - back) : 0;
          g.globalAlpha = 1;
          video(x + (u - x) * go, y + (v - y) * go, i);
          continue;
        }
        const d = 1.35 + k * 0.08, a = on ? part(t, 0.35 + k * 0.12, 0.6 + k * 0.12) : 0;
        if (!on || t < d) {
          g.globalAlpha = 1;
          video(x, y, i);
          if (!a) continue;
          g.globalAlpha = a;
          card(x, y, colour('--byte-ring'));
          g.save();
          g.translate(x + w / 2, y + h / 2);
          g.scale(0.4 + a * 0.27, 0.4 + a * 0.27);
          g.translate(-12, -12);
          Object.assign(g, { strokeStyle: colour('--byte-on') || '#000', lineWidth: 2.6, lineCap: 'round' });
          g.stroke(sign);
          g.restore();
        } else if (t < 2.5) {
          g.fillStyle = colour('--byte-ring');
          for (let c = 0; c < 10; c++) for (let r = 0; r < 6; r++) { // the card in bits: it turns to dust
            const z = Math.abs(Math.sin(i * 91 + c * 17.3 + r * 53.7)), go = d + c * 0.03 + z * 0.08, e = part(t, go, go + 0.6), size = (1 - 0.6 * e) * (e ? 1 : 1.08);
            if (e === 1) continue;
            g.globalAlpha = 1 - e;
            g.fillRect(x + c * w / 10 + (6 + z * 16) * e, y + r * h / 6 - (4 + ((z * 7919) % 1) * 14) * e, w / 10 * size, h / 6 * size);
          }
        } else if (back) { g.globalAlpha = back; video(x, y, i); }
      }
    });
  }

  function attachCurateListeners() {
    const off = new AbortController(), on = { signal: off.signal, capture: true };
    window.addEventListener('click', onCurateClick, on);
    window.addEventListener('auxclick', e => { if (curate && !curate.suspended && pickTarget(e)?.card) { e.preventDefault(); e.stopImmediatePropagation(); } }, on); // the middle button opens nothing either
    window.addEventListener('keydown', onCurateKey, on);
    for (const type of ['pointerover', 'focusin']) window.addEventListener(type, onCuratePoint, on);
    window.addEventListener('pointermove', placeAsk, { ...on, passive: true });
    window.addEventListener('resize', dropAsk, on);
    window.addEventListener('resize', () => syncNear(true), on);
    seenY = scrollY;
    window.addEventListener('scroll', onCurateScroll, { ...on, passive: true });
    return off;
  }

  // ── Picking ──
  // `keys`: started from the keyboard, so the focus goes to the dock.
  // `group`: the videos are this quick group, so it shows as chosen.
  // `channels`: pre-picked channels for "Don't recommend channel".
  function startCurate(ids = [], keys = false, group = '', channels = []) {
    if (curate && (curate.stage === 'hold' || curate.stage === 'work')) { if (curate.quiet) hush(false); else nudgeDock(); return; }
    const bar = loadBar();
    if (!bar || Core.pageKind(location.pathname) !== 'home') return;
    dressCurate();
    let open = false;
    if (!curate || !curate.off) {
      endCurate();
      curate = { stage: '', picks: Core.curatePicks(), feed: curateFeed(), cards: homeCards().length, note: '', at: [0, 0], off: attachCurateListeners() };
      open = !insightExpanded && !barStuck;
    }
    if (channels.length) { for (const ch of channels) if (!curate.picks.channels.has(Core.normalizeHandle(ch) || ch)) Core.pickChannel(curate.picks, ch, curate.feed); }
    else if (group) { if (!curate.picks.groups.has(group)) Core.pickGroup(curate.picks, group, ids); }
    else for (const v of curate.feed) if (ids.includes(v.id) && !isPicked(v)) Core.pickVideo(curate.picks, v);
    setStage('pick');
    markPicks();
    if (open) unfoldInsight(bar); // last: it measures the page, once, with all of this in place
    if (keys) dockFace.querySelector('button').focus({ preventScroll: true });
  }

  // Leaves picking: the page is YouTube's again.
  function unpick() {
    if (!curate || !curate.off) return;
    curate.off.abort();
    curate.off = null;
    dropAsk();
    document.documentElement.removeAttribute('data-byte-curate');
    for (const card of document.querySelectorAll(`[${PICK}], [${NO_PICK}], [${REST}]`)) for (const name of [PICK, NO_PICK, REST]) card.removeAttribute(name);
    const bar = loadBar();
    if (bar) markChannels(bar);
  }

  function endCurate() {
    unpick();
    if (curate) clearInterval(curate.timer);
    curate = null;
    clearDust(); // left before they were hidden
    setStage('');
  }

  // The page is going, or the bar: what YouTube hasn't been told stays in the feed.
  function dropCurate() {
    if (!curate) return;
    if (curate.jobs) for (const id of Core.curateBack(curate.jobs)) gone.delete(id);
    endCurate();
    syncGone();
  }

  const isPicked = v => Core.isPicked(curate.picks, v);
  const chosen = () => curate.feed.filter(isPicked);
  // Channel -> its videos and who it is, made once per reading of the feed.
  const books = new WeakMap();
  function book(feed) {
    let b = books.get(feed);
    if (b) return b;
    books.set(feed, b = { videos: new Map(), who: new Map() });
    for (const v of feed) {
      for (const k of new Set(Core.ownersOf(v).map(channelKey))) { if (!b.videos.has(k)) b.videos.set(k, []); b.videos.get(k).push(v); }
      for (const p of v.people || []) if (!b.who.has(channelKey(p.key))) b.who.set(channelKey(p.key), p);
    }
    return b;
  }
  const ofChannel = channel => book(curate.feed).videos.get(channelKey(channel)) || [];
  // { name, id, pic } of a channel; id and pic only when YouTube's data gave them.
  const whoIs = channel => { const k = channelKey(channel); return book(curate.feed).who.get(k) || { name: ofChannel(k).find(v => channelKey(v.channel) === k)?.name || '', id: '', pic: '' }; };
  const pickedChannels = () => [...curate.picks.channels].filter(channel => ofChannel(channel).length);

  // What a click or a key is on: a card, a channel in the bar, or neither.
  function pickTarget(e) {
    if (!(e.target instanceof Element)) return null;
    const link = e.target.closest(BAR_CHANNELS);
    if (link) return { channel: link.getAttribute('href') };
    const card = e.target.closest(CARD);
    return card ? { card } : null;
  }

  // A click on a channel in the bar picks the channel. A click on a card picks
  // nothing: it could mean either choice, so it points to the two.
  function onCurateClick(e) {
    try {
      if (!curate || curate.suspended) return;
      const on = pickTarget(e);
      if (!on) return;
      e.preventDefault(); // no video or channel opens while picking
      e.stopImmediatePropagation();
      if (curate.stage !== 'pick') return;
      if (on.channel) {
        curate.note = '';
        Core.pickChannel(curate.picks, on.channel, curate.feed);
        markPicks();
        return;
      }
      showAsk(on.card);
      if (!ask) return;
      if (!e.detail) ask.node.firstChild.focus({ preventScroll: true }); // from the keyboard
      else move(ask.node, [{ transform: 'none' }, { transform: 'scale(1.03)' }, { transform: 'none' }], { duration: 200 });
    } catch (_) { endCurate(); /* fail safe: the page as it was */ }
  }

  // ── The two choices, over the card you are on ──
  let ask = null; // { node, card, video, at: where it was put, moved: when }

  function buildAsk() {
    const node = el('div', { class: 'byte-ask', role: 'group' }, ['less', 'stop'].map(act => {
      const b = el('button', { type: 'button', 'data-act': act }, [actSign(act), el('span', null, [actName(act), el('small', null, [''])])]);
      b.addEventListener('click', () => choose(act));
      return b;
    }));
    // A video made by several channels: YouTube's words once, and a button for each (round 39, 1A).
    const words = el('div', null, [actSign('stop'), el('span', null, [actName('stop')])]);
    node.append(el('div', { class: 'byte-many', role: 'group', 'aria-label': actName('stop'), hidden: '' }, [words, el('div', { class: 'byte-chips' })]));
    node.addEventListener('keydown', e => {
      if (e.key !== 'Escape') e.stopPropagation(); // YouTube's shortcuts
      const all = [...node.querySelectorAll('button')].filter(b => b.getClientRects().length), first = all[0], last = all[all.length - 1], on = document.activeElement;
      if (/^Arrow/.test(e.key)) { e.preventDefault(); all[(all.indexOf(on) + (/Up|Left/.test(e.key) ? all.length - 1 : 1)) % all.length].focus({ preventScroll: true }); } else if (e.key === 'Tab' && e.shiftKey && on === first) { e.preventDefault(); leaveAsk(); } else if (e.key === 'Tab' && !e.shiftKey && on === last) leaveAsk(); // and on from there
    });
    return node;
  }

  function choose(act, channel = ask.video.channel) {
    const { video } = ask, was = Core.pickedAs(curate.picks, video);
    const prevChannels = act === 'less' && was === 'stop' ? Core.ownersOf(video).filter(c => curate.picks.channels.has(channelKey(c))) : [];
    if (act === 'less') Core.pickVideo(curate.picks, video); else Core.pickChannel(curate.picks, channel, curate.feed);
    if (act === 'less' && was === 'stop') {
      const onlyOne = prevChannels.some(c => ofChannel(c).filter(isPicked).length === 1);
      const stayed = prevChannels.length > 1 ? 'Its channels stay' : `${whoIs(prevChannels[0] || video.channel).name || video.name} stays`;
      curate.note = `${onlyOne ? 'Only this video now. ' : ''}${stayed}.`;
    } else {
      curate.note = '';
    }
    markPicks();
    pointAt(act, act === 'less' ? [video] : ofChannel(channel));
  }

  // The keyboard goes back to the card.
  function leaveAsk() { const a = ask && ask.card.querySelector('h3 a, a'); if (a) a.focus({ preventScroll: true }); }

  function showAsk(card) {
    if (ask && ask.card === card && cardId(card) === ask.video.id) return;
    const video = curate.feed.find(v => v.card === card), node = ask ? ask.node : null;
    if (!video) { dropAsk(); return; }
    if (ask) ask.card.removeAttribute(ASK);
    ask = { node: node || buildAsk(), card, video, at: '' };
    card.setAttribute(ASK, '');
    layChips();
    tellAsk();
    followAsk();
    if (!node) document.body.appendChild(ask.node);
    move(ask.node, [{ opacity: 0 }, { opacity: 1 }], { duration: 120 });
  }

  function dropAsk() {
    pointAt('');
    if (!ask) return;
    ask.card.removeAttribute(ASK);
    ask.node.remove();
    ask = null;
  }

  // Laid over its card, on the page, so it scrolls with it. Clamped below the
  // sticky header + stuck bar so partially scrolled cards stay clickable.
  function placeAsk() {
    if (!ask) return;
    const r = ask.card.getBoundingClientRect(), seen = [r.left, r.top, r.width, r.height, scrollX, scrollY, barStuck, state.listView].join(' ');
    if (ask.seen === seen) return;
    ask.seen = seen;
    let top = r.top + scrollY, height = r.height, shift = 0;
    if (!state.listView) {
      const bar = loadBar(), rowH = barStuck && bar ? (bar.querySelector(':scope > .byte-ib-row')?.offsetHeight || 28) + 24 : 0;
      const floor = scrollY + (stick ? stick.top : headerBottom()) + rowH;
      if (top < floor && top + height > floor + 64) {
        shift = Math.min(floor - top, Math.max(0, height - 116));
        top += shift;
        height -= shift;
      }
    }
    let thumbH = 0, inL = 0, inR = 0, padB = 8;
    if (!state.listView) {
      const thumbEl = ask.card.querySelector('yt-thumbnail-view-model, ytd-thumbnail, a#thumbnail, #thumbnail, img');
      let rawBottom = Math.round(r.width * 9 / 16);
      if (thumbEl) {
        const tr = thumbEl.getBoundingClientRect();
        if (tr.height > 40 && tr.bottom > r.top && tr.bottom <= r.bottom + 2) {
          rawBottom = Math.round(tr.bottom - r.top);
          inL = Math.max(0, Math.round(tr.left - r.left));
          inR = Math.max(0, Math.round(r.right - tr.right));
        }
      }
      thumbH = Math.max(92, Math.min(Math.round(height), rawBottom - Math.round(shift)));
      padB = Math.max(6, Math.round(height - thumbH) + 6);
    }
    const box = { left: r.left + scrollX, top, width: r.width, height };
    const at = [...Object.values(box), thumbH, inL, inR, padB].map(Math.round).join(' ');
    if (ask.at === at) return;
    ask.at = at;
    ask.moved = performance.now();
    for (const [k, v] of Object.entries(box)) ask.node.style.setProperty(k, `${v}px`);
    if (!state.listView) {
      ask.node.style.setProperty('--byte-thumb-h', `${thumbH}px`);
      ask.node.style.setProperty('--byte-ask-l', `${inL}px`);
      ask.node.style.setProperty('--byte-ask-r', `${inR}px`);
      ask.node.style.setProperty('--byte-ask-pb', `${padB}px`);
    }
  }

  // Cards slide (the channel list opens, a sort, YouTube adds something above):
  // goes along with this one until it has stood still for a moment.
  let following = 0;
  function followAsk() {
    placeAsk();
    if (following) return;
    const step = () => {
      following = 0;
      if (!ask) return;
      placeAsk();
      if (performance.now() - ask.moved < 400) following = requestAnimationFrame(step);
    };
    following = requestAnimationFrame(step);
  }

  // The channels' buttons, on a video made by several.
  function layChips() {
    const [, one, many] = ask.node.children, people = ask.video.people || [];
    one.hidden = !ask.video.channel || people.length > 0; // a card that doesn't say whose it is
    many.hidden = !people.length;
    many.lastChild.replaceChildren(...people.map(p => pressable([channelFace(p.key), el('span', null, [p.name])], () => choose('stop', p.key), { 'data-act': 'stop', 'data-channel': p.key, title: p.name })));
  }

  function tellAsk() {
    const { node, video } = ask, as = Core.pickedAs(curate.picks, video);
    node.setAttribute('aria-label', video.title || video.name || 'This video');
    for (const b of node.querySelectorAll('[data-channel]')) b.setAttribute('aria-pressed', String(curate.picks.channels.has(channelKey(b.getAttribute('data-channel')))));
    for (const b of [...node.children].slice(0, 2)) {
      const act = b.getAttribute('data-act'), small = b.querySelector('small'), line = as === act ? 'Click to take back' : act === 'less' ? video.channel ? 'Only this video' : 'Only this one. It has no channel of its own.' : `Everything from ${video.name}`;
      b.setAttribute('aria-pressed', String(as === act));
      if (small.textContent !== line) small.textContent = line;
    }
  }

  // Shows what a choice would take: the cards, and its row in the dock.
  let near = [], nearAct = '';
  function pointAt(act, videos = []) {
    const cards = videos.map(v => v.card);
    if (act === nearAct && cards.length === near.length && cards.every((c, i) => c === near[i])) return;
    nearAct = act;
    for (const c of near) if (!act || !cards.includes(c)) c.removeAttribute(NEAR);
    for (const c of cards) if (c.getAttribute(NEAR) !== act) c.setAttribute(NEAR, act);
    near = cards;
    if (dockFace) for (const row of dockFace.querySelectorAll('.byte-ch')) row.toggleAttribute('data-lit', row.getAttribute('data-act') === act);
  }

  // Cards going by under a still pointer: the choices stay on theirs until the
  // page has stood still for a moment, then go to the one you ended on.
  const SETTLE = 120;
  let scrolled = 0, seenY = 0, passing = null; // passing: { target, timer }
  function onCurateScroll() {
    if (scrollY === seenY) return;
    seenY = scrollY;
    scrolled = performance.now();
    syncNear(true);
    if (ask && !state.listView) followAsk(); // clear of the header, also half scrolled away
  }
  function afterScroll() {
    const left = SETTLE - (performance.now() - scrolled);
    if (left > 0) { passing.timer = setTimeout(afterScroll, left); return; }
    const { target } = passing;
    passing = null;
    if (curate && target.isConnected) onCuratePoint({ type: 'pointerover', target });
  }

  function onCuratePoint(e) {
    try {
      if (!curate || curate.suspended || curate.stage !== 'pick' || !(e.target instanceof Element)) return;
      onCurateScroll(); // the browser tells of the card first, then of the scroll
      if (e.type === 'pointerover' && performance.now() - scrolled < SETTLE) {
        if (passing) passing.target = e.target; else passing = { target: e.target, timer: setTimeout(afterScroll, SETTLE) };
        return;
      }
      if (passing) { clearTimeout(passing.timer); passing = null; }
      if (ask && ask.node.contains(e.target)) {
        const b = e.target.closest('button'), act = b ? b.getAttribute('data-act') : '';
        pointAt(act, act === 'less' ? [ask.video] : act ? ofChannel(b.getAttribute('data-channel') || ask.video.channel) : []);
        return;
      }
      // A page scrolling under a still pointer must not move the choices away from the keyboard.
      if (e.type === 'pointerover' && ask && ask.node.querySelector(':focus-visible')) return;
      const on = pickTarget(e);
      if (!on && ask && e.target.closest('ytd-rich-grid-renderer > #contents') && !e.target.closest(`#${INSIGHT_BAR_ID}`)) { pointAt(''); return; } // between two cards: the choices wait there
      if (on && on.card) { showAsk(on.card); pointAt(''); } else { dropAsk(); if (on) pointAt('stop', ofChannel(on.channel)); }
    } catch (_) { dropAsk(); }
  }

  function onCurateKey(e) {
    if (!curate || curate.suspended || tools || (barPeek && e.key === 'Escape') || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'Escape' && !(e.target instanceof Element && e.target.matches('input, textarea, [contenteditable]'))) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (dropWhy()) return;
      if (curate.stage === 'check') setStage('pick'); else if (ask && ask.node.contains(document.activeElement)) leaveAsk(); else endCurate();
    } else if (e.key === ' ' && pickTarget(e)) onCurateClick(e);
  }

  // Shows what is picked, on the cards, in the bar and in the dock.
  // The cards within a screen of what is seen rest. Looked at once things are still:
  // an observer on every card of a long feed costs something in every frame of a scroll.
  let nearTimer = 0;
  function syncNear(again) {
    if (again) clearTimeout(nearTimer); else if (nearTimer) return;
    nearTimer = setTimeout(() => {
      nearTimer = 0;
      if (!curate || !curate.off || curate.suspended) return;
      const near = homeCards().map(c => [c, c.getBoundingClientRect()]).map(([c, r]) => [c, r.height > 0 && r.bottom > -innerHeight && r.top < 2 * innerHeight]);
      for (const [c, on] of near) if (c.hasAttribute(REST) !== on) c.toggleAttribute(REST, on);
    }, SETTLE);
  }

  function markPicks() {
    const cards = homeCards().length;
    // More has loaded, or YouTube put other videos in the same cards (a topic chip does).
    if (curate.cards !== cards || curate.feed.some(v => cardId(v.card) !== v.id)) {
      for (const v of curate.feed) v.card.removeAttribute(PICK);
      curate.cards = cards;
      curate.feed = curateFeed();
      curate.told = null;
    }
    if (curate.told !== curate.feed) {
      curate.told = curate.feed;
      const can = new Set(curate.feed.map(v => v.card));
      for (const c of homeCards()) if (c.hasAttribute(NO_PICK) === can.has(c)) c.toggleAttribute(NO_PICK, !can.has(c));
      syncNear();
    }
    for (const v of curate.feed) {
      const as = Core.pickedAs(curate.picks, v);
      if ((v.card.getAttribute(PICK) || '') !== as) { if (as) v.card.setAttribute(PICK, as); else v.card.removeAttribute(PICK); }
    }
    if (ask) {
      if (curate.stage !== 'pick' || !ask.card.isConnected || cardId(ask.card) !== ask.video.id) dropAsk(); else { tellAsk(); followAsk(); }
    }
    const bar = loadBar();
    if (bar) markChannels(bar);
    if (curate.stage === 'pick') tellPicks();
  }

  function markChannels(bar) {
    const picking = !!(curate && curate.off && curate.stage === 'pick');
    for (const a of bar.querySelectorAll(BAR_LINKS.join(', '))) {
      if (!picking) { for (const name of ['role', 'aria-checked', 'aria-description']) setAttr(a, name, null); continue; }
      setAttr(a, 'role', 'checkbox');
      setAttr(a, 'aria-description', actName('stop'));
      setAttr(a, 'aria-checked', String(curate.picks.channels.has(channelKey(a.getAttribute('href')))));
    }
  }

  // ── The dock ──
  let dockFace = null;
  let byKeys = false; // the dock was last used with the keyboard (or a screen reader), not the pointer
  const BACK_ICON = 'm14.5 6-6 6 6 6', ON_ICON = 'm9.5 6 6 6-6 6', WHY_ICON = 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18zM12 7.6v5.2M12 16.3v.1';
  const boldly = ([point, line]) => [el('b', null, [point]), line];
  const pressable = (label, run, attrs) => { const b = el('button', { type: 'button', ...attrs }, [].concat(label)); b.addEventListener('click', run); return b; };

  // A button to hold down, so that nothing is removed by a slip (KIV-120): it fills
  // up, and lets go when you do. Enter and Space are held the same way. A click
  // without a press comes from a screen reader or voice control: that one counts.
  function holdable(label, run, attrs, onEarly) {
    const fill = el('i'), b = el('button', { type: 'button', ...attrs }, [fill, el('span', null, [label])]);
    let timer = 0, filling = null, startedAt = 0;
    const drop = (early = false, full = false) => {
      const wasHeld = !!timer;
      clearTimeout(timer); timer = 0;
      if (filling && !full) { // let go: it runs back. Held to the end: it stays, and goes with the card
        const at = getComputedStyle(fill).transform;
        filling.cancel();
        filling = null;
        move(fill, [{ transform: at }, { transform: 'scaleX(0)' }], { duration: 150 });
      }
      b.removeAttribute('data-held');
      if (early && wasHeld && onEarly && performance.now() - startedAt < C.HOLD_MS) onEarly();
    };
    const hold = key => {
      if (timer) return;
      startedAt = performance.now();
      b.setAttribute('data-held', '');
      filling = move(fill, [{ transform: 'scaleX(0)' }, { transform: 'none' }], { duration: C.HOLD_MS, easing: 'linear', fill: 'both' });
      timer = setTimeout(() => {
        drop(false, true);
        if (!b.isConnected || b.closest('[inert]')) return;
        if (key) swallowKey(key); // still down: it must not press the button that comes next
        run();
      }, C.HOLD_MS);
    };
    b.addEventListener('pointerdown', e => { if (e.button === 0) hold(''); });
    b.addEventListener('pointerup', () => drop(true));
    for (const type of ['pointerleave', 'pointercancel', 'blur']) b.addEventListener(type, () => drop(false));
    b.addEventListener('contextmenu', e => { if (timer) e.preventDefault(); }); // a long touch
    b.addEventListener('keydown', e => { if (e.key !== 'Enter' && e.key !== ' ') return; e.preventDefault(); if (!e.repeat) hold(e.key); });
    b.addEventListener('keyup', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); drop(true); } });
    b.addEventListener('click', e => { if (!e.detail) run(); });
    return b;
  }
  function swallowKey(key) {
    const off = new AbortController(), on = { capture: true, signal: off.signal };
    window.addEventListener('keydown', e => { if (e.key !== key || !e.repeat) { off.abort(); return; } e.preventDefault(); e.stopImmediatePropagation(); }, on);
    window.addEventListener('keyup', e => { if (e.key === key) { e.preventDefault(); off.abort(); } }, on);
  }

  function getDock() {
    let dock = document.getElementById(DOCK_ID);
    if (dock) return dock;
    dock = el('div', { id: DOCK_ID, class: 'byte-dock', role: 'region', 'aria-label': 'Curate' }, [el('div', { class: 'byte-sheet' }), el('p', { class: 'byte-heard', role: 'status' })]);
    dock.addEventListener('keydown', e => { if (/^(Tab|Enter| |Arrow.*|Home|End|Escape)$/.test(e.key)) byKeys = true; }, true);
    dock.addEventListener('pointerdown', () => { byKeys = false; }, true);
    dock.addEventListener('click', e => { if (!e.detail) byKeys = true; }, true);
    dock.addEventListener('keydown', e => {
      if (e.key !== 'Escape') { e.stopPropagation(); return; } // YouTube's shortcuts
      if (curate && curate.stage === 'hold') { e.preventDefault(); e.stopPropagation(); undoCurate(); return; }
      const x = dockFace && dockFace.querySelector('.byte-x'); // in work/halt/done, Escape is the cross
      if (x) { e.preventDefault(); e.stopPropagation(); x.click(); }
    });
    document.body.appendChild(dock);
    return dock;
  }

  // The dock goes from under the keyboard: on to Tools, where it was opened.
  function handBack(dock) {
    if (byKeys && dock.contains(document.activeElement)) loadBar()?.querySelector('.byte-ib-load')?.focus({ preventScroll: true });
  }

  function nudgeDock() {
    const dock = document.getElementById(DOCK_ID);
    if (dock) move(dock.firstChild, [{ transform: 'none' }, { transform: 'scale(1.03)' }, { transform: 'none' }], { duration: 260 });
  }

  // Every stage after Remove (round 39, 2B): a round clock, two lines, what you can
  // do, and a cross. The ring runs down with the undo time, fills up as YouTube is
  // told, and becomes a tick.
  const TICK = 'm5.5 12.5 4.2 4.2 8.8-9.6', CROSS = 'M6.5 6.5l11 11M17.5 6.5l-11 11';
  function clockFace(say, sign, buttons, closeSpec) {
    const ring = sign === 'none' ? null : sign ? el('span', { class: 'byte-clock byte-ok', 'aria-hidden': 'true' }, [strokes(TICK)])
      : el('span', { class: 'byte-clock', 'aria-hidden': 'true' }, [svgEl('svg', { viewBox: '0 0 36 36' }), el('span')]);
    if (ring && !sign) ring.firstChild.append(svgEl('circle', { cx: 18, cy: 18, r: 16 }), svgEl('circle', { cx: 18, cy: 18, r: 16, pathLength: 1, 'stroke-dasharray': 1 }));
    const closeBtn = closeSpec ? [pressable(strokes(CROSS), closeSpec[1], { class: 'byte-x', 'aria-label': closeSpec[0], title: closeSpec[0] })] : [];
    return el('div', null, [el('div', { class: 'byte-dk-ln' }, [ring, el('p', null, boldly(say)), ...buttons, ...closeBtn])]);
  }
  // full: 0 to 1; text: what stands in the ring.
  function setClock(face, full, text) {
    const [, arc] = face.querySelectorAll('.byte-clock circle'), n = face.querySelector('.byte-clock > span');
    arc.style.setProperty('stroke-dashoffset', String(1 - full));
    if (n.textContent !== text) n.textContent = text;
  }
  // Closed while BYTE still works: it goes on out of sight (the undo time too), and
  // shows itself again if something came back, or when you start Curate again.
  function hush(on) {
    const dock = document.getElementById(DOCK_ID);
    if (!curate || !dock) return;
    curate.quiet = on;
    if (on) handBack(dock);
    dock.inert = on;
    dock.toggleAttribute('data-quiet', on);
    syncLoad();
  }
  // How many videos and channels these jobs are for.
  const tally = jobs => ({ less: jobs.filter(j => j.act === 'less').length, stop: jobs.filter(j => j.act === 'stop').length });
  const heard = () => ({ ...tally(curate.jobs.filter(j => j.told)), back: curate.back, menuBack: curate.menuBack || 0, missed: curate.missed });

  const DOCK_FACES = {
    // The two choices, always both, with what is picked for each.
    pick() {
      const row = act => el('div', { class: 'byte-ch', 'data-act': act }, [actSign(act), el('span', null, [el('b', null, [actName(act)]), el('small', null, [''])]), el('em')]);
      return el('div', null, [
        row('less'),
        row('stop'),
        el('div', { class: 'byte-dk-ft' }, [el('small', { role: 'status' }, ['']), pressable('Cancel', () => endCurate()), pressable('Review', () => {
          curate.note = '';
          if (chosen().length) { setStage('check'); return; }
          endCurate(); // nothing picked and not all loaded: the button says Analyze first
          openTools();
          startLoad();
        }, { class: 'byte-next' })]),
      ]);
    },
    check: checkFace,
    hold() {
      const now = () => { if (curate && curate.stage === 'hold') tellYouTube(curate); };
      return clockFace(Core.curateSay('hold', tally(curate.jobs)), '', [pressable('Undo', undoCurate, { 'data-first': '' }), pressable('Tell now', now)], null);
    },
    work: () => clockFace(Core.curateSay('work', { jobs: curate.jobs.length }), '', [pressable('Stop', () => { if (curate) curate.stop = true; }, { 'data-first': '' })], ['Minimize. BYTE keeps telling YouTube', () => hush(true)]),
    halt: () => clockFace(Core.curateSay('halt', heard()), 'none', [], ['Close', () => endCurate()]),
    done() {
      const failed = !!(curate.back || curate.missed?.length);
      const retry = failed && curate.jobs.some(j => !j.told) ? [pressable('Retry', () => retryUntold(curate), { 'data-first': '' })] : [];
      return clockFace(Core.curateSay('done', heard()), failed ? 'none' : 'ok', retry, ['Close', () => endCurate()]);
    },
  };

  // The pick stage's words and button, in place.
  function tellPicks() {
    const n = { less: chosen().filter(v => Core.pickedAs(curate.picks, v) === 'less').length, stop: pickedChannels().length }, none = !n.less && !n.stop, next = dockFace.querySelector('.byte-next');
    const say = (node, text) => { if (node.textContent !== text) node.textContent = text; };
    for (const row of dockFace.querySelectorAll('.byte-ch')) {
      const act = row.getAttribute('data-act');
      say(row.querySelector('small'), Core.curateLine(act, n[act]));
      say(row.querySelector('em'), Core.curateCount({ [act]: n[act] }));
      if (row.hasAttribute('data-some') !== !!n[act]) row.toggleAttribute('data-some', !!n[act]);
    }
    say(dockFace.querySelector('[role="status"]'), curate.note || (none ? 'Point at a video to choose.' : ''));
    say(next, none && hasMore() && load.phase !== 'busy' ? 'Analyze first' : 'Review');
    next.disabled = none && next.textContent === 'Review';
  }

  // Swaps the dock's face: its box takes the new height, the old one fades out.
  // `again`: the same stage with other things in it.
  function setStage(to, again) {
    dropWhy();
    if (curate && curate.stage === to && !again) return;
    const h = document.getElementById(DOCK_ID)?.firstChild.offsetHeight || 0; // before anything is written
    if (curate) {
      curate.stage = to;
      // Once: every write to it makes the browser style the whole feed again.
      if (curate.off && !document.documentElement.hasAttribute('data-byte-curate')) document.documentElement.setAttribute('data-byte-curate', '');
    }
    const bar = loadBar();
    if (bar) markChannels(bar);
    syncLoad();
    const old = document.getElementById(DOCK_ID);
    if (!to) {
      if (!old) return;
      dockFace = null;
      handBack(old);
      old.removeAttribute('id'); // a new one may come while this one leaves
      old.inert = true;
      if (move(old.firstChild, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(12px)' }], { duration: 160, fill: 'both' })) setTimeout(() => old.remove(), 160);
      else old.remove();
      return;
    }
    if (to !== 'pick') dropAsk();
    dressCurate();
    const dock = getDock(), sheet = dock.firstChild, was = dockFace, held = !!was && was.contains(document.activeElement);
    const face = dockFace = DOCK_FACES[to]();
    face.className = `byte-dk byte-d-${to}`;
    sheet.append(face);
    if (to === 'pick') tellPicks();
    if (face.ready) face.ready();
    // Each step is said once, by a region that was there before: a new one is often not read out.
    // Note: pick already has its own role="status" line in .byte-dk-ft.
    const ln = face.querySelector('.byte-dk-ln p');
    dock.lastChild.textContent = ln
      ? `${[...ln.childNodes].map(n => n.textContent).join('. ')}${to === 'hold' ? `. You have ${C.UNDO.MS / 1000} seconds to undo` : ''}`
      : to === 'check' ? 'Review your picks.' : '';
    const high = face.offsetHeight;
    sheet.style.setProperty('height', `${high}px`);
    if (!was) { move(sheet, [{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: 240 }); return; }
    // Someone on the keyboard goes on to the next button. After a click the face takes
    // the focus: any key would put a ring on a button, and that held the last card open.
    if (held && !again) {
      if (!byKeys) face.tabIndex = -1;
      (byKeys ? face.querySelector(to === 'check' ? '.byte-back' : '[data-first], .byte-next, .byte-x') : face).focus({ preventScroll: true });
    }
    if (h !== high) move(sheet, [{ height: `${h}px` }, { height: `${high}px` }], { duration: 340 });
    if (again || !canAnimate()) { was.remove(); return; }
    was.inert = true;
    move(was, [{ opacity: getComputedStyle(was).opacity }, { opacity: 0 }], { duration: 110, fill: 'both' });
    setTimeout(() => was.remove(), 120);
    move(face, [{ opacity: 0 }, { opacity: 1 }], { duration: 240, delay: 60 });
  }

  // ── The review ──
  // The sidebar is the only place on Home that says who you follow, and it may
  // not list everyone: so BYTE says so for those it finds, and nothing for the rest.
  const channelKey = href => Core.normalizeHandle(href) || href;

  // A channel's picture, or its letters.
  function channelFace(channel) {
    const { name, pic } = whoIs(channel), src = avatarMemory.get(channelKey(channel)) || pic;
    const mono = Core.monogram(name), face = el('span', { class: 'byte-mono', 'aria-hidden': 'true' }, [mono.letters]);
    face.style.setProperty('--h', String(Math.round(mono.hue * 360 / Core.MONO_HUES)));
    if (!src) return face;
    const img = el('img', { src, alt: '' });
    img.addEventListener('error', () => img.replaceWith(face), { once: true });
    return img;
  }

  // For a channel YouTube has no button for on Home: a small sign, and the reason
  // when you point at it or reach it with Tab. A click keeps it open. The note floats
  // over the dock (the review scrolls and would cut it off), so nothing moves.
  let why = null; // { b, node, kept }
  function dropWhy() {
    if (!why) return false;
    const { b, node } = why;
    why = null;
    b.removeAttribute('data-on');
    if (move(node, [{ opacity: 1 }, { opacity: 0 }], { duration: 100, fill: 'both' })) setTimeout(() => node.remove(), 100); else node.remove();
    return true;
  }
  function whyButton(who) {
    const [point, rest] = C.NO_BUTTON;
    const b = pressable(strokes(WHY_ICON), () => { if (why && why.b === b && why.kept) dropWhy(); else { show(); why.kept = true; } }, { class: 'byte-why', 'aria-label': `${who}: ${point} ${rest}` });
    const show = () => {
      if (why && why.b === b) return;
      dropWhy();
      const dock = getDock(), box = dock.getBoundingClientRect(), at = b.getBoundingClientRect(), name = b.previousSibling.getBoundingClientRect(), x = at.left + at.width / 2 - box.left;
      const node = el('div', { class: 'byte-because', 'aria-hidden': 'true' }, [el('b', null, [point]), rest]); // the button's own name says it
      dock.insertBefore(node, dock.lastChild);
      const left = Math.max(8, Math.min(x - node.offsetWidth / 2, box.width - node.offsetWidth - 8));
      const gap = Math.max(7, Math.min(20, at.top - name.top + 3)); // clear of a name on two lines
      node.style.cssText = `--gap: ${gap + 1}px; left: ${left}px; bottom: ${box.bottom - at.top + gap}px; transform-origin: ${x - left}px 100%; --at: ${x - left}px`;
      node.addEventListener('pointerleave', leave);
      why = { b, node, kept: false };
      b.setAttribute('data-on', '');
      move(node, [{ opacity: 0, transform: 'translateY(4px) scale(.96)' }, { opacity: 1, transform: 'none' }], { duration: 160 });
    };
    const leave = e => { if (why && why.b === b && !why.kept && !b.matches(':focus-visible') && !(e.relatedTarget instanceof Node && (b.contains(e.relatedTarget) || why.node.contains(e.relatedTarget)))) dropWhy(); };
    b.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') show(); });
    b.addEventListener('pointerleave', leave);
    b.addEventListener('focus', () => { if (b.matches(':focus-visible')) show(); });
    b.addEventListener('blur', () => { if (why && why.b === b) dropWhy(); });
    return b;
  }

  function checkFace() {
    const singles = chosen().filter(v => Core.pickedAs(curate.picks, v) === 'less'), channels = pickedChannels(), counts = { less: singles.length, stop: channels.length };
    const reel = el('div', { class: 'byte-reel', role: 'group', 'aria-label': 'Videos. Arrow keys move along.' }), mid = el('div', { class: 'byte-mid' });
    // Draws the review again after a change; the keyboard stays where it was.
    const redo = (b, run) => {
      const where = b.closest('.byte-grp')?.dataset.act === 'less' ? '.byte-grp[data-act="less"] .byte-keep' : '.byte-row .byte-keep', at = Math.max(0, [...mid.querySelectorAll(where)].indexOf(b)), held = dockFace.contains(document.activeElement);
      run();
      markPicks();
      if (!chosen().length) { setStage('pick'); return; }
      const draw = () => {
        if (!curate || curate.stage !== 'check' || dockFace !== face) return;
        curate.at = [reel.scrollLeft, mid.scrollTop];
        setStage('check', true);
        if (!held) return;
        const left = dockFace.querySelectorAll(where);
        (left[Math.min(at, left.length - 1)] || dockFace.querySelector('.byte-big')).focus({ preventScroll: true });
      };
      // What stays on Home fades out of the review first.
      if (move(b.closest('.byte-vd, .byte-row, .byte-row-vid'), [{ opacity: 1 }, { opacity: 0 }], { duration: 110, fill: 'both' })) setTimeout(draw, 110); else draw();
    };
    const keep = (name, run) => pressable('Keep', e => redo(e.currentTarget, run), { class: 'byte-keep', 'aria-label': `Keep on Home: ${name}` });
    const group = (act, count, rest) => el('section', { class: 'byte-grp', 'data-act': act }, [actSign(act), el('h3', null, [actName(act), ' ', el('span', { class: 'byte-grp-cnt' }, [`(${count})`])]), el('p', null, [Core.curateLine(act, counts[act])]), ...rest]);
    const slide = by => reel.scrollBy({ left: by, behavior: canAnimate() ? 'smooth' : 'auto' });
    let ends = () => {};

    if (singles.length) {
      const keeps = singles.map(v => keep(v.title || v.name, () => Core.unpickVideos(curate.picks, [v])));
      if (state.listView) {
        // Respect List view: no YouTube thumbnails inside Review either.
        mid.append(group('less', singles.length, singles.map((v, i) => el('div', { class: 'byte-row-vid' }, [
          el('span', { 'aria-hidden': 'true' }, [String(i + 1)]),
          el('span', null, [el('b', null, [v.title || v.name]), ...(v.title && v.name ? [el('small', null, [v.name])] : [])]),
          keeps[i],
        ]))));
      } else {
        reel.append(...singles.map((v, i) => el('div', { class: 'byte-vd' }, [el('div', null, [el('img', { src: thumb(v.id), alt: '', ...(i > 5 ? { loading: 'lazy' } : {}) }), keeps[i]]), el('small', null, [v.title && v.name ? `${v.name}: ${v.title}` : v.title || v.name])])));
        // One stop for Tab; the arrows go from video to video.
        keeps.forEach((b, i) => { b.tabIndex = i ? -1 : 0; b.addEventListener('focus', () => { for (const x of keeps) if (x.tabIndex !== (x === b ? 0 : -1)) x.tabIndex = x === b ? 0 : -1; }); });
        reel.addEventListener('keydown', e => {
          const i = keeps.indexOf(document.activeElement), to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: keeps.length - 1 }[e.key];
          if (to === undefined || i < 0) return;
          e.preventDefault();
          if (keeps[to]) keeps[to].focus({ preventScroll: true });
          if (keeps[to]) slide(keeps[to].closest('.byte-vd').offsetLeft - 60 - reel.scrollLeft);
        });
        const arrows = [[-1, 'Earlier videos', BACK_ICON], [1, 'More videos', ON_ICON]].map(([go, label, d]) => pressable(strokes(d), () => slide(go * 292), { class: 'byte-arrow', 'data-go': go, 'aria-label': label, tabindex: '-1' }));
        const film = el('div', { class: 'byte-film' }, [reel, ...arrows]);
        ends = () => {
          arrows[0].disabled = reel.scrollLeft < 4;
          arrows[1].disabled = reel.scrollLeft > reel.scrollWidth - reel.clientWidth - 4;
          film.toggleAttribute('data-more', !arrows[1].disabled);
        };
        reel.addEventListener('scroll', ends, { passive: true });
        mid.append(group('less', singles.length, [film]));
      }
    }

    if (channels.length) {
      const { feed, picks } = curate, look = new Set(Core.curatePlan(feed, new Set(), picks.channels).filter(j => !j.press.length).map(j => j.channel));
      mid.append(group('stop', channels.length, channels.map(channel => {
        const videos = ofChannel(channel), { name } = whoIs(channel), handle = channel.startsWith('/');
        const line = `${Core.curateCount({ less: videos.length })} on Home now`;
        return el('div', { class: 'byte-row' }, [
          channelFace(channel),
          // Known by its name only: the video is the way to its channel.
          el('a', { href: handle ? channel : `/watch?v=${videos[0].id}`, target: '_blank', rel: 'noopener', 'aria-label': `${handle ? `Open channel: ${name}` : `Open a video from ${name}`}, in a new tab. ${line}` }, [el('b', null, [name]), el('small', null, [line])]),
          ...(look.has(channelKey(channel)) ? [whyButton(name)] : []),
          keep(name, () => Core.unpickChannel(curate.picks, channel, videos)),
        ]);
      })));
    }

    mid.addEventListener('scroll', dropWhy, { passive: true });
    const back = pressable(strokes(BACK_ICON), () => { curate.at = [0, 0]; setStage('pick'); }, { class: 'byte-back', 'aria-label': 'Back' });
    const hint = el('p', { class: 'byte-hold-hint', role: 'status', hidden: '' });
    const showHint = () => { hint.textContent = 'Keep holding briefly to remove.'; hint.hidden = false; const sheet = document.getElementById(DOCK_ID)?.firstChild; if (sheet) sheet.style.setProperty('height', `${face.offsetHeight}px`); };
    const face = el('div', null, [el('header', null, [back, el('h2', null, ['Review your picks'])]), mid,
      holdable(`Hold to remove ${Core.curateCount(counts)} from Home`, removePicked, { class: 'byte-next byte-big' }, showHint),
      hint,
      el('small', null, [
        el('span', null, ['You get 8 seconds to undo.']),
        el('span', null, ['Later you can only ', el('a', { href: C.FORGET, target: '_blank', rel: 'noopener', 'aria-label': 'clear all your YouTube feedback, in a new tab' }, ['clear all your YouTube feedback \u2197']), ' at once.']),
      ])]);
    face.ready = () => { [reel.scrollLeft, mid.scrollTop] = curate.at; ends(); };
    return face;
  }

  // ── Gone ──
  // Marks the cards of removed videos and unmarks the rest (YouTube reuses cards).
  //
  // YouTube puts a box ("Video removed", Undo) in a card it was told about, and
  // remembers it by the video: when it draws Home again it can put the box in any
  // card, with no link in it to tell which video it was (KIV-121, checked on
  // YouTube's own code, 28 Dec 2026). Such a box is hidden too, except where you
  // made it yourself with YouTube's menu: then one card turned into it in place.
  const BOX = 'box';
  const lastId = new WeakMap(); // card → the video it last showed
  const yours = new WeakSet(); // cards whose box you made with YouTube's menu
  function syncGone() {
    if (navigating || (!gone.size && !document.querySelector(`[${GONE}]`)) || Core.pageKind(location.pathname) !== 'home') return;
    const cards = homeCards().map(card => ({ card, now: cardId(card), last: lastId.get(card) }));
    const redrawn = cards.some(c => c.now && c.last && c.now !== c.last);
    for (const { card, now, last } of cards) {
      if (now) { if (now !== last) lastId.set(card, now); yours.delete(card); }
      const had = card.getAttribute(GONE);
      let id = now || had;
      if (!now && !gone.has(had) && gone.size && card.querySelector(Core.REMOVED_BOX)) {
        if (last && !redrawn && had !== BOX) yours.add(card);
        id = yours.has(card) ? '' : BOX;
      }
      if (id && (gone.has(id) || (id === BOX && !now && gone.size))) { if (had !== id) card.setAttribute(GONE, id); } else if (had !== null) card.removeAttribute(GONE);
    }
  }

  // Hides or brings back videos, and lets the feed close up or make room.
  // Everything that moves is measured once, changed once, and played by the browser.
  let recount = 0;
  // Removed cards fade before they are hidden; without this they'd stay see-through.
  function clearDust() {
    for (const c of document.querySelectorAll('[data-byte-dust]')) { c.removeAttribute('data-byte-dust'); for (const a of c.getAnimations()) if (a.id === M.ANIM_ID) a.cancel(); }
  }
  function setGone(ids, on) {
    // Boxes from before the first removal are yours.
    if (on && !gone.size) for (const c of homeCards()) if (c.querySelector(Core.REMOVED_BOX)) yours.add(c);
    for (const id of ids) { if (on) gone.add(id); else gone.delete(id); }
    feedAt++;
    const near = r => r.height > 0 && r.bottom > -300 && r.top < innerHeight + 500, cards = canAnimate() ? homeCards() : [], was = new Map();
    for (const c of cards) { const r = c.getBoundingClientRect(); if (near(r)) was.set(c, r); }
    syncGone();
    clearDust();
    syncGhostCards();
    // The bar's numbers and the popup's memory: once this has stopped moving.
    clearTimeout(recount);
    recount = setTimeout(() => whenIdle(() => {
      const channels = collectChannelData();
      if (state.channelBar && load.phase !== 'busy') updateInsightBar(() => channels);
      rememberWholeFeed(channels);
    }), canAnimate() ? 420 : 0);
    const now = cards.map(c => [c, c.getBoundingClientRect()]).filter(([, r]) => near(r));
    for (const [c, r] of now) {
      const a = was.get(c);
      if (!a) move(c, [{ opacity: 0, transform: 'scale(.96)' }, { opacity: 1, transform: 'none' }], { duration: 260 });
      else if (a.left !== r.left || a.top !== r.top) move(c, [{ transform: `translate(${a.left - r.left}px, ${a.top - r.top}px)` }, { transform: 'none' }], { duration: 340 });
    }
  }

  // A List view row as a picture: its words, where they stand.
  function drawRow(card, r) {
    const copy = document.createElement('canvas'), p = copy.getContext('2d', { willReadFrequently: true });
    copy.width = Math.round(r.width);
    copy.height = Math.round(r.height);
    p.textBaseline = 'middle';
    for (const n of card.querySelectorAll('h3 a, .ytBadgeShapeText, .ytContentMetadataViewModelMetadataText')) {
      const b = n.getBoundingClientRect();
      if (!b.width || !b.height) continue;
      const ours = [Core.TITLE_ATTR, Core.LEFT_ATTR, Core.CELL_ATTR].map(name => n.getAttribute(name)).find(Boolean), cs = getComputedStyle(n), right = cs.textAlign === 'right';
      p.font = `${cs.fontWeight} ${parseFloat(cs.fontSize) || 14}px ${cs.fontFamily}`;
      p.fillStyle = cs.color;
      p.textAlign = right ? 'right' : 'left';
      const lines = [''];
      for (const word of (ours || n.textContent).trim().split(/\s+/)) {
        const at = lines.length - 1, more = lines[at] ? `${lines[at]} ${word}` : word;
        if (lines[at] && p.measureText(more).width > b.width + 1) lines.push(word); else lines[at] = more;
      }
      const high = b.height / lines.length;
      lines.forEach((line, i) => p.fillText(line, (right ? b.right : b.left) - r.left, b.top - r.top + high * (i + 0.5)));
    }
    return copy;
  }

  // The cards on screen (their pictures, or whole rows in List view) fall to dust, on one sheet above the page, so the
  // feed can close up underneath without waiting. Pictures are only drawn, never read.
  // They come as faint as the picked cards were, so nothing flashes.
  function dust(cards) {
    if (!canAnimate() || !cards.length) return;
    try {
      const rows = state.listView;
      const pics = rows ? cards.map(c => ({ card: c, r: c.getBoundingClientRect() }))
        : cards.map(c => [...c.querySelectorAll('img')].map(img => ({ img, r: img.getBoundingClientRect() })).sort((a, b) => b.r.width - a.r.width)[0]).filter(p => p && p.r.width > 60);
      if (!pics.length) return;
      const sheet = el('canvas', { id: 'byte-dust', 'aria-hidden': 'true' }), g = sheet.getContext('2d'), dpr = Math.min(2, devicePixelRatio || 1), D = 460, faint = rows ? 0.6 : 0.45, apart = Math.min(rows ? 20 : 45, 180 / pics.length);
      sheet.width = innerWidth * dpr;
      sheet.height = innerHeight * dpr;
      const across = Math.max(10, Math.min(26, Math.round(Math.sqrt(4500 / pics.length * 16 / 9)))), down = Math.round(across * 9 / 16), bits = [];
      const add = (b, d) => { const q = Math.random(); bits.push({ ...b, d: d + q * 70, vx: 16 + q * 54, vy: -12 - Math.random() * 60 }); };
      pics.forEach(({ card, img, r }, k) => {
        if (rows) { // fine grains, and only where there are words
          const copy = drawRow(card, r), n = pics.length > 10 ? 6 : 4, ink = copy.getContext('2d').getImageData(0, 0, copy.width, copy.height).data;
          const inked = (x, y) => { for (let v = y; v < Math.min(y + n, copy.height); v += 2) for (let u = x; u < Math.min(x + n, copy.width); u++) if (ink[(v * copy.width + u) * 4 + 3] > 40) return true; return false; };
          for (let y = 0; y < copy.height; y += n) for (let x = 0; x < copy.width; x += n) if (inked(x, y)) add({ copy, sx: x, sy: y, x: r.left + x, y: r.top + y, w: n, h: n }, k * apart + x / copy.width * 120);
          return;
        }
        const copy = document.createElement('canvas'), p = copy.getContext('2d');
        copy.width = Math.round(r.width);
        copy.height = Math.round(r.height);
        p.fillStyle = '#777';
        p.fillRect(0, 0, copy.width, copy.height);
        if (img.complete && img.naturalWidth) p.drawImage(img, 0, 0, copy.width, copy.height);
        const w = r.width / across, h = r.height / down;
        for (let i = 0; i < across * down; i++) {
          const x = i % across, y = Math.floor(i / across);
          add({ copy, sx: x * w, sy: y * h, x: r.left + x * w, y: r.top + y * h, w, h }, k * apart + x * 7 * 26 / across);
        }
      });
      if (!bits.length) return;
      const t0 = performance.now(), end = Math.max(...bits.map(b => b.d)) + D;
      const frame = () => {
        const t = performance.now() - t0;
        if (t > end || !sheet.isConnected) { sheet.remove(); return; }
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.clearRect(0, 0, innerWidth, innerHeight);
        const full = faint + (0.9 - faint) * Math.min(1, t / 240);
        for (const b of bits) {
          const p = Math.max(0, (t - b.d) / D);
          if (p >= 1) continue;
          const e = p * p, s = 1 - 0.75 * e;
          g.globalAlpha = full * (1 - e);
          g.drawImage(b.copy, b.sx, b.sy, b.w, b.h, b.x + b.vx * e, b.y + b.vy * e, b.w * s + 0.4, b.h * s + 0.4);
        }
        requestAnimationFrame(frame);
      };
      document.body.appendChild(sheet);
      frame();
    } catch (_) { document.getElementById('byte-dust')?.remove(); }
  }

  function removePicked() {
    feedAt++; // read afresh: this is what YouTube will be told
    curate.feed = curateFeed();
    const jobs = Core.curatePlan(curate.feed, new Set(chosen().map(v => v.id)), curate.picks.channels), ids = [...new Set(jobs.flatMap(j => j.ids))];
    for (const job of jobs) if (job.act === 'stop') Object.assign(job, { who: whoIs(job.channel) });
    if (!ids.length) { setStage('pick'); return; }
    const all = new Set(ids), seen = curate.feed.filter(v => all.has(v.id) && inScreen(v.card.getBoundingClientRect())).map(v => v.card);
    const savedPicks = curate.picks;
    readLabels();
    unpick();
    const mine = curate = { stage: curate.stage, picks: savedPicks, jobs, ids, back: 0, menuBack: 0, stop: false, suspended: false };
    dust(seen);
    if (canAnimate()) for (const c of seen) { c.setAttribute('data-byte-dust', ''); move(c, [{ opacity: 0.45 }, { opacity: 0 }], { duration: 220, fill: 'both' }); }
    setStage('hold');
    holdUndo(mine);
    const hide = () => { if (curate === mine) { setGone(ids, true); mine.away = true; } };
    // Rows close up while the dust still falls; a card's picture goes first.
    if (canAnimate() && seen.length) setTimeout(hide, state.listView ? 260 : 300 + Math.min(4, seen.length) * 45); else hide();
  }

  // The 8 seconds. One clock drives the ring and the sending; while the pointer
  // is deliberately on the dock (after a short grace period from Hold), keyboard
  // focus is inside it, Compare/Pause suspended it, or the tab is hidden, it waits.
  function holdUndo(mine) {
    const face = dockFace, p = face.querySelector('p'), began = performance.now();
    let clock = Core.undoStart(began), over = false, waited = false;
    setClock(face, 1, String(C.UNDO.MS / 1000));
    face.addEventListener('pointerenter', e => { if (e.pointerType !== 'touch') over = true; });
    face.addEventListener('pointermove', e => { if (e.pointerType !== 'touch' && performance.now() - began >= 400) over = true; });
    face.addEventListener('pointerleave', () => { over = false; });
    mine.timer = setInterval(() => {
      if (curate !== mine || mine.stage !== 'hold') { clearInterval(mine.timer); return; }
      const focused = byKeys && face.contains(document.activeElement);
      const waiting = ((over || focused) && !mine.quiet) || mine.suspended || document.hidden;
      clock = Core.undoStep(clock, performance.now(), waiting);
      setClock(face, clock.left / C.UNDO.MS, String(Math.ceil(clock.left / 1000)));
      if (waiting !== waited) { waited = waiting; p.replaceChildren(...boldly(Core.curateSay('hold', { ...tally(mine.jobs), waiting }))); }
      if (!clock.left) { clearInterval(mine.timer); tellYouTube(mine); }
    }, C.UNDO.TICK_MS);
  }

  function undoCurate() {
    if (!curate || curate.stage !== 'hold') return;
    const { ids, picks } = curate;
    clearInterval(curate.timer);
    document.getElementById('byte-dust')?.remove();
    setGone(ids, false);
    if (picks) {
      curate = { stage: '', picks, feed: curateFeed(), cards: homeCards().length, note: '', at: [0, 0], off: attachCurateListeners() };
      setStage('check');
      markPicks();
      const dock = document.getElementById(DOCK_ID);
      if (dock) dock.lastChild.textContent = 'Nothing was sent to YouTube. Your picks are back in Review.';
    } else {
      endCurate();
    }
  }

  function retryUntold(mine) {
    if (curate !== mine) return;
    if (!mine.jobs.some(j => !j.told)) { endCurate(); return; }
    const back = Core.curateBack(mine.jobs);
    mine.back = 0;
    mine.menuBack = 0;
    mine.missed = undefined;
    mine.stop = false;
    mine.away = true;
    if (back.length) setGone(back, true);
    tellYouTube(mine);
  }

  // ── Telling YouTube ──
  // One job at a time, through the card's own menu, kept out of sight. What
  // YouTube didn't take, or wasn't told because of Stop, comes back.
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  let touched = 0; // your last click or key while BYTE works
  async function tellYouTube(mine) {
    setStage('work');
    let bad = 0, told = mine.jobs.filter(j => j.told).length;
    setClock(dockFace, told / mine.jobs.length, String(mine.jobs.length - told));
    if (told && dockFace) dockFace.querySelector('p')?.replaceChildren(...boldly(Core.curateSay('work', { told, jobs: mine.jobs.length })));
    const off = new AbortController();
    for (const type of ['pointerdown', 'keydown']) window.addEventListener(type, e => { if (e.isTrusted) touched = performance.now(); }, { capture: true, signal: off.signal });
    try {
      while (curate === mine && !mine.away) await sleep(40); // told at once: the cards are still falling to dust
      for (let ji = 0; ji < mine.jobs.length; ji++) {
        const job = mine.jobs[ji];
        if (job.told) continue;
        if (mine.stop || bad >= C.GIVE_UP) break;
        while (curate === mine && !mine.stop && mine.suspended) await sleep(100);
        if (curate !== mine || mine.stop) break;
        if (job.press.length) await pressJob(job, mine);
        else {
          if (dockFace && job.who?.name) dockFace.querySelector('p')?.replaceChildren(...boldly(Core.curateSay('work', { told, jobs: mine.jobs.length, finding: job.who.name })));
          await findJob(job, mine);
        }
        if (curate !== mine) return; // the page went; dropCurate has put the rest back
        if (mine.suspended && !job.told) { ji--; continue; } // paused mid-job: wait and resume
        if (mine.stop && !job.told) break;
        bad = job.told ? 0 : bad + (job.press.length ? 1 : 0); // only the menu can be given up on
        if (job.told) told++;
        const p = dockFace.querySelector('p');
        p.replaceChildren(...boldly(Core.curateSay('work', { told, jobs: mine.jobs.length })));
        setClock(dockFace, told / mine.jobs.length, String(mine.jobs.length - told));
      }
    } catch (_) { /* what wasn't told comes back */ } finally { off.abort(); }
    if (curate !== mine) return;
    const back = Core.curateBack(mine.jobs), untold = mine.jobs.filter(j => !j.told);
    const guestUntold = untold.filter(j => !j.press.length), menuUntold = untold.filter(j => j.press.length);
    mine.back = back.length;
    mine.menuBack = menuUntold.length ? [...new Set(menuUntold.flatMap(j => j.ids))].filter(id => back.includes(id)).length : 0;
    if (!mine.stop && guestUntold.length) mine.missed = guestUntold.map(j => j.who.name);
    if (back.length) setGone(back, false); else rememberWholeFeed(collectChannelData());
    if (mine.quiet && !untold.length) { endCurate(); return; }
    if (mine.quiet) hush(false);
    setStage(mine.stop && untold.length ? 'halt' : 'done');
    // Success leaves after 3s; failures stay until dismissed or retried.
    if (!untold.length) {
      const shut = () => {
        if (curate !== mine) return;
        const dock = document.getElementById(DOCK_ID);
        if (dock && (dock.matches(':hover') || (byKeys && dock.contains(document.activeElement)))) setTimeout(shut, 1000); else endCurate();
      };
      setTimeout(shut, C.BYE.MS);
    }
  }

  async function pressJob(job, mine) {
    const going = () => curate === mine && !mine.stop && !mine.suspended;
    for (let i = 0; i < C.TRIES && going(); i++) {
      // Not while you click or type, not while paused, not in a hidden tab, not over a menu you opened.
      while (going() && (document.hidden || performance.now() - touched < C.CALM_MS && touched || openEntries().length)) await sleep(100);
      const there = new Map(homeCards().map(c => [c.getAttribute(GONE), c]));
      const rotated = [...job.press.slice(i % job.press.length), ...job.press.slice(0, i % job.press.length)];
      const card = rotated.map(x => there.get(x)).find((c, k) => c && cardId(c) === rotated[k]);
      if (!card || !going()) return;
      if (await pressOnce(card, job, going)) return;
    }
  }

  // A channel that is only a guest here (KIV-118): YouTube's menu has no button for
  // it, so BYTE looks where YouTube does show one, in the list beside that channel's
  // own videos, and hands the code to YouTube's own code to send (lib/page.js).
  // These are the only pages BYTE ever loads: from YouTube, for a channel you
  // picked, and only after the undo time. Reading a page plays nothing.
  async function findJob(job, mine) {
    const { id } = job.who, off = new AbortController(), going = () => curate === mine && !mine.stop && !mine.suspended;
    if (!id) return;
    const watch = setInterval(() => { if (!going()) off.abort(); }, 100);
    try {
      const videos = Core.channelVideos(await loadPage(`/channel/${id}/videos`, off.signal));
      for (const video of videos.slice(0, C.FIND.PAGES)) {
        const code = Core.channelCode(await loadPage(`/watch?v=${video}`, off.signal), id, videos);
        if (!going()) return;
        if (code) { job.told = await sendCode(code); return; }
      }
    } catch (_) { /* not told, and BYTE says so */ } finally { clearInterval(watch); }
  }

  async function loadPage(path, signal) {
    const reply = await fetch(location.origin + path, { credentials: 'include', signal: AbortSignal.any([signal, AbortSignal.timeout(C.FIND.MS)]) });
    return reply.ok ? Core.pageData(await reply.text()) : null;
  }

  let sent = 0;
  function sendCode(code) {
    return new Promise(done => {
      const n = ++sent, off = new AbortController(), end = ok => { off.abort(); clearTimeout(late); done(ok); }, late = setTimeout(() => end(false), C.FIND.TELL_MS);
      document.addEventListener('byte-told', e => { try { const said = JSON.parse(e.detail); if (said.n === n) end(said.ok === true); } catch (_) { /* not ours */ } }, { signal: off.signal });
      document.dispatchEvent(new CustomEvent('byte-tell', { bubbles: true, detail: JSON.stringify({ n, code }) }));
    });
  }

  function openEntries() {
    return [...document.querySelectorAll(C.POPUP)].flatMap(p => [...p.querySelectorAll(C.MENU_ITEM)]).filter(n => n.getClientRects().length)
      .map(node => ({ node, text: node.textContent, path: node.querySelector('svg path')?.getAttribute('d') || '' }));
  }

  async function pressOnce(card, job, going) {
    const open = [...card.querySelectorAll(C.MENU_BUTTON)].pop();
    if (!open) return false;
    const root = document.documentElement, focus = document.activeElement, since = touched, mine = () => going() && touched === since;
    root.setAttribute('data-byte-quiet', '');
    try {
      open.click();
      let seen = 0;
      for (const t = performance.now(); performance.now() - t < C.MENU_MS && mine(); await sleep(40)) {
        const entries = openEntries(), i = Core.curateEntry(entries, job.act, labels);
        if (i < 0) continue;
        seen = seen || performance.now();
        if (performance.now() - seen < 120) continue; // the menu may still be showing the last card's
        const node = entries[i].node;
        (node.querySelector('button, [role="menuitem"], tp-yt-paper-item') || node).click();
        job.told = true;
        break;
      }
      // Given up before the menu came: it may still come, so it is met and closed out of sight.
      for (const t = performance.now(); !job.told && !seen && !openEntries().length && performance.now() - t < C.LATE_MS;) await sleep(40);
      // Shown again only once it's really closed: that takes YouTube a moment in a busy tab.
      for (let n = 0; n < C.CLOSE_MS / 40 && openEntries().length; n++) {
        if (n % 20 === (job.told ? 10 : 0)) document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true }));
        await sleep(40);
      }
    } finally {
      root.removeAttribute('data-byte-quiet');
      if (focus && focus !== document.activeElement && focus.isConnected && focus !== document.body) focus.focus({ preventScroll: true });
    }
    return !!job.told;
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
      let before = list; // above BYTE's own: List view's header, then the bar
      while (before.previousElementSibling?.matches(`#${Core.LIST_HEAD_ID}, #${INSIGHT_BAR_ID}`)) before = before.previousElementSibling;
      return { parent: list.parentNode, before };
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
    n.wrap.hidden = !!settings.paused;
    n.wrap.style.setProperty('--byte-accent', Core.paletteFor(settings.accent).accent);
    const mode = noticeMode(feature);
    if (mode === n.mode) return;
    n.mode = mode;
    const copy = Core.noticeCopy(feature, mode);
    if (!n.quiet) writeNoticeText(n.wrap, copy); // the first words wait for showNotice's timer
    const off = n.wrap.querySelector('[data-byte-act="off"]');
    off.textContent = copy.turnOff || '';
    off.hidden = !copy.turnOff;
    n.wrap.querySelector('.byte-nbtn.byte-quiet').hidden = mode === 'off' && !!Core.HEALTH_CHECKS[feature].storageKey;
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
      setStyle(NOTICE_CSS_ID, NOTICE_CSS);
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

  // BYTE's own menus and dock change all the time while they are used, and so does
  // YouTube's player; none of it is news about the page. Neither is one of BYTE's
  // pop-ups coming or going (the bar itself is: YouTube may have thrown it out).
  const POPUP = '.byte-dock, .byte-ask, #byte-dust';
  const OWN = `#${INSIGHT_BAR_ID}, ${POPUP}, .${Core.GHOST_BLOCK}, .html5-video-player, ytd-video-preview`;
  const popups = nodes => { for (const n of nodes) if (n.nodeType !== 1 || !n.matches(POPUP)) return false; return true; };
  const ownRecord = r => { const at = r.target.nodeType === 1 ? r.target : r.target.parentElement; return !!at && (!!at.closest(OWN) || (at === document.body && r.type === 'childList' && popups(r.addedNodes) && popups(r.removedNodes))); };

  function startObserver() {
    if (observer) return;
    const tick = debounce(() => {
      countNewElements();
      if (state.hideShorts && document.getElementById(STYLE_ID)) shortsCssTicks++;
      // What no change tells of (how much was watched, a link): now and then.
      if (cardWatch && !cardsDue) cardsDue = setTimeout(() => { cardsDue = 0; if (cardWatch) syncCards(); }, Math.max(0, CARDS_MS - (Date.now() - cardsAt)));
      let walked = null;
      const getChannels = () => walked || (walked = collectChannelData());
      syncGone();
      // While the whole feed loads, lookAtLoad keeps the bar up to date.
      if (state.channelBar && load.phase !== 'busy') updateInsightBar(getChannels);
      syncGhostCards();
      syncSort();
      rememberFeed(getChannels);
      if (curate && curate.stage === 'pick') markPicks(); else if (curate && curate.off) syncNear();
      scheduleHealth();
    }, 120);
    observer = new MutationObserver(records => {
      const news = records.filter(r => !ownRecord(r));
      if (!news.length) return;
      if (news.some(r => r.target.closest('ytd-rich-grid-renderer'))) feedAt++;
      tick();
    });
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
    setStyle(HIGHLIGHT_STYLE_ID, css || null);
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
  let motion = null; // { anims, commit: fn|null, bar: bool, fold: part|undefined, timer }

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
    try { if (barHeld && state.channelBar) updateInsightBar(); } catch (_) {}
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

  // Channel bar folds (part: 'rest', the panel; 'ones', the one-video names).
  // The page is laid out once: the panel is uncovered with clip-path, and what is
  // on screen below it slides with transforms (KIV-145). A fold keeps the open
  // layout until it ends. A click halfway goes on from what is seen. The toggle
  // flips at once; barBusy holds re-renders meanwhile.
  const clipTo = px => `inset(0 -20px ${px}px -20px)`;
  // How much of the bar's end a running fold still covers.
  function covered() {
    const panel = motion?.fold && motion.panel;
    return Number(panel && /^inset\(\S+ \S+ (-?[\d.]+)px/.exec(getComputedStyle(panel).clipPath)?.[1]) || 0;
  }

  // What is seen below the bar at some point while it moves from `from` to `to`
  // px away from its place in the page.
  function belowBar(bar, from, to) {
    const out = [], up = Math.min(from, to), down = Math.max(from, to);
    for (let n = bar.nextElementSibling; n; n = n.nextElementSibling) {
      for (const el of n.matches(LIST.contents) ? n.children : [n]) {
        const r = el.getBoundingClientRect();
        if (r.top + up > innerHeight) { if (sortId || !r.height) continue; break; } // sorted: the next one may be seen
        if (r.height && r.bottom + down > 0) out.push(el);
      }
    }
    return out;
  }

  // While the list hangs under the row (barPeek), the names in it fold in the list
  // alone: that is what gets shorter, and the page under it stays.
  const foldsIn = (bar, part) => (part === 'ones' && barPeek ? bar.querySelector(BAR_PARTS.rest.panel) : null);
  const foldHeight = (bar, part) => (foldsIn(bar, part) || bar).getBoundingClientRect().height;
  // How strong a part is seen now; out of a running fold: as if all closed or all open.
  const foldLight = (bar, part, or) => (motion?.fold === part ? Number(getComputedStyle(bar.querySelector(BAR_PARTS[part].panel)).opacity) : or);

  function slideFold(m, bar, part, from, to, ms, open, light) {
    const names = bar.querySelector(BAR_PARTS[part].panel), list = foldsIn(bar, part), panel = list || names, at = y => ({ transform: y ? `translateY(${y}px)` : 'none' });
    const below = list ? [] : belowBar(bar, from, to);
    Object.assign(m, { bar: true, fold: part, panel });
    play(m, panel, [{ clipPath: clipTo(Math.max(0, -from)) }, { clipPath: clipTo(Math.max(0, -to)) }], ms, 'both');
    play(m, names, open ? [{ opacity: light }, { opacity: 1 }] : [{ opacity: light }, { opacity: 0, offset: 0.7 }, { opacity: 0 }], ms, 'both');
    for (const el of below) play(m, el, [at(from), at(to)], ms, 'both');
    endMotion(m, ms + 32);
  }

  function unfoldInsight(bar, part = 'rest') {
    const seen = foldHeight(bar, part) - covered(), light = foldLight(bar, part, 0);
    settleMotion();
    setOpen(part, true);
    syncExpanded(bar);
    try {
      if (bar.isConnected && canAnimate()) slideFold(startMotion(null), bar, part, seen - foldHeight(bar, part), 0, M.UNFOLD_MS, true, light);
    } catch (_) {
      settleMotion();
    }
  }

  function foldInsight(bar, part = 'rest') {
    const seen = foldHeight(bar, part) - covered(), light = foldLight(bar, part, 1);
    settleMotion();
    const open = foldHeight(bar, part), shown = Object.values(BAR_PARTS).map(({ attr }) => attr).filter(attr => bar.hasAttribute(attr));
    setOpen(part, false);
    if (part === 'rest') setOpen('ones', false); // it opens again folded
    syncExpanded(bar);
    try {
      if (!bar.isConnected || !canAnimate()) return;
      const to = foldHeight(bar, part) - open;
      for (const attr of shown) bar.setAttribute(attr, '');
      slideFold(startMotion(() => syncExpanded(bar)), bar, part, seen - open, to, M.FOLD_MS, false, light);
    } catch (_) {
      settleMotion();
      syncExpanded(bar);
    }
  }

  // Makes `target` the committed state (what the observer, counters and
  // GET_STATUS read) and runs every applier.
  function commitState(target) {
    const prevList = state ? !!state.listView : null;
    state = target;
    feedAt++;

    applyShortsStyle(state.hideShorts);
    setStyle(PROMO_STYLE_ID, state.hidePromos ? `${PROMO_SELECTORS} { display: none !important; }` : null);
    setStyle(GRID_STYLE_ID, state.gridColumns === null ? null : Core.buildGridCSS(state.gridColumns));
    setStyle(THUMB_STYLE_ID, state.hideThumbs ? 'a.ytLockupViewModelContentImage { display: none !important; }' : null);
    applyListStyle(state.listView);
    if (curate) dressCurate();
    applyTitlesStyle(state.calmTitles);
    watchCards(state.listView || state.calmTitles);
    syncCards();
    applyHighlight();

    const suspended = (settings.paused || comparing) && settings.channelBar;
    if (state.channelBar) {
      const dock = document.getElementById(DOCK_ID);
      if (dock) dock.hidden = false;
      if (curate) {
        curate.suspended = false;
        if (curate.off) { document.documentElement.setAttribute('data-byte-curate', ''); syncNear(true); }
      }
      if (load.phase === 'busy' && !loadTimer) {
        load = { ...load, grewAt: Date.now() };
        loadBegan = performance.now();
        setStyle(LOAD_STYLE_ID, Core.buildFullLoadCSS());
        loadTimer = setInterval(lookAtLoad, L.TICK_MS);
      }
      updateInsightBar();
      if (curate && curate.off) markPicks();
    } else if (suspended) {
      suspendInsightBar();
    } else {
      removeInsightBar();
    }

    if (prevList !== null && prevList !== !!state.listView && (sortId === 'shortest' || sortId === 'longest') && state.channelBar) {
      const cards = feedCards().filter(c => sorted.has(c));
      if (cards.length) {
        const places = Core.sortPlaces(cards.map(cardFacts), sortId);
        sorted.clear();
        cards.forEach((card, i) => {
          sorted.set(card, { place: places[i], video: cardId(card) });
          card.style.setProperty(Core.ORDER_PROP, String(places[i]));
        });
      }
    }
    applySort();
    syncNotices();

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

  // Compare or Pause: remove the bar visually, unpin Analyze loading, and pause Curate without wiping picks or full load.
  function suspendInsightBar() {
    closeTools();
    dropAsk();
    if (load.phase === 'busy') {
      if (loadTimer) { clearInterval(loadTimer); loadTimer = 0; loadSpent += performance.now() - loadBegan; }
      document.getElementById(LOAD_STYLE_ID)?.remove();
    }
    const bar = document.getElementById(INSIGHT_BAR_ID);
    dropStick();
    if (bar) { openSort(false); dropNote(); if (barPeek) setPeek(bar, false); bar.remove(); }
    const dock = document.getElementById(DOCK_ID);
    if (dock) dock.hidden = true;
    if (curate) {
      curate.suspended = true;
      document.documentElement.removeAttribute('data-byte-curate');
      for (const c of document.querySelectorAll(`[${REST}]`)) c.removeAttribute(REST);
    }
    insightKey = '';
    tipTarget = null;
  }

  function removeInsightBar() {
    closeTools();
    dropCurate();
    resetLoad();
    const bar = document.getElementById(INSIGHT_BAR_ID);
    dropStick();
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
    if (Object.keys(changes).some(k => k !== STORAGE.COUNT && k !== STORAGE.FEED_MEMORY && k !== STORAGE.THEME && k.startsWith('byte_'))) readAndApply('storage');
  });

  // ── YouTube SPA navigation ────────────────────────────

  document.addEventListener('yt-navigate-start', () => {
    try { rememberFeedOnLeave(); } catch (_) { /* fail safe: keep the last memory */ }
    navigating = true;
    closeTools();
    dropCurate();
    loadTook = null;
    loadCols = 0;
    resetLoad();
  });

  // A new page starts with the channel bar folded.
  document.addEventListener('yt-navigate-finish', () => {
    navigating = false;
    resetHealth(); // a new page visit: every feature is tried again
    resetSort();
    dropStick();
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
