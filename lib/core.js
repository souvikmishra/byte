// Pure logic shared by content.js and the unit tests. No DOM, no chrome.* calls.
//
// Loaded two ways, with no build step:
// - In the extension, manifest.json lists it before content.js, so both run in
//   the same content-script world and content.js reads `ByteCore`.
// - In Node (`npm test`), it is require()'d and returns the same object.
(function (root) {
  'use strict';

  const GRID_MAX     = 15; // the owner's limit (KIV-43)
  const GRID_MIN     = 3;

  const STORAGE = {
    HIDE_SHORTS: 'byte_hide_shorts',
    PAUSED:      'byte_paused',
    CHANNEL_BAR: 'byte_channel_bar',
    ACCENT:      'byte_accent',
    THEME:       'byte_theme',
    COUNT:       'byte_count',
    GRID:        'byte_grid_columns',
    LIST_VIEW:   'byte_list_view',
    CALM_TITLES: 'byte_calm_titles',
    // Hide thumbnails became List view (KIV-68). Read, never written: whoever
    // had it on gets List view until they choose otherwise.
    HIDE_THUMBS: 'byte_hide_thumbs',
    HIDE_PROMOS: 'byte_hide_promos',
    MINIPLAYER:  'byte_miniplayer',
    // Not a setting: the last feed BYTE measured, kept locally for the popup.
    FEED_MEMORY: 'byte_feed_memory',
  };

  const PALETTES = [
    { id: 'lime',      name: 'Lime',      accent: '#C6F135', onAccent: '#141414' },
    { id: 'cobalt',    name: 'Cobalt',    accent: '#3D5AFE', onAccent: '#FFFFFF' },
    { id: 'tangerine', name: 'Tangerine', accent: '#FF7A1A', onAccent: '#1A1208' },
    { id: 'violet',    name: 'Violet',    accent: '#8B5CF6', onAccent: '#FFFFFF' },
    { id: 'sky',       name: 'Sky',       accent: '#38BDF8', onAccent: '#0B1720' },
    { id: 'mint',      name: 'Mint',      accent: '#2DD4A7', onAccent: '#0C1A15' },
    { id: 'forest',    name: 'Forest',    accent: '#12834F', onAccent: '#FFFFFF' },
    { id: 'sunflower', name: 'Sunflower', accent: '#FFC93C', onAccent: '#1A1405' },
    { id: 'bubblegum', name: 'Bubblegum', accent: '#FF6FB5', onAccent: '#1F0A14' },
    { id: 'magenta',   name: 'Magenta',   accent: '#C026D3', onAccent: '#FFFFFF' },
    { id: 'lilac',     name: 'Lilac',     accent: '#C4B5FD', onAccent: '#17122B' },
    { id: 'cocoa',     name: 'Cocoa',     accent: '#A0643C', onAccent: '#FFFFFF' },
  ].map(p => Object.freeze(p));
  const DEFAULT_ACCENT = 'lime';

  // Popup-only: 'system' follows the OS, the others force a scheme.
  const THEMES = Object.freeze(['system', 'light', 'dark']);
  const DEFAULT_THEME = 'system';

  function paletteFor(id) {
    return PALETTES.find(p => p.id === id) || PALETTES[0];
  }

  // Storage values -> runtime settings. Missing or corrupt values fall back to the defaults.
  function readSettings(data) {
    data = data || {};
    const grid = data[STORAGE.GRID];
    return {
      hideShorts:  data[STORAGE.HIDE_SHORTS] !== false,
      paused:      data[STORAGE.PAUSED] === true,
      calmTitles:  data[STORAGE.CALM_TITLES] === true,
      channelBar:  data[STORAGE.CHANNEL_BAR] !== false,
      accent:      PALETTES.some(p => p.id === data[STORAGE.ACCENT]) ? data[STORAGE.ACCENT] : DEFAULT_ACCENT,
      theme:       THEMES.includes(data[STORAGE.THEME]) ? data[STORAGE.THEME] : DEFAULT_THEME,
      gridColumns: Number.isInteger(grid) && grid >= GRID_MIN ? Math.min(grid, GRID_MAX) : GRID_MIN,
      listView:    typeof data[STORAGE.LIST_VIEW] === 'boolean' ? data[STORAGE.LIST_VIEW] : data[STORAGE.HIDE_THUMBS] === true,
      hidePromos:  data[STORAGE.HIDE_PROMOS] !== false,
      miniplayer:  data[STORAGE.MINIPLAYER] !== false,
    };
  }

  // What is actually applied to the page. Pause and compare turn the visual
  // features off; only pause turns off behaviour (the mini player).
  function effectiveState(settings, { comparing = false } = {}) {
    const off = settings.paused || comparing;
    return {
      hideShorts:  !off && settings.hideShorts,
      hidePromos:  !off && settings.hidePromos,
      listView:    !off && settings.listView,
      // List view hides the pictures everywhere (search too); the rows are
      // only for feeds. Apart, so a page whose rows failed keeps them hidden.
      hideThumbs:  !off && settings.listView,
      calmTitles:  !off && settings.calmTitles,
      channelBar:  !off && settings.channelBar,
      // A list has no videos per row; the saved number waits for the grid.
      gridColumns: off || settings.listView ? null : settings.gridColumns,
      miniplayer:  !settings.paused && settings.miniplayer,
    };
  }

  // ── Shorts blocking ───────────────────────────────────

  // Each entry is hidden with CSS and counted as "blocked".
  const SHORTS_SELECTORS = [
    'ytd-reel-shelf-renderer',
    'ytd-rich-shelf-renderer:has(ytm-shorts-lockup-view-model)',
    'ytd-rich-section-renderer:has(ytd-reel-shelf-renderer)',
    'ytd-rich-section-renderer:has(ytm-shorts-lockup-view-model)',
    // Search-result shelves ("Shorts" header + "Show more"). The tag is generic,
    // so only hide the ones that hold Shorts cards.
    'grid-shelf-view-model:has(ytm-shorts-lockup-view-model-v2)',
    'grid-shelf-view-model:has(ytm-shorts-lockup-view-model)',
    'ytm-shorts-lockup-view-model-v2',
    'ytm-shorts-lockup-view-model',
    'ytd-guide-entry-renderer:has(a[href^="/shorts"], a[title="Shorts"])',
    'ytd-mini-guide-entry-renderer:has(a[href^="/shorts"], a[title="Shorts"])',
    'ytd-shorts',
    'ytd-rich-item-renderer:has(a[href*="/shorts/"])',
    'ytd-video-renderer:has(a[href*="/shorts/"])',
    'ytd-compact-video-renderer:has(a[href*="/shorts/"])',
    'ytd-grid-video-renderer:has(a[href*="/shorts/"])',
    'yt-chip-cloud-chip-renderer:has([title="Shorts"])',
    '[overlay-style="SHORTS"]',
  ];

  function buildShortsCSS() {
    return SHORTS_SELECTORS.join(',\n') + ' { display: none !important; }';
  }

  // ── Promo sections ────────────────────────────────────

  // Hidden via CSS only and kept out of SHORTS_SELECTORS so they don't count as blocked.
  //
  // YouTube uses the same banner element for things that aren't promos, so
  // banners are hidden one by one, by their exact title (KIV-64). YouTube
  // copies the title into aria-label on the picture and on the heading
  // (checked in its code, 23 Dec 2026); either one is enough.
  const PROMO_BANNER = 'ytd-statement-banner-renderer';
  const PROMO_BANNER_TITLES = [
    '2 months of ad-free holiday videos',
  ];

  const PROMO_SELECTORS = [
    ...PROMO_BANNER_TITLES.map(t => `ytd-rich-section-renderer:has(${PROMO_BANNER} :is(#tile-container, #dynamic-title > div)[aria-label="${t}"])`),
    'ytd-rich-section-renderer:has(ytd-brand-video-shelf-renderer)',
    'ytd-rich-section-renderer:has(ytd-chips-shelf-with-video-shelf-renderer)',
    'ytd-rich-section-renderer:has(ytd-brand-video-singleton-renderer)',
    'ytd-brand-video-shelf-renderer',
    'ytd-brand-video-singleton-renderer',
    // YouTube Playables shelves on feeds; scoped so regular video shelves stay visible.
    'ytd-rich-section-renderer:has(ytd-mini-game-card-view-model)',
    'ytd-rich-section-renderer:has(mini-game-card-view-model)',
    'ytd-rich-section-renderer:has(a[href^="/playables"])',
    'ytd-rich-shelf-renderer:has(ytd-mini-game-card-view-model)',
    'ytd-rich-shelf-renderer:has(mini-game-card-view-model)',
    'ytd-rich-shelf-renderer:has(a[href^="/playables"])',
  ];

  // Text that is exactly one of PROMO_BANNER_TITLES (spacing aside): the same
  // boundary as the selector, so a banner left alone on purpose never counts.
  function isPromoBannerTitle(text) {
    return PROMO_BANNER_TITLES.includes(String(text || '').replace(/\s+/g, ' ').trim());
  }

  // ── Grid density ──────────────────────────────────────

  // How YouTube marks a grid card: classes on current pages, attributes on
  // older ones; it still serves the styles for both (checked live, 25 Dec 2026).
  const GRID_CARD_MARKS = {
    flush:       ':is(.ytdRichItemRendererNoGutterMargins, [no-gutter-margins])',
    firstColumn: ':is(.ytdRichItemRendererNoFirstColumnMargin, [is-in-first-column])',
    // Grids with margins of their own. Excluded one by one: each :not() adds
    // the weight that beats YouTube's Home card rule, whatever the order.
    compactGrid: ':is(.ytdRichItemRendererIsCompactGrid, [is-compact-grid])',
    shortsGrid:  ':is(.ytdRichItemRendererIsShortsGrid, [is-shorts-grid])',
  };

  function buildGridCSS(n) {
    const M = GRID_CARD_MARKS;
    const card = 'ytd-rich-grid-renderer #contents > ytd-rich-item-renderer';
    return `
      ytd-rich-grid-renderer {
        --ytd-rich-grid-items-per-row: ${n} !important;
        --ytd-rich-grid-slim-items-per-row: ${n} !important;
        --ytd-rich-grid-item-min-width: 0px !important;
      }
      ytd-rich-grid-renderer #contents > ytd-continuation-item-renderer {
        flex-basis: 100%;
      }

      /* YouTube flags first-column items using its own row size, which zeroes the
         left margin mid-row in flush grids. Give every item the same footprint. */
      ${card}${M.flush}:not(${M.compactGrid}):not(${M.shortsGrid}),
      ytd-rich-grid-renderer:has(#contents > ytd-rich-item-renderer${M.flush}) .${GHOST_CARD} {
        margin-left: 0;
        margin-right: var(--ytd-rich-grid-item-margin);
      }
      ${card}${M.firstColumn}:not(${M.flush}):not(${M.compactGrid}):not(${M.shortsGrid}) {
        margin-left: calc(var(--ytd-rich-grid-item-margin) / 2);
      }

      #home-container-media {
        grid-template-columns: repeat(${n}, minmax(0, 1fr)) !important;
      }
      /* Hide an incomplete last row of the first-load skeleton. */
      #home-container-media > :nth-child(${n}n + ${n + 1}):nth-last-child(-n + ${n - 1}),
      #home-container-media > :nth-child(${n}n + ${n + 1}):nth-last-child(-n + ${n - 1}) ~ * {
        display: none;
      }
    `;
  }

  // ── List view (KIV-68) ────────────────────────────────
  // One row per video: title, channel, length, views, age (the Ledger, approved
  // in design/reviews round 24), under a header with the columns' names. CSS only: YouTube's card is laid out again with
  // display: contents, nothing is moved. Checked live, 25 Dec 2026: the length
  // badge and the watched bar sit beside the picture inside the picture's
  // link, so the link stays and only the picture goes. YouTube starts no hover
  // preview on a card laid out like this (it does in the grid), so none is blocked.
  const LIST_ROW_PX = 48;
  const LIST_SELECTORS = Object.freeze({
    contents: 'ytd-rich-grid-renderer > #contents',
    // A feed's own cards, and those of a shelf in it ("Most relevant"). Shorts
    // cards have no lockup and keep YouTube's layout.
    card: 'ytd-rich-grid-renderer > #contents ytd-rich-item-renderer',
    lockup: '.ytLockupViewModelHost',
    title: 'h3',
    length: '.ytBadgeShapeText',
    watched: '.ytThumbnailOverlayProgressBarHostWatchedProgressBarSegment',
  });
  const LEFT_ATTR = 'data-byte-left'; // on the length badge: "9m left", "Watched"
  const CELL_ATTR = 'data-byte-cell'; // on views and age: "4.1M", "2d"
  const LIST_HEAD_ID = 'byte-list-head';
  const LIST_HEAD = Object.freeze(['Title', 'Channel', 'Length', 'Views', 'Age']);
  const DONE_ATTR = 'data-byte-done'; // on the card: watched to the end

  const SKELETON = 'rgba(128, 128, 128, .22)'; // YouTube's loading grey, light and dark

  // Every declaration is !important: YouTube's own rules come and go.
  const important = css => css.replace(/(:\s[^;{}]+);/g, '$1 !important;');

  function buildListCSS() {
    const S = LIST_SELECTORS;
    const card = S.card, host = `${card} ${S.lockup}`;
    const row = `${host} .ytContentMetadataViewModelMetadataRow`, text = '.ytContentMetadataViewModelMetadataText';
    const link = `${host} a.ytLockupViewModelContentImage`, pic = `${link} .ytThumbnailViewModelImage`;
    const on = ':is(:hover, :has(a:focus-visible, button:focus-visible))';
    const badge = `${link} badge-shape`, menu = `${host} .ytLockupMetadataViewModelMenuButton`;
    const edge = 'calc(var(--ytd-rich-grid-gutter-margin, 16px) + var(--ytd-rich-grid-item-margin, 16px) / 2 - 12px)';
    const ink = 'var(--yt-sys-color-baseline--text-primary, #f1f1f1)', ink2 = 'var(--yt-sys-color-baseline--text-secondary, #aaa)';
    const line = 'var(--yt-sys-color-baseline--outline, rgba(255, 255, 255, .1))';
    // Header, rows and loading rows share their columns:
    // title, channel, length, views, age, menu.
    const head = `#${LIST_HEAD_ID} > div`, loading = '#home-container-media > .rich-grid-media-skeleton', ghost = `.${GHOST_LIST} > div`;
    const all = [host, head, loading, ghost].join(', ');
    const cell = `${row} > ${text}`;
    const views = `${row}:only-child > ${text}:nth-last-child(3):not(:first-child, :has(a)), ${row}:nth-child(2) > ${text}:nth-last-child(3):not(:has(a))`;
    const own = 'ytd-browse[page-subtype="channels"]';
    return important(`
      /* The list lines up with the channel bar's text; rows reach 12px past it. */
      ${S.contents} { display: flex; flex-flow: column nowrap; align-items: stretch; align-self: stretch; box-sizing: border-box; width: auto; max-width: none; margin: 0 ${edge}; container: byte-list / inline-size; }
      ${S.contents} > * { flex: none; }
      #${LIST_HEAD_ID} { display: block; align-self: stretch; box-sizing: border-box; margin: 0 ${edge}; container: byte-list / inline-size; }
      ${all} { box-sizing: border-box; display: grid; grid-template-columns: minmax(0, 1fr) minmax(176px, 20%) 92px 96px 64px 36px; align-items: center; gap: 0 20px; padding: 0 12px; }
      #${LIST_HEAD_ID} + #contents { padding-top: 0; }
      ${head} { height: 36px; font: 400 12px/16px Roboto, Arial, sans-serif; color: ${ink2}; box-shadow: inset 0 -1px ${line}; }
      ${head} > :nth-child(n + 3) { text-align: right; }
${LIST_HEAD.map((_, i) => `      ${head} > :nth-child(${i + 1}) { grid-column: ${i + 1}; }`).join('\n')}
      ${S.contents} ytd-rich-shelf-renderer:has(${S.lockup}) #contents { display: block; width: auto; margin: 0; }
      ${S.contents} > ytd-rich-section-renderer { box-sizing: border-box; padding: 0 12px; }
      ${S.contents} > ytd-rich-section-renderer:has(${S.lockup}) { padding: 0; }
      ${S.contents} > ytd-rich-section-renderer:has(${S.lockup}) #rich-shelf-header { margin: 0 0 16px; padding: 0 12px; }
      ${card}:has(${S.lockup}) { display: block; box-sizing: border-box; width: auto; max-width: none; margin: 0; padding: 0; position: relative; isolation: isolate; box-shadow: inset 0 -1px ${line}; }
      ${card}:has(${S.lockup})[hidden] { display: none; }
      /* A card YouTube draws some other way: its usual size, not the row's. */
      ${S.contents} > ytd-rich-item-renderer:not(:has(${S.lockup})) { width: min(100%, 360px); margin: 16px 12px; }
      ${card}:has(${S.lockup})${on} { background: color-mix(in srgb, ${ink} 5%, transparent); }
      ${card} yt-lockup-view-model { display: block; width: 100%; padding: 0; margin: 0; }
      ${host} { grid-template-rows: minmax(${LIST_ROW_PX}px, auto); width: 100%; max-width: none; min-height: 0; margin: 0; }
      ${host} > *, ${link} > *, ${link} yt-thumbnail-view-model > *, ${link} yt-collections-stack > div > *, ${link} yt-thumbnail-bottom-overlay-view-model > *, ${row}, ${row} > * { display: none; }
      ${link}, ${link} > yt-thumbnail-view-model, ${link} > yt-collection-thumbnail-view-model, ${link} yt-collections-stack, ${link} yt-collections-stack > div, ${link} yt-collections-stack > div > yt-thumbnail-view-model,
      ${host} > .ytLockupViewModelMetadata, ${host} yt-lockup-metadata-view-model, ${host} .ytLockupMetadataViewModelTextContainer, ${host} .ytLockupMetadataViewModelMetadata, ${host} yt-content-metadata-view-model, ${row} { display: contents; }
      ${host} .ytLockupMetadataViewModelAvatar { display: none; }

      /* Title. Its link covers the row, so a click anywhere opens the video. */
      ${host} h3 { grid-area: 1 / 1; z-index: 1; display: block; margin: 0; padding: 13px 88px 13px 0; }
      ${host} h3 a { display: block; max-height: none; padding: 0; overflow: visible; -webkit-line-clamp: none; font-size: 14px; line-height: 20px; font-weight: 500; text-wrap: pretty; overflow-wrap: anywhere; color: ${ink}; }
      ${host} h3 a::after { content: ""; position: absolute; inset: 0; }
      ${card}[${DONE_ATTR}] h3 a { color: ${ink2}; font-weight: 400; }

      /* Channel: the first thing on the first line, when it isn't the only one. */
      ${row}:first-child > ${text}:first-child { grid-area: 1 / 2; display: block; }
      /* A channel's own page: every row would say the same. */
      ${own} ${row}:first-child > ${text}:first-child, ${own} ${head} > :nth-child(2) { display: none; }
      ${own} :is(${all}) { grid-template-columns: minmax(0, 1fr) 0 92px 96px 64px 36px; }
      /* Views, and age at the end of the same line. Cards put them on one line or two. */
      ${views} { grid-area: 1 / 4; display: block; text-align: right; }
      ${row}:only-child > ${text}:last-child:not(:has(a)), ${row}:nth-child(2) > ${text}:last-child:not(:has(a)) { grid-area: 1 / 5; display: block; text-align: right; }
      ${cell} { min-width: 0; font-size: 14px; line-height: 20px; color: ${ink2}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-variant-numeric: tabular-nums; }
      ${cell}:last-child:not(:has(a)) { white-space: normal; }
      ${cell}[${CELL_ATTR}] { font-size: 0; line-height: 0; white-space: nowrap; }
      ${cell}[${CELL_ATTR}]::after { content: attr(${CELL_ATTR}); display: block; font-size: 14px; line-height: 20px; }
      /* No views and no age ("Premieres 27 Dec"): both columns. Live: how many watch. */
      ${card}:not(:has(.ytBadgeShapeThumbnailLive)) ${S.lockup} .ytContentMetadataViewModelMetadataRow:only-child:not(:has(.ytContentMetadataViewModelLeadingIcon)) > ${text}:last-child:not([${CELL_ATTR}], :has(a), :first-child) { grid-column: 4 / 6; }
      ${card}:has(.ytBadgeShapeThumbnailLive) ${S.lockup} .ytContentMetadataViewModelMetadataRow:last-child > ${text}:last-child:not(:has(a)) { grid-area: 1 / 4; white-space: nowrap; }
      ${row} a, ${menu} { position: relative; z-index: 2; }
      /* "Members only" and the like: under the title. */
      ${row} > :is(badge-shape, yt-badge-view-model) { grid-area: 2 / 1; display: block; justify-self: start; margin: -8px 0 12px; }

      /* Length, or how much is left. */
      ${link} yt-thumbnail-bottom-overlay-view-model, ${link} yt-thumbnail-overlay-badge-view-model { grid-area: 1 / 3; display: block; position: static; width: auto; min-width: 0; height: auto; margin: 0; padding: 0; background: none; text-align: right; }
      ${link} .ytThumbnailBottomOverlayViewModelBadgeContainer { display: block; position: static; margin: 0; padding: 0; }
      ${badge} { display: block; height: auto; margin: 0; padding: 0; background: none; }
      ${badge} .ytBadgeShapeText { font-size: 14px; line-height: 20px; font-weight: 400; letter-spacing: 0; color: ${ink2}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-variant-numeric: tabular-nums; }
      ${badge} .ytBadgeShapeIcon { display: none; }
      ${badge}.ytBadgeShapeThumbnailLive .ytBadgeShapeText { font-size: 12px; font-weight: 500; color: var(--yt-spec-static-brand-red, #ff4e45); }
      ${badge} .ytBadgeShapeText[${LEFT_ATTR}] { font-size: 0; line-height: 0; }
      ${badge} .ytBadgeShapeText[${LEFT_ATTR}]::after { content: attr(${LEFT_ATTR}); display: block; font-size: 14px; line-height: 20px; color: ${ink}; }
      ${card}[${DONE_ATTR}] .ytBadgeShapeText[${LEFT_ATTR}]::after { color: ${ink2}; }

      /* The picture, in the row you point at. */
      ${pic} { grid-area: 1 / 1; display: block; position: static; transform: none; justify-self: end; box-sizing: border-box; width: 72px; height: 40px; margin: 0; padding: 0; border-radius: 5px; overflow: hidden; visibility: hidden; pointer-events: none; }
      ${pic} img { width: 100%; height: 100%; object-fit: cover; }
      ${card}${on} ${S.lockup} a.ytLockupViewModelContentImage .ytThumbnailViewModelImage { visibility: visible; }

      ${menu} { grid-area: 1 / 6; inset: 0; display: flex; justify-content: flex-end; width: auto; margin: 0 -8px 0 0; opacity: 0; }
      ${card}${on} .ytLockupMetadataViewModelMenuButton { opacity: 1; }
      @media (hover: none) { ${menu} { opacity: 1; } }
      @container byte-list (max-width: 844px) {
        ${all} { grid-template-columns: minmax(0, 1fr) 112px 76px 92px 48px 36px; gap: 0 12px; }
        ${own} :is(${all}) { grid-template-columns: minmax(0, 1fr) 0 76px 92px 48px 36px; }
      }
      @container byte-list (max-width: 600px) {
        ${all} { grid-template-columns: minmax(0, 1fr) 88px 60px 0 48px 28px; gap: 0 8px; }
        ${own} :is(${all}) { grid-template-columns: minmax(0, 1fr) 0 60px 0 48px 28px; }
        ${host} h3 { padding-right: 0; }
        ${pic}, ${views}, ${head} > :nth-child(4), ${ghost} > :nth-child(4), ${loading}::after { display: none; }
      }

      /* Loading: the same rows and columns, not picture cards. First the page's
         own skeleton, its five boxes laid out as cells; then load-more's. */
      #home-container-skeleton { container-name: byte-list; }
      #home-container-media { display: block; max-width: none; margin: 18px 12px 0; padding: 0; }
      #home-container-media::before { content: ""; display: block; height: 36px; box-shadow: inset 0 -1px ${SKELETON}; }
      ${loading}, ${ghost} { width: auto; max-width: none; height: ${LIST_ROW_PX}px; margin: 0; box-shadow: inset 0 -1px ${SKELETON}; }
      ${loading} :is(.video-details, .details, .details-text-shell) { display: contents; }
      ${loading} .rich-thumbnail::before { display: none; }
      ${loading}::after { content: ""; }
      ${loading} :is(.rich-video-title, .rich-video-meta, .rich-thumbnail, .channel-avatar), ${loading}::after, ${ghost} > i { grid-row: 1; display: block; box-sizing: border-box; height: 12px; margin: 0; padding: 0; border-radius: 3px; background: ${SKELETON}; }
      ${loading} .rich-video-title { grid-column: 1; width: 58%; }
      ${loading}:nth-child(3n + 1) .rich-video-title { width: 44%; }
      ${loading}:nth-child(4n + 2) .rich-video-title { width: 70%; }
      ${loading}:nth-child(5n + 3) .rich-video-title { width: 50%; }
      ${loading} .rich-video-meta, ${ghost} > :nth-child(2) { grid-column: 2; width: 110px; max-width: 100%; }
      ${loading} .rich-thumbnail, ${ghost} > :nth-child(3) { grid-column: 3; justify-self: end; width: 36px; }
      ${loading}::after, ${ghost} > :nth-child(4) { grid-column: 4; justify-self: end; width: 32px; }
      ${loading} .channel-avatar, ${ghost} > :nth-child(5) { grid-column: 5; justify-self: end; width: 22px; }
      ${own} ${ghost} > :nth-child(2) { display: none; }
      .${GHOST_BLOCK}.${GHOST_LIST} { display: block; }
    `);
  }

  // The length column for a video you started: `seconds` long, `percent`
  // watched. null = nothing to say: the length stays.
  const WATCHED_PERCENT = 95; // YouTube's own bar rarely ends at 100
  function timeLeft(seconds, percent) {
    if (!(seconds > 0) || !(percent > 0)) return null;
    if (percent >= WATCHED_PERCENT) return 'Watched';
    const min = Math.max(1, Math.round(seconds * (1 - percent / 100) / 60));
    return min < 60 ? `${min}m left` : `${Math.floor(min / 60)}h ${min % 60}m left`;
  }

  // Views and age as the columns show them, whatever YouTube wrote: "2d ago",
  // "Streamed 2 days ago" -> "2d"; "1.2M views" -> "1.2M",
  // and for a live video, whose length column says LIVE, "1.2K watching" ->
  // "1.2K". null = as it is.
  const SHORT_UNITS = Object.freeze({ s: 's', m: 'm', h: 'h', d: 'd', w: 'w', mo: 'mo', y: 'y' });
  function listCell(text) {
    const t = String(text || '').replace(/\s+/g, ' ').trim();
    const day = /^(?:\p{L}+ )?(today|yesterday)$/iu.exec(t);
    if (day) return day[1][0].toUpperCase() + day[1].slice(1).toLowerCase();
    const age = /^(?:\p{L}+ )?(\d+) ?([a-z]+) ago$/iu.exec(t);
    if (age) {
      const word = age[2].toLowerCase(), unit = SHORT_UNITS[/^mo/.test(word) ? 'mo' : word[0]];
      return unit ? age[1] + unit : null;
    }
    const views = /^([\d.,]+ ?[KMB]?) (?:views?|watching)$/i.exec(t);
    return views ? views[1] : null;
  }

  // ── Load-more skeletons (KIV-11) ───────────────────────
  // At the end of a rich grid, YouTube's load-more element holds skeleton
  // cards counted for YouTube's own row length, on a row of their own, so a
  // part-filled last row looks like a skipped row. Where BYTE sets the grid,
  // it shows its own block in that element instead: copies of YouTube's
  // skeleton card, first invisible spacers for the cards already on the last
  // row, then skeletons to finish it, then one full row. The element is pulled
  // up by the last row's height, so the block starts on that row.
  //
  // Checked in YouTube's code (20 Dec 2026): the grid adds and removes cards by
  // child index in #contents, so nothing is ever added there; the skeleton list
  // is a reactive list keyed by index, so nothing is added there either; and
  // the load-more element must keep its box, since YouTube loads the next batch
  // when it comes into view.
  const GHOST_SELECTORS = {
    continuation: 'ytd-rich-grid-renderer #contents > ytd-continuation-item-renderer',
    holder:       '#ghost-cards',
    host:         'ytd-ghost-grid-renderer',
    shortsHost:   '[is-shorts], .ytdGhostGridRendererIsShorts',
    card:         'ytd-rich-item-renderer',
  };
  const GHOST_BLOCK  = 'byte-ghosts';
  const GHOST_CARD   = 'byte-ghost-card';
  const GHOST_SPACER = 'byte-ghost-spacer';
  const GHOST_ATTR   = 'data-byte-ghost';
  const GHOST_LIST   = 'byte-ghosts-list'; // the block in List view: thin rows
  // Title widths (%) of the list's loading rows: about a screen of them.
  const GHOST_ROWS   = Object.freeze([62, 44, 71, 50, 58, 39, 66, 47, 73, 52, 60, 42]);

  // partial: cards on the grid's last row. A full row, or none, gets one full
  // row of skeletons.
  function ghostPlan({ partial, columns }) {
    if (!Number.isInteger(columns) || columns < 1) return null;
    const p = Number.isInteger(partial) && partial > 0 && partial < columns ? partial : 0;
    return { spacers: p, ghosts: p ? 2 * columns - p : columns };
  }

  // pulls: the last row's height in px for each pulled load-more element.
  function buildGhostCSS(pulls) {
    const S = GHOST_SELECTORS;
    const px = [...new Set(pulls.map(Math.round).filter(n => Number.isFinite(n) && n > 0))].sort((a, b) => a - b);
    let css = `
      ${S.holder}:has(> .${GHOST_BLOCK}) > ${S.host} { display: none; }
      .${GHOST_BLOCK} .${GHOST_SPACER} { visibility: hidden; }`;
    for (const n of px) {
      const sel = `${S.continuation}[${GHOST_ATTR}="${n}"]:has(.${GHOST_BLOCK})`;
      // The element now covers the last row: let the cards there keep the pointer.
      css += `
      ${sel} { margin-top: -${n}px; pointer-events: none; }
      ${sel} #button { pointer-events: auto; }`;
    }
    return css + '\n';
  }

  // ── Full load (KIV-7) ─────────────────────────────────
  // "Analyze feed" in the channel bar's Tools. YouTube loads the next batch whenever its
  // load-more element is in view, so BYTE pins that element, 1px and see-through,
  // inside the viewport until the feed ends. The page itself never moves.
  const FULL_LOAD = Object.freeze({
    MORE: 'ytd-rich-grid-renderer > #contents > ytd-continuation-item-renderer',
    CARD: 'ytd-rich-item-renderer',
    TICK_MS: 500,
    STEP: 1000,       // pause here; long feeds use a lot of memory (about 1 GB at 2,900 videos)
    STALL_MS: 12000,  // no new videos for this long: YouTube stopped answering
    END_TICKS: 2,     // the load-more element must stay away this long to count as the end
    DONE_MS: 1800,    // how long "That's all" stays before the map
    LIST_MS: 1500,    // the open channel list moves at most this often while loading
    GLIDE_MS: 450, GLIDE_MAX: 120, // the open list's slide, and the most rows that do
  });

  function buildFullLoadCSS() {
    return `${FULL_LOAD.MORE} { position: fixed !important; left: 0 !important; top: 50vh !important; width: 1px !important; height: 1px !important; min-width: 0 !important; margin: 0 !important; padding: 0 !important; overflow: hidden !important; opacity: 0 !important; pointer-events: none !important; }\n`;
  }

  // The next pause: a multiple of STEP, never closer than half a step.
  const fullLoadLimit = videos => Math.ceil((videos + FULL_LOAD.STEP / 2) / FULL_LOAD.STEP) * FULL_LOAD.STEP;
  const fullLoadStart = ({ cards, videos, now }) => ({ phase: 'busy', cards, videos, limit: fullLoadLimit(videos), grewAt: now, gone: 0 });

  // One look at the page while loading. phase: 'busy', 'done' (the feed ended),
  // 'paused' (at the limit), 'stalled', or 'idle' (YouTube swapped the feed,
  // e.g. a filter chip).
  function fullLoadStep(load, { cards, videos, more, hidden, now }) {
    if (load.phase !== 'busy') return load;
    if (cards < load.cards) return { phase: 'idle' };
    const next = { ...load, cards, videos };
    next.gone = more ? 0 : load.gone + 1;
    if (next.gone >= FULL_LOAD.END_TICKS) return { ...next, phase: 'done' };
    if (more && videos >= load.limit) return { ...next, phase: 'paused' };
    // A hidden tab loads nothing: that is not a stall.
    if (cards > load.cards || hidden) next.grewAt = now;
    else if (now - load.grewAt >= FULL_LOAD.STALL_MS) return { ...next, phase: 'stalled' };
    return next;
  }

  // What the loading screen says in each phase. lead: [text, the point, text];
  // note: the small line under the blocks; say: for screen readers.
  function fullLoadView(phase, { videos }) {
    const n = videos.toLocaleString('en-US'), count = `${n} ${videos === 1 ? 'video' : 'videos'}`;
    switch (phase) {
      case 'busy': return { lead: ['', n, ' found so far'], note: 'You can close this. It keeps going.', say: 'Loading the whole feed' };
      case 'done': return { lead: ['That\u2019s all ', n, '.'], note: '', say: `Whole feed loaded, ${count}` };
      case 'paused': return { lead: ['Paused at ', n, '.'], note: 'Long feeds use a lot of memory. Press play to keep going.', say: `Paused at ${count}` };
      case 'stalled': return { lead: ['YouTube stopped at ', n, '.'], note: 'Press play to try again.', say: `YouTube stopped loading at ${count}` };
      case 'stopped': return { lead: ['Stopped. ', n, ' so far.'], note: 'Press play to keep going.', say: `Stopped at ${count}` };
      default: return { lead: ['', '', ''], note: '', say: '' };
    }
  }

  // ── Tools in the channel bar (KIV-7) ──────────────────

  // One entry per tool; content.js builds the menu from this list.
  const TOOLS = Object.freeze(['analyze', 'curate']);

  // The Analyze row in every phase: its name and its one line; done: the whole
  // feed is there. ms: how long BYTE took to load it, 0 when it didn't.
  function analyzeItem(phase, { videos, more, ms = 0 }) {
    if (phase === 'busy') return { name: 'Analyzing', line: 'Loading your whole feed.', done: false };
    if (!more) {
      const s = Math.max(1, Math.round(ms / 1000));
      return { name: 'Feed analyzed', line: ms ? `All loaded in ${plural(s, 'second')}.` : 'Everything is loaded.', done: true };
    }
    if (phase === 'paused' || phase === 'stalled' || phase === 'stopped') return { name: 'Analyze feed', line: 'Stopped before the end.', done: false };
    return { name: 'Analyze feed', line: 'See what fills your whole feed.', done: false };
  }

  // What a video card says, as numbers. Null when it isn't there or isn't
  // English: a fact BYTE can't read is left out, never guessed.
  function parseLength(text) {
    const t = String(text || '').trim();
    if (!/^\d{1,3}(:\d{2}){1,2}$/.test(t)) return null;
    return t.split(':').reduce((sum, part) => sum * 60 + Number(part), 0);
  }
  const VIEW_UNITS = Object.freeze({ k: 1e3, thousand: 1e3, lakh: 1e5, m: 1e6, million: 1e6, crore: 1e7, b: 1e9, billion: 1e9 });
  function parseViews(text) {
    const t = String(text || '').trim().toLowerCase();
    if (t === 'no views') return 0;
    const m = /^(\d[\d,]*(?:\.\d+)?)\s*(k|m|b|thousand|lakh|million|crore|billion)?\s+views?$/.exec(t);
    return m ? Math.round(Number(m[1].replace(/,/g, '')) * (VIEW_UNITS[m[2]] || 1)) : null;
  }
  const AGE_DAYS = Object.freeze({ s: 0, sec: 0, second: 0, m: 0, min: 0, minute: 0, h: 0, hr: 0, hour: 0, d: 1, day: 1, w: 7, wk: 7, week: 7, mo: 30, month: 30, y: 365, yr: 365, year: 365 });
  function parseAge(text) {
    const m = /(\d+)\s*(s|sec|second|m|min|minute|h|hr|hour|d|day|w|wk|week|mo|month|y|yr|year)s?\s+ago\b/i.exec(String(text || '').trim());
    return m ? Number(m[1]) * AGE_DAYS[m[2].toLowerCase()] : null;
  }

  // Where a card keeps those facts: current markup first, then the older one.
  const CARD_FACTS = Object.freeze({
    title: 'h3',
    link: 'a[href*="watch?v="]',
    length: '.ytBadgeShapeText, ytd-thumbnail-overlay-time-status-renderer #text',
    meta: '.ytContentMetadataViewModelMetadataText:not(.byte-injected), #metadata-line span',
    watched: '.ytThumbnailOverlayProgressBarHostWatchedProgressBarSegment, ytd-thumbnail-overlay-resume-playback-renderer #progress',
  });

  // Whose video a card is (KIV-113, read on a real Home, 28 Dec 2026). Most link
  // to their channel, about 1 in 11 by /channel/<id> instead of /@name. A video
  // made by several channels links to none: it has a stack of pictures and one
  // text, "A and B" or "A and 3 more". The first is whose video it is (it was
  // for all 25 there), and YouTube's menu offers "Don't recommend channel" there too.
  const CARD_OWNER = Object.freeze({
    LINK: 'a[href^="/@"], a[href^="/channel/"]',
    SEVERAL: 'yt-avatar-stack-view-model',
    NAMES: '.ytContentMetadataViewModelMetadataText',
  });

  // The first name of such a text. known: channel names seen elsewhere in the
  // feed, which say where a name with "and" in it ends. When that can't be
  // told, the whole text: never half a name.
  function firstOwner(text, known = [], lang = 'en') {
    const all = String(text || '').replace(/\s+/g, ' ').trim();
    let and = ' and ';
    try { and = new Intl.ListFormat(lang || 'en', { type: 'conjunction' }).formatToParts(['A', 'B']).find(p => p.type === 'literal').value; } catch (_) { /* English */ }
    const parts = all.split(and);
    if (parts.length < 2) return all;
    const sure = known.filter(name => name && all.startsWith(name + and)).sort((a, b) => b.length - a.length)[0];
    if (sure) return sure;
    if (parts.length === 2) return parts[0];
    return /^\d/.test(parts[parts.length - 1]) ? parts.slice(0, -1).join(and) : all;
  }

  const FEED_MAP = Object.freeze({
    COLUMNS: 24, CELL: 12, ROOM: 108, SHORT_S: 5 * 60, OLD_DAYS: 365, HUGE_VIEWS: 5e6, HIDDEN_VIEWS: 5000,
    WATCHED: Object.freeze([5, 90]), // started, and not finished
    KNOWN: 0.5, // a fact shows only when this share of the cards could be read
    LOAD_COLUMNS: 32, // good for 384 videos: a whole Home has about 240 to 330
    WAYS: 8, // the most choices under the map: while loading, their places wait there
    // The loading blocks' stream (flowGap): ms a video before anything is known, and
    // how many videos it takes to unlearn that; ms kept in hand; the smallest and largest gap.
    FLOW: Object.freeze({ PACE: 42, TRUST: 25, IN_HAND: 600, MIN: 6, MAX: 160 }),
  });

  // A block's height, and the columns that keep the whole map within ROOM px: so the
  // card is as tall while loading as it will be (KIV-131). In steps, so the blocks
  // don't shuffle with every batch that loads.
  const mapCell = columns => FEED_MAP.CELL * FEED_MAP.COLUMNS / columns;
  const mapColumns = n => {
    let c = FEED_MAP.COLUMNS;
    while (Math.ceil(n / c) * mapCell(c) > FEED_MAP.ROOM) c = Math.ceil(c * 4 / 3);
    return c;
  };
  // While loading nobody knows how many will come, so the blocks have the size
  // of a whole Home's from the start: they never move to another place, also not
  // when they become the map.
  const loadColumns = n => Math.max(FEED_MAP.LOAD_COLUMNS, mapColumns(n));

  // The time between two blocks while loading, in ms, so that they come as one
  // even stream. fresh: videos that just arrived; laid, spent: how many came
  // before them, in how long; waiting: how long the blocks already lined up
  // still take. It keeps about half a second in hand, for a batch that is late.
  function flowGap({ fresh, laid, spent, waiting }) {
    const F = FEED_MAP.FLOW, pace = (spent + F.PACE * F.TRUST) / (laid + fresh + F.TRUST);
    const gap = pace + (F.IN_HAND - Math.max(0, waiting)) / 2 / fresh;
    return Math.max(F.MIN, Math.min(F.MAX, Math.max(pace / 2, Math.min(pace * 2, gap))));
  }

  function bigNumber(n) {
    for (const [size, word] of [[1e9, 'billion'], [1e6, 'million'], [1e3, 'thousand']]) {
      if (n >= size) { const v = n / size; return `${v < 10 ? String(Math.floor(v * 10) / 10) : Math.floor(v)} ${word}`; }
    }
    return String(n);
  }
  function timeWords(seconds) {
    const m = Math.max(1, Math.round(seconds / 60));
    return m < 120 ? plural(m, 'minute') : plural(Math.round(m / 60), 'hour');
  }

  // The ways to light the feed's map. `videos` in feed order: { channel, seconds,
  // views, days, watched (0-100) }, null for what couldn't be read; `first`: how
  // many show before any scrolling. Each: { id, name, lit: [strength 0-1 per
  // video], count, say: [text, the point, text] }. One that would be empty, or
  // that rests on facts most cards didn't give, is left out.
  function feedLenses(videos, first) {
    const F = FEED_MAP, all = videos.map((_, i) => i), out = [];
    if (!videos.length) return out;
    const known = key => videos.filter(v => v[key] !== null && v[key] !== undefined).length >= videos.length * F.KNOWN;
    const where = test => all.filter(i => test(videos[i]));
    const best = (set, key, sign) => set.reduce((a, i) => (sign * videos[i][key] > sign * videos[a][key] ? i : a), set[0]);
    const add = (id, name, set, say, strength = () => 1, extra = {}) => {
      if (!set.length) return;
      const lit = videos.map(() => 0);
      for (const i of set) lit[i] = strength(i);
      out.push({ id, name, lit, count: set.length, say, ...extra });
    };
    // The star of the sentence is bright, the rest of its kind is dimmer.
    const star = one => i => (i === one ? 1 : 0.42);

    if (first > 0 && first < videos.length) add('first', 'First look', all.slice(0, first), [`Only ${first} on top. ${videos.length - first} are `, 'out of sight', '.'], undefined, { kind: 'explore', focus: first });

    const half = where(v => v.watched >= F.WATCHED[0] && v.watched <= F.WATCHED[1]);
    // Only when every length is known: a partial sum would be wrong.
    const left = half.every(i => videos[i].seconds) ? half.reduce((sum, i) => sum + videos[i].seconds * (1 - videos[i].watched / 100), 0) : 0;
    add('half', 'Half-watched', half, ['You ', 'walked out', left ? ` on ${half.length}. ${timeWords(left)} to go.` : ` on ${half.length}.`], undefined, { kind: 'less' });

    if (known('seconds')) {
      const short = where(v => v.seconds !== null && v.seconds < F.SHORT_S), time = timeWords(short.reduce((sum, i) => sum + videos[i].seconds, 0));
      add('short', 'Short ones', short, short.length === 1 ? ['Just one, and it takes ', time, '.'] : [`All ${short.length} fit into `, time, '.'], undefined, { kind: 'explore', focus: short[0] });
    }
    if (known('views')) {
      const hidden = where(v => v.views !== null && v.views < F.HIDDEN_VIEWS), quiet = best(hidden, 'views', -1);
      const n = hidden.length ? videos[quiet].views : 0;
      // From 1,000 up YouTube rounds, so "be number 1,201" would be made up.
      add('hidden', 'Hidden', hidden, n < 1000 ? [`One has ${n === 0 ? 'no views' : plural(n, 'view')}. `, `Be number ${n + 1}`, '.'] : ['One has only ', `${bigNumber(n)} views`, '.'], star(quiet), { kind: 'explore', focus: quiet });
      const huge = where(v => v.views >= F.HUGE_VIEWS);
      add('huge', 'Huge hits', huge, [`${plural(huge.length, 'video')}, `, `${bigNumber(huge.reduce((sum, i) => sum + videos[i].views, 0))} views`, '.'], undefined, { kind: 'explore', focus: best(huge, 'views', 1) });
    }
    if (known('days')) {
      const old = where(v => v.days >= F.OLD_DAYS), oldest = best(old, 'days', 1);
      add('oldest', 'Oldest', old, ['One has waited ', old.length ? plural(Math.round(videos[oldest].days / 365), 'year') : '', ' for you.'], star(oldest), { kind: 'less', focus: oldest });
    }

    const per = new Map();
    for (const v of videos) per.set(v.channel, (per.get(v.channel) || 0) + 1);
    const once = where(v => per.get(v.channel) === 1);
    add('once', 'Just once', once, [`${plural(once.length, 'channel')} got a `, 'single shot', ' at you.'], undefined, { kind: 'explore', focus: once[0] });
    const top = [...per].sort((a, b) => b[1] - a[1]).slice(0, 3);
    if (per.size > 4 && top[2][1] > 1) {
      const share = top.reduce((sum, t) => sum + t[1], 0) / videos.length, names = top.map(t => t[0]);
      add('top', 'Top channels', where(v => names.includes(v.channel)), ['Three channels own ', share > 0.45 ? (share > 0.55 ? 'most' : 'about half') : `1 in ${Math.round(1 / share)}`, ' of your feed.'], i => [1, 0.62, 0.34][names.indexOf(videos[i].channel)], { kind: 'stop', channels: names });
    }
    return out;
  }

  // ── Curate (KIV-3) ────────────────────────────────────
  // Pick videos on Home, check them, remove them. BYTE hides them at once and
  // tells YouTube nothing for UNDO.MS; then it presses YouTube's own card menu,
  // one job at a time. Checked on a signed-in Home, 25 Dec 2026: the menu has
  // "Not interested" and "Don't recommend channel", and nothing to unsubscribe.
  // Those two are all Curate offers, under YouTube's own names (KIV-104): less is
  // about one video, stop about a whole channel.
  const CURATE = Object.freeze({
    ACTS: Object.freeze({
      less: Object.freeze({ icon: 'HIDE', label: 'Not interested', path: 'M12 1C5.925 1 1 5.925 1 12s4.925 11 11 11 11-4.925 11-11S18.075 1 12 1Zm0 2a9 9 0 018.246 12.605L4.755 6.661A8.99 8.99 0 0112 3ZM3.754 8.393l15.491 8.944A9 9 0 013.754 8.393Z' }),
      stop: Object.freeze({ icon: 'REMOVE', label: 'Don\'t recommend channel', path: 'M12 1C5.925 1 1 5.925 1 12s4.925 11 11 11 11-4.925 11-11S18.075 1 12 1Zm0 2a9 9 0 110 18.001A9 9 0 0112 3Zm4 8H8a1 1 0 000 2h8a1 1 0 000-2Z' }),
    }),
    GROUPS: Object.freeze(['half', 'oldest', 'short', 'hidden']), // of feedLenses: the map hands one of these to Curate as a group
    MENU_BUTTON: '.ytLockupMetadataViewModelMenuButton button, ytd-menu-renderer button, button-view-model button', // the last one on a card
    POPUP: 'ytd-popup-container tp-yt-iron-dropdown',
    MENU_ITEM: 'yt-list-item-view-model, ytd-menu-service-item-renderer',
    MENU_MS: 2500,   // how long YouTube's menu may take
    LATE_MS: 800,    // and how long after giving up on it
    CLOSE_MS: 2400,  // how long it may take to close
    CALM_MS: 700,    // BYTE waits this long after your last click or key
    TRIES: 2,        // per job
    FORGET: 'https://myactivity.google.com/', // "Other Google activity" there clears all such feedback at once
    GIVE_UP: 3,      // jobs in a row that failed: YouTube's menu has changed
    HOLD_MS: 700,    // how long Remove is held down
    FIND: Object.freeze({ PAGES: 4, MS: 15000, TELL_MS: 8000 }), // other channels of a video: how many of their videos' pages BYTE looks in, how long a page may take, and YouTube's answer
    NO_BUTTON: Object.freeze(['YouTube has no button for it here.', 'BYTE looks for one on the channel\u2019s pages. If it finds none, it tells you and the channel stays.']),
    BYE: Object.freeze({ MS: 3000, NEWS_MS: 8000 }), // how long the last card stays: all went well; something came back
    UNDO: Object.freeze({ MS: 8000, TICK_MS: 50, MAX_STEP: 250 }),
  });

  // One clock drives the ring on screen and the sending. While waiting it stands
  // still; a frozen page or a sleeping laptop costs one small step, not the rest.
  const undoStart = now => ({ left: CURATE.UNDO.MS, at: now });
  const undoStep = (clock, now, waiting) => ({ left: waiting ? clock.left : Math.max(0, clock.left - Math.max(0, Math.min(CURATE.UNDO.MAX_STEP, now - clock.at))), at: now });

  // YouTube's own words for the two entries, in the page's language, from the
  // feed data in the page: { less, stop }, English for what isn't there.
  function curateLabels(scriptText) {
    const out = { less: CURATE.ACTS.less.label, stop: CURATE.ACTS.stop.label }, found = {};
    const re = /"listItemViewModel":\{"title":\{"content":("(?:[^"\\]|\\.){1,80}")\},"leadingImage":\{"sources":\[\{"clientResource":\{"imageName":"(HIDE|REMOVE)"/g;
    for (let m; (m = re.exec(String(scriptText || '')));) {
      const act = m[2] === CURATE.ACTS.less.icon ? 'less' : 'stop';
      if (found[act]) { if (found.less && found.stop) break; continue; }
      found[act] = true;
      try { out[act] = JSON.parse(m[1]); } catch (_) { /* English */ }
    }
    return out;
  }

  // Which of the menu's entries ({ text, path }) to press, or -1. By its words;
  // by its icon only when no entry has the words.
  function curateEntry(items, act, labels) {
    const same = t => String(t || '').replace(/\u2019/g, '\'').replace(/\s+/g, ' ').trim().toLowerCase();
    const by = test => { const hits = items.map((it, i) => (test(it) ? i : -1)).filter(i => i >= 0); return hits.length === 1 ? hits[0] : -1; };
    const words = by(it => same(it.text) === same(labels[act]));
    return words >= 0 ? words : by(it => it.path === CURATE.ACTS[act].path);
  }

  // What is picked. Each way of picking keeps its own list, so a click changes
  // what was clicked and nothing else, however much the lists share.
  // groups: id -> its video ids; kept: videos left out of a chosen group.
  // A video can be several channels' (KIV-118): `owners` has all of them, first
  // one first; `channel` is the first.
  const ownersOf = v => v.owners || [v.channel];
  const normOwner = c => normalizeHandle(c) || c;
  const curatePicks = () => ({ videos: new Set(), channels: new Set(), groups: new Map(), kept: new Set() });

  function isPicked(p, v) {
    return !p.kept.has(v.id) && (p.videos.has(v.id) || ownersOf(v).some(c => p.channels.has(normOwner(c))) || [...p.groups.values()].some(ids => ids.has(v.id)));
  }

  // What a video is picked for: 'less' (this video), 'stop' (a channel of its) or ''.
  const pickedAs = (p, v) => (!isPicked(p, v) ? '' : ownersOf(v).some(c => p.channels.has(normOwner(c))) ? 'stop' : 'less');

  // Leaves these videos out, and their channels. A group with nothing left
  // isn't chosen any more.
  function unpickVideos(p, videos) {
    for (const v of videos) for (const c of ownersOf(v)) p.channels.delete(normOwner(c));
    for (const v of videos) { p.videos.delete(v.id); if (isPicked(p, v)) p.kept.add(v.id); }
    for (const [id, ids] of p.groups) if ([...ids].every(x => p.kept.has(x))) p.groups.delete(id);
  }

  // Leaves one channel out without dropping co-authors of shared collab videos.
  function unpickChannel(p, channel, videos) {
    const key = normOwner(channel);
    p.channels.delete(key);
    for (const v of videos) {
      p.videos.delete(v.id);
      if (!ownersOf(v).some(c => p.channels.has(normOwner(c))) && isPicked(p, v)) p.kept.add(v.id);
    }
    for (const [id, ids] of p.groups) if ([...ids].every(x => p.kept.has(x))) p.groups.delete(id);
  }

  // The last thing said about a video or its channel is what counts: "Not
  // interested" on a video whose channel was to go means only this video.
  function pickVideo(p, v) {
    if (pickedAs(p, v) === 'less') { unpickVideos(p, [v]); return; }
    for (const c of ownersOf(v)) p.channels.delete(normOwner(c));
    p.kept.delete(v.id);
    if (!isPicked(p, v)) p.videos.add(v.id);
  }

  function pickChannel(p, channel, feed) {
    const key = normOwner(channel);
    if (p.channels.delete(key)) return;
    p.channels.add(key);
    for (const v of feed) if (ownersOf(v).some(c => normOwner(c) === key)) { p.kept.delete(v.id); p.videos.delete(v.id); }
  }

  function pickGroup(p, id, ids) {
    if (p.groups.delete(id)) return;
    p.groups.set(id, new Set(ids));
    for (const x of ids) p.kept.delete(x);
  }

  // Curate's row in Tools: one line, like Analyze's. removed: how many videos are gone from this feed.
  function curateItem({ more, removed }) {
    const line = removed ? `${plural(removed, 'video')} gone so far.` : more ? 'Best after Analyze feed.' : 'Clear out what you don\u2019t want.';
    return { name: 'Curate', line, done: false };
  }

  // What to tell YouTube for what is picked. videos: { id, channel, owners, several }
  // in feed order; picked: video ids; channels: whole channels. A channel is one
  // job; everything else is one per video. ids: the videos that go with it. press:
  // the ones whose card menu can say it: a video that is this channel's alone, or
  // else one it comes first on. None: the channel is only a guest here, and
  // YouTube's menu doesn't offer it, so BYTE has to look for its code.
  function curatePlan(videos, picked, channels) {
    const jobs = [], stop = new Map(), want = new Set([...channels].map(normOwner));
    for (const v of videos) {
      const going = ownersOf(v).filter(c => c && want.has(normOwner(c)));
      for (const raw of going) {
        const channel = normOwner(raw);
        if (!stop.has(channel)) { const job = { act: 'stop', channel, ids: [], press: [], shared: [] }; stop.set(channel, job); jobs.push(job); }
        const job = stop.get(channel);
        job.ids.push(v.id);
        if (normOwner(raw) === normOwner(v.channel)) (v.several ? job.shared : job.press).push(v.id);
      }
      if (!going.length && picked.has(v.id)) jobs.push({ act: 'less', ids: [v.id], press: [v.id] });
    }
    for (const job of stop.values()) { job.press.push(...job.shared); delete job.shared; }
    return jobs;
  }

  // The videos that come back: YouTube wasn't told about them in any way.
  function curateBack(jobs) {
    const gone = new Set(jobs.filter(j => j.told).flatMap(j => j.ids));
    return [...new Set(jobs.flatMap(j => j.ids))].filter(id => !gone.has(id));
  }

  // ── Another channel's code (KIV-118) ──
  // YouTube's "Don't recommend channel" carries a code made by YouTube, one for
  // each video it shows you. BYTE can't make one, but it can find one: the list
  // beside a video often has more from the same channel, codes included (read on a
  // signed-in YouTube, 28 Dec 2026: found for 5 of 7 channels).

  const CHANNEL_ID = /^UC[\w-]{22}$/, VIDEO_ID = /^[\w-]{11}$/, FEEDBACK_CODE = /^[\w-]{40,600}={0,2}$/;

  // YouTube's answer about a card's channels, checked: [{ key, name, id, pic }].
  function curatePeople(raw) {
    if (!Array.isArray(raw) || raw.length < 2 || raw.length > 20) return [];
    const out = raw.map(p => {
      const { name, url, id, pic } = p || {};
      if (typeof name !== 'string' || !name.trim() || name.length > 200 || !CHANNEL_ID.test(id)) return null;
      const key = typeof url === 'string' && /^\/(@[^/?#\s]+|channel\/UC[\w-]{22})$/.test(url) ? url : `/channel/${id}`;
      return { key, name: name.trim(), id, pic: typeof pic === 'string' && /^https:\/\/yt\d*\.(ggpht|googleusercontent)\.com\//.test(pic) ? pic : '' };
    });
    return out.every(Boolean) && new Set(out.map(p => p.key)).size === out.length ? out : [];
  }

  // The data YouTube puts in its pages, from a page's text; null when it isn't there.
  function pageData(html) {
    const start = 'var ytInitialData = ', i = String(html || '').indexOf(start), j = i < 0 ? -1 : html.indexOf(';</script>', i);
    if (j < 0) return null;
    try { return JSON.parse(html.slice(i + start.length, j)); } catch (_) { return null; }
  }

  function lockups(data) {
    const out = [], todo = [data];
    while (todo.length) {
      const o = todo.pop();
      if (o.lockupViewModel) out.push(o.lockupViewModel);
      else for (const k in o) if (o[k] && typeof o[k] === 'object') todo.push(o[k]);
    }
    return out.reverse(); // as on the page, near enough
  }

  // The videos on a channel's own page.
  const channelVideos = data => [...new Set((data ? lockups(data) : []).filter(l => l.contentType === 'LOCKUP_CONTENT_TYPE_VIDEO' && VIDEO_ID.test(l.contentId)).map(l => l.contentId))];

  // The channel's code, from the list beside a video. Only from a video that is
  // this channel's alone, twice over: it is on the channel's own page, and the
  // list names that channel and no other. '' when there is none.
  function channelCode(data, id, videos) {
    if (!data || !CHANNEL_ID.test(id)) return '';
    for (const l of lockups(data)) {
      if (!videos.includes(l.contentId)) continue;
      const meta = l.metadata && l.metadata.lockupMetadataViewModel, whose = new Set(JSON.stringify((meta && meta.image) || '').match(/UC[\w-]{22}/g) || []);
      if (whose.size !== 1 || !whose.has(id)) continue;
      const todo = [meta];
      while (todo.length) {
        const o = todo.pop(), item = o.listItemViewModel;
        if (item && ((((item.leadingImage || {}).sources || [])[0] || {}).clientResource || {}).imageName === CURATE.ACTS.stop.icon) {
          const tap = (((item.rendererContext || {}).commandContext || {}).onTap || {}).innertubeCommand || {}, code = (tap.feedbackEndpoint || {}).feedbackToken;
          return FEEDBACK_CODE.test(code) ? code : '';
        }
        for (const k in o) if (o[k] && typeof o[k] === 'object') todo.push(o[k]);
      }
    }
    return '';
  }

  // What a choice does to the videos or channels picked for it.
  const curateLine = (act, n) => (act === 'less'
    ? n > 1 ? 'Only these videos go. Their channels stay.' : 'Only that video goes. Its channel stays.'
    : n > 1 ? 'The channels leave Home. Subscriptions stay.' : 'The channel leaves Home. Subscriptions stay.');

  const listed = (parts, by) => parts.filter(Boolean).join(by);
  const curateCount = ({ less = 0, stop = 0 }) => listed([less && plural(less, 'video'), stop && plural(stop, 'channel')], ' and ');

  // The dock's words once Remove is pressed: [the point, the line under it].
  // less, stop: how many videos and channels; back: videos YouTube didn't get.
  function curateSay(stage, { less = 0, stop = 0, told = 0, jobs = 0, back = 0, menuBack = 0, missed = [], waiting = false, finding = '' } = {}) {
    const heard = listed([less && `not interested in ${plural(less, 'video')}`, stop && `don\u2019t recommend ${plural(stop, 'channel')}`], ', ');
    const youtube = heard ? `YouTube knows: ${heard}.` : 'YouTube was told nothing.', videos = plural(back, 'video');
    switch (stage) {
      case 'hold': return [`${curateCount({ less, stop })} gone`, waiting ? 'The clock is waiting' : 'YouTube isn\u2019t told yet'];
      case 'work': return ['Telling YouTube', finding ? `Checking ${finding}\u2026 (${told} of ${jobs})` : `${told} of ${jobs}`];
      case 'halt': return [`Stopped. ${videos} came back.`, youtube];
      // missed: the channels BYTE found no code for, when nothing else went wrong.
      case 'done': return missed.length && !menuBack ? [`Couldn\u2019t tell YouTube about ${missed.length === 1 ? missed[0] : `${missed.length} channels`}.`, `${missed.length === 1 ? 'It stays' : 'They stay'}. ${youtube}`] : missed.length && menuBack ? [`YouTube didn\u2019t take ${plural(menuBack, 'video')}, or ${missed.length === 1 ? missed[0] : `${missed.length} channels`}.`, youtube] : back ? [`YouTube didn\u2019t take ${videos}. ${back === 1 ? 'It\u2019s' : 'They\u2019re'} back.`, youtube] : ['YouTube knows', heard[0].toUpperCase() + heard.slice(1)];
      default: return ['', ''];
    }
  }

  // Any text as a CSS string.
  const cssString = text => `"${String(text).replace(/[^\w \u00a0-\uffff]/g, c => `\\${c.charCodeAt(0).toString(16)} `)}"`;

  // What YouTube leaves in a card it was told about (seen live 28 Dec 2026).
  const REMOVED_BOX = '.ytDismissibleItemReplacedContent, notification-multi-action-renderer, ytd-notification-multi-action-renderer';

  // Removed cards. YouTube gives the first card of each of its own rows no left
  // margin; with cards gone those land mid-row, so every card gets the same one
  // (as in buildGridCSS).
  function buildGoneCSS(attr) {
    const card = 'ytd-rich-grid-renderer #contents > ytd-rich-item-renderer';
    // Twice the attribute: List view lays its rows out with !important too.
    return `${card}[${attr}][${attr}] { display: none !important; }
      ytd-rich-grid-renderer #contents:has(> [${attr}]) > ytd-rich-item-renderer[is-in-first-column]:not([no-gutter-margins]):not([is-compact-grid]):not([is-shorts-grid]) { margin-left: calc(var(--ytd-rich-grid-item-margin) / 2); }\n`;
  }

  // ── Sorting (KIV-80) ──────────────────────────────────
  // The Sort menu in the channel bar puts the loaded videos in another order,
  // in the grid and in the list, until the page or its topic changes. Only CSS
  // `order` changes: YouTube's DOM keeps its own order, so it can go on adding
  // videos (checked live, 25 Dec 2026). Each sorted card carries its place in
  // a custom property that means nothing until the sort's stylesheet is in, so
  // taking that out (compare, pause) shows YouTube's order at once.
  const SORTS = Object.freeze([
    { id: '',         label: 'YouTube\u2019s order' },
    { id: 'newest',   label: 'Newest first',       by: 'age',     dir: 1 },
    { id: 'oldest',   label: 'Oldest first',       by: 'age',     dir: -1 },
    { id: 'shortest', label: 'Shortest first',     by: 'length',  dir: 1 },
    { id: 'longest',  label: 'Longest first',      by: 'length',  dir: -1 },
    { id: 'views',    label: 'Most viewed first',  by: 'views',   dir: -1 },
    { id: 'channel',  label: 'By channel, A to Z', by: 'channel', dir: 1 },
  ].map(o => Object.freeze(o)));
  const ORDER_PROP = '--byte-order';
  const SORT_LATE_PX = 48; // the line above videos that came after the sort
  const sortWaiting = n => (n === 1 ? '1 new video is at the bottom' : `${n} new videos are at the bottom`);
  const sortById = id => SORTS.find(o => o.id === id) || SORTS[0];

  // "5h ago", "Streamed 2 weeks ago" -> minutes; no age in it -> null.
  const AGE_MINUTES = Object.freeze({ s: 0, sec: 0, second: 0, m: 1, min: 1, minute: 1, h: 60, hr: 60, hour: 60,
    d: 1440, day: 1440, w: 10080, wk: 10080, week: 10080, mo: 43800, month: 43800, y: 525600, yr: 525600, year: 525600 });
  function ageMinutes(text) {
    const m = /(\d+)\s*([a-z]+?)s?\s+ago\b/i.exec(String(text || ''));
    const unit = m && AGE_MINUTES[m[2].toLowerCase()];
    return typeof unit === 'number' ? Number(m[1]) * unit : null;
  }

  // facts: one { age, length, views, channel } per card, in YouTube's order,
  // null for what a card doesn't say. Returns each card's place, from 1. Cards
  // with nothing to sort by go last whichever way it runs; ties keep YouTube's order.
  function sortPlaces(facts, id) {
    const { by, dir } = sortById(id);
    if (!by) return facts.map((_, i) => i + 1);
    const none = v => v === null || v === undefined || v === '';
    const order = facts.map((f, i) => ({ v: f[by], i })).sort((a, b) => {
      if (none(a.v) || none(b.v)) return none(a.v) - none(b.v) || a.i - b.i;
      const c = typeof a.v === 'string' ? a.v.localeCompare(b.v, undefined, { sensitivity: 'base', numeric: true }) : a.v - b.v;
      return dir * c || a.i - b.i;
    });
    const places = [];
    order.forEach(({ i }, at) => { places[i] = at + 1; });
    return places;
  }

  // late: words for the videos that came after the sort and wait below it, or
  // ''. Their line (#byte-sort-late, beside #contents) sits over a gap left
  // here; a browser without anchor positioning gets the words alone.
  function buildSortCSS({ list = false, late = '' }) {
    const C = LIST_SELECTORS.contents;
    const ink = 'var(--yt-sys-color-baseline--text-primary, #f1f1f1)', ink2 = 'var(--yt-sys-color-baseline--text-secondary, #aaa)';
    return `
      ${C} { reading-flow: flex-visual; overflow-anchor: none; }
      ${C} > * { order: 8998; }
      ${C} > ytd-rich-item-renderer { order: var(${ORDER_PROP}, 9000); }
      ${C} > ytd-continuation-item-renderer { order: 9999; }
      ${late ? `
      ${C}::after { content: ""; order: 8999; flex: ${list ? 'none' : '0 0 100%'}; box-sizing: border-box; height: ${SORT_LATE_PX}px; padding: 14px ${list ? 12 : 8}px; anchor-name: --byte-late; font: 400 14px/20px Roboto, Arial, sans-serif; color: ${ink2}; }
      @supports not (anchor-name: --a) { ${C}::after { content: none; } #byte-sort-late { position: static; margin-top: 8px; } }
      #byte-sort-late { position: absolute; position-anchor: --byte-late; top: anchor(top); left: anchor(left); right: anchor(right); display: flex; align-items: center; gap: 12px; box-sizing: border-box; height: ${SORT_LATE_PX}px; padding: 0 ${list ? 12 : 8}px; font: 400 14px/20px Roboto, Arial, sans-serif; color: ${ink2}; }
      #byte-sort-late button { height: 28px; padding: 0 10px; border: 0; border-radius: 8px; background: color-mix(in srgb, ${ink} 10%, transparent); color: ${ink}; font: 500 13px Roboto, Arial, sans-serif; cursor: pointer; }
      #byte-sort-late button:hover { background: color-mix(in srgb, ${ink} 16%, transparent); }
      #byte-sort-late button:focus-visible { outline: 2px solid ${ink}; outline-offset: 2px; }` : ''}
    `;
  }

  // ── Mini player on browse ──────────────────────────────

  const MINIPLAYER_SELECTORS = {
    // ytd-app gets this attribute while the mini player is showing.
    active:       'ytd-app[miniplayer-is-active], ytd-miniplayer[active]',
    player:       '#movie_player.html5-video-player',
    adShowing:    '.html5-video-player.ad-showing',
    // Older players had a mini player button; current ones only have the "i"
    // shortcut. The button is used when present.
    button:       '.ytp-miniplayer-button',
    searchbox:    'yt-searchbox, ytd-searchbox',
    // yt-searchbox also contains a hidden <input type=file> for image search.
    searchInput:  'yt-searchbox input[name="search_query"], ytd-searchbox input#search',
    searchButton: 'yt-searchbox button.ytSearchboxComponentSearchButton, ytd-searchbox button#search-icon-legacy',
    // The suggestion dropdown. Each row is a direct child of the listbox and
    // is much wider than its [role=option] text, whose aria-label holds the
    // full query.
    searchSuggestionList: 'yt-searchbox [role="listbox"], ytd-searchbox [role="listbox"]',
    searchSuggestion: 'yt-searchbox [role="listbox"] [role="option"], ytd-searchbox [role="listbox"] [role="option"]',
  };

  // Pages that list videos. Leaving /watch for one of these moves the video
  // into the mini player instead of stopping it.
  const LIST_PAGE_PATTERNS = [
    /^\/$/,
    /^\/results$/,
    /^\/feed\/[^/]+/,
    /^\/@[^/]+/,
    /^\/channel\/[^/]+/,
    /^\/c\/[^/]+/,
    /^\/user\/[^/]+/,
    /^\/playlist$/,
    /^\/hashtag\/[^/]+/,
    /^\/gaming(\/|$)/,
    /^\/premium(\/|$)/,
  ];

  // 'list' for a same-origin link to a list page, otherwise 'other'.
  function classifyLink(href, baseHref) {
    if (typeof href !== 'string' || href === '' || href.startsWith('#')) return 'other';
    let url;
    try {
      url = new URL(href, baseHref);
      if (url.origin !== new URL(baseHref).origin) return 'other';
    } catch (_) {
      return 'other';
    }
    return LIST_PAGE_PATTERNS.some(re => re.test(url.pathname)) ? 'list' : 'other';
  }

  // While a search or list click waits for the mini player, a click on any
  // other same-origin link (another video, a Short, …) is a newer choice that
  // YouTube navigates to by itself, so the waiting action must be dropped.
  function cancelsPendingAction(href, baseHref) {
    if (typeof href !== 'string' || href === '' || href.startsWith('#')) return false;
    let url;
    try {
      url = new URL(href, baseHref);
      if (url.origin !== new URL(baseHref).origin) return false;
    } catch (_) {
      return false;
    }
    return classifyLink(href, baseHref) !== 'list';
  }

  function isWatchPath(pathname) {
    return pathname === '/watch';
  }

  // Modified and non-primary clicks open new tabs/windows or downloads; leave them alone.
  function isPlainLeftClick(e) {
    return e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
  }

  function targetOpensNewContext(target) {
    const t = (target || '').toLowerCase();
    return t !== '' && t !== '_self';
  }

  // Why an action should navigate normally, or null to move the video into
  // the mini player first.
  function miniplayerSkipReason(s) {
    if (!s.enabled) return 'disabled';
    if (!s.onWatch) return 'not-watch';
    if (s.replaying) return 'replaying';
    if (s.miniplayerActive) return 'miniplayer-active'; // YouTube keeps it playing by itself
    if (s.fullscreen) return 'fullscreen';
    if (s.adShowing) return 'ad';
    if (!s.hasPlayer) return 'no-player';
    return null;
  }

  // A "loop" is a few channels that repeat and fill half the feed. Only
  // channels with LOOP_MIN_VIDEOS or more videos can be part of one, and at
  // most LOOP_MAX_CHANNELS of them; otherwise the feed is "varied".
  // Order of `counts` doesn't matter (ties keep input order).
  const LOOP_MIN_VIDEOS = 2;
  const LOOP_MAX_CHANNELS = 10;

  function loopStat(counts) {
    const sorted = counts.filter(n => Number.isInteger(n) && n > 0).sort((a, b) => b - a);
    const total = sorted.reduce((a, b) => a + b, 0);
    if (total === 0) return null;
    const channels = sorted.length;
    const repeats = sorted.filter(n => n >= LOOP_MIN_VIDEOS);
    let sum = 0;
    let taken = 0;
    while (taken < repeats.length && taken < LOOP_MAX_CHANNELS && sum * 2 < total) sum += repeats[taken++];
    if (taken >= 1 && sum * 2 >= total) {
      return { varied: false, loopCount: taken, share: sum / total, total, channels, topCount: taken, topShare: sum / total };
    }
    const topCount = Math.min(LOOP_MAX_CHANNELS, repeats.length);
    const topSum = repeats.slice(0, topCount).reduce((a, b) => a + b, 0);
    return { varied: true, loopCount: 0, share: 0, total, channels, topCount, topShare: topSum / total };
  }

  // [headline, sub] for the mirror. `source` is 'home' or 'subscriptions'.
  // Varied copy floors the percentage so 49.6% never reads as "50%".
  function feedCopy(stat, source = 'home') {
    const feed = source === 'subscriptions' ? 'your subscriptions feed' : 'your home page';
    if (!stat.varied) {
      const n = stat.loopCount;
      return [
        `${n} channel${n === 1 ? '' : 's'}`,
        `fill${n === 1 ? 's' : ''} ${Math.round(stat.share * 100)}% of the ${stat.total} videos on ${feed}`,
      ];
    }
    const ch = `${stat.channels} channel${stat.channels === 1 ? '' : 's'}`;
    if (stat.topCount === 0) return ['Varied feed', `${ch}, one video each`];
    const pct = Math.floor(stat.topShare * 100 + 1e-9);
    const top = stat.topCount === 1 ? 'your top channel fills' : `your top ${stat.topCount} fill`;
    return ['Varied feed', `${ch} across ${stat.total} videos; ${top} ${pct}%`];
  }

  // ── Popup window copy, one face per page kind ─────────

  const FEED_NAMES = { home: 'your home feed', subscriptions: 'your subscriptions feed' };
  const GRID_PAGES = ['home', 'subscriptions', 'channel'];

  // "just now", "5 min ago", "2 h ago", "yesterday", "3 days ago".
  function relativeTime(at, now) {
    const min = Math.floor((now - at) / 60000);
    if (!(min >= 1)) return 'just now';
    if (min < 60) return `${min} min ago`;
    const h = Math.floor(min / 60);
    if (h < 24) return `${h} h ago`;
    const days = Math.floor(h / 24);
    return days < 2 ? 'yesterday' : `${days} days ago`;
  }

  // What BYTE did on this page: the hidden counts, from GET_STATUS. A count
  // shows only while the settings still hide it (the status can predate a toggle).
  function receiptCopy(status, settings) {
    const hidden = status.hidden || {};
    const eff = effectiveState(settings);
    const shorts = eff.hideShorts && hidden.shorts > 0 ? hidden.shorts : 0;
    const promos = eff.hidePromos && hidden.promos > 0 ? hidden.promos : 0;
    if (!shorts && !promos) {
      return { face: 'text', big: false, headline: 'Nothing to hide here', sub: 'BYTE is on and keeps watching as the page loads.' };
    }
    const shelves = `${promos} promo ${promos === 1 ? 'shelf' : 'shelves'}`;
    const cols = eff.gridColumns;
    const parts = [];
    if (shorts && promos) parts.push(`and ${shelves}`);
    if (GRID_PAGES.includes(status.page)) {
      if (eff.listView) parts.push('in List view');
      else if (cols !== null) parts.push(`${cols} videos per row`);
    }
    const headline = shorts
      ? `BYTE hid ${plural(shorts, 'Short')} here`
      : `BYTE hid ${shelves} here`;
    return { face: 'text', big: true, headline, sub: parts.join(' \u00b7 ') };
  }

  // The channel face's percentage: a share that would round to 0 reads "<1%".
  function sharePercent(share) {
    return share > 0 && share < 0.005 ? '<1%' : `${Math.round(share * 100)}%`;
  }

  // Stored feed memory that is safe to read, or null.
  function usableMemory(memory) {
    const m = memory;
    if (!m || !FEED_NAMES[m.source] || !Number.isFinite(m.at)) return null;
    if (!m.counts || typeof m.counts !== 'object' || Array.isArray(m.counts)) return null;
    return Number.isFinite(m.total) && m.total > 0 ? m : null;
  }

  // { face: 'mirror' | 'text', big, headline, sub, where, stat?, share?, loop? }
  // for the popup window on a YouTube page. `status` is the GET_STATUS answer,
  // `memory` the stored feed memory (or undefined). `big` marks a numeric
  // headline; `share` (0..1) and `loop` only come with the channel share.
  function pageCopy(status, settings, memory, now = Date.now()) {
    if (status.page === 'home' || status.page === 'subscriptions') {
      const stat = loopStat(status.channelCounts || []);
      if (stat) {
        const [headline, sub] = feedCopy(stat, status.page);
        const where = status.page === 'home' ? 'your home feed' : 'your subscriptions feed';
        return { face: 'mirror', big: true, headline, sub, where, stat };
      }
    }
    const mem = status.page === 'channel' && status.channel ? usableMemory(memory) : null;
    if (mem) {
      const feed = FEED_NAMES[mem.source];
      const n = Number(mem.counts[status.channel]);
      if (n > 0) {
        const all = Object.values(mem.counts).map(Number);
        const stat = loopStat(all);
        // The bar's loop: the first loopCount channels by count, ties in feed
        // order (the order measureFeed stored them in; sort is stable).
        const loop = !!stat && !stat.varied && n >= LOOP_MIN_VIDEOS
          && Object.keys(mem.counts)
            .sort((a, b) => Number(mem.counts[b]) - Number(mem.counts[a]))
            .slice(0, stat.loopCount)
            .includes(status.channel);
        return {
          face: 'text', big: true, where: '', share: Math.min(1, n / mem.total), loop,
          headline: `${n} of ${mem.total}`,
          sub: `video${n === 1 ? '' : 's'} on ${feed} came from this channel (${relativeTime(mem.at, now)})`,
        };
      }
      return {
        face: 'text', big: false, where: '',
        headline: 'Not in your feed lately',
        sub: `None of the ${mem.total} videos on ${feed} last time came from this channel.`,
      };
    }
    if (status.page === 'watch' && effectiveState(settings).miniplayer) {
      return { face: 'text', big: false, where: '', headline: 'Keep playing is on', sub: 'Search or browse; this video keeps playing in the corner.' };
    }
    return { where: '', ...receiptCopy(status, settings) };
  }

  // ── Helpers ───────────────────────────────────────────

  function escapeAttr(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  // ── Channel bar (on the page) ─────────────────────────

  // Repeat channels with their own slice of the strip; the rest share one
  // quiet slice. Every loop channel must fit.
  const STRIP_SEGMENTS = 24;
  // The loop callout names two channels only when both names fit in this many
  // characters; otherwise it names one and counts the others ("A +2").
  const CALLOUT_NAME_BUDGET = 24;
  // A longer name is cut with "…" in the callout (whole in its tooltip).
  const CALLOUT_NAME_MAX = 28;
  // Monogram tints: one class per hue bucket (no inline style=).
  const MONO_HUES = 12;

  // A card's channel picture: the first image matching any of these.
  const AVATAR_IMG_SELECTORS = Object.freeze([
    'yt-avatar-shape img',
    'yt-decorated-avatar-view-model img',
    '#avatar img',
  ]);

  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const codePoints = s => Array.from(String(s));
  const isPictureURL = src => typeof src === 'string' && /^https?:\/\//i.test(src);

  // Hairline chevron (text height, no circle), rotated by CSS when open.
  const CHEVRON = '<svg class="byte-cv" viewBox="0 0 14 14" aria-hidden="true"><path d="M3.5 5.25 7 8.75l3.5-3.5"/></svg>';

  function shortName(name) {
    const cps = codePoints(String(name).trim());
    return cps.length > CALLOUT_NAME_MAX ? `${cps.slice(0, CALLOUT_NAME_MAX - 1).join('').trimEnd()}…` : cps.join('');
  }

  // A loop always fills at least half the feed.
  function shareWords(share) {
    return share >= 0.995 ? 'all of' : share >= 0.75 ? 'three quarters of' : share >= 2 / 3 ? 'two thirds of' : 'half';
  }

  // Two letters for a channel without a picture ("Northbound Kitchen" → NK,
  // "The Long Take" → LT, "alpha" → AL), and a stable hue bucket for its tint.
  function monogram(name) {
    const isWordChar = c => /[\p{L}\p{N}]/u.test(c);
    const words = String(name).replace(/&/g, ' ').split(/\s+/).filter(w => isWordChar(codePoints(w)[0] || ''));
    const w = words.length > 2 && /^the$/i.test(words[0]) ? words.slice(1) : words;
    let letters = '';
    if (w.length >= 2) letters = codePoints(w[0])[0] + codePoints(w[1])[0];
    else if (w.length === 1) letters = codePoints(w[0]).filter(isWordChar).slice(0, 2).join('');
    let h = 2166136261;
    for (const c of String(name)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); }
    return { letters: letters.toUpperCase() || '?', hue: (h >>> 0) % MONO_HUES };
  }

  // Avatar memory (content.js keeps one Map per page session). YouTube fills a
  // channel's picture only for cards near the screen: remember each picture
  // the first time it's seen, never overwrite it, never forget it. Keyed by
  // the normalized handle ('/@name'), so the page's feed data (seedAvatars)
  // and the cards' links meet whatever their case or encoding.
  const avatarKey = href => normalizeHandle(href) || href;

  function rememberAvatars(memory, channels) {
    for (const ch of channels) {
      const key = avatarKey(ch.href);
      if (isPictureURL(ch.avatarSrc) && !memory.has(key)) memory.set(key, ch.avatarSrc);
    }
    return memory;
  }

  // Channels whose current card has no picture get the remembered one.
  function mergeAvatars(channels, memory) {
    return channels.map(ch => {
      const key = avatarKey(ch.href);
      return ch.avatarSrc || !memory.has(key) ? ch : { ...ch, avatarSrc: memory.get(key) };
    });
  }

  // Adds avatarsFromInitialData's { '/@handle': url } to the memory with the
  // same rule: only pictures, never over one already known. Returns how many
  // were added.
  function seedAvatars(memory, seed) {
    let added = 0;
    for (const [href, url] of Object.entries(seed || {})) {
      const key = normalizeHandle(href);
      if (key && isPictureURL(url) && !memory.has(key)) { memory.set(key, url); added++; }
    }
    return added;
  }

  // ── Channel pictures from the page's embedded feed data ──
  // A full page load embeds its first batch of feed data as
  // <script>var ytInitialData = {…};</script> (checked live; also accepted:
  // window["ytInitialData"] = {…}). It names every card's channel picture,
  // including the cards YouTube hasn't filled in yet. Which objects hold a
  // picture and where its sources are; the channel is the first @handle
  // (canonicalBaseUrl) inside the same object (its tap/navigation command).
  const INITIAL_DATA_AVATARS = Object.freeze({
    decoratedAvatarViewModel:         o => o.avatar?.avatarViewModel?.image?.sources, // lockups, videoRenderer.avatar
    channelThumbnailWithLinkRenderer: o => o.thumbnail?.thumbnails,                   // older videoRenderer
    videoOwnerRenderer:               o => o.thumbnail?.thumbnails,                   // a watch page's owner
  });
  const INITIAL_DATA = Object.freeze({
    MAX_CHARS: 5 * 1024 * 1024, // live Home is ~0.6 MB, a rich browse page ~1.3 MB
    MAX_NODES: 200000,          // objects and arrays walked (live Home ~21k)
    MAX_HANDLE_NODES: 500,      // per picture, looking for its channel
    MIN_SIDE: 48,               // smallest picture side worth taking
  });
  const INITIAL_DATA_RE = /\bytInitialData["']?\]?\s*=\s*(?=\{)/;

  // The JSON object starting at text[start] ('{'), by bracket matching that
  // skips strings; null when it never closes.
  function jsonObjectAt(text, start) {
    let depth = 0;
    let inString = false;
    for (let i = start; i < text.length; i++) {
      const c = text.charCodeAt(i);
      if (inString) {
        if (c === 92) i++;                    // backslash: skip the escaped char
        else if (c === 34) inString = false;  // "
      } else if (c === 34) inString = true;
      else if (c === 123 || c === 91) depth++; // { [
      else if ((c === 125 || c === 93) && --depth === 0) return text.slice(start, i + 1);
    }
    return null;
  }

  // Of a sources list ([{url, width, height}]), the smallest picture at least
  // MIN_SIDE wide (the bar shows avatars small; YouTube's feed lists one 68px
  // source, a watch owner 48/88/176), else the widest.
  function pickPictureSource(list) {
    if (!Array.isArray(list)) return '';
    const ok = list.filter(s => s && isPictureURL(s.url));
    if (!ok.length) return '';
    const side = s => Number(s.width) || 0;
    const big = ok.filter(s => side(s) >= INITIAL_DATA.MIN_SIDE).sort((a, b) => side(a) - side(b));
    return (big[0] || ok.slice().sort((a, b) => side(b) - side(a))[0]).url;
  }

  // The nearest canonicalBaseUrl '/@…' inside node (breadth first), normalized.
  function handleInside(node) {
    const queue = [node];
    for (let i = 0; i < queue.length && i < INITIAL_DATA.MAX_HANDLE_NODES; i++) {
      const o = queue[i];
      const h = o.canonicalBaseUrl;
      if (typeof h === 'string' && h.startsWith('/@')) return normalizeHandle(h);
      for (const k in o) {
        const v = o[k];
        if (v && typeof v === 'object') queue.push(v);
      }
    }
    return null;
  }

  // A <script>'s text -> { '/@handle': pictureURL } for every channel picture
  // in its ytInitialData, first one per handle in page order. Anything
  // unexpected (no assignment, not JSON, too big) -> {}. Never throws.
  function avatarsFromInitialData(scriptText) {
    const out = {};
    try {
      if (typeof scriptText !== 'string' || scriptText.length > INITIAL_DATA.MAX_CHARS) return out;
      const m = INITIAL_DATA_RE.exec(scriptText);
      if (!m) return out;
      const json = jsonObjectAt(scriptText, m.index + m[0].length);
      if (!json) return out;
      const data = JSON.parse(json);
      // Iterative pre-order walk (page order): [key, value] pairs, children
      // pushed in reverse so the first card is visited first.
      const stack = [['', data]];
      let visited = 0;
      while (stack.length && visited++ < INITIAL_DATA.MAX_NODES) {
        const [key, node] = stack.pop();
        const sources = Object.prototype.hasOwnProperty.call(INITIAL_DATA_AVATARS, key) ? INITIAL_DATA_AVATARS[key](node) : null;
        if (sources) {
          const url = pickPictureSource(sources);
          const handle = url && handleInside(node);
          if (handle && !Object.prototype.hasOwnProperty.call(out, handle)) out[handle] = url;
          continue;
        }
        const keys = Object.keys(node);
        for (let i = keys.length - 1; i >= 0; i--) {
          const v = node[keys[i]];
          if (v && typeof v === 'object') stack.push([Array.isArray(node) ? '' : keys[i], v]);
        }
      }
    } catch (_) { /* not the data we expect: no pictures */ }
    return out;
  }

  // The shared tooltip's offset inside the bar: below the target, centred on
  // it, clamped to the bar's width. Rects are getBoundingClientRect()-like.
  function tipPosition(bar, target, tip, { inset = 4, gap = 8 } = {}) {
    const lo = inset;
    const hi = bar.width - inset - tip.width;
    const x = Math.min(Math.max(target.left - bar.left + target.width / 2 - tip.width / 2, lo), Math.max(lo, hi));
    return { x: Math.round(x), y: Math.round(target.bottom - bar.top + gap) };
  }

  const nameTip = ch => `${ch.name} · ${plural(ch.count, 'video')}`;

  // What the callout says. `repeats`: channels with 2+ videos, largest first.
  // Varied: the leader. Loop: one or two names, then "N more" or, when the
  // two names don't fit CALLOUT_NAME_BUDGET, one name and "+N".
  function calloutParts(repeats, stat, loopCount) {
    if (!repeats.length) return { kind: 'none' };
    if (!loopCount) return { kind: 'leader', leader: repeats[0] };
    const loops = repeats.slice(0, loopCount);
    const fits = loops.length >= 2
      && codePoints(shortName(loops[0].name)).length + codePoints(shortName(loops[1].name)).length <= CALLOUT_NAME_BUDGET;
    const named = loops.slice(0, fits ? 2 : 1);
    const looped = loops.reduce((sum, ch) => sum + ch.count, 0);
    return { kind: 'loop', loops, named, others: loops.slice(named.length), compact: loops.length >= 2 && !fits, looped, share: looped / stat.total };
  }

  function calloutHTML(c, stat) {
    if (c.kind === 'none') return 'One video per channel';
    const nm = (ch, loop) => `<strong class="byte-nm${loop ? ' is-loop' : ''}" data-byte-tip="${escapeAttr(nameTip(ch))}">${escapeAttr(shortName(ch.name))}</strong>`;
    if (c.kind === 'leader') return `Most from ${nm(c.leader, false)}`;
    const more = words => `<span class="byte-more" data-byte-tip="${escapeAttr(c.others.map(nameTip).join(', '))}">${words}</span>`;
    const [a, b] = c.named;
    let names = nm(a, true);
    if (c.compact) names += ` ${more(`+${c.others.length}`)}`;
    else if (b && c.others.length) names += `, ${nm(b, true)} and ${more(`${c.others.length} more`)}`;
    else if (b) names += ` and ${nm(b, true)}`;
    const pct = Math.round(c.share * 100);
    return `${names} ${c.loops.length === 1 ? 'fills' : 'fill'} `
      + `<span class="byte-share" data-byte-tip="${c.looped} of ${stat.total} videos · ${pct}%">${shareWords(c.share)}</span> your feed`;
  }

  // The row's accessible name carries what the tooltips show.
  function calloutLabel(c) {
    if (c.kind === 'none') return 'One video per channel.';
    if (c.kind === 'leader') return `Most from ${c.leader.name}, ${plural(c.leader.count, 'video')}.`;
    const items = c.loops.map(ch => `${ch.name} (${plural(ch.count, 'video')})`);
    const list = items.length === 1 ? items[0] : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
    return `${list} ${c.loops.length === 1 ? 'fills' : 'fill'} ${shareWords(c.share)} your feed.`;
  }

  // One slice per repeat channel (up to STRIP_SEGMENTS), sized by videos:
  // loop channels in the accent, the others in alternating greys, everything
  // else as one quiet slice. Sizes go in data-byte-grow; content.js applies
  // them with CSSOM (no inline style=).
  function stripHTML(repeats, ones, loopCount) {
    const seg = (cls, grow, tip) => `<span class="byte-seg ${cls}" data-byte-grow="${grow}" data-byte-tip="${escapeAttr(tip)}"></span>`;
    let grey = 0;
    let html = repeats.slice(0, STRIP_SEGMENTS)
      .map((ch, i) => seg(i < loopCount ? 'byte-c-loop' : (grey++ % 2 ? 'byte-c-g2' : 'byte-c-g1'), ch.count, nameTip(ch)))
      .join('');
    const others = repeats.slice(STRIP_SEGMENTS);
    const n = others.length + ones.length;
    if (n) {
      const videos = others.concat(ones).reduce((sum, ch) => sum + ch.count, 0);
      const tip = others.length
        ? `${n} more ${n === 1 ? 'channel' : 'channels'} · ${plural(videos, 'video')}`
        : `${plural(n, 'channel')} · one video each`;
      html += seg('byte-c-else', videos, tip);
    }
    return html;
  }

  function avatarHTML(ch, loop) {
    let face;
    if (isPictureURL(ch.avatarSrc)) {
      face = `<img class="byte-av-img" loading="lazy" decoding="async" src="${escapeAttr(ch.avatarSrc)}" alt="">`;
    } else {
      const m = monogram(ch.name);
      face = `<span class="byte-av-img byte-av-mono byte-h${m.hue}" aria-hidden="true">${escapeAttr(m.letters)}</span>`;
    }
    return `<span class="byte-av${loop ? ' is-loop' : ''}">${face}</span>`;
  }

  // A1's ranked list: avatar · name · count, loop rows ringed.
  function rankHTML(repeats, loopCount) {
    return `<div class="byte-ib-rank">${repeats.map((ch, i) => {
      const loop = i < loopCount;
      return `<a class="byte-rk${loop ? ' is-loop' : ''}" href="${escapeAttr(ch.href)}" aria-label="${escapeAttr(`${ch.name}, ${plural(ch.count, 'video')}`)}">`
        + avatarHTML(ch, loop)
        + `<span class="byte-rk-name" data-byte-tip="${escapeAttr(ch.name)}" data-byte-tip-clip>${escapeAttr(ch.name)}</span>`
        + `<span class="byte-rk-c">${escapeAttr(ch.count)}</span></a>`;
    }).join('')}</div>`;
  }

  // One-video channels: a count that unfolds a names-only list.
  function onesHTML(ones) {
    const n = ones.length;
    return '<div class="byte-ib-ones"><button type="button" class="byte-ib-ones-btn" aria-expanded="false" aria-controls="byte-insight-ones">'
      + `<span class="byte-ib-ones-t"><strong>+${n}</strong> ${n === 1 ? 'channel with one video' : 'channels with one video each'}</span>`
      + `<span class="byte-chv">${CHEVRON}</span></button></div>`
      + `<div class="byte-ib-ones-cols" id="byte-insight-ones"><ul>${ones.map(ch => `<li><a href="${escapeAttr(ch.href)}">${escapeAttr(ch.name)}</a></li>`).join('')}</ul></div>`;
  }

  // Structured data for the channel bar so content.js can render it with pure
  // DOM nodes (no innerHTML). Shares all wording, truncation and loop rules
  // with buildInsightHTML.
  function insightModel(channels, stat) {
    if (!stat || !channels.length) return null;
    const repeats = channels.filter(ch => ch.count >= LOOP_MIN_VIDEOS);
    const ones = channels.filter(ch => ch.count < LOOP_MIN_VIDEOS);
    const loopCount = stat.varied ? 0 : Math.min(stat.loopCount, repeats.length);
    const c = calloutParts(repeats, stat, loopCount);

    let grey = 0;
    const strip = repeats.slice(0, STRIP_SEGMENTS).map((ch, i) => ({
      cls: i < loopCount ? 'byte-c-loop' : (grey++ % 2 ? 'byte-c-g2' : 'byte-c-g1'),
      grow: ch.count,
      tip: nameTip(ch),
    }));
    const others = repeats.slice(STRIP_SEGMENTS);
    const extraCount = others.length + ones.length;
    if (extraCount) {
      const videos = others.concat(ones).reduce((sum, ch) => sum + ch.count, 0);
      const tip = others.length
        ? `${extraCount} more ${extraCount === 1 ? 'channel' : 'channels'} · ${plural(videos, 'video')}`
        : `${plural(extraCount, 'channel')} · one video each`;
      strip.push({ cls: 'byte-c-else', grow: videos, tip });
    }

    let callout;
    if (c.kind === 'none') {
      callout = { kind: 'none', text: 'One video per channel' };
    } else if (c.kind === 'leader') {
      callout = {
        kind: 'leader',
        leader: { short: shortName(c.leader.name), tip: nameTip(c.leader) },
      };
    } else {
      const pct = Math.round(c.share * 100);
      callout = {
        kind: 'loop',
        named: c.named.map(ch => ({ short: shortName(ch.name), tip: nameTip(ch) })),
        compact: c.compact,
        othersCount: c.others.length,
        othersTip: c.others.map(nameTip).join(', '),
        verb: c.loops.length === 1 ? 'fills' : 'fill',
        shareWords: shareWords(c.share),
        shareTip: `${c.looped} of ${stat.total} videos · ${pct}%`,
      };
    }

    return {
      label: `${plural(stat.channels, 'channel')}, ${plural(stat.total, 'video')}. ${calloutLabel(c)}`,
      channels: stat.channels,
      videosText: plural(stat.total, 'video'),
      strip,
      callout,
      repeats: repeats.map((ch, i) => {
        const loop = i < loopCount;
        const pic = isPictureURL(ch.avatarSrc) ? ch.avatarSrc : '';
        return {
          name: ch.name,
          href: ch.href,
          count: ch.count,
          loop,
          ariaLabel: `${ch.name}, ${plural(ch.count, 'video')}`,
          avatarSrc: pic,
          monogram: pic ? null : monogram(ch.name),
        };
      }),
      ones: ones.map(ch => ({ name: ch.name, href: ch.href })),
    };
  }

  // The channel bar's markup. The collapsed row is one button: counts, the
  // share strip, the callout and a chevron (no avatars). The panel ranks the
  // repeat channels and lists the one-video ones behind their own toggle.
  // `channels` is [{name, href, avatarSrc, count}] largest first; `stat` is
  // loopStat() of their counts. No inline style= (YouTube's CSP).
  function buildInsightHTML(channels, stat) {
    if (!stat || !channels.length) return '';
    const repeats = channels.filter(ch => ch.count >= LOOP_MIN_VIDEOS);
    const ones = channels.filter(ch => ch.count < LOOP_MIN_VIDEOS);
    const loopCount = stat.varied ? 0 : Math.min(stat.loopCount, repeats.length);
    const c = calloutParts(repeats, stat, loopCount);
    const label = `${plural(stat.channels, 'channel')}, ${plural(stat.total, 'video')}. ${calloutLabel(c)}`;
    let html = `<button type="button" class="byte-ib-toggle" aria-expanded="false" aria-controls="byte-insight-rest" aria-label="${escapeAttr(label)}">`
      + `<span class="byte-ib-summary"><strong>${stat.channels}</strong> ${stat.channels === 1 ? 'channel' : 'channels'} · ${plural(stat.total, 'video')}</span>`
      + `<span class="byte-ib-strip" aria-hidden="true">${stripHTML(repeats, ones, loopCount)}</span>`
      + `<span class="byte-ib-callout">${calloutHTML(c, stat)}</span>`
      + `<span class="byte-chv">${CHEVRON}</span></button>`;
    html += '<div class="byte-ib-rest" id="byte-insight-rest">';
    if (repeats.length) html += rankHTML(repeats, loopCount);
    if (ones.length) html += onesHTML(ones);
    return `${html}</div>`;
  }

  // ── Calm titles (KIV-69) ──────────────────────────────
  // Where a video's title is: a link around one element with the text (checked
  // live, 25 Dec 2026). The words are lib/titles.js. YouTube's text is never
  // changed: the link gets ours in an attribute, CSS shows that in its place,
  // and YouTube's own tooltip still has the original. The watch page's own
  // title stays as it is.
  const TITLE_LINKS = Object.freeze([
    'a.ytLockupMetadataViewModelTitle',       // feeds, channels, the watch page's list
    'ytd-video-renderer a#video-title',       // search
  ]);
  const TITLE_ATTR = 'data-byte-title';

  function buildTitlesCSS() {
    return TITLE_LINKS.map(a => `
      ${a}[${TITLE_ATTR}] > :is(span, yt-formatted-string) { display: none !important; }
      ${a}[${TITLE_ATTR}]::before { content: attr(${TITLE_ATTR}); }`).join('') + '\n';
  }

  // ── Popup compare and hover outlines ──────────────────

  const FEATURES = Object.freeze([
    { id: 'shorts',     label: 'Hide Shorts',     caption: 'The Shorts shelf and the Shorts tab disappear.' },
    { id: 'list',       label: 'List view',       caption: 'One line per video. Point at a line to see its picture.' },
    { id: 'grid',       label: 'Videos per row',  caption: 'Fit more videos on each row.' },
    { id: 'titles',     label: 'Calm titles',     caption: 'No SHOUTING, no emoji at the ends. Point at a title for the original.' },
    { id: 'promos',     label: 'Hide promos',     caption: 'Memberships, Premium, Playables and music banners go away.' },
    { id: 'miniplayer', label: 'Keep playing',    caption: 'Search or browse, and the video keeps going in the corner.' },
    { id: 'channelBar', label: 'Channel bar',     caption: 'See who fills your feed, plus Sort, Analyze and Curate.' },
  ].map(f => Object.freeze(f)));

  // What each feature touches on the page, for the popup's hover outline.
  const HIGHLIGHT_SELECTORS = Object.freeze({
    shorts:     Object.freeze([].concat(SHORTS_SELECTORS)),
    grid:       Object.freeze(['ytd-rich-grid-renderer #contents > ytd-rich-item-renderer']),
    promos:     Object.freeze([].concat(PROMO_SELECTORS)),
    list:       Object.freeze(['ytd-rich-grid-renderer #contents > ytd-rich-item-renderer']),
    titles:     Object.freeze([...TITLE_LINKS]),
    channelBar: Object.freeze(['#byte-insight']),
    miniplayer: Object.freeze([]),
  });

  // ── Motion (pure helpers; content.js runs the animations) ──

  const MOTION = Object.freeze({
    EASE: 'cubic-bezier(.2, .8, .2, 1)', // same curve as popup.css --ease
    HIDE_MS: 200, SHOW_MS: 260, FLIP_MS: 300, UNFOLD_MS: 280, FOLD_MS: 200, TINT_MS: 350,
    VIEW_MARGIN_PX: 200, // animate only what is within this band around the viewport
    MAX_FADE: 24, MAX_COLLAPSE: 6, MAX_FLIP: 48,
    ROW_RATIO: 0.9,      // a target this wide (of its parent) is a row: collapse, don't fade
    SCALE_FROM: 0.96,
    MAX_FLIP_SCALE: 1.5, // a card scaled more than this (or 1/this) fades in instead
    // Sorting and switching between grid and list (design/reviews round 27).
    LEAVE_MS: 110, GLIDE_MS: 380, ARRIVE_MS: 300,
    NEAR_PX: 28,         // how far a card comes from
    STEP_LIST_MS: 14, STEP_GRID_MS: 45, MAX_STEPS: 9, // each line a little after the one above
    TOP_PX: 56,          // YouTube's top bar covers this much
    ANIM_ID: 'byte-motion',
  });

  // Grid items and sections that FLIP when the layout changes. Leaving and
  // arriving targets reuse HIGHLIGHT_SELECTORS.
  const MOTION_SELECTORS = Object.freeze({
    flip: Object.freeze([
      'ytd-rich-grid-renderer #contents > ytd-rich-item-renderer',
      'ytd-rich-grid-renderer #contents > ytd-rich-section-renderer',
    ]),
  });

  // What changed between two effectiveState() results, in a fixed order.
  // dir: 'hide' = content leaves, 'show' = content appears, 'move' = grid
  // columns changed (from/to; null = YouTube's own layout). miniplayer is a
  // behaviour with no visuals, so it is ignored.
  function diffState(prev, next) {
    if (!prev || !next) return [];
    const changes = [];
    const flag = (feature, key, leavesWhenOn) => {
      if (!!prev[key] === !!next[key]) return;
      const on = !!next[key];
      changes.push({ feature, dir: on === leavesWhenOn ? 'hide' : 'show' });
    };
    flag('channelBar', 'channelBar', false);
    flag('shorts', 'hideShorts', true);
    flag('promos', 'hidePromos', true);
    // Between grid and list everything moves at once; the columns come with it.
    if (!!prev.listView !== !!next.listView) {
      changes.push({ feature: 'list', dir: 'move' });
      return changes;
    }
    const from = prev.gridColumns == null ? null : prev.gridColumns;
    const to = next.gridColumns == null ? null : next.gridColumns;
    if (from !== to) changes.push({ feature: 'grid', dir: 'move', from, to });
    return changes;
  }

  // Only a real settings change, in a visible tab, with motion allowed, animates.
  // Init, SPA navigation and compare are always instant.
  function motionMode({ trigger, reducedMotion, hidden } = {}) {
    return trigger === 'storage' && !reducedMotion && !hidden ? 'animate' : 'instant';
  }

  // rect: { top, bottom, width, height } (a DOMRect works). True when it has a
  // size and overlaps the band from -margin to vh + margin.
  function inView(rect, vh, margin) {
    return rect.width > 0 && rect.height > 0 && rect.bottom > -margin && rect.top < vh + margin;
  }

  // FLIP delta between two { left, top, width, height } rects: the transform
  // that makes `after` look like `before`. null when either is empty or
  // nothing visibly changed: a move under 1px and, when scaling, a size change
  // under 1% (without scale a size change alone has nothing to animate).
  function flipDelta(before, after, { scale = false } = {}) {
    if (!(before.width > 0 && before.height > 0 && after.width > 0 && after.height > 0)) return null;
    const dx = before.left - after.left;
    const dy = before.top - after.top;
    const ratio = before.width / after.width;
    const moved = Math.abs(dx) >= 1 || Math.abs(dy) >= 1;
    if (!moved && (!scale || Math.abs(ratio - 1) < 0.01)) return null;
    return { dx, dy, s: scale ? ratio : 1 };
  }

  // A uniform FLIP this large distorts the card's text too much to read as motion.
  function flipScaleTooLarge(s) {
    return s > MOTION.MAX_FLIP_SCALE || s < 1 / MOTION.MAX_FLIP_SCALE;
  }

  // box: measured px numbers { height, marginTop, marginBottom, paddingTop,
  // paddingBottom, borderTopWidth, borderBottomWidth }. `height` is the
  // BORDER-BOX height (offsetHeight / getBoundingClientRect().height, before
  // any transform), the rest are the computed values: the keyframes set
  // box-sizing:border-box, so the first/last frame matches the laid-out box.
  // Keyframes carry overflow and box-sizing, so no inline style is ever written.
  const BOX_KEYS = ['height', 'marginTop', 'marginBottom', 'paddingTop', 'paddingBottom', 'borderTopWidth', 'borderBottomWidth'];
  const GONE_TRANSFORM = 'translateY(-4px) scale(.98)';

  function boxFrame(box, zero) {
    const f = {};
    for (const k of BOX_KEYS) f[k] = zero ? '0px' : `${box[k] || 0}px`;
    f.opacity = zero ? 0 : 1;
    f.transform = zero ? GONE_TRANSFORM : 'none';
    f.overflow = 'hidden';
    f.boxSizing = 'border-box';
    return f;
  }

  function collapseKeyframes(box) {
    return [
      Object.assign({ offset: 0 }, boxFrame(box, false)),
      { offset: 0.6, opacity: 0 },
      Object.assign({ offset: 1 }, boxFrame(box, true)),
    ];
  }

  function expandKeyframes(box) {
    return [
      Object.assign({ offset: 0 }, boxFrame(box, true)),
      { offset: 0.4, opacity: 0 },
      Object.assign({ offset: 1 }, boxFrame(box, false)),
    ];
  }

  // dir: 'out' (leaving) or 'in' (arriving). Cards scale from SCALE_FROM;
  // full-width rows lift 4px instead (a scale would move a wide row's edges).
  function fadeKeyframes(dir, { row = false } = {}) {
    const shown = { opacity: 1, transform: 'none' };
    const gone = { opacity: 0, transform: row ? 'translateY(-4px)' : `scale(${MOTION.SCALE_FROM})` };
    return dir === 'in' ? [gone, shown] : [shown, gone];
  }

  // Outline only: no display rule, so elements BYTE hides stay hidden.
  function buildHighlightCSS(featureId, accentHex) {
    const selectors = Object.prototype.hasOwnProperty.call(HIGHLIGHT_SELECTORS, featureId)
      ? HIGHLIGHT_SELECTORS[featureId] : [];
    if (!selectors.length) return '';
    return selectors.join(',\n')
      + ` { outline: 2px dashed ${accentHex} !important; outline-offset: 2px !important; }`;
  }

  // What BYTE changes on the page, for the popup's hold-to-compare strip.
  // YouTube's own videos per row depends on the window width, so the grid part
  // states BYTE's number rather than a difference. `health` (GET_STATUS's
  // [{feature, check}]) masks what is paused on this page, as the page does
  // (applyHealth); `page` (Core.pageKind) names the page the summary is for.
  function compareSummary(settings, { health = [], page = null } = {}) {
    const failed = {};
    for (const h of Array.isArray(health) ? health : []) {
      if (h && hasCheck(h.feature)) failed[h.feature] = h.check;
    }
    const s = applyHealth(effectiveState(settings), { failed });
    const onGrid = !page || GRID_PAGES.includes(page);
    const onFeed = !page || page === 'home' || page === 'subscriptions';
    const hidden = [
      [s.hideShorts, 'Shorts'],
      [s.hidePromos && onFeed, 'promos'],
      [s.hideThumbs && !s.listView && onGrid, 'thumbnails'],
    ].filter(([on]) => on).map(([, name]) => name);
    const parts = [];
    if (hidden.length) {
      const last = hidden.pop();
      parts.push('hides ' + (hidden.length ? `${hidden.join(', ')} and ${last}` : last));
    }
    if (s.listView && onGrid) parts.push('shows videos as a list');
    if (s.gridColumns !== null && onGrid) parts.push(`${s.gridColumns} videos per row`);
    if (s.calmTitles) parts.push('calms titles');
    if (s.channelBar && onFeed) parts.push('adds the channel bar');
    return parts;
  }

  // ── Pages, receipts and feed memory ───────────────────

  // YouTube keeps visited pages in the DOM with [hidden]; only the visible
  // child of the page manager is the page the user is on (checked live:
  // /podcasts then an in-app search leaves ytd-browse[hidden] + ytd-search).
  // YouTube's glass header, read from the live page on 27 Dec 2026. With a row of
  // topics it is one sheet behind both (topics); without, the header's own (plain).
  const GLASS = Object.freeze({
    topicsAny: '#frosted-glass.ytd-app',
    topics: '#frosted-glass.ytd-app.with-chipbar',
    header: 'ytd-masthead',
    plain: 'ytd-masthead[frosted-glass-mode="without-chipbar"] #background.ytd-masthead',
  });

  // One sheet of that glass, `high` px from the top of the screen, behind the header
  // and the bar's stuck row. With `colour` and `blur` it is BYTE's, else YouTube's own.
  function buildGlassCSS({ high, colour = '', blur = '' }) {
    const stuck = '#byte-insight[data-stuck][data-stuck]', clear = `${stuck} > .byte-ib-row::before, ${stuck}[data-peek] > .byte-ib-rest { background: none; box-shadow: none; }`;
    if (!colour) return `${GLASS.topics} { height: ${high}px !important; }\n${clear}`;
    return `${GLASS.plain} { visibility: hidden !important; }
      ${stuck}::before { content: ''; position: fixed; z-index: 2018; inset: 0 0 auto; height: ${high}px; background: ${colour}; -webkit-backdrop-filter: ${blur}; backdrop-filter: ${blur}; pointer-events: none; }
      ${clear}`;
  }

  // YouTube's fixed header: the channel bar's row stays right under the lowest of these.
  const HEADER_SELECTORS = Object.freeze(['ytd-feed-filter-chip-bar-renderer #chips-wrapper', '#masthead-container']);
  const ACTIVE_PAGE_SELECTOR = 'ytd-page-manager#page-manager > :not([hidden])';
  const FEED_MEMORY_MIN_MS = 10000;

  function pageKind(pathname) {
    const p = String(pathname || '/');
    if (p === '/') return 'home';
    if (p === '/feed/subscriptions') return 'subscriptions';
    if (p === '/watch' || p.startsWith('/watch/')) return 'watch';
    if (p === '/results') return 'search';
    if (/^\/(@|channel\/|c\/|user\/)[^/]/.test(p)) return 'channel';
    return 'other';
  }

  // Where a channel page shows its own @handle (canonical/og:url carry only the
  // /channel/UC… form; checked live). Tried in order.
  const CHANNEL_HANDLE_SELECTORS = [
    'yt-page-header-renderer a[href^="/@"]',
    'yt-page-header-renderer yt-content-metadata-view-model span',
    '#channel-handle',
  ];

  // '@Name', '/@Name/videos' or '/@N%C3%A4me' -> '/@name'; anything else -> null.
  function normalizeHandle(raw) {
    const m = String(raw || '').trim().match(/^\/?(@[^/?#\s]+)/);
    if (!m) return null;
    let h = m[1];
    try { h = decodeURIComponent(h); } catch (_) { /* keep as is */ }
    return '/' + h.toLowerCase();
  }

  // Hidden Shorts containers that are navigation to Shorts (the search chip,
  // the sidebar entries), not Shorts videos: the receipt doesn't count them.
  const SHORTS_NAV_SELECTORS = Object.freeze([
    'yt-chip-cloud-chip-renderer',
    'ytd-guide-entry-renderer',
    'ytd-mini-guide-entry-renderer',
  ]);
  const SHORTS_LINK_SELECTOR = 'a[href*="/shorts/"]';

  // How many Shorts videos BYTE hides, from the outermost hidden containers
  // ([{ nav, hrefs }]): distinct /shorts/<id> links, so a shelf of 12 is 12.
  // With no links at all (not rendered yet), the non-navigation containers.
  function countHiddenShorts(containers) {
    const ids = new Set();
    let fallback = 0;
    for (const c of containers) {
      if (c.nav) continue;
      fallback++;
      for (const href of c.hrefs || []) {
        const m = String(href || '').match(/\/shorts\/([^/?#]+)/);
        if (m) ids.add(m[1]);
      }
    }
    return ids.size || fallback;
  }

  // Drops elements that sit inside another element of the list.
  function outermost(elements) {
    const list = Array.from(elements);
    return list.filter(el => !list.some(other => other !== el && other.contains(el)));
  }

  // Write the feed memory when it changed, at most once per FEED_MEMORY_MIN_MS.
  // `throttle: false` (leaving the feed) drops the time limit, not the change check.
  function shouldWriteFeedMemory(prev, next, now, { throttle = true } = {}) {
    if (!next || !(next.total > 0)) return false;
    if (throttle && prev && prev.at != null && now - prev.at < FEED_MEMORY_MIN_MS) return false;
    if (!prev) return true;
    if (prev.source !== next.source || prev.total !== next.total) return true;
    const a = prev.counts || {}, b = next.counts || {};
    const ka = Object.keys(a), kb = Object.keys(b);
    return ka.length !== kb.length || kb.some(k => a[k] !== b[k]);
  }

  // ── Health checks ─────────────────────────────────────
  // After BYTE applies a feature, it checks that the change landed. A check
  // that keeps failing puts that one feature back to YouTube's own layout on
  // this page only (the setting is unchanged), and BYTE says so: a notice on
  // the page, the outline icon on the tab, a line in the popup. content.js
  // measures (DOM reads only) and these decide. Spec: design/reviews round 2
  // section C, round 3 section B.

  const HEALTH = Object.freeze({
    DELAY_MS: 500,     // a check runs this long after a commit or an observer tick
    CONFIRM_MS: 1500,  // and must keep failing this long (YouTube renders in steps)
    GRID_MAX_SCAN: 60,   // grid children read per check
    ROW_TOLERANCE_PX: 2, // offsetTop jitter within one row
  });

  // The selectors the checks read (Shorts reuses SHORTS_LINK_SELECTOR).
  const HEALTH_SELECTORS = Object.freeze({
    grid:  'ytd-rich-grid-renderer #contents',
    card:  'ytd-rich-item-renderer',
    promoBanner: PROMO_BANNER,
    promoPlayable: 'ytd-mini-game-card-view-model, mini-game-card-view-model, a[href^="/playables"]',
    // The notice goes right before the first of these on the page: the grid
    // (Home, Subscriptions) or the results list (search). Not straight into
    // the page element, which is a flex row on search (checked live).
    noticeBefore: Object.freeze(['ytd-rich-grid-renderer #contents', 'ytd-section-list-renderer #contents']),
  });

  // runs: per run of grid cards between full-width rows, the cards' offsetTop
  // in order (laid-out cards only). The first run with more cards than the
  // setting decides: its first row must hold exactly `columns`. Shorter runs
  // (a section after YouTube's own first row) and partial last rows say nothing.
  function gridVerdict({ columns, runs } = {}) {
    if (!Number.isInteger(columns) || columns < 1) return 'skip';
    for (const tops of runs || []) {
      if (!Array.isArray(tops) || tops.length < columns + 1) continue;
      const first = tops.filter(t => Math.abs(t - tops[0]) < HEALTH.ROW_TOLERANCE_PX).length;
      return first === columns ? 'pass' : 'fail';
    }
    return 'skip';
  }

  // List view, from the cards on the page ({ top, height, title } each; title =
  // its text is shown): one to a line, no line as tall as a picture card.
  const LIST_ROW_MAX_PX = 240; // a title on ten lines, in a very narrow window
  function listVerdict({ rows } = {}) {
    if (!Array.isArray(rows) || rows.length < 2) return 'skip';
    const tops = rows.map(r => r.top).sort((a, b) => a - b);
    const shared = tops.some((t, i) => i && t - tops[i - 1] < HEALTH.ROW_TOLERANCE_PX);
    return shared || rows.some(r => !r.title || r.height > LIST_ROW_MAX_PX) ? 'fail' : 'pass';
  }

  // `on(state)`: the check applies (the feature is on in this state).
  // `fallback`: the state fields that put YouTube's layout back. Shorts and
  // promos have none: a failed check never reveals what BYTE still hides.
  // `rowNote`: the popup row's muted line while it failed on this page.
  // `decide(measurement)`: 'pass' | 'fail' | 'skip' (no verdict yet).
  // `storageKey`: the setting "Turn off" writes; null where there's no off.
  const HEALTH_CHECKS = Object.freeze({
    grid: Object.freeze({
      check: 'row-count',
      pages: Object.freeze(['home', 'subscriptions']),
      on: s => s.gridColumns != null,
      fallback: Object.freeze({ gridColumns: null }),
      rowNote: 'Paused on this page',
      storageKey: null,
      decide: gridVerdict,
    }),
    list: Object.freeze({
      check: 'one-per-line',
      pages: Object.freeze(['home', 'subscriptions']),
      on: s => !!s.listView,
      fallback: Object.freeze({ listView: false }), // YouTube's grid; its pictures stay hidden
      rowNote: 'Paused on this page',
      storageKey: STORAGE.LIST_VIEW,
      decide: listVerdict,
    }),
    titles: Object.freeze({
      check: 'titles-found',
      pages: Object.freeze(['home', 'subscriptions']),
      on: s => !!s.calmTitles,
      fallback: Object.freeze({ calmTitles: false }),
      rowNote: 'Paused on this page',
      storageKey: STORAGE.CALM_TITLES,
      // { cards: the page has video cards, titles: a title link in one of them }
      decide: m => (!m.cards ? 'skip' : m.titles ? 'pass' : 'fail'),
    }),
    shorts: Object.freeze({
      check: 'shorts-visible',
      pages: Object.freeze(['home', 'subscriptions', 'search']),
      on: s => !!s.hideShorts,
      fallback: Object.freeze({}), // keep hiding what it can
      rowNote: 'Some got through on this page',
      storageKey: STORAGE.HIDE_SHORTS,
      // { cssTicks: observer ticks since the Shorts CSS went in, visible: Shorts links shown on the page }
      decide: m => (!(m.cssTicks >= 1) ? 'skip' : m.visible > 0 ? 'fail' : 'pass'),
    }),
    promos: Object.freeze({
      check: 'promo-visible',
      pages: Object.freeze(['home']),
      on: s => !!s.hidePromos,
      fallback: Object.freeze({}), // keep hiding what it can
      rowNote: 'Some got through on this page',
      storageKey: STORAGE.HIDE_PROMOS,
      // { visible: banners shown on the page that PROMO_BANNER_TITLES should hide }
      decide: m => (m.visible > 0 ? 'fail' : 'pass'),
    }),
    channelBar: Object.freeze({
      check: 'grid-found',
      pages: Object.freeze(['home', 'subscriptions']),
      on: s => !!s.channelBar,
      fallback: Object.freeze({ channelBar: false }),
      rowNote: 'Paused on this page',
      storageKey: STORAGE.CHANNEL_BAR,
      // { cards: the page has video cards, grid: the grid the bar sits on }
      decide: m => (!m.cards ? 'skip' : m.grid ? 'pass' : 'fail'),
    }),
  });

  const hasCheck = f => typeof f === 'string' && Object.prototype.hasOwnProperty.call(HEALTH_CHECKS, f);

  // A check's verdict on this page. `measure()` is called only when the check
  // applies; `forced` (the debug flag) fails it without measuring.
  function healthVerdict(feature, { page, state, forced = false, measure } = {}) {
    if (!hasCheck(feature)) return 'skip';
    const c = HEALTH_CHECKS[feature];
    if (!c.pages.includes(page) || !state || !c.on(state)) return 'skip';
    if (forced) return 'fail';
    const v = c.decide(measure());
    return v === 'pass' || v === 'fail' ? v : 'skip';
  }

  // pageHealth, the session state of one page visit:
  // failed  { feature: checkId }  confirmed; sticks until the page changes
  // suspect { feature: since }    failing, not yet for CONFIRM_MS
  // noticed { feature: true }     its on-page notice was shown
  // Actions: result {feature, verdict, check, now}, noticed {feature},
  // calm (the tab was hidden: rendering may stall, so suspicions start over), reset.
  function emptyHealth() {
    return { failed: {}, suspect: {}, noticed: {} };
  }

  function healthReduce(h, action) {
    if (!action || action.type === 'reset') return emptyHealth();
    if (action.type === 'calm') return Object.keys(h.suspect).length ? { ...h, suspect: {} } : h;
    const f = action.feature;
    if (!hasCheck(f)) return h;
    if (action.type === 'noticed') return h.noticed[f] ? h : { ...h, noticed: { ...h.noticed, [f]: true } };
    if (action.type !== 'result' || h.failed[f]) return h;
    const suspect = { ...h.suspect };
    if (action.verdict !== 'fail') {
      if (!(f in suspect)) return h;
      delete suspect[f];
      return { ...h, suspect };
    }
    if (!(f in suspect)) return { ...h, suspect: { ...suspect, [f]: action.now } };
    if (action.now - suspect[f] < HEALTH.CONFIRM_MS) return h;
    delete suspect[f];
    return { ...h, suspect, failed: { ...h.failed, [f]: HEALTH_CHECKS[f].check } };
  }

  // The state with every failed feature back to YouTube's layout.
  function applyHealth(state, h) {
    const failed = Object.keys((h && h.failed) || {}).filter(hasCheck);
    if (!failed.length) return state;
    return Object.assign({}, state, ...failed.map(f => HEALTH_CHECKS[f].fallback));
  }

  // [{feature, check}] for GET_STATUS, the icon and the popup: failed features
  // whose setting is still on (`state`: effectiveState without the health mask).
  function healthList(h, state) {
    return Object.keys(HEALTH_CHECKS)
      .filter(f => h && h.failed[f] && state && HEALTH_CHECKS[f].on(state))
      .map(f => ({ feature: f, check: h.failed[f] }));
  }

  // localStorage['byte-debug-break'] on youtube.com: "channelBar" or "grid,shorts".
  function debugBreaks(raw) {
    if (typeof raw !== 'string') return new Set();
    return new Set(raw.split(',').map(s => s.trim()).filter(hasCheck));
  }

  function browserFamily(ua) {
    const s = String(ua || '');
    if (/Firefox\//.test(s)) return 'Firefox';
    if (/Edg\//.test(s)) return 'Edge';
    if (/Chrome\//.test(s)) return 'Chrome';
    return 'Other';
  }

  const REPORT_BASE = 'https://github.com/souvikmishra/byte/issues/new';
  const PAGE_KINDS = Object.freeze(['home', 'subscriptions', 'watch', 'search', 'channel', 'other']);
  const BROWSERS = Object.freeze(['Chrome', 'Firefox', 'Edge', 'Other']);
  const featureLabel = f => (FEATURES.find(x => x.id === f) || {}).label;

  // The prefilled "Report" issue. Only these five fields, each checked against
  // what it can be: no URLs, video ids, channel names or titles ever get in.
  function reportURL({ feature, check, page, version, browser } = {}) {
    const known = hasCheck(feature);
    const f = known ? feature : 'unknown';
    const label = known ? featureLabel(feature) : 'unknown';
    const c = known && check === HEALTH_CHECKS[feature].check ? check : 'unknown';
    const p = PAGE_KINDS.includes(page) ? page : 'unknown';
    const v = typeof version === 'string' && /^\d+(\.\d+){0,3}$/.test(version) ? version : 'unknown';
    const b = BROWSERS.includes(browser) ? browser : 'unknown';
    const title = `Health check failed: ${label} on ${p}`;
    const body = [
      'BYTE stepped back on a page because a health check failed.',
      '',
      `- Feature: ${label} (${f})`,
      `- Failed check: ${c}`,
      `- Page: ${p}`,
      `- BYTE version: ${v}`,
      `- Browser: ${b}`,
      '',
      'What did you see? (optional)',
      '',
    ].join('\n');
    return `${REPORT_BASE}?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
  }

  // The on-page notice (round 2, Notice 1), per feature. mode: 'broken' |
  // 'off' (the setting was switched off from the notice or the popup).
  // broken: [lead, rest, turnOff]; rest follows "YouTube may have changed
  // this page." unless `own` (the whole sentence is given).
  const NOTICE_COPY = Object.freeze({
    grid: Object.freeze({
      broken: ['BYTE couldn\u2019t set videos per row.', 'This page uses YouTube\u2019s own layout for now.', null],
      off: null,
    }),
    list: Object.freeze({
      broken: ['BYTE couldn\u2019t show this page as a list.', 'It uses YouTube\u2019s own layout for now.', 'Turn off List view'],
      off: ['List view is off.', 'Turn it back on any time from BYTE\u2019s toolbar button.'],
    }),
    titles: Object.freeze({
      broken: ['BYTE couldn\u2019t calm the titles.', 'They\u2019re YouTube\u2019s own here for now.', 'Turn off Calm titles'],
      off: ['Calm titles is off.', 'Turn it back on any time from BYTE\u2019s toolbar button.'],
    }),
    // BYTE keeps hiding what it can, so there is nothing to turn off here.
    shorts: Object.freeze({
      own: true,
      broken: ['Some Shorts got through on this page.', 'YouTube may have changed it.', null],
      off: ['Hide Shorts is off.', 'Turn it back on any time from BYTE\u2019s toolbar button.'],
    }),
    promos: Object.freeze({
      own: true,
      broken: ['A promo got through on this page.', 'YouTube may have changed it.', null],
      off: ['Hide promos is off.', 'Turn it back on any time from BYTE\u2019s toolbar button.'],
    }),
    channelBar: Object.freeze({
      broken: ['BYTE couldn\u2019t place its channel bar.', 'It\u2019s off here for now.', 'Turn off channel bar'],
      off: ['The channel bar is off.', 'Turn it back on any time from BYTE\u2019s toolbar button.'],
    }),
  });

  function noticeCopy(feature, mode) {
    if (!hasCheck(feature)) return null;
    const c = NOTICE_COPY[feature];
    if (mode === 'off' && c.off) return { lead: c.off[0], rest: c.off[1], turnOff: null };
    const [lead, rest, turnOff] = c.broken;
    return { lead, rest: c.own ? rest : `YouTube may have changed this page. ${rest}`, turnOff };
  }

  // The toolbar icon's tooltip on a tab where something stepped back. Shorts
  // and promos aren't paused (BYTE keeps hiding what it can), so it says what
  // happened.
  const GOT_THROUGH = Object.freeze({
    shorts: 'Some Shorts got through on this page',
    promos: 'A promo got through on this page',
  });
  function healthTitle(list) {
    const known = (list || []).filter(h => h && hasCheck(h.feature));
    const paused = known.filter(h => !GOT_THROUGH[h.feature]).map(h => featureLabel(h.feature));
    const parts = [];
    if (paused.length) parts.push(`${paused.join(', ')} paused on this page`);
    for (const [f, text] of Object.entries(GOT_THROUGH)) {
      if (known.some(h => h.feature === f)) parts.push(text);
    }
    return parts.length ? `BYTE \u00b7 ${parts.join(' \u00b7 ')}` : 'BYTE';
  }

  const Core = Object.freeze({
    HEALTH,
    HEALTH_SELECTORS,
    HEALTH_CHECKS,
    healthVerdict,
    emptyHealth,
    healthReduce,
    applyHealth,
    healthList,
    debugBreaks,
    browserFamily,
    reportURL,
    noticeCopy,
    healthTitle,
    ACTIVE_PAGE_SELECTOR,
    HEADER_SELECTORS,
    sortWaiting,
    GLASS,
    buildGlassCSS,
    FEED_MEMORY_MIN_MS,
    CHANNEL_HANDLE_SELECTORS,
    normalizeHandle,
    pageKind,
    outermost,
    SHORTS_NAV_SELECTORS,
    SHORTS_LINK_SELECTOR,
    countHiddenShorts,
    shouldWriteFeedMemory,
    FEATURES,
    compareSummary,
    HIGHLIGHT_SELECTORS,
    buildHighlightCSS,
    GRID_MAX,
    GRID_MIN,
    FULL_LOAD, buildFullLoadCSS, fullLoadLimit, fullLoadStart, fullLoadStep, fullLoadView, TOOLS, analyzeItem, parseLength, parseViews, parseAge, CARD_FACTS, CARD_OWNER, firstOwner, FEED_MAP, mapCell, mapColumns, loadColumns, flowGap, bigNumber, feedLenses, CURATE, undoStart, undoStep, curateLabels, curateEntry, curatePicks, isPicked, pickedAs, unpickVideos, unpickChannel, pickVideo, pickChannel, pickGroup, curatePlan, curateBack, curatePeople, ownersOf, pageData, channelVideos, channelCode, curateItem, curateLine, curateCount, curateSay, cssString, buildGoneCSS, REMOVED_BOX,
    GHOST_SELECTORS: Object.freeze(GHOST_SELECTORS),
    GHOST_BLOCK,
    GHOST_CARD,
    GHOST_SPACER,
    GHOST_ATTR,
    GHOST_LIST,
    CELL_ATTR,
    LIST_HEAD_ID,
    LIST_HEAD,
    listCell,
    GHOST_ROWS,
    ghostPlan,
    buildGhostCSS,
    LIST_ROW_PX,
    LIST_SELECTORS,
    LEFT_ATTR,
    DONE_ATTR,
    buildListCSS,
    timeLeft,
    TITLE_LINKS,
    TITLE_ATTR,
    buildTitlesCSS,
    ageMinutes,
    SORTS,
    ORDER_PROP,
    SORT_LATE_PX,
    sortById,
    sortPlaces,
    buildSortCSS,
    STORAGE: Object.freeze(STORAGE),
    SHORTS_SELECTORS: Object.freeze(SHORTS_SELECTORS),
    PROMO_SELECTORS: Object.freeze(PROMO_SELECTORS),
    PROMO_BANNER_TITLES: Object.freeze(PROMO_BANNER_TITLES),
    isPromoBannerTitle,
    PALETTES: Object.freeze(PALETTES),
    DEFAULT_ACCENT,
    THEMES,
    DEFAULT_THEME,
    paletteFor,
    readSettings,
    effectiveState,
    buildShortsCSS,
    buildGridCSS,
    escapeAttr,
    LOOP_MIN_VIDEOS,
    LOOP_MAX_CHANNELS,
    loopStat,
    feedCopy,
    relativeTime,
    pageCopy,
    sharePercent,
    STRIP_SEGMENTS,
    CALLOUT_NAME_BUDGET,
    CALLOUT_NAME_MAX,
    MONO_HUES,
    AVATAR_IMG_SELECTORS,
    monogram,
    rememberAvatars,
    mergeAvatars,
    seedAvatars,
    INITIAL_DATA,
    avatarsFromInitialData,
    tipPosition,
    insightModel,
    buildInsightHTML,
    MINIPLAYER_SELECTORS: Object.freeze(MINIPLAYER_SELECTORS),
    classifyLink,
    cancelsPendingAction,
    isWatchPath,
    isPlainLeftClick,
    targetOpensNewContext,
    miniplayerSkipReason,
    MOTION,
    MOTION_SELECTORS,
    diffState,
    motionMode,
    inView,
    flipDelta,
    flipScaleTooLarge,
    collapseKeyframes,
    expandKeyframes,
    fadeKeyframes,
  });

  if (typeof module === 'object' && module.exports) module.exports = Core;
  else root.ByteCore = Core;
})(typeof globalThis !== 'undefined' ? globalThis : this);
