'use strict';

// The toolbar popup. Every control only writes chrome.storage.local; content.js
// applies the change to open YouTube tabs from storage.onChanged.
(() => {
  const Core = globalThis.ByteCore;
  const Mark = globalThis.ByteMark;
  const S = Core.STORAGE;
  // Missing outside the extension (e.g. the popup served on its own for a preview).
  const chrome = globalThis.chrome;
  const store = chrome?.storage?.local;
  const tabs = chrome?.tabs;

  const MARK_PX = 24;
  const WORDMARK_PX = 24; // 2px pixels: caps are 16px of it
  const BACK_TO_MIRROR_MS = 900; // after compare, "With BYTE" shows before the mirror returns
  const MAX_BARS = 24;           // the chart draws this many channels, then "+N more"
  const DENSE_BARS = 16;         // more bars than this get thinner gaps
  const STATUS_REFRESH_MS = 500; // after a settings change, re-read the page once its motion has committed

  // [headline, sub] when the window is not about a YouTube page. Pages: Core.pageCopy.
  const COPY = {
    paused:      ['BYTE is paused', 'Your YouTube is back to normal.'],
    outside:     ['Nothing to measure here', 'Open YouTube to see what your feed is made of.'],
    unreachable: ['Nothing to measure here', 'Reload this YouTube tab so BYTE can see it.'],
    loading:     ['', ''],
  };

  // Switch rows: feature id -> storage key and settings field.
  const SWITCHES = {
    shorts:     { key: S.HIDE_SHORTS, field: 'hideShorts' },
    promos:     { key: S.HIDE_PROMOS, field: 'hidePromos' },
    list:       { key: S.LIST_VIEW,   field: 'listView' },
    titles:     { key: S.CALM_TITLES, field: 'calmTitles' },
    miniplayer: { key: S.MINIPLAYER,  field: 'miniplayer' },
    channelBar: { key: S.CHANNEL_BAR, field: 'channelBar' },
  };

  const $ = id => document.getElementById(id);
  const root = document.documentElement;
  const rowsEl = $('rows');
  const pauseBtn = $('pause');
  const countEl = $('shorts-count');

  let data = {};                      // raw storage values
  let settings = Core.readSettings(data);
  let loaded = false;                 // the count shows — until storage has loaded

  // Only static SVG strings (lib/mark.js output, validated hex) reach the parser.
  function svgFrom(markup) {
    const doc = new DOMParser().parseFromString(markup, 'image/svg+xml');
    return document.importNode(doc.documentElement, true);
  }

  // ── Build ─────────────────────────────────────────────

  $('wordmark').append(svgFrom(Mark.wordmarkSVG(WORDMARK_PX, '#18181B')));
  $('mark').append(svgFrom(Mark.markSVG(MARK_PX, Core.paletteFor(settings.accent).accent)));

  const switchInputs = {};
  let gridDec, gridInc, gridCount;

  function el(tag, props = {}, children = []) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === 'dataset') Object.assign(node.dataset, v);
      else if (k.includes('-') || k === 'role') node.setAttribute(k, v);
      else node[k] = v;
    }
    node.append(...children);
    return node;
  }

  // Popup 2 (round 3): a muted line under a row whose feature stepped back on
  // this page. The switch keeps the setting; only this page changed. Kept out
  // of the label's name; while shown, it is the control's description.
  const rowNotes = {};

  function buildRow(f) {
    const note = el('span', { className: 'note', id: `note-${f.id}`, textContent: 'Paused on this page', 'aria-hidden': 'true', hidden: true });
    rowNotes[f.id] = note;
    const label = el('span', { className: 'label', id: `label-${f.id}` }, [f.label, note]);
    if (f.id === 'grid') {
      gridDec = el('button', { type: 'button', id: 'grid-dec', textContent: '−', 'aria-label': 'Fewer videos per row' });
      gridCount = el('span', { id: 'grid-count', 'aria-live': 'polite' });
      gridInc = el('button', { type: 'button', id: 'grid-inc', textContent: '+', 'aria-label': 'More videos per row' });
      return el('div', { className: 'row', dataset: { feature: f.id } },
        [label, el('span', { className: 'stepper', role: 'group', 'aria-labelledby': label.id }, [gridDec, gridCount, gridInc])]);
    }
    const input = el('input', {
      type: 'checkbox', id: `toggle-${f.id}`, role: 'switch', 'aria-labelledby': label.id,
    });
    switchInputs[f.id] = input;
    return el('label', { className: 'row', htmlFor: input.id, dataset: { feature: f.id } },
      [label, el('span', { className: 'switch' }, [input, el('span', { className: 'track', 'aria-hidden': 'true' })])]);
  }

  rowsEl.append(...Core.FEATURES.map(buildRow));

  // Colour row: a button that opens a list of every colour with its name. Not a
  // native select, which can't show the colours. The Colour and Theme rows are
  // plain divs, not labels: a click on the text must not open or pick anything.
  const accentName = el('span', { id: 'accent-name' });
  const accentBtn = el('button', {
    type: 'button', id: 'accent', 'aria-haspopup': 'listbox', 'aria-expanded': 'false',
    'aria-controls': 'accents', 'aria-labelledby': 'label-accent accent-name',
  }, [el('span', { className: 'dot', 'aria-hidden': 'true' }), accentName]);
  const accentOptions = Core.PALETTES.map(p => {
    const dot = el('span', { className: 'dot', 'aria-hidden': 'true' });
    dot.style.background = p.accent;
    return el('div', { role: 'option', className: 'accent-option', tabIndex: -1, dataset: { accent: p.id }, 'aria-selected': 'false' }, [dot, p.name]);
  });
  const accentList = el('div', { id: 'accents', className: 'accents', role: 'listbox', 'aria-labelledby': 'label-accent', hidden: true }, accentOptions);
  const accentPicker = el('span', { className: 'accent-picker' }, [accentBtn, accentList]);

  const THEME_LABELS = { system: 'System', light: 'Light', dark: 'Dark' };
  const themeSelect = el('select', { id: 'theme', 'aria-labelledby': 'label-theme' },
    Core.THEMES.map(t => el('option', { value: t, textContent: THEME_LABELS[t] })));
  $('prefs').append(
    el('div', { className: 'row' }, [
      el('span', { className: 'label', id: 'label-accent', textContent: 'Colour' }),
      accentPicker,
    ]),
    el('div', { className: 'row' }, [
      el('span', { className: 'label', id: 'label-theme', textContent: 'Theme' }),
      themeSelect,
    ]),
  );

  // ── Render ────────────────────────────────────────────

  function render() {
    for (const [id, { field }] of Object.entries(SWITCHES)) {
      if (switchInputs[id]) switchInputs[id].checked = settings[field];
    }
    gridCount.textContent = String(settings.gridColumns);
    // A list has one video per line; the number waits for the grid.
    gridDec.disabled = settings.listView || settings.gridColumns <= Core.GRID_MIN;
    gridInc.disabled = settings.listView || settings.gridColumns >= Core.GRID_MAX;
    const gridRow = gridDec.closest('.row');
    gridRow.classList.toggle('off', settings.listView);
    // Keep the row reachable by keyboard when List view disables both stepper buttons.
    const stepper = gridDec.parentElement;
    if (settings.listView) stepper.tabIndex = 0;
    else stepper.removeAttribute('tabindex');

    const paused = settings.paused;
    document.body.classList.toggle('paused', paused);
    rowsEl.inert = paused;
    const pauseLabel = paused ? 'Resume BYTE' : 'Pause BYTE';
    pauseBtn.setAttribute('aria-pressed', String(paused));
    pauseBtn.setAttribute('aria-label', pauseLabel);
    pauseBtn.title = pauseLabel;

    const palette = Core.paletteFor(settings.accent);
    root.style.setProperty('--accent', palette.accent);
    root.style.setProperty('--on-accent', palette.onAccent);
    // CSS paints the mark with var(--accent) so it re-tints with everything
    // else; the attribute keeps the markup itself in the chosen colour.
    $('mark').firstElementChild?.setAttribute('fill', palette.accent);
    accentName.textContent = palette.name;
    for (const o of accentOptions) o.setAttribute('aria-selected', String(o.dataset.accent === palette.id));

    // system follows the OS: no attribute, so the CSS media query decides.
    if (settings.theme === 'system') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', settings.theme);
    themeSelect.value = settings.theme;

    const count = data[S.COUNT];
    if (loaded) countEl.textContent = (Number.isFinite(count) ? count : 0).toLocaleString();

    renderWindow();
  }

  function update(changes) {
    data = { ...data, ...changes };
    settings = Core.readSettings(data);
    render();
  }

  // Write to storage and show the change right away.
  // Latest value this popup wrote per key, until its echo comes back. Echoes of
  // older writes (rapid stepper clicks) must not overwrite the newer local value.
  const written = {};
  // Keys saved before the first read returned. Kept apart from `written`, whose
  // entries can clear (echo arrives) before that read does, which may predate them.
  const savedBeforeLoad = new Set();
  function save(changes) {
    update(changes);
    Object.assign(written, changes);
    if (!loaded) Object.keys(changes).forEach(k => savedBeforeLoad.add(k));
    if (store) store.set(changes);
    if (Object.keys(changes).some(k => k !== S.THEME && k !== S.ACCENT)) refreshStatus();
  }

  // ── Controls ──────────────────────────────────────────

  for (const [id, { key }] of Object.entries(SWITCHES)) {
    switchInputs[id]?.addEventListener('change', e => save({ [key]: e.target.checked }));
  }
  gridDec.addEventListener('click', () => {
    if (settings.gridColumns > Core.GRID_MIN) save({ [S.GRID]: settings.gridColumns - 1 });
  });
  gridInc.addEventListener('click', () => {
    if (settings.gridColumns < Core.GRID_MAX) save({ [S.GRID]: settings.gridColumns + 1 });
  });
  pauseBtn.addEventListener('click', () => save({ [S.PAUSED]: !settings.paused }));
  themeSelect.addEventListener('change', () => save({ [S.THEME]: themeSelect.value }));

  function openAccents(on, refocus = true) {
    accentList.hidden = !on;
    accentBtn.setAttribute('aria-expanded', String(on));
    if (on) accentOptions.find(o => o.getAttribute('aria-selected') === 'true').focus({ preventScroll: true });
    else if (refocus) accentBtn.focus({ preventScroll: true });
  }
  function pickAccent(option) {
    save({ [S.ACCENT]: option.dataset.accent });
    openAccents(false);
  }
  accentBtn.addEventListener('click', () => openAccents(accentList.hidden));
  accentBtn.addEventListener('keydown', e => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    openAccents(true);
  });
  for (const o of accentOptions) o.addEventListener('click', () => pickAccent(o));
  accentList.addEventListener('keydown', e => {
    const at = accentOptions.indexOf(document.activeElement), last = accentOptions.length - 1;
    let to = -1;
    if (e.key === 'ArrowDown') to = Math.min(at + 1, last);
    else if (e.key === 'ArrowUp') to = Math.max(at - 1, 0);
    else if (e.key === 'Home') to = 0;
    else if (e.key === 'End') to = last;
    else if ((e.key === 'Enter' || e.key === ' ') && at >= 0) { e.preventDefault(); pickAccent(accentOptions[at]); return; }
    else if (e.key === 'Escape') { e.preventDefault(); openAccents(false); return; } // or the browser closes the popup
    else if (/^[a-z]$/i.test(e.key) && !e.metaKey && !e.ctrlKey && !e.altKey) {
      // A letter goes to the next colour that starts with it, like a native select.
      const next = [...accentOptions.slice(at + 1), ...accentOptions.slice(0, at + 1)];
      to = accentOptions.indexOf(next.find(o => o.textContent[0].toLowerCase() === e.key.toLowerCase()));
    } else return;
    e.preventDefault();
    accentOptions[to]?.focus({ preventScroll: true });
  });
  // Leaving the list (Tab, or a click elsewhere) closes it.
  document.addEventListener('pointerdown', e => { if (!accentList.hidden && !accentPicker.contains(e.target)) openAccents(false, false); });
  accentPicker.addEventListener('focusout', e => { if (!accentList.hidden && e.relatedTarget && !accentPicker.contains(e.relatedTarget)) openAccents(false, false); });

  // ── Window: mirror, live picture, hold to compare ─────

  const winEl = $('window');
  const headlineEl = $('mirror-headline');
  const subEl = $('mirror-sub');
  const barsEl = $('mirror-bars');
  const shareEl = $('mirror-share');
  const sharePctEl = $('mirror-share-pct');
  const captionEl = $('wf-caption');
  const summaryEl = $('summary');
  const compareLabel = $('compare-label');
  const compareBtn = $('compare');
  const whereEl = $('where');
  const suggestEl = $('suggest');
  const suggestLabel = $('suggest-label');
  const wireframe = globalThis.ByteWireframe.create($('wf'));
  const captions = Object.fromEntries(Core.FEATURES.map(f => [f.id, f.caption]));

  let port = null;                    // to the active YouTube tab's content script
  let status = { kind: 'loading' };   // loading | outside | unreachable | page (+ GET_STATUS fields)
  let hovered = null;                 // feature id of the row under the pointer
  let holding = false;
  let compareGen = 0;                 // holds started: a status answer sampled across one is dropped
  let refreshAfterCompare = false;    // a status refresh waits for the hold to end
  let previewKey = '';                // effective state the running preview was built from
  let backTimer = 0;

  const stateKey = () => JSON.stringify(Core.effectiveState(settings));
  const send = msg => {
    try { port?.postMessage(msg); } catch (_) { /* the tab went away; onDisconnect clears port */ }
  };

  function setStatus(next) {
    status = next;
    renderWindow();
  }

  function drawBars(stat, counts) {
    const sorted = counts.filter(n => n > 0).sort((a, b) => b - a);
    const shown = sorted.slice(0, MAX_BARS);
    const bars = shown.map((n, i) => {
      const loop = !stat.varied && i < stat.loopCount;
      const bar = el('i', { className: loop ? 'top' : '' });
      bar.style.height = `${n / sorted[0] * 100}%`;
      return bar;
    });
    if (sorted.length > shown.length) {
      bars.push(el('span', { className: 'bars-more', textContent: `+${sorted.length - shown.length} more` }));
    }
    barsEl.replaceChildren(...bars);
    barsEl.classList.toggle('dense', shown.length > DENSE_BARS);
  }

  // What the window says: { headline, sub, where, stat } (stat only for the mirror).
  function windowCopy() {
    if (settings.paused) return { headline: COPY.paused[0], sub: COPY.paused[1], where: '' };
    if (status.kind !== 'page') {
      const [headline, sub] = COPY[status.kind];
      return { headline, sub, where: '' };
    }
    return Core.pageCopy(status, settings, data[S.FEED_MEMORY], Date.now());
  }

  function renderWindow() {
    const c = windowCopy();
    headlineEl.textContent = c.headline;
    subEl.textContent = c.sub;
    winEl.classList.toggle('fallback', !c.stat);
    winEl.classList.toggle('big', !!c.big);
    shareEl.hidden = c.share === undefined;
    if (c.share !== undefined) {
      shareEl.classList.toggle('is-loop', !!c.loop);
      shareEl.style.setProperty('--share', String(c.share));
      sharePctEl.textContent = Core.sharePercent(c.share);
    }
    barsEl.hidden = !c.stat;
    if (c.stat) drawBars(c.stat, status.channelCounts);
    whereEl.textContent = c.where;
    whereEl.hidden = !c.where;
    renderHealth();

    compareBtn.disabled = !port || settings.paused || status.kind === 'loading';
    if (holding && compareBtn.disabled) endCompare();
    if (settings.paused && hovered) hoverRow(null); // rows are inert while paused
    // A setting changed under the hovered row: show the preview with it.
    if (hovered && !holding && stateKey() !== previewKey) showPreview();
  }

  // The page's health failures for features still on here (the setting may
  // have changed since GET_STATUS answered).
  function failures() {
    if (status.kind !== 'page' || settings.paused || !Array.isArray(status.health)) return [];
    const eff = Core.effectiveState(settings);
    return status.health.filter(h => h && Core.HEALTH_CHECKS[h.feature]?.on(eff));
  }

  const SUGGEST_URL = suggestEl.getAttribute('href');

  function extensionVersion() {
    try { return chrome.runtime.getManifest().version; } catch (_) { return ''; }
  }

  // Also the line under Videos per row while List view is on.
  // Popup 2's row line, and popup 3's footer link while anything failed.
  function renderHealth() {
    const failed = failures();
    for (const [id, note] of Object.entries(rowNotes)) {
      // "Paused on this page"; Shorts isn't paused (BYTE keeps hiding what it can).
      const text = id === 'grid' && settings.listView ? 'Off in List view'
        : failed.some(h => h.feature === id) ? Core.HEALTH_CHECKS[id].rowNote : '';
      const on = !!text;
      const row = note.closest('.row');
      note.hidden = !on;
      if (on) note.textContent = text;
      row.classList.toggle('two', on);
      // A hidden element named by aria-describedby is still read: only while shown.
      const control = row.querySelector('[role="switch"], [role="group"]');
      if (!control) continue;
      if (on) control.setAttribute('aria-describedby', note.id);
      else control.removeAttribute('aria-describedby');
    }
    const first = failed[0];
    suggestLabel.textContent = first ? 'Report a problem on this page' : 'Suggest a feature';
    suggestEl.href = first
      ? Core.reportURL({ ...first, page: status.healthPage || status.page, version: extensionVersion(), browser: Core.browserFamily(navigator.userAgent) })
      : SUGGEST_URL;
  }

  function showPreview() {
    clearTimeout(backTimer);
    winEl.classList.remove('returning');
    previewKey = stateKey();
    captionEl.textContent = hovered === 'grid' && settings.listView ? 'Turn List view off to use this.' : captions[hovered] || '';
    wireframe.preview(hovered, Core.effectiveState(settings));
    winEl.classList.add('show-pic');
  }

  function showMirror() {
    clearTimeout(backTimer);
    wireframe.stop();
    winEl.classList.remove('show-pic', 'returning');
  }

  function hoverRow(id) {
    if (id === hovered) return;
    hovered = id;
    send({ type: 'HIGHLIGHT', feature: id === 'grid' && settings.listView ? null : id });
    if (holding) return;
    if (id) showPreview(); else showMirror();
  }

  function setCompareLabel(kind, text) {
    compareLabel.dataset.kind = kind;
    compareLabel.lastChild.textContent = text;
  }

  function startCompare() {
    if (holding || compareBtn.disabled) return;
    holding = true;
    compareGen++;
    clearTimeout(backTimer);
    winEl.classList.remove('returning');
    send({ type: 'COMPARE', on: true });
    const parts = Core.compareSummary(settings, { health: failures(), page: status.page });
    summaryEl.textContent = parts.length
      ? 'BYTE changes this page: ' + parts.join(' · ')
      : "BYTE isn't changing anything on this page.";
    captionEl.textContent = '';
    setCompareLabel('off', 'Without BYTE');
    wireframe.render(Core.effectiveState(settings, { comparing: true }));
    winEl.classList.add('show-pic', 'holding');
  }

  function endCompare() {
    if (!holding) return;
    holding = false;
    send({ type: 'COMPARE', on: false });
    winEl.classList.remove('holding');
    if (refreshAfterCompare) {
      refreshAfterCompare = false;
      refreshStatus(); // the page hides things again: count them again
    }
    if (hovered) {
      showPreview();
      return;
    }
    // Show BYTE's version coming back, then return to the mirror.
    summaryEl.textContent = 'Back to BYTE.';
    setCompareLabel('on', 'With BYTE');
    wireframe.render(Core.effectiveState(settings));
    winEl.classList.add('returning'); // keep the button while "With BYTE" shows
    backTimer = setTimeout(showMirror, BACK_TO_MIRROR_MS);
  }

  for (const row of rowsEl.querySelectorAll('.row')) {
    const id = row.dataset.feature;
    row.addEventListener('mouseenter', () => hoverRow(id));
    row.addEventListener('mouseleave', () => { if (hovered === id) hoverRow(null); });
    row.addEventListener('focusin', () => hoverRow(id));
    row.addEventListener('focusout', () => { if (hovered === id) hoverRow(null); });
  }

  // Hold to compare. Every way a hold can end releases it; closing the popup
  // drops the port, and the page resets itself.
  compareBtn.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    e.preventDefault();
    try { compareBtn.setPointerCapture(e.pointerId); } catch (_) { /* no live pointer (synthetic event) */ }
    startCompare();
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur']) {
    compareBtn.addEventListener(type, endCompare);
  }
  window.addEventListener('blur', endCompare);
  const isHoldKey = e => e.key === ' ' || e.key === 'Enter';
  compareBtn.addEventListener('keydown', e => { if (isHoldKey(e)) { e.preventDefault(); if (!e.repeat) startCompare(); } });
  compareBtn.addEventListener('keyup', e => { if (isHoldKey(e)) { e.preventDefault(); endCompare(); } });

  // ── Active tab ────────────────────────────────────────

  function isYouTube(url) {
    try {
      const { protocol, hostname } = new URL(url);
      return /^https?:$/.test(protocol) && (hostname === 'youtube.com' || hostname.endsWith('.youtube.com'));
    } catch (_) {
      return false;
    }
  }

  let targetSeq = 0;
  let targetTabId = null; // the YouTube tab the window describes, or null
  let statusReq = 0;      // GET_STATUS requests sent
  let statusShown = 0;    // the request whose answer is showing: older answers are dropped
  let refreshTimer = 0;

  // Asks the tab what is on its page. A failed refresh keeps the face it has
  // (and lets an earlier request that is still on its way answer).
  function fetchStatus(tabId, seq, refresh) {
    const req = ++statusReq;
    const gen = compareGen, sentHolding = holding;
    tabs.sendMessage(tabId, { type: 'GET_STATUS' }, res => {
      const failed = chrome.runtime.lastError || !res;
      if (seq !== targetSeq || req <= statusShown) return;
      // Compare shows YouTube's own page (nothing hidden): an answer sampled
      // during a hold is dropped and asked again once it ends.
      if (sentHolding || holding || gen !== compareGen) {
        if (holding) refreshAfterCompare = true; else refreshStatus();
        return;
      }
      if (failed && refresh) return;
      statusShown = req;
      setStatus(failed
        ? { kind: 'unreachable' }
        : {
          kind: 'page',
          page: res.page,
          channelCounts: Array.isArray(res.channelCounts) ? res.channelCounts : [],
          hidden: res.hidden || {},
          channel: res.channel || null,
          health: Array.isArray(res.health) ? res.health : [],
        });
    });
  }

  // A settings change alters what the page hides: re-read it once it settles (debounced).
  function refreshStatus() {
    clearTimeout(refreshTimer);
    if (!tabs || targetTabId === null) return;
    const seq = targetSeq, tabId = targetTabId;
    refreshTimer = setTimeout(() => {
      if (seq !== targetSeq) return;
      if (holding) { refreshAfterCompare = true; return; }
      fetchStatus(tabId, seq, true);
    }, STATUS_REFRESH_MS);
  }

  function setTarget(tab) {
    const seq = ++targetSeq;
    clearTimeout(refreshTimer);
    targetTabId = null;
    refreshAfterCompare = false;
    endCompare();
    if (port) port.disconnect();
    port = null;
    if (!tab || !isYouTube(tab.url)) {
      setStatus({ kind: 'outside' });
      return;
    }
    targetTabId = tab.id;
    const p = tabs.connect(tab.id, { name: 'byte-popup' });
    port = p;
    p.onDisconnect.addListener(() => {
      void chrome.runtime.lastError; // no content script in the tab
      if (port !== p) return;
      port = null;
      renderWindow();
    });
    if (hovered) send({ type: 'HIGHLIGHT', feature: hovered });
    setStatus({ kind: 'loading' });
    fetchStatus(tab.id, seq, false);
  }

  // As a real popup, the active tab can't change while it's open. Opened as a
  // tab (the e2e tests do this), it follows the tab brought to the front and
  // ignores its own.
  function watchActiveTab() {
    tabs.getCurrent(self => {
      tabs.query({ active: true, currentWindow: true }, found => {
        const tab = chrome.runtime.lastError ? null : found?.[0];
        setTarget(tab && tab.id !== self?.id ? tab : null);
      });
      if (!self) return;
      tabs.onActivated.addListener(({ tabId, windowId }) => {
        if (tabId === self.id || windowId !== self.windowId) return;
        tabs.get(tabId, tab => setTarget(chrome.runtime.lastError ? null : tab));
      });
    });
  }

  // The tab reports a health change while the popup is open (content.js
  // sends it to background.js; extension pages hear it too).
  chrome?.runtime?.onMessage?.addListener((msg, sender) => {
    if (!msg || msg.type !== 'HEALTH' || status.kind !== 'page') return;
    if (!sender || !sender.tab || sender.tab.id !== targetTabId) return;
    // The page that produced the report: the tab may have moved on since GET_STATUS.
    const healthPage = typeof msg.page === 'string' ? msg.page : status.page;
    status = { ...status, health: Array.isArray(msg.health) ? msg.health : [], healthPage };
    renderHealth();
  });

  // ── Load ──────────────────────────────────────────────

  // Turn on the colour transition only after the stored colour is painted.
  const ready = () => requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add('ready')));

  render();
  if (tabs) watchActiveTab(); else setStatus({ kind: 'outside' });
  if (!store) {
    ready();
    return;
  }
  store.get(null, all => {
    // A failed read leaves the defaults showing; reading lastError keeps it quiet.
    const failed = chrome.runtime.lastError;
    loaded = true;
    // Keep values this popup wrote before the read returned; the read may predate them.
    const fresh = {};
    for (const [k, v] of Object.entries(failed ? {} : all || {})) {
      if (!(k in written) && !savedBeforeLoad.has(k)) fresh[k] = v;
    }
    update(fresh);
    ready();
  });
  chrome.storage.onChanged?.addListener((changes, area) => {
    if (area !== 'local') return;
    const values = {};
    for (const [k, { newValue }] of Object.entries(changes)) {
      if (k in written) {
        if (written[k] === newValue) delete written[k];
        continue; // our own write, already showing
      }
      values[k] = newValue;
    }
    if (!Object.keys(values).length) return;
    update(values);
    // The count and the feed memory change on their own; they don't change the page.
    if (Object.keys(values).some(k => k !== S.COUNT && k !== S.FEED_MEMORY && k !== S.THEME && k !== S.ACCENT)) refreshStatus();
  });
})();
