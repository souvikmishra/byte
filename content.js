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
  const LOAD_CSS_ID     = 'byte-load-css';
  const LOAD_PILL_ID    = 'byte-load-pill';
  const PROCESSED_ATTR  = 'data-byte-seen';
  const DURATION_ATTR   = 'data-byte-dur';
  const GHOST_STYLE_ID  = 'byte-ghost-style';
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
  let pageHealth       = Core.emptyHealth(); // this page visit's health checks; reset on navigation
  let shortsCssTicks   = 0;     // observer ticks since the Shorts CSS went in (the shorts check waits for one)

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
    if (load.phase === 'busy') return; // the load-more element is out of the layout
    const columns = state.gridColumns;
    const pulls = [];
    let watch = null;
    for (const cont of document.querySelectorAll(Core.GHOST_SELECTORS.continuation)) {
      let plan = null;
      try { plan = columns === null ? null : ghostLayout(cont, columns); } catch (_) { plan = null; }
      if (!plan) { clearGhosts(cont); continue; }
      renderGhosts(cont, plan);
      if (plan.pull) { pulls.push(plan.pull); watch = watch || plan.lastCard; }
    }
    applyGhostStyle(columns === null ? null : Core.buildGhostCSS(pulls));
    watchGhostRow(watch);
  }

  // What the skeletons need: the last row's card count and height, and
  // YouTube's own skeleton list to copy from. Layout boxes (offset*), so a
  // running FLIP transform is not measured.
  function ghostLayout(cont, columns) {
    const S = Core.GHOST_SELECTORS;
    if (!cont.offsetHeight) return null; // on a page that isn't showing
    const holder = cont.querySelector(`:scope > ${S.holder}`);
    const host = holder && !holder.hidden && holder.querySelector(`:scope > ${S.host}`);
    if (!host || host.matches(S.shortsHost)) return null;
    const grid = host.firstElementChild;
    const template = grid && grid.firstElementChild;
    if (!template) return null;

    let last = cont.previousElementSibling;
    while (last && !last.offsetHeight) last = last.previousElementSibling;
    let partial = 0, line = 0;
    if (last && last.matches(S.card)) {
      const top = last.offsetTop;
      for (let el = last; el; el = el.previousElementSibling) {
        if (!el.offsetHeight) continue;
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
    const key = `${plan.spacers}/${plan.ghosts}`;
    let block = plan.holder.querySelector(`:scope > .${Core.GHOST_BLOCK}`);
    if (!block || block.getAttribute('data-plan') !== key) {
      // YouTube's own classes on plain copies: the same look, theme and shimmer.
      const next = document.createElement('div');
      next.className = `${plan.host.className} ${Core.GHOST_BLOCK}`;
      next.setAttribute('data-plan', key);
      next.setAttribute('aria-hidden', 'true');
      const grid = plan.grid.cloneNode(false);
      for (let i = 0; i < plan.spacers + plan.ghosts; i++) {
        const card = plan.template.cloneNode(true);
        card.classList.add(Core.GHOST_CARD);
        if (i < plan.spacers) card.classList.add(Core.GHOST_SPACER);
        grid.appendChild(card);
      }
      next.appendChild(grid);
      if (block) block.replaceWith(next); else plan.holder.appendChild(next);
    }
    const pull = String(plan.pull);
    if (cont.getAttribute(Core.GHOST_ATTR) !== pull) cont.setAttribute(Core.GHOST_ATTR, pull);
  }

  function clearGhosts(cont) {
    const block = cont.querySelector(`.${Core.GHOST_BLOCK}`);
    if (block) block.remove();
    if (cont.hasAttribute(Core.GHOST_ATTR)) cont.removeAttribute(Core.GHOST_ATTR);
  }

  function applyGhostStyle(css) {
    let el = document.getElementById(GHOST_STYLE_ID);
    if (css === null) { if (el) el.remove(); return; }
    if (!el) {
      el = document.createElement('style');
      el.id = GHOST_STYLE_ID;
      (document.head || document.documentElement).appendChild(el);
    }
    if (el.textContent !== css) el.textContent = css;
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

  // ── Thumbnail hide + duration injection ───────────────

  function applyThumbStyle(enabled) {
    let el = document.getElementById(THUMB_STYLE_ID);
    if (enabled) {
      if (!el) {
        el = document.createElement('style');
        el.id = THUMB_STYLE_ID;
        (document.head || document.documentElement).appendChild(el);
      }
      const css = 'a.ytLockupViewModelContentImage { display: none !important; }';
      if (el.textContent !== css) el.textContent = css;
      injectDurations();
    } else {
      if (el) el.remove();
      removeDurations();
    }
  }

  function injectDurations() {
    document.querySelectorAll(`ytd-rich-item-renderer:not([${DURATION_ATTR}])`).forEach(card => {
      // Skip Shorts cards
      if (card.querySelector('ytm-shorts-lockup-view-model')) return;

      const durationEl = card.querySelector('.ytBadgeShapeText');
      if (!durationEl) return;
      const duration = durationEl.textContent.trim();
      if (!duration) return;

      // Last metadata row is always views • time ago
      const rows = card.querySelectorAll('.ytContentMetadataViewModelMetadataRow');
      if (!rows.length) return;
      const viewsRow = rows[rows.length - 1];

      const sep = document.createElement('span');
      sep.setAttribute('aria-hidden', 'true');
      sep.className = 'ytContentMetadataViewModelDelimiter byte-injected';
      sep.textContent = ' • ';

      const durSpan = document.createElement('span');
      durSpan.className = 'ytContentMetadataViewModelMetadataText byte-injected';
      durSpan.setAttribute('role', 'text');
      durSpan.textContent = duration;

      viewsRow.appendChild(sep);
      viewsRow.appendChild(durSpan);
      card.setAttribute(DURATION_ATTR, '1');
    });
  }

  function removeDurations() {
    document.querySelectorAll('.byte-injected').forEach(el => el.remove());
    document.querySelectorAll(`[${DURATION_ATTR}]`).forEach(el => el.removeAttribute(DURATION_ATTR));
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
    #byte-insight[data-tools] { z-index: 3; }
    #byte-insight[data-tools] > .byte-ib-row { z-index: 2; } /* the menu, over the open list and its sliding rows */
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
    #byte-insight .byte-ib-load[data-dial] { width: 22px; height: 22px; margin: 0 0 0 8px; padding: 0; border-radius: 50%; }
    #byte-insight .byte-ib-load:hover, #byte-insight .byte-ib-load[aria-expanded="true"] { background: var(--byte-tint); }
    #byte-insight .byte-ib-load:active { background: var(--byte-tint2); }
    #byte-insight .byte-ib-load:focus-visible { box-shadow: 0 0 0 2px var(--byte-ink); }
    #byte-insight .byte-ib-load[aria-disabled] { background: none; cursor: default; }
    #byte-insight .byte-tiles { flex: none; width: 14px; height: 14px; margin-right: 2px; overflow: visible; fill: currentColor; }
    #byte-insight .byte-tile-loose { fill: var(--byte-ring); transform: translate(1.6px, -1.6px); transition: transform 220ms var(--byte-ease); }
    #byte-insight .byte-ib-load:hover .byte-tile-loose, #byte-insight .byte-ib-load[aria-expanded="true"] .byte-tile-loose { transform: none; }
    #byte-insight .byte-ib-say { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
    #byte-insight[data-loading] .byte-seg { transition: flex-grow 450ms var(--byte-ease), background-color 200ms var(--byte-ease); }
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
      #byte-insight *, #byte-insight *::after { transition: none !important; animation: none !important; }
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

  // Whose card this is, or null for one the bar doesn't count.
  function cardChannel(card) {
    if (card.querySelector('ytm-shorts-lockup-view-model')) return null;
    if (state.hidePromos && card.closest(PROMO_SELECTORS)) return null;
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
    if (e.target.closest('.byte-tools')) return; // its own listeners
    if (e.target.closest('.byte-ib-load')) { if (load.phase === 'busy' || load.phase === 'done') onLoadClick(); else toggleTools(); return; }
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
          el('a', { href: safeChannelHref(ch.href) }, [ch.name]),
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

  // Patches the panel; when it is open and on screen, its rows slide to their
  // new places, new ones fade in and the panel grows instead of jumping.
  function glideList(rest, fresh) {
    const shown = insightExpanded && canAnimate() && !document.hidden && rest.getClientRects().length > 0 && barSeen;
    if (!shown) { morph(rest, fresh); return; }
    const rowsOf = () => [...rest.querySelectorAll('.byte-rk, .byte-ib-ones-cols li')].filter(n => Core.inView(n.getBoundingClientRect(), innerHeight, 0)).slice(0, L.GLIDE_MAX);
    const was = new Map(rowsOf().map(n => [n, n.getBoundingClientRect()])); // as seen, mid-slide included
    const from = rest.getBoundingClientRect().height;
    for (const a of glides) a.cancel();
    glides = [];
    morph(rest, fresh);
    const to = rest.getBoundingClientRect().height;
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
    if (Math.abs(from - to) > 0.5) run(rest, [{ height: `${from}px`, boxSizing: 'border-box', overflow: 'clip' }, { height: `${to}px`, boxSizing: 'border-box', overflow: 'clip' }], L.GLIDE_MS);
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

    let bar = document.getElementById(INSIGHT_BAR_ID);
    if (!bar) {
      bar = document.createElement('div');
      bar.id = INSIGHT_BAR_ID;
      bar.addEventListener('click', onInsightClick);
      listenForTips(bar);
      contentsEl.parentNode.insertBefore(bar, contentsEl);
      insightKey = '';
    } else if (bar.parentNode !== contentsEl.parentNode || bar.nextElementSibling !== contentsEl) {
      // Each browse page is its own element and earlier ones stay, hidden:
      // follow the grid of the page being shown. Moved only when misplaced.
      contentsEl.parentNode.insertBefore(bar, contentsEl);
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
      renderInsightBar(bar, model, listDue);
      // The tooltip follows its target: gone with it, or with its new words.
      const tip = tipTarget;
      if (tip) { hideTip(bar); if (bar.contains(tip)) showTip(bar, tip); }
      if (refocus) refocusBar(bar, refocus);
    }
    syncExpanded(bar);
    barTotals = { videos: channels.reduce((sum, ch) => sum + ch.count, 0), channels: channels.length };
    // A shorter feed than the one stopped at: YouTube swapped it (a filter chip).
    if (load.phase !== 'busy' && load.phase !== 'idle' && barTotals.videos < load.videos) resetLoad();
    else syncLoad();
  }

  // ── Full load (KIV-7) ─────────────────────────────────
  // Started from Tools. Progress and Stop are in the bar, and in a pill at the
  // bottom of the screen once the bar is scrolled away. How it loads:
  // Core.buildFullLoadCSS. Decisions and words: Core.fullLoadStep / View.

  const L = Core.FULL_LOAD;
  let loadTimer = 0;     // the look at the page every TICK_MS
  let loadRest = 0;      // ends "Whole feed" and the paused pill
  let barTotals = { videos: 0, channels: 0 };
  let barSeen = true;    // the bar is on screen (loadWatch)
  let loadWatch = null;
  let listAt = 0;        // when the panel's list was last patched, and whether it is behind
  let listStale = false;
  let glides = [];       // the list's running slides
  let pillOver = false;  // the paused pill has had its time
  let loadBegan = 0;     // when the load started, and how long a finished one took
  let loadTook = null;   // { ms, videos }: true only for the feed it was measured on

  const loadBar = () => document.getElementById(INSIGHT_BAR_ID);
  const hasMore = () => [...activePage().querySelectorAll(L.MORE)].some(c => !c.hidden);
  const loadedCards = () => activePage().querySelectorAll(L.CARD).length;

  // The round button, like a recorder's: a square to stop, a tick when finished.
  function dial() {
    const svg = svgEl('svg', { class: 'byte-dial', viewBox: '0 0 24 24', 'aria-hidden': 'true' });
    svg.append(svgEl('circle', { class: 'byte-d-ring', cx: 12, cy: 12, r: 10.5 }), svgEl('rect', { class: 'byte-d-sq', x: 8, y: 8, width: 8, height: 8, rx: 2 }),
      svgEl('path', { class: 'byte-d-ck', d: 'm7.6 12.4 3 3 5.8-6.2', pathLength: 1 }));
    return svg;
  }

  // Turns the button into what `view` says (Core.fullLoadView); its width
  // follows, so the bar beside it gives or takes the room smoothly.
  function dressButton(b, view) {
    const was = b.getAttribute('data-dial'), now = view.dial || null;
    if (b.getAttribute('aria-label') === view.label && was === now) return;
    const fresh = !b.hasAttribute('aria-label');
    const before = fresh ? null : { width: `${b.offsetWidth}px`, marginRight: getComputedStyle(b).marginRight };
    b.setAttribute('aria-label', view.label);
    if (now) b.setAttribute('data-dial', now); else b.removeAttribute('data-dial');
    if (now === 'done') b.setAttribute('aria-disabled', 'true'); else b.removeAttribute('aria-disabled');
    if (was && now) { if (now === 'done') tickDial(b); return; }
    const inner = now ? dial() : el('span', null, [view.label]);
    b.replaceChildren(...(view.label === 'Tools' ? [tilesIcon()] : []), inner);
    if (view.label === 'Tools') b.setAttribute('aria-expanded', 'false'); else { b.removeAttribute('aria-expanded'); b.removeAttribute('aria-controls'); }
    if (fresh || !canAnimate()) return;
    for (const a of b.getAnimations()) if (!flight || a !== flight.anim) a.cancel();
    b.animate([before, { width: `${b.offsetWidth}px`, marginRight: getComputedStyle(b).marginRight }], { id: M.ANIM_ID, duration: L.MORPH_MS, easing: M.EASE });
    inner.animate([{ opacity: 0, transform: now ? 'scale(.5)' : 'none' }, { opacity: 1, transform: 'none' }], { id: M.ANIM_ID, duration: L.MORPH_MS, easing: M.EASE });
  }

  // Finished: the ring fills, the square gives way to a tick that draws itself.
  function tickDial(b) {
    if (!canAnimate()) return;
    const o = { id: M.ANIM_ID, easing: M.EASE, fill: 'backwards' }, part = c => b.querySelector(`.byte-d-${c}`);
    part('sq').animate([{ transform: 'none', opacity: 1 }, { transform: 'scale(0)', opacity: 0 }], { ...o, duration: 180 });
    part('ring').animate([{ fillOpacity: 0 }, { fillOpacity: 1 }], { ...o, duration: 260, delay: 60 });
    part('ck').animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { ...o, duration: 320, delay: 180 });
    b.querySelector('.byte-dial').animate([{ transform: 'none' }, { transform: 'scale(.86)', offset: 0.3 }, { transform: 'none' }], { ...o, duration: 420 });
  }

  function tilesIcon() {
    const svg = svgEl('svg', { class: 'byte-tiles', viewBox: '0 0 16 16', 'aria-hidden': 'true' });
    svg.append(svgEl('path', { d: 'M1 1h6v6H1zM1 9h6v6H1zM9 9h6v6H9z' }), svgEl('path', { class: 'byte-tile-loose', d: 'M9 1h6v6H9z' }));
    return svg;
  }

  function onLoadClick() {
    if (load.phase === 'busy') endLoad('stopped');
    else if (load.phase !== 'done') startLoad();
  }

  function startLoad() {
    if (!loadBar() || !hasMore()) return;
    clearTimeout(loadRest);
    pillOver = false;
    loadBegan = performance.now();
    loadTook = null;
    load = Core.fullLoadStart({ cards: loadedCards(), videos: barTotals.videos, now: Date.now() });
    const css = document.createElement('style');
    css.id = LOAD_STYLE_ID;
    css.textContent = Core.buildFullLoadCSS();
    (document.head || document.documentElement).appendChild(css);
    injectLoadCSS();
    listAt = performance.now();
    clearInterval(loadTimer);
    loadTimer = setInterval(lookAtLoad, L.TICK_MS);
    watchBar(true);
    syncLoad();
  }

  function lookAtLoad() {
    try {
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
    const ms = performance.now() - loadBegan;
    load = { ...load, phase };
    updateInsightBar();
    if (phase === 'done') loadTook = { ms, videos: barTotals.videos };
    load = { ...load, videos: barTotals.videos };
    syncLoad();
    syncGhostCards();
    rememberWholeFeed();
    if (phase === 'done') loadRest = setTimeout(resetLoad, L.DONE_MS);
    else if (phase === 'stopped') watchBar(false);
    else loadRest = setTimeout(() => { pillOver = true; syncPill(); }, L.PAUSED_MS);
  }

  // Back to Tools: finished, a new page, a new feed, the bar turned off.
  function resetLoad() {
    if (load.phase === 'idle') return;
    unpin();
    load = { phase: 'idle' };
    watchBar(false);
    syncLoad();
    syncGhostCards();
  }

  // The popup's channel share gets the whole feed at once, not at the next check.
  function rememberWholeFeed() {
    const kind = Core.pageKind(location.pathname);
    if (navigating || (kind !== 'home' && kind !== 'subscriptions')) return;
    writeFeed(measureFeed(kind, collectChannelData(), Date.now()), false);
  }

  const loadView = () => Core.fullLoadView(load.phase, { ...barTotals, more: load.phase === 'busy' || hasMore() });

  // Writes only what changed (the observer sees this subtree).
  function syncLoad() {
    const bar = loadBar();
    const row = bar && bar.querySelector(':scope > .byte-ib-row');
    if (row) {
      const { button, say } = loadView();
      let b = row.querySelector('.byte-ib-load');
      if (!b) row.appendChild(b = el('button', { type: 'button', class: 'byte-ib-load' }));
      if (b.getAttribute('aria-label') !== button.label) {
        if (tipTarget === b) hideTip(bar);
        if (button.label !== 'Tools') closeTools();
        dressButton(b, button);
        if (button.tip) b.setAttribute('data-byte-tip', button.tip); else b.removeAttribute('data-byte-tip');
      }
      let live = bar.querySelector(':scope > .byte-ib-say');
      if (!live) bar.appendChild(live = el('span', { class: 'byte-ib-say', role: 'status' }));
      if (load.phase !== live.getAttribute('data-phase')) { live.setAttribute('data-phase', load.phase); live.textContent = say; }
      const busy = load.phase === 'busy';
      if (bar.hasAttribute('data-loading') !== busy) bar.toggleAttribute('data-loading', busy);
    }
    syncPill();
  }

  function watchBar(on) {
    if (loadWatch) loadWatch.disconnect();
    loadWatch = null;
    barSeen = true;
    const bar = loadBar();
    if (!on || !bar || typeof IntersectionObserver !== 'function') return;
    // Half under YouTube's header (56px) is out of view: the circle leaves while it can still be seen.
    loadWatch = new IntersectionObserver(seen => { barSeen = seen[seen.length - 1].intersectionRatio > 0.5; syncPill(); }, { rootMargin: '-56px 0px 0px', threshold: [0, 0.5, 0.51, 1] });
    loadWatch.observe(bar.querySelector(':scope > .byte-ib-row'));
  }

  const PILL_CSS = `
    #byte-load-pill {
      --byte-ring: var(--byte-accent);
      position: fixed;
      left: 50%;
      bottom: calc(20px + env(safe-area-inset-bottom, 0px));
      z-index: 2019; /* under YouTube's header, menus and mini player */
      translate: -50% 0;
      box-sizing: border-box;
      display: flex;
      align-items: center;
      gap: 10px;
      height: 44px;
      padding: 0 8px 0 17px;
      transform-origin: calc(100% - 22px) 50%; /* the circle's middle */
      --byte-pill: rgb(28, 28, 31);
      color: #f4f4f5;
      font: 500 13px/18px -apple-system, BlinkMacSystemFont, Inter, 'Segoe UI', Roboto, sans-serif;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    html:not([dark]) #byte-load-pill {
      --byte-ring: color-mix(in srgb, var(--byte-accent) 82%, #000);
      --byte-pill: #fff;
      color: #18181b;
    }
    .byte-load-bg {
      position: absolute;
      inset: 0;
      z-index: -1;
      box-sizing: border-box;
      border: 1px solid rgba(255, 255, 255, .12);
      border-radius: 22px;
      background: var(--byte-pill);
      box-shadow: 0 10px 28px -8px rgba(0, 0, 0, .6);
      transform-origin: calc(100% - 22px) 50%;
    }
    html:not([dark]) .byte-load-bg { border-color: rgba(0, 0, 0, .1); box-shadow: 0 10px 28px -10px rgba(0, 0, 0, .28); }
    #byte-load-pill .byte-note-mk { flex: none; display: block; width: 16px; height: 16px; color: var(--byte-ring); }
    #byte-load-pill small { font: inherit; font-weight: 400; opacity: .7; }
    #byte-load-pill button {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      box-sizing: border-box;
      overflow: hidden;
      height: 28px;
      padding: 0 12px;
      border: 0;
      border-radius: 14px;
      background: rgba(128, 128, 128, .18);
      color: inherit;
      font: inherit;
      cursor: pointer;
      outline: none;
    }
    #byte-load-pill button:hover { background: rgba(128, 128, 128, .3); }
    #byte-load-pill button:focus-visible { box-shadow: 0 0 0 2px currentColor; }
    #byte-load-pill button[data-dial] { width: 28px; padding: 0; background: var(--byte-pill); }
    #byte-load-pill button[aria-disabled] { cursor: default; }
    #byte-load-pill[data-leaving="home"] button { visibility: hidden; }
    #byte-insight .byte-ib-load[data-away] { opacity: 0; }
    #byte-insight .byte-ib-load[data-flying] { position: relative; z-index: 2019; background: rgb(28, 28, 31); }
    html:not([dark]) #byte-insight .byte-ib-load[data-flying] { background: #fff; }
    #byte-load-pill[data-flying], #byte-insight .byte-ib-load[data-flying] { will-change: transform; }
    .byte-dial { flex: none; display: block; width: 100%; height: 100%; fill: none; }
    .byte-d-ring { stroke: currentColor; stroke-width: 1.75; stroke-opacity: .5; fill: var(--byte-ring); fill-opacity: 0; }
    .byte-d-sq { fill: var(--byte-ring); transform-origin: 12px 12px; animation: byte-live 1.1s ease-in-out infinite alternate; }
    .byte-d-ck { stroke: var(--byte-on, #000); stroke-width: 2.25; stroke-linecap: round; stroke-linejoin: round; stroke-dasharray: 1; stroke-dashoffset: 1; }
    .byte-dial { transform-origin: 50% 50%; }
    [data-dial="done"] .byte-d-ring { stroke: var(--byte-ring); stroke-opacity: 1; fill-opacity: 1; }
    [data-dial="done"] .byte-d-sq { opacity: 0; animation: none; }
    [data-dial="done"] .byte-d-ck { stroke-dashoffset: 0; }
    @media (prefers-reduced-motion: reduce) { .byte-d-sq { animation: none; } }
  `;

  function onPillClick() {
    const pill = document.getElementById(LOAD_PILL_ID);
    onLoadClick();
    // The pill's button goes on Stop: keyboard focus moves to its twin in the bar.
    if (load.phase === 'stopped' && pill && pill.contains(document.activeElement)) loadBar()?.querySelector('.byte-ib-load')?.focus({ preventScroll: true });
  }

  function injectLoadCSS() {
    if (document.getElementById(LOAD_CSS_ID)) return;
    const css = el('style', { id: LOAD_CSS_ID });
    css.textContent = PILL_CSS;
    (document.head || document.documentElement).appendChild(css);
  }

  // The Stop circle's flight. It is the real button that moves, from where the
  // circle was to its own place: the pill (its circle leading) on the way down,
  // the bar's button on the way up, so it also follows the page as it scrolls.
  // It turns back from wherever it is, at the speed it has.
  let flight = null; // { el, anim, from (Core.flightAt's offset) }

  const dialSpot = node => {
    const b = node.matches('button') ? node : node.querySelector('button');
    const r = b.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, h: r.height };
  };

  // Where the circle is now, and its speed.
  function dialNow(node) {
    const at = dialSpot(node), mine = flight && flight.el === node;
    const p = mine ? Core.flightAt(flight.from, (flight.anim.currentTime || 0) / 1000) : { vx: 0, vy: 0, vs: 0 };
    return { ...at, vx: p.vx, vy: p.vy, vs: p.vs };
  }

  function endFlight() {
    if (!flight) return;
    const { el: node, anim } = flight;
    flight = null;
    anim.cancel();
    node.removeAttribute('data-flying');
  }

  function flyDial(node, was) {
    if (flight && flight.el === node) endFlight();
    else if (flight) flight.el.removeAttribute('data-flying'); // it fades out along its own way
    const home = dialSpot(node);
    // Never from further up than YouTube's header, however far the page scrolled.
    const from = { x: was.x - home.x, y: Math.max(28, was.y) - home.y, s: was.h / home.h - 1, vx: was.vx, vy: was.vy, vs: was.vs };
    const { frames, duration } = Core.flightFrames(from);
    const anim = node.animate(frames, { id: M.ANIM_ID, duration });
    const mine = flight = { el: node, anim, from };
    node.setAttribute('data-flying', '');
    setTimeout(() => { if (flight === mine) endFlight(); }, duration + 50);
  }

  // The pill around the circle: it fades in as the circle arrives, out as it leaves.
  function showBody(pill, open, delay = 0) {
    for (const part of pill.querySelectorAll('.byte-load-bg, .byte-load-t, .byte-note-mk')) {
      const cs = getComputedStyle(part), old = part.getAnimations();
      const off = { opacity: 0, transform: part.matches('.byte-load-bg') ? 'scale(.94)' : 'translateX(10px)' }, on = { opacity: 1, transform: 'none' };
      const from = old.length ? { opacity: cs.opacity, transform: cs.transform } : open ? off : on;
      part.animate([from, open ? on : off], { id: M.ANIM_ID, duration: open ? L.BODY_MS : M.FOLD_MS, delay: old.length ? 0 : delay, easing: M.EASE, fill: 'both' });
      for (const a of old) a.cancel();
    }
  }

  function dropPill(pill) {
    if (flight && flight.el === pill) endFlight();
    pill.remove();
  }

  function syncPill() {
    let pill = document.getElementById(LOAD_PILL_ID);
    const inBar = loadBar()?.querySelector('.byte-ib-load');
    const { pill: view } = loadView();
    const want = !barSeen && !pillOver && !!inBar && !!view;
    const fly = !!view && !!view.dial && !!inBar && inBar.hasAttribute('data-dial') && canAnimate() && !document.hidden;
    // One circle: the bar's is see-through while the pill has it.
    const away = want && !!view.dial;
    const was = fly && pill && !want && barSeen ? dialNow(pill) : null;
    if (inBar && inBar.hasAttribute('data-away') !== away) inBar.toggleAttribute('data-away', away);
    if (!want) {
      if (!pill || pill.hasAttribute('data-leaving')) return;
      if (!canAnimate() || document.hidden) { dropPill(pill); return; }
      pill.setAttribute('data-leaving', was ? 'home' : '');
      if (was) { flyDial(inBar, was); showBody(pill, false); }
      else pill.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(16px)' }], { id: M.ANIM_ID, duration: M.SHOW_MS, easing: M.EASE, fill: 'forwards' });
      const mine = pill.leaving = {};
      setTimeout(() => { if (pill.leaving === mine) dropPill(pill); }, was ? M.FOLD_MS : M.SHOW_MS);
      return;
    }
    injectLoadCSS();
    const born = !pill;
    if (born) {
      pill = el('div', { id: LOAD_PILL_ID, role: 'group', 'aria-label': 'BYTE feed loading' }, [el('span', { class: 'byte-load-bg' }), noticeMark(), el('span', { class: 'byte-load-t' }, [el('span', null, ['']), el('small', null, [''])]), el('button', { type: 'button' })]);
      pill.querySelector('button').addEventListener('click', onPillClick);
      document.body.appendChild(pill);
    }
    const p = Core.paletteFor(settings.accent);
    setBarProperty(pill, '--byte-accent', p.accent);
    setBarProperty(pill, '--byte-on', p.onAccent);
    // Through the text nodes: writes the observer (childList only) never sees.
    const [lead, rest] = pill.querySelector('.byte-load-t').children;
    if (lead.firstChild.data !== view.lead) lead.firstChild.data = view.lead;
    if (rest.firstChild.data !== ` · ${view.rest}`) rest.firstChild.data = ` · ${view.rest}`;
    dressButton(pill.querySelector('button'), view);
    if (!born && !pill.hasAttribute('data-leaving')) return;
    const from = fly ? dialNow(inBar) : null;
    pill.removeAttribute('data-leaving');
    pill.leaving = null;
    for (const a of pill.getAnimations()) a.cancel();
    if (from) { flyDial(pill, from); showBody(pill, true, L.BODY_DELAY_MS); }
    else {
      for (const part of pill.querySelectorAll('.byte-load-bg, .byte-load-t, .byte-note-mk')) for (const a of part.getAnimations()) a.cancel();
      if (canAnimate()) pill.animate([{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], { id: M.ANIM_ID, duration: M.SHOW_MS, easing: M.EASE });
    }
  }

  // ── Tools (KIV-7) ─────────────────────────────────────
  // The menu under the bar's Tools button. The list stays put on the right and
  // answers at once; the preview beside it is what moves: how Analyze works
  // before the feed is loaded, the feed's map after. Words: Core.analyzeItem
  // and Core.feedLenses.

  const TOOLS_CSS_ID = 'byte-tools-css';
  const TOOLS_CSS = `
    .byte-tools {
      --byte-pop: #212124;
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
    .byte-tools-list { width: 264px; padding: 6px; }
    .byte-tools button { box-sizing: border-box; border: 0; background: none; color: inherit; font: inherit; cursor: pointer; outline: none; }
    .byte-tools button:focus-visible { box-shadow: 0 0 0 2px var(--byte-ink); }
    .byte-tool { display: flex; gap: 10px; width: 100%; min-height: 75px; padding: 11px 12px; border-radius: 9px; text-align: left; }
    .byte-tools .byte-tool[data-on] { background: var(--byte-tint); }
    .byte-tools .byte-tool:not([aria-disabled]):active { background: var(--byte-tint2); }
    .byte-tools .byte-tool[aria-disabled] { cursor: default; }
    .byte-tool b { display: block; font-weight: 600; }
    .byte-tool small { display: block; margin-top: 2px; font: 400 12.5px/17px -apple-system, BlinkMacSystemFont, Inter, 'Segoe UI', Roboto, sans-serif; color: var(--byte-ink2); text-wrap: pretty; }
    .byte-tool-i { flex: none; box-sizing: border-box; width: 16px; height: 16px; margin-top: 1px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
    .byte-tool-i[data-done] { padding: 2.5px; border-radius: 50%; background: var(--byte-ring); color: var(--byte-on, #000); stroke-width: 3; }

    .byte-see { overflow: hidden; }
    .byte-pic { width: 292px; padding: 12px 6px 11px; text-align: center; }
    .byte-pic svg { display: block; width: 100%; overflow: visible; }
    .byte-pic rect { fill: color-mix(in srgb, var(--byte-ink2) 38%, var(--byte-pop)); }
    .byte-pic text { font: 400 10.5px -apple-system, BlinkMacSystemFont, Inter, 'Segoe UI', Roboto, sans-serif; fill: var(--byte-ink2); }
    .byte-pic .byte-pic-n { fill: var(--byte-ink); font-weight: 600; }
    .byte-pic-c { display: grid; font: 500 12.5px/17px -apple-system, BlinkMacSystemFont, Inter, 'Segoe UI', Roboto, sans-serif; }
    .byte-pic-c span { grid-area: 1 / 1; }

    .byte-map { padding: 20px 18px 14px; }
    .byte-map-say { min-height: 24px; margin: 0; font: 500 17px/24px -apple-system, BlinkMacSystemFont, Inter, 'Segoe UI', Roboto, sans-serif; letter-spacing: -.005em; font-variant-numeric: tabular-nums; }
    .byte-map-say b { font-weight: 600; color: color-mix(in srgb, var(--byte-ring) 72%, var(--byte-ink)); }
    html:not([dark]) .byte-map-say b { color: color-mix(in srgb, var(--byte-ring) 60%, var(--byte-ink)); } /* 4.5:1 or more in every colour */
    .byte-map-cells { --byte-cell: 12px; display: grid; margin: 10px -2px 0; cursor: pointer; }
    .byte-map-cells i { --a: 0; box-sizing: border-box; height: var(--byte-cell); border: calc(var(--byte-cell) / 6) solid transparent; border-radius: calc(var(--byte-cell) / 3); background-clip: padding-box; background-color: color-mix(in srgb, var(--byte-ring) calc(var(--a) * 100%), color-mix(in srgb, var(--byte-ink2) 30%, var(--byte-pop))); transition: background-color 200ms; }
    .byte-map-cells i:hover, .byte-map-cells i[data-at] { background-color: var(--byte-ink); transition: none; }
    .byte-map-cells:focus-visible { outline: 2px solid var(--byte-ink); outline-offset: 4px; border-radius: 4px; }
    @media (forced-colors: active) { .byte-map-cells { forced-color-adjust: none; } }
    .byte-map-foot { display: flex; align-items: center; gap: 11px; height: 52px; margin-top: 12px; font: 400 12.5px/17px -apple-system, BlinkMacSystemFont, Inter, 'Segoe UI', Roboto, sans-serif; color: var(--byte-ink2); }
    .byte-map-foot img { flex: none; width: 92px; height: 52px; border-radius: 7px; object-fit: cover; background: var(--byte-tint2); }
    .byte-map-foot span { max-height: 52px; overflow: hidden; overflow-wrap: anywhere; }
    .byte-map-foot b { display: block; font-weight: 500; font-size: 13px; color: var(--byte-ink); text-wrap: pretty; }
    .byte-map-ways { display: flex; flex-wrap: wrap; gap: 2px; margin: 10px -8px 0; padding-top: 10px; border-top: 1px solid var(--byte-line); }
    .byte-map-ways button { height: 28px; padding: 0 10px; border-radius: 8px; color: var(--byte-ink2); font-weight: 500; font-size: 12.5px; white-space: nowrap; }
    .byte-map-ways button[aria-pressed="true"] { background: var(--byte-tint2); color: var(--byte-ink); }
    @media (prefers-reduced-motion: reduce) { .byte-map-cells i, #byte-insight .byte-tile-loose { transition: none; } }
  `;

  let tools = null; // { menu, off } while open

  function toggleTools() { if (tools) closeTools(); else openTools(); }

  function closeTools(refocus) {
    if (!tools) return;
    const { menu, off } = tools;
    tools = null;
    off.abort();
    menu.remove();
    const bar = loadBar(), b = bar && bar.querySelector('.byte-ib-load');
    if (bar) bar.removeAttribute('data-tools');
    if (b && b.hasAttribute('aria-expanded')) { b.setAttribute('aria-expanded', 'false'); b.removeAttribute('aria-controls'); }
    if (refocus && b) b.focus({ preventScroll: true });
  }

  const toolIcon = (d, done) => {
    const svg = svgEl('svg', { class: 'byte-tool-i', viewBox: '0 0 24 24', 'aria-hidden': 'true' });
    if (done) svg.setAttribute('data-done', '');
    svg.append(svgEl('path', { d }));
    return svg;
  };

  function openTools() {
    const bar = loadBar(), row = bar && bar.querySelector(':scope > .byte-ib-row'), b = row && row.querySelector('.byte-ib-load');
    if (!b) return;
    if (!document.getElementById(TOOLS_CSS_ID)) {
      const css = el('style', { id: TOOLS_CSS_ID });
      css.textContent = TOOLS_CSS;
      (document.head || document.documentElement).appendChild(css);
    }
    hideTip(bar);
    const item = Core.analyzeItem(load.phase, { videos: barTotals.videos, more: hasMore(), ms: loadTook && loadTook.videos === barTotals.videos ? loadTook.ms : 0 });
    const go = el('button', { type: 'button', class: 'byte-tool', 'data-on': '', 'aria-disabled': item.done ? 'true' : null }, [
      item.done ? toolIcon('m5.5 12.5 4.2 4.2 8.8-9.6', true) : toolIcon('M5 20v-8M12 20V4M19 20v-5'),
      el('span', null, [el('b', null, [item.name]), el('small', null, [item.line])]),
    ]);
    go.addEventListener('click', () => { if (item.done) return; closeTools(true); startLoad(); }); // focus stays on the button, now Stop
    const see = el('div', { class: 'byte-see' }), room = row.clientWidth + 16;
    const menu = el('div', { class: 'byte-tools', role: 'group', 'aria-label': 'Tools', id: 'byte-tools' }, [el('div', { class: 'byte-tools-list' }, [go]), see]);
    menu.toggleAttribute('data-narrow', room < 264 + 6 + 444);
    const off = new AbortController(), on = { signal: off.signal, capture: true };
    tools = { menu, off };
    row.appendChild(menu);
    bar.setAttribute('data-tools', '');
    b.setAttribute('aria-expanded', 'true');
    b.setAttribute('aria-controls', 'byte-tools');
    if (item.done) drawMap(see, Math.min(444, room)); else drawAnalyze(see);
    document.addEventListener('pointerdown', e => { if (!e.composedPath().includes(menu) && !e.composedPath().includes(b)) closeTools(); }, on);
    document.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); closeTools(true); } }, on);
    menu.addEventListener('focusout', e => { if (e.relatedTarget && e.relatedTarget !== b && !menu.contains(e.relatedTarget)) closeTools(); });
    window.addEventListener('blur', () => closeTools(), { signal: off.signal });
    if (canAnimate()) menu.animate([{ opacity: 0, transform: 'scale(.97) translateY(-4px)' }, { opacity: 1, transform: 'none' }], { id: M.ANIM_ID, duration: 180, easing: M.EASE });
  }

  // The feed as the map needs it, in feed order. What a card doesn't say is null.
  function readFeed() {
    const F = Core.CARD_FACTS, first = (list, parse) => {
      // On screen YouTube shortens ("6.4M", "4y ago"); the whole words are in aria-label.
      for (const n of list) for (const text of [n.getAttribute('aria-label'), n.textContent]) {
        const v = parse(text);
        if (v !== null) return { v, text: text.trim() };
      }
      return { v: null, text: '' };
    };
    return [...activePage().querySelectorAll(L.CARD)].map(card => {
      const from = cardChannel(card);
      if (!from) return null;
      const meta = card.querySelectorAll(F.meta), length = first(card.querySelectorAll(F.length), Core.parseLength), views = first(meta, Core.parseViews), age = first(meta, Core.parseAge);
      const seen = parseFloat(card.querySelector(F.watched)?.style.width), h = card.querySelector(F.title);
      return {
        card, channel: from.href, name: from.name,
        title: (h && (h.getAttribute('title') || h.textContent).trim()) || '',
        id: /[?&]v=([\w-]{6,20})/.exec(card.querySelector(F.link)?.getAttribute('href') || '')?.[1] || '',
        rest: [from.name, length.text, views.text, age.text].filter(Boolean).join(' · '),
        seconds: length.v, views: views.v, days: age.v, watched: Number.isFinite(seen) ? seen : null,
      };
    }).filter(Boolean);
  }

  const MAP_HINT = 'Point at a block. Click to go there.';

  function drawMap(see, width) {
    const feed = readFeed();
    const above = feed.filter(v => { const r = v.card.getBoundingClientRect(); return r.height > 0 && r.top + scrollY + r.height / 2 < innerHeight; }).length;
    const ways = Core.feedLenses(feed, above);
    const columns = Core.mapColumns(feed.length), say = el('p', { class: 'byte-map-say', 'aria-live': 'polite' });
    // One stop for Tab; the arrows move from block to block, Enter goes to the video.
    const cells = el('div', { class: 'byte-map-cells', role: 'listbox', tabindex: '0', 'aria-label': 'Videos in your feed. Enter goes to the video.' }, feed.map((v, i) => el('i', { role: 'option', id: `byte-map-${i}`, 'aria-selected': 'false', 'aria-label': [v.title, v.rest].filter(Boolean).join(', ') })));
    const foot = el('div', { class: 'byte-map-foot', 'aria-hidden': 'true' }, [MAP_HINT]);
    const buttons = ways.map(w => el('button', { type: 'button', 'aria-pressed': 'false' }, [w.name]));
    see.append(el('div', { class: 'byte-map' }, [say, cells, foot, el('div', { class: 'byte-map-ways' }, buttons)]));
    see.style.setProperty('width', `${width}px`);
    cells.style.setProperty('grid-template-columns', `repeat(${columns}, 1fr)`);
    cells.style.setProperty('--byte-cell', `${(12 * Core.FEED_MAP.COLUMNS / columns).toFixed(2)}px`);
    const blocks = [...cells.children];
    let now = null;
    const show = i => {
      const w = ways[i];
      if (!w || w === now) return;
      const again = now && canAnimate(), before = now;
      now = w;
      buttons.forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)));
      say.replaceChildren(w.say[0], el('b', null, [w.say[1]]), w.say[2]);
      let hop = 0;
      blocks.forEach((c, k) => {
        const a = w.lit[k];
        if (before && before.lit[k] === a) return;
        c.style.setProperty('--a', String(a));
        if (again && a > 0 && hop < 60) c.animate([{ transform: 'none' }, { transform: 'scale(1.45)', offset: 0.4 }, { transform: 'none' }], { id: M.ANIM_ID, duration: 380, delay: Math.min(320, hop++ * 12), easing: 'ease-out' });
      });
    };
    buttons.forEach((b, i) => { for (const type of ['pointerenter', 'focus', 'click']) b.addEventListener(type, () => show(i)); });
    let here = -1; // the keyboard's block
    const tell = i => {
      const v = feed[i];
      if (!v) { foot.replaceChildren(MAP_HINT); return; }
      // The small picture YouTube's own cards use, from YouTube's own host.
      const pic = v.id ? [el('img', { src: `https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`, alt: '' })] : [];
      foot.replaceChildren(...pic, el('span', null, [el('b', null, [v.title || v.name]), v.rest]));
    };
    const stand = i => {
      if (here >= 0) { blocks[here].removeAttribute('data-at'); blocks[here].setAttribute('aria-selected', 'false'); }
      here = i;
      if (i < 0) cells.removeAttribute('aria-activedescendant');
      else { blocks[i].setAttribute('data-at', ''); blocks[i].setAttribute('aria-selected', 'true'); cells.setAttribute('aria-activedescendant', blocks[i].id); }
      tell(i);
    };
    const visit = i => { const v = feed[i]; if (v) { closeTools(); goToCard(v.card); } };
    cells.addEventListener('pointerover', e => { const i = blocks.indexOf(e.target); if (i >= 0) tell(i); });
    cells.addEventListener('pointerleave', () => tell(here));
    cells.addEventListener('click', e => visit(blocks.indexOf(e.target)));
    cells.addEventListener('focus', () => { if (cells.matches(':focus-visible')) stand(Math.max(0, here)); });
    cells.addEventListener('blur', () => stand(-1));
    cells.addEventListener('keydown', e => {
      const to = { ArrowRight: here + 1, ArrowLeft: here - 1, ArrowDown: here + columns, ArrowUp: here - columns, Home: 0, End: feed.length - 1 }[e.key];
      if (e.altKey || e.ctrlKey || e.metaKey || (to === undefined && e.key !== 'Enter' && e.key !== ' ')) return;
      e.preventDefault();
      e.stopPropagation(); // the same keys are YouTube's shortcuts
      if (to === undefined) visit(here); else if (feed[to]) stand(to);
    });
    if (ways.length) show(0); else say.append('Every video in this feed, one block each.');
  }

  // Brings a card to the middle of the screen and rings it for a moment.
  function goToCard(card) {
    if (!card.isConnected) return;
    card.scrollIntoView({ block: 'center' });
    card.querySelector(Core.CARD_FACTS.link)?.focus({ preventScroll: true });
    const ring = o => ({ outline: `3px solid ${Core.paletteFor(settings.accent).accent}`, outlineOffset: '6px', borderRadius: '12px', opacity: 1, ...o });
    card.animate([ring({}), ring({ offset: 0.8 }), ring({ outlineColor: 'transparent' })], { id: M.ANIM_ID, duration: 1800 });
  }

  // How Analyze works, as one moving picture: a few videos, then all of them,
  // then who they belong to. Plain keyframes on one 7 s clock.
  function drawAnalyze(see) {
    const S = 7, svg = svgEl('svg', { viewBox: '0 0 280 128' }), words = el('div', { class: 'byte-pic-c' }), all = [];
    see.append(el('div', { class: 'byte-pic', 'aria-hidden': 'true' }, [svg, words]));
    const play = (node, steps) => all.push(node.animate(steps.map(([t, frame, easing]) => ({ offset: t / S, easing: easing || 'cubic-bezier(.4, 0, .2, 1)', ...frame })), { id: M.ANIM_ID, duration: S * 1000, iterations: Infinity }));
    const GONE = [[6.6, 1], [6.9, 0], [S, 0]], cuts = [0, 1, 2.9, 6.6];
    ['YouTube shows you a few', 'The bar counts as it loads', 'Now you see who fills your feed'].forEach((text, i) => {
      const line = words.appendChild(el('span', null, [text])), a = cuts[i], z = cuts[i + 1], low = { opacity: 0, transform: 'translateY(4px)' }, on = { opacity: 1, transform: 'none' }, up = { opacity: 0, transform: 'translateY(-4px)' };
      play(line, [[0, low], ...(a ? [[a, low]] : []), [a + 0.25, on], [z - 0.05, on], [z + 0.15, up], [S, up]]);
    });
    const ink = k => `color-mix(in srgb, var(--byte-ink2) ${k}%, var(--byte-pop))`, fill = ['var(--byte-ring)', ink(85), ink(58), ink(30)];
    const who = [0, 3, 1, 0, 2, 0, 3, 1, 0, 1, 3, 0, 2, 0, 1, 3, 0, 3, 2, 0, 1, 0, 3, 0, 2, 1, 0, 3, 0, 1, 2, 0];
    const order = who.map((w, i) => [w, i]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(x => x[1]);
    who.forEach((w, i) => {
      const col = i % 8, r = Math.floor(i / 8), x = 31 + col * 28, y = 14 + r * 26, k = order.indexOf(i);
      const e = svg.appendChild(svgEl('rect', { width: 22, height: 14, rx: 2.5 }));
      const home = `translate(${x}px, ${y}px) scale(1, 1)`, low = `translate(${x}px, ${y + 10}px) scale(1, 1)`, strip = `translate(${17 + k * 7.5 + w * 2}px, 46px) scale(.35, 1.1)`;
      const t = r ? 0.9 + r * 0.35 + col * 0.03 : col * 0.02, go = 3 + k * 0.016;
      play(e, [[0, { opacity: 0, transform: low }], ...(t ? [[t, { opacity: 0, transform: low }, M.EASE]] : []), [t + 0.35, { opacity: 1, transform: home }], [go, { opacity: 1, transform: home }, 'cubic-bezier(.5, 0, .1, 1)'], [go + 0.75, { opacity: 1, transform: strip }], ...GONE.map(([at, opacity]) => [at, { opacity, transform: strip }])]);
      play(e, [[0, { fill: ink(38) }], [2.45, { fill: ink(38) }], [2.8, { fill: fill[w] }], [S, { fill: fill[w] }]]);
    });
    let from = 0;
    ['Most', 'Some', 'A few'].forEach((name, w) => {
      const n = who.filter(x => x === w).length, x = 17 + from * 7.5 + w * 2, g = svg.appendChild(svgEl('g', {})), low = { opacity: 0, transform: 'translateY(5px)' };
      from += n;
      const top = svgEl('text', { x, y: 80, class: 'byte-pic-n' }), sub = svgEl('text', { x, y: 95 });
      top.textContent = name;
      sub.textContent = `${n} videos`;
      g.append(top, sub);
      play(g, [[0, low], [3.9 + w * 0.12, low, M.EASE], [4.25 + w * 0.12, { opacity: 1, transform: 'none' }], ...GONE.map(([at, opacity]) => [at, { opacity, transform: 'none' }])]);
    });
    if (!canAnimate()) for (const a of all) { a.pause(); a.currentTime = 5500; }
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
        for (const el of contents.children) {
          if (++read > Core.HEALTH.GRID_MAX_SCAN) break;
          if (!el.offsetWidth && !el.offsetHeight) continue; // hidden (by BYTE or YouTube): not in the layout
          if (el.matches(HEALTH_SEL.card)) { run.push(el.offsetTop); continue; }
          if (run.length) { runs.push(run); run = []; }
        }
        if (run.length) runs.push(run);
      }
      return { columns: state.gridColumns, runs };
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
    // Banners shown that Core.PROMO_SELECTORS should have hidden: some element
    // in them reads as a listed title (wherever YouTube puts it).
    promos() {
      let visible = 0;
      for (const b of activePage().querySelectorAll(HEALTH_SEL.promoBanner)) {
        if (isShown(b) && [...b.querySelectorAll('*')].some(el => Core.isPromoBannerTitle(el.textContent))) { visible++; break; }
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
      // While the whole feed loads, lookAtLoad keeps the bar up to date.
      if (state.channelBar && !barBusy && load.phase !== 'busy') updateInsightBar(getChannels);
      syncGhostCards();
      if (state.hideThumbs) injectDurations();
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

  function play(m, el, keyframes, duration, fill = 'none') {
    m.anims.push(el.animate(keyframes, { id: M.ANIM_ID, duration, easing: M.EASE, fill }));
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
  // FLIPping grid, never for thumbnails, and only when all of them can (at
  // most MAX_COLLAPSE); otherwise that feature's targets all fade.
  function planRows(targets, flip) {
    const plans = targets.map(({ el, r, feature }) => {
      let p = el.parentElement;
      while (p && !p.getBoundingClientRect().width) p = p.parentElement;
      const cs = getComputedStyle(el);
      const row = !!p && r.width >= M.ROW_RATIO * p.getBoundingClientRect().width && cs.display !== 'inline';
      const collapsible = row && feature !== 'thumbs' && !(flip && el.closest('ytd-rich-grid-renderer'));
      return { el, feature, row, box: collapsible ? measureBox(el, cs) : null };
    });
    const count = {};
    for (const p of plans) if (p.box) count[p.feature] = (count[p.feature] || 0) + 1;
    return plans.map(({ el, feature, row, box }) =>
      ({ el, row, box: count[feature] > M.MAX_COLLAPSE ? null : box }));
  }

  function gridCards() {
    try { return activePage().querySelectorAll(Core.MOTION_SELECTORS.flip.join(',')); } catch (_) { return []; }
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
      const scale = changes.some(c => c.feature === 'grid') && !changes.some(c => c.feature === 'thumbs');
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
    applyThumbStyle(state.hideThumbs);
    applyHighlight();

    if (state.channelBar) {
      injectInsightCSS();
      updateInsightBar();
    } else {
      removeInsightBar();
    }

    const visualOn = state.hideShorts || state.hidePromos || state.hideThumbs
      || state.channelBar || state.gridColumns !== null;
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
    closeTools();
    resetLoad();
    const bar = document.getElementById(INSIGHT_BAR_ID);
    if (bar) bar.remove();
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
    closeTools();
    loadTook = null;
    resetLoad();
  });

  // A new page starts with the channel bar folded.
  document.addEventListener('yt-navigate-finish', () => {
    navigating = false;
    resetHealth(); // a new page visit: every feature is tried again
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
