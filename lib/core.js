// Pure logic shared by content.js and the unit tests. No DOM, no chrome.* calls.
//
// Loaded two ways, with no build step:
// - In the extension, manifest.json lists it before content.js, so both run in
//   the same content-script world and content.js reads `ByteCore`.
// - In Node (`npm test`), it is require()'d and returns the same object.
(function (root) {
  'use strict';

  const GRID_MIN     = 3;
  const GHOST_HIDDEN = 'byte-ghost-hidden';

  const STORAGE = {
    HIDE_SHORTS: 'byte_hide_shorts',
    PAUSED:      'byte_paused',
    CHANNEL_BAR: 'byte_channel_bar',
    ACCENT:      'byte_accent',
    THEME:       'byte_theme',
    COUNT:       'byte_count',
    GRID:        'byte_grid_columns',
    HIDE_THUMBS: 'byte_hide_thumbs',
    HIDE_PROMOS: 'byte_hide_promos',
    MINIPLAYER:  'byte_miniplayer',
    START_SUBS:  'byte_start_subs',
    // Not a setting: the last feed BYTE measured, kept locally for the popup.
    FEED_MEMORY: 'byte_feed_memory',
  };

  const PALETTES = [
    { id: 'lime',      name: 'Lime',      accent: '#C6F135', onAccent: '#141414' },
    { id: 'cobalt',    name: 'Cobalt',    accent: '#3D5AFE', onAccent: '#FFFFFF' },
    { id: 'tangerine', name: 'Tangerine', accent: '#FF7A1A', onAccent: '#1A1208' },
    { id: 'violet',    name: 'Violet',    accent: '#8B5CF6', onAccent: '#FFFFFF' },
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
      channelBar:  data[STORAGE.CHANNEL_BAR] !== false,
      accent:      PALETTES.some(p => p.id === data[STORAGE.ACCENT]) ? data[STORAGE.ACCENT] : DEFAULT_ACCENT,
      theme:       THEMES.includes(data[STORAGE.THEME]) ? data[STORAGE.THEME] : DEFAULT_THEME,
      gridColumns: Number.isInteger(grid) && grid >= GRID_MIN ? grid : GRID_MIN,
      hideThumbs:  data[STORAGE.HIDE_THUMBS] === true,
      hidePromos:  data[STORAGE.HIDE_PROMOS] !== false,
      miniplayer:  data[STORAGE.MINIPLAYER] !== false,
      startSubs:   data[STORAGE.START_SUBS] !== false,
    };
  }

  // What is actually applied to the page. Pause and compare turn the visual
  // features off; only pause turns off behaviour (the mini player).
  function effectiveState(settings, { comparing = false } = {}) {
    const off = settings.paused || comparing;
    return {
      hideShorts:  !off && settings.hideShorts,
      hidePromos:  !off && settings.hidePromos,
      hideThumbs:  !off && settings.hideThumbs,
      channelBar:  !off && settings.channelBar,
      gridColumns: off ? null : settings.gridColumns,
      miniplayer:  !settings.paused && settings.miniplayer,
      startSubs:   !settings.paused && settings.startSubs,
    };
  }

  // ── Start on Subscriptions ────────────────────────────

  // Google auth cookies that page JS can read (not HttpOnly). YouTube's own
  // script reads SAPISID to sign its requests, so it exists for signed-in users
  // and never for signed-out visitors.
  const AUTH_COOKIES = Object.freeze(['SAPISID', '__Secure-3PAPISID']);

  // Only the main site: music, studio, tv and kids share the cookies but have no such feed.
  const START_SUBS_HOSTS = Object.freeze(['www.youtube.com', 'youtube.com']);

  function hasAuthCookie(cookieString) {
    const names = String(cookieString || '').split(';').map(c => c.split('=')[0].trim());
    return AUTH_COOKIES.some(n => names.includes(n));
  }

  // Redirect only a fresh visit to the bare home page, by a signed-in user.
  // Reloads, Back/Forward, links with a query or hash, and signed-out visitors
  // (whose Subscriptions is just a sign-in prompt) are left alone. `freshLoad`:
  // the script ran while the document was still loading, so it was not
  // injected into a tab that was already open (Firefox does that on install/update).
  function shouldStartOnSubs(s) {
    return s.startSubs === true && START_SUBS_HOSTS.includes(s.hostname) && s.pathname === '/' && !s.search && !s.hash
      && s.navType === 'navigate' && s.signedIn === true && s.freshLoad === true;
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
  const PROMO_SELECTORS = [
    'ytd-rich-section-renderer:has(ytd-brand-video-shelf-renderer)',
    'ytd-rich-section-renderer:has(ytd-chips-shelf-with-video-shelf-renderer)',
    'ytd-rich-section-renderer:has(ytd-brand-video-singleton-renderer)',
    'ytd-brand-video-shelf-renderer',
    'ytd-brand-video-singleton-renderer',
  ];

  // ── Grid density ──────────────────────────────────────

  function buildGridCSS(n) {
    return `
      ytd-rich-grid-renderer {
        --ytd-rich-grid-items-per-row: ${n} !important;
        --ytd-rich-grid-slim-items-per-row: ${n} !important;
        --ytd-rich-grid-item-min-width: 0px !important;
      }
      ytd-rich-grid-renderer #contents > ytd-continuation-item-renderer {
        flex-basis: 100%;
      }
      ytd-ghost-grid-renderer .${GHOST_HIDDEN} {
        display: none;
      }

      /* YouTube flags first-column items using its own row size, which zeroes the
         left margin mid-row in flush grids. Give every item the same footprint. */
      ytd-rich-grid-renderer #contents > ytd-rich-item-renderer[no-gutter-margins]:not([is-compact-grid]):not([is-shorts-grid]),
      ytd-rich-grid-renderer:has(#contents > ytd-rich-item-renderer[no-gutter-margins]) ytd-ghost-grid-renderer:not([is-shorts]) .ghost-card {
        margin-left: 0;
        margin-right: var(--ytd-rich-grid-item-margin);
      }
      ytd-rich-grid-renderer #contents > ytd-rich-item-renderer[is-in-first-column]:not([no-gutter-margins]):not([is-compact-grid]):not([is-shorts-grid]) {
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
    if (cols !== null && GRID_PAGES.includes(status.page)) parts.push(`${cols} videos per row`);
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
        const loop = !!stat && !stat.varied && n >= LOOP_MIN_VIDEOS
          && all.filter(c => c > n).length < stat.loopCount;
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

  // Repeat channels shown in the collapsed row. Every loop channel must fit.
  const TOP_AVATARS = 10;

  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

  // "Top 10 channels fill 16% of the feed". Same rounding as feedCopy.
  function meterLabel(stat) {
    if (stat.topCount === 0) return 'No channel has more than one video';
    const pct = stat.varied ? Math.floor(stat.topShare * 100 + 1e-9) : Math.round(stat.topShare * 100);
    return stat.topCount === 1
      ? `Top channel fills ${pct}% of the feed`
      : `Top ${stat.topCount} channels fill ${pct}% of the feed`;
  }

  // One channel avatar: a repeat channel with a count badge (and the ring
  // when it's a loop channel), or a small badge-less one for the stack.
  // Without an image it shows the name's first character (a whole code point).
  function avatarHTML(ch, { loop = false, stack = false } = {}) {
    const n = plural(ch.count, 'video');
    const cls = `byte-av${loop ? ' byte-av-loop' : ''}${stack ? ' byte-av-s' : ''}`;
    const lazy = stack ? ' loading="lazy" decoding="async"' : '';
    const face = ch.avatarSrc
      ? `<img class="byte-av-img"${lazy} src="${escapeAttr(ch.avatarSrc)}" alt="">`
      : `<span class="byte-av-img byte-av-ph" aria-hidden="true">${escapeAttr((Array.from(String(ch.name).trim())[0] || '?').toUpperCase())}</span>`;
    const badge = stack ? '' : `<b class="byte-av-n">${escapeAttr(ch.count)}</b>`;
    return `<a class="${cls}" href="${escapeAttr(ch.href)}" aria-label="${escapeAttr(`${ch.name}, ${n}`)}"`
      + ` data-byte-tip="${escapeAttr(`${ch.name} · ${n}`)}">${face}${badge}</a>`;
  }

  // The channel bar's markup: one quiet row (summary, share meter, the top
  // repeat channels, a "+N more" pill) and a panel with everything else.
  // `channels` is [{name, href, avatarSrc, count}] largest first; `stat` is
  // loopStat() of their counts. No inline style= (YouTube's CSP): the meter
  // width and accent are custom properties content.js sets on the bar.
  function buildInsightHTML(channels, stat) {
    if (!stat || !channels.length) return '';
    const repeats = channels.filter(ch => ch.count >= LOOP_MIN_VIDEOS);
    const ones = channels.filter(ch => ch.count < LOOP_MIN_VIDEOS);
    const top = repeats.slice(0, TOP_AVATARS);
    const rings = stat.varied ? 0 : Math.min(stat.loopCount, top.length);
    const more = channels.length - top.length;

    const label = escapeAttr(meterLabel(stat));
    let html = '<div class="byte-ib-row">'
      + `<span class="byte-ib-summary"><strong>${stat.channels}</strong> ${stat.channels === 1 ? 'channel' : 'channels'} · ${plural(stat.total, 'video')}</span>`
      + `<span class="byte-ib-meter${stat.varied ? '' : ' is-loop'}" role="img" aria-label="${label}" data-byte-tip="${label}"><i></i></span>`
      + `<span class="byte-ib-top">${top.map((ch, i) => avatarHTML(ch, { loop: i < rings })).join('')}</span>`;
    if (more > 0) {
      html += '<button type="button" class="byte-ib-more" aria-expanded="false" aria-controls="byte-insight-rest">'
        + `<span class="when-closed">+${more} more</span><span class="when-open">Show less</span><i class="chev"></i></button>`;
    }
    html += '</div>';
    if (more > 0) {
      const restReps = repeats.slice(TOP_AVATARS);
      html += '<div class="byte-ib-rest" id="byte-insight-rest">';
      if (restReps.length) html += `<span class="byte-ib-reps">${restReps.map(ch => avatarHTML(ch)).join('')}</span>`;
      if (ones.length) {
        html += '<span class="byte-ib-ones"><span class="byte-ib-stack-label">One video each</span>'
          + `<span class="byte-ib-stack">${ones.map(ch => avatarHTML(ch, { stack: true })).join('')}</span></span>`;
      }
      html += '</div>';
    }
    return html;
  }

  // ── Popup compare and hover outlines ──────────────────

  const FEATURES = Object.freeze([
    { id: 'startSubs',  label: 'Start on Subscriptions', caption: 'Opening YouTube takes you to your subscriptions, not the home feed.' },
    { id: 'shorts',     label: 'Hide Shorts',     caption: 'The Shorts shelf and the Shorts tab disappear.' },
    { id: 'grid',       label: 'Videos per row',  caption: 'Fit more videos on each row.' },
    { id: 'promos',     label: 'Hide promos',     caption: 'Memberships, Premium and music banners go away.' },
    { id: 'thumbs',     label: 'Hide thumbnails', caption: 'Just titles, so clickbait images don\u2019t pull you in.' },
    { id: 'miniplayer', label: 'Keep playing',    caption: 'Search or browse, and the video keeps going in the corner.' },
    { id: 'channelBar', label: 'Channel bar',     caption: 'See which channels fill your feed, right on the page.' },
  ].map(f => Object.freeze(f)));

  // What each feature touches on the page, for the popup's hover outline.
  const HIGHLIGHT_SELECTORS = Object.freeze({
    shorts:     Object.freeze([].concat(SHORTS_SELECTORS)),
    grid:       Object.freeze(['ytd-rich-grid-renderer #contents > ytd-rich-item-renderer']),
    promos:     Object.freeze([].concat(PROMO_SELECTORS)),
    thumbs:     Object.freeze(['a.ytLockupViewModelContentImage']),
    channelBar: Object.freeze(['#byte-insight']),
    miniplayer: Object.freeze([]),
    startSubs:  Object.freeze([]),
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
  // columns changed (from/to; null = YouTube's own layout). miniplayer and
  // startSubs are behaviours with no visuals, so they are ignored.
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
    flag('thumbs', 'hideThumbs', true);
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
  // states BYTE's number rather than a difference.
  function compareSummary(settings) {
    const s = effectiveState(settings);
    const hidden = [[s.hideShorts, 'Shorts'], [s.hidePromos, 'promos'], [s.hideThumbs, 'thumbnails']]
      .filter(([on]) => on).map(([, name]) => name);
    const parts = [];
    if (hidden.length) {
      const last = hidden.pop();
      parts.push('hides ' + (hidden.length ? `${hidden.join(', ')} and ${last}` : last));
    }
    if (s.gridColumns !== null) parts.push(`${s.gridColumns} videos per row`);
    if (s.channelBar) parts.push('adds the channel bar');
    return parts;
  }

  // ── Pages, receipts and feed memory ───────────────────

  // YouTube keeps visited pages in the DOM with [hidden]; only the visible
  // child of the page manager is the page the user is on (checked live:
  // /podcasts then an in-app search leaves ytd-browse[hidden] + ytd-search).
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

  const Core = Object.freeze({
    ACTIVE_PAGE_SELECTOR,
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
    GRID_MIN,
    GHOST_HIDDEN,
    STORAGE: Object.freeze(STORAGE),
    SHORTS_SELECTORS: Object.freeze(SHORTS_SELECTORS),
    PROMO_SELECTORS: Object.freeze(PROMO_SELECTORS),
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
    TOP_AVATARS,
    buildInsightHTML,
    MINIPLAYER_SELECTORS: Object.freeze(MINIPLAYER_SELECTORS),
    classifyLink,
    cancelsPendingAction,
    isWatchPath,
    isPlainLeftClick,
    targetOpensNewContext,
    miniplayerSkipReason,
    AUTH_COOKIES,
    START_SUBS_HOSTS,
    hasAuthCookie,
    shouldStartOnSubs,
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
