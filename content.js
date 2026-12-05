(function () {
  'use strict';

  // Shared pure logic from lib/core.js (listed before this file in manifest.json).
  const Core = globalThis.ByteCore;

  // Injected at document_start into a page that is still loading. Firefox also
  // injects into tabs already open on install/update: those are not fresh.
  const freshLoad = document.readyState === 'loading';

  // ── Constants ─────────────────────────────────────────

  const STYLE_ID        = 'byte-style';
  const GRID_STYLE_ID   = 'byte-grid-style';
  const THUMB_STYLE_ID  = 'byte-thumb-style';
  const PROMO_STYLE_ID  = 'byte-promo-style';
  const HIGHLIGHT_STYLE_ID = 'byte-highlight';
  const INSIGHT_CSS_ID  = 'byte-insight-css';
  const INSIGHT_BAR_ID  = 'byte-insight';
  const PROCESSED_ATTR  = 'data-byte-seen';
  const DURATION_ATTR   = 'data-byte-dur';
  const GHOST_CLONE     = 'byte-ghost-clone';
  const GHOST_HIDDEN    = Core.GHOST_HIDDEN;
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
  let barBusy          = false; // the channel bar is animating: hold its re-renders
  let leaving          = false; // Start on Subscriptions redirected: this page is going away

  // ── Shorts blocking ───────────────────────────────────

  const SELECTORS = Core.SHORTS_SELECTORS;

  const CSS_RULE = Core.buildShortsCSS();

  function injectCSS() {
    if (document.getElementById(STYLE_ID)) return;
    const el = document.createElement('style');
    el.id = STYLE_ID;
    el.textContent = CSS_RULE;
    (document.head || document.documentElement).appendChild(el);
  }

  function removeCSS() {
    const el = document.getElementById(STYLE_ID);
    if (el) el.remove();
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

  // YouTube stamps skeleton rows at its own row size; keep its row count but use ours.
  function syncGhostCards() {
    const columns = state.gridColumns;
    document.querySelectorAll('ytd-rich-grid-renderer ytd-ghost-grid-renderer:not([is-shorts]) .ghost-grid').forEach(grid => {
      const cards  = grid.querySelectorAll(`.ghost-card:not(.${GHOST_CLONE})`);
      const clones = grid.querySelectorAll(`.${GHOST_CLONE}`);
      const perRow = Number(grid.closest('ytd-ghost-grid-renderer').getAttribute('items-per-row')) || cards.length || 1;
      // Grid off: no target, so every skeleton card is back and clones go.
      const target = columns === null ? cards.length : Math.ceil(cards.length / perRow) * columns;
      const extra  = Math.max(0, target - cards.length);
      cards.forEach((card, i) => card.classList.toggle(GHOST_HIDDEN, i >= target));
      for (let i = clones.length; i < extra; i++) {
        const clone = cards[0].cloneNode(true);
        clone.classList.add(GHOST_CLONE);
        grid.appendChild(clone);
      }
      for (let i = extra; i < clones.length; i++) clones[i].remove();
    });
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

  // One quiet row: summary, share meter, top repeat channels, "+N more".
  // Colours come from YouTube's own theme variables (dark fallbacks), so the
  // bar matches both of YouTube's themes. The accent appears only as a thin
  // ring on loop avatars and in the meter when the feed is a loop.
  const INSIGHT_CSS = `
    #byte-insight {
      --byte-ink: var(--yt-sys-color-baseline--text-primary, #f1f1f1);
      --byte-ink2: var(--yt-sys-color-baseline--text-secondary, #aaa);
      --byte-line: var(--yt-sys-color-baseline--outline, rgba(255,255,255,.1));
      --byte-bg: var(--yt-sys-color-baseline--base-background, #0f0f0f);
      --byte-raised: var(--yt-sys-color-baseline--additive-background, rgba(255,255,255,.1));
      --byte-ring: var(--byte-accent);
      --byte-ease: cubic-bezier(.2, .8, .2, 1);
      /* The tooltips' containing block (it sits outside .byte-ib-top's clip). */
      position: relative;
      box-sizing: border-box;
      /* Full width even where the grid's parent centres its children. */
      align-self: stretch;
      width: 100%;
      padding: 9px calc(var(--ytd-rich-grid-gutter-margin, 16px) + var(--ytd-rich-grid-item-margin, 16px) / 2);
      font: 400 13px/18px -apple-system, BlinkMacSystemFont, Inter, 'Segoe UI', Roboto, sans-serif;
      color: var(--byte-ink2);
    }
    html:not([dark]) #byte-insight {
      --byte-ring: color-mix(in srgb, var(--byte-accent) 82%, #000);
    }
    #byte-insight:empty { display: none; }

    #byte-insight .byte-ib-row {
      display: flex;
      align-items: center;
      gap: 14px;
      height: 28px;
      flex-wrap: nowrap;
    }
    #byte-insight .byte-ib-summary {
      flex: none;
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }
    #byte-insight .byte-ib-summary strong { color: var(--byte-ink); font-weight: 600; }

    #byte-insight .byte-ib-meter {
      --byte-tip-x: 36px;
      --byte-tip-y: 4px;
      flex: 0 0 72px;
      display: flex;
      height: 4px;
      border-radius: 2px;
      background: var(--byte-line);
    }
    #byte-insight .byte-ib-meter i {
      flex: 1;
      border-radius: inherit;
      background-color: var(--byte-ink2);
      opacity: .5;
      transform: scaleX(var(--byte-share, 0));
      transform-origin: left;
      transition: background-color 350ms var(--byte-ease);
    }
    #byte-insight .byte-ib-meter.is-loop i { background-color: var(--byte-ring); opacity: 1; }

    #byte-insight .byte-ib-top {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
      overflow-x: clip;
      overflow-y: visible;
      padding-inline: 4px;
      margin-inline: -4px;
    }

    /* Avatar: image and badge share one grid cell, so nothing in it is
       positioned and its tooltip escapes the row's clip. */
    #byte-insight .byte-av {
      --byte-av-size: 28px;
      --byte-tip-x: calc(var(--byte-av-size) / 2);
      --byte-tip-y: var(--byte-av-size);
      flex: none;
      display: inline-grid;
      width: var(--byte-av-size);
      height: var(--byte-av-size);
      border-radius: 50%;
      color: inherit;
      text-decoration: none;
      outline: none;
    }
    #byte-insight .byte-av > * { grid-area: 1 / 1; }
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
    #byte-insight .byte-av-ph {
      display: grid;
      place-items: center;
      font-size: 11px;
      font-weight: 600;
      color: var(--byte-ink);
    }
    #byte-insight .byte-av-loop .byte-av-img {
      box-shadow: 0 0 0 2px var(--byte-bg), 0 0 0 3.5px var(--byte-ring);
    }
    #byte-insight .byte-av:focus-visible .byte-av-img {
      box-shadow: 0 0 0 2px var(--byte-bg), 0 0 0 4px var(--byte-ink);
    }
    #byte-insight .byte-av-n {
      place-self: end end;
      margin: 0 -4px -3px 0;
      box-sizing: border-box;
      min-width: 14px;
      height: 14px;
      padding: 0 3px;
      border-radius: 7px;
      font: 600 9.5px/14px -apple-system, BlinkMacSystemFont, Inter, 'Segoe UI', Roboto, sans-serif;
      font-variant-numeric: tabular-nums;
      text-align: center;
      /* --byte-raised is translucent: layer it on the page colour. */
      background: linear-gradient(var(--byte-raised), var(--byte-raised)), var(--byte-bg);
      color: var(--byte-ink);
      box-shadow: 0 0 0 1.5px var(--byte-bg);
    }

    #byte-insight .byte-ib-more {
      flex: none;
      display: inline-flex;
      align-items: center;
      gap: 7px;
      height: 24px;
      margin: 0;
      padding: 0 10px 0 11px;
      border: 1px solid var(--byte-line);
      border-radius: 12px;
      background: transparent;
      color: var(--byte-ink2);
      font: 500 12px/1 -apple-system, BlinkMacSystemFont, Inter, 'Segoe UI', Roboto, sans-serif;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
      cursor: pointer;
      transition: background-color 150ms var(--byte-ease), color 150ms var(--byte-ease);
    }
    #byte-insight .byte-ib-more:hover { background: var(--byte-raised); color: var(--byte-ink); }
    #byte-insight .byte-ib-more:focus-visible { outline: 2px solid var(--byte-ink); outline-offset: 2px; }
    /* The pill follows aria-expanded (it flips at once); the panel follows
       data-expanded (cleared only when the fold animation ends). */
    #byte-insight .byte-ib-more .when-open,
    #byte-insight .byte-ib-more[aria-expanded="true"] .when-closed { display: none; }
    #byte-insight .byte-ib-more[aria-expanded="true"] .when-open { display: inline; }
    #byte-insight .byte-ib-more .chev {
      width: 5px;
      height: 5px;
      border-right: 1.5px solid currentColor;
      border-bottom: 1.5px solid currentColor;
      transform: translateY(-1.5px) rotate(45deg);
      transition: transform 150ms var(--byte-ease);
    }
    #byte-insight .byte-ib-more[aria-expanded="true"] .chev { transform: translateY(1.5px) rotate(225deg); }

    #byte-insight:not([data-expanded]) .byte-ib-rest { display: none; }
    #byte-insight .byte-ib-rest {
      display: flex;
      flex-direction: column;
      gap: 14px;
      padding: 14px 0 4px;
    }
    #byte-insight .byte-ib-reps {
      display: flex;
      flex-wrap: wrap;
      gap: 10px 8px;
    }
    #byte-insight .byte-ib-ones {
      display: flex;
      align-items: flex-start;
      gap: 12px;
    }
    #byte-insight .byte-ib-stack-label {
      flex: none;
      line-height: 22px;
      white-space: nowrap;
      font-size: 12px;
    }
    /* One-video channels: a dense, quiet stack that wakes up on hover. */
    #byte-insight .byte-ib-stack {
      display: flex;
      flex-wrap: wrap;
      row-gap: 6px;
      min-width: 0;
      padding-left: 6px;
    }
    #byte-insight .byte-av-s { --byte-av-size: 22px; margin-left: -6px; }
    #byte-insight .byte-av-s .byte-av-img {
      box-shadow: 0 0 0 2px var(--byte-bg);
      filter: grayscale(1);
      opacity: .75;
      transition: filter 150ms var(--byte-ease), opacity 150ms var(--byte-ease), transform 150ms var(--byte-ease);
    }
    #byte-insight .byte-av-s:hover,
    #byte-insight .byte-av-s:focus-visible { z-index: 1; }
    #byte-insight .byte-av-s:hover .byte-av-img,
    #byte-insight .byte-av-s:focus-visible .byte-av-img {
      filter: none;
      opacity: 1;
      transform: translateY(-2px);
    }
    #byte-insight .byte-av-s:focus-visible .byte-av-img {
      box-shadow: 0 0 0 2px var(--byte-bg), 0 0 0 4px var(--byte-ink);
    }

    /* Tooltips. No insets: each sits at its static position (the element's
       top-left corner) and is moved below it, centred. */
    #byte-insight [data-byte-tip]::after {
      content: attr(data-byte-tip);
      position: absolute;
      z-index: 2100;
      transform: translate(calc(var(--byte-tip-x, 0px) - 50%), calc(var(--byte-tip-y, 0px) + 8px));
      padding: 5px 8px;
      border-radius: 6px;
      background: rgba(28, 28, 28, .94);
      color: #fff;
      box-shadow: 0 0 0 1px rgba(255, 255, 255, .08), 0 4px 14px rgba(0, 0, 0, .25);
      font: 500 12px/16px -apple-system, BlinkMacSystemFont, Inter, 'Segoe UI', Roboto, sans-serif;
      white-space: nowrap;
      pointer-events: none;
      opacity: 0;
      transition: opacity 120ms var(--byte-ease);
    }
    #byte-insight [data-byte-tip]:hover::after,
    #byte-insight [data-byte-tip]:focus-visible::after { opacity: 1; }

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

  function collectChannelData() {
    const map = new Map();
    activePage().querySelectorAll('ytd-rich-item-renderer').forEach(card => {
      if (card.querySelector('ytm-shorts-lockup-view-model')) return;
      if (state.hidePromos && card.closest(PROMO_SELECTORS)) return;
      const links = [...card.querySelectorAll('a[href^="/@"]')];
      if (!links.length) return;
      // The first link may be the avatar, with no text: prefer one that has a
      // name, and fall back to the handle only when none does.
      const channelLink = links.find(a => a.textContent.trim()) || links[0];
      const href = channelLink.getAttribute('href').split('?')[0];
      const name = channelLink.textContent.trim() || channelHandle(href);
      const avatarImg = card.querySelector('yt-avatar-shape img');
      const avatarSrc = avatarImg?.src || '';
      if (!map.has(href)) map.set(href, { name, href, avatarSrc, count: 0 });
      map.get(href).count++;
    });
    return [...map.values()].sort((a, b) => b.count - a.count);
  }

  // Sets a custom property on the bar only when it changes. A new accent
  // re-tints the ring and meter over 350ms instead of re-rendering.
  function setBarProperty(bar, name, value) {
    if (bar.style.getPropertyValue(name) !== value) bar.style.setProperty(name, value);
  }

  // The expanded state lives on the bar, not in its HTML. No-op writes skipped.
  function syncPill(bar) {
    const pill = bar.querySelector('.byte-ib-more');
    const value = String(insightExpanded);
    if (pill && pill.getAttribute('aria-expanded') !== value) pill.setAttribute('aria-expanded', value);
  }

  function syncExpanded(bar) {
    if (bar.hasAttribute('data-expanded') !== insightExpanded) bar.toggleAttribute('data-expanded', insightExpanded);
    syncPill(bar);
  }

  function onInsightClick(e) {
    if (!(e.target instanceof Element) || !e.target.closest('.byte-ib-more')) return;
    if (insightExpanded) foldInsight(e.currentTarget); else unfoldInsight(e.currentTarget);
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
    const channels = getChannels();

    let bar = document.getElementById(INSIGHT_BAR_ID);
    if (!bar) {
      bar = document.createElement('div');
      bar.id = INSIGHT_BAR_ID;
      bar.addEventListener('click', onInsightClick);
      contentsEl.parentNode.insertBefore(bar, contentsEl);
      insightKey = '';
    } else if (bar.parentNode !== contentsEl.parentNode || bar.nextElementSibling !== contentsEl) {
      // Each browse page is its own element and earlier ones stay, hidden:
      // follow the grid of the page being shown. Moved only when misplaced.
      contentsEl.parentNode.insertBefore(bar, contentsEl);
    }

    const stat = Core.loopStat(channels.map(ch => ch.count));
    setBarProperty(bar, '--byte-accent', Core.paletteFor(settings.accent).accent);
    setBarProperty(bar, '--byte-share', stat ? String(Math.round(stat.topShare * 1000) / 1000) : '0');

    // Writing the bar re-triggers our own MutationObserver. Skip no-op writes or
    // it rebuilds every tick and keeps resetting YouTube's hover previews.
    const html = Core.buildInsightHTML(channels, stat);
    if (html !== insightKey) {
      const active = document.activeElement;
      const pillFocused = !!active && bar.contains(active) && active.matches('.byte-ib-more');
      insightKey = html;
      bar.innerHTML = html;
      if (pillFocused) bar.querySelector('.byte-ib-more')?.focus({ preventScroll: true });
    }
    syncExpanded(bar);
  }

  // ── Feed memory ───────────────────────────────────────
  // The last feed BYTE measured, for the popup's channel-share face. Local only.

  let feedMemory = null; // what this tab last wrote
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
    if (leaving || navigating) return;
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
    if (leaving || !page || activePage() !== page) return;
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
      let walked = null;
      const getChannels = () => walked || (walked = collectChannelData());
      if (state.channelBar && !barBusy) updateInsightBar(getChannels);
      syncGhostCards();
      if (state.hideThumbs) injectDurations();
      rememberFeed(getChannels);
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
    if (leaving) return; // the redirect is under way (yt-navigate-finish can still fire)
    // A change during phase B (e.g. + + on the stepper): the cards' rects now
    // include the running FLIP, so the next FLIP starts where they are seen.
    let seen = null;
    if (trigger === 'storage' && motion && !motion.commit) {
      try { seen = cardRects(); } catch (_) { /* start from the layout */ }
    }
    settleMotion();
    const target = Core.effectiveState(settings, { comparing });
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

  // Channel bar panel: unfold expands it, fold collapses it and then hides it.
  // The pill flips at once; barBusy holds re-renders while the panel moves.
  function unfoldInsight(bar) {
    settleMotion();
    insightExpanded = true;
    syncExpanded(bar);
    try {
      const panel = bar.querySelector('.byte-ib-rest');
      if (!panel || !canAnimate()) return;
      const m = startMotion(null);
      m.bar = true;
      play(m, panel, Core.expandKeyframes(measureBox(panel)), M.UNFOLD_MS);
      endMotion(m, M.UNFOLD_MS + 32);
    } catch (_) {
      settleMotion();
    }
  }

  function foldInsight(bar) {
    const panel = bar.querySelector('.byte-ib-rest');
    let box = null;
    // Measured before settling: a fold during the unfold starts at the height seen.
    try { if (panel && canAnimate()) box = measureBox(panel); } catch (_) {}
    settleMotion();
    insightExpanded = false;
    try {
      if (!box) { syncExpanded(bar); return; }
      syncPill(bar);
      const m = startMotion(() => syncExpanded(bar));
      m.bar = true;
      play(m, panel, Core.collapseKeyframes(box), M.FOLD_MS, 'forwards');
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
  }

  function removeInsightBar() {
    const bar = document.getElementById(INSIGHT_BAR_ID);
    if (bar) bar.remove();
    insightKey = '';
  }

  let startChecked = false; // the redirect is decided once, on the page's first read

  function readAndApply(trigger) {
    chrome.storage.local.get(null, data => {
      settings = Core.readSettings(data);
      if (!startChecked) {
        startChecked = true;
        if (startOnSubscriptions()) return; // leaving this page: apply nothing to it
      }
      applyAll(trigger);
    });
  }

  // A fresh visit to the bare home page opens Subscriptions instead. Decided
  // once per page load (the navigation entry's type never changes during SPA
  // navigation); a failure anywhere means no redirect. Returns true when it redirected.
  function startOnSubscriptions() {
    try {
      if (!Core.effectiveState(settings).startSubs) return false;
      const nav = performance.getEntriesByType('navigation')[0];
      if (Core.shouldStartOnSubs({
        startSubs: true,
        hostname: location.hostname,
        pathname: location.pathname,
        search: location.search,
        hash: location.hash,
        navType: nav && nav.type,
        signedIn: Core.hasAuthCookie(document.cookie),
        freshLoad,
      })) {
        location.replace('/feed/subscriptions');
        leaving = true;
        return true;
      }
    } catch (_) { /* fail safe: stay where we are */ }
    return false;
  }

  function init() {
    readAndApply('init');
  }

  // byte_count and byte_feed_memory change on their own, so they must not trigger a re-apply.
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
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
      sendResponse({ sessionBlocked, page, channelCounts, hidden: hiddenCounts(), channel });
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
