// Console diagnostic for Curate (KIV-3): what YouTube's own card menu offers.
// Paste into the console of a signed-in youtube.com Home tab. It opens the ⋮ menu
// on up to four cards, reads it and closes it. It never presses anything in a
// menu, sends nothing, and the report has no titles, channel names, links or ids.
// It ends by copying the report; if that fails, run copy(byteCurate).
(async () => {
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const until = async (test, ms = 3000) => { for (const t = Date.now(); Date.now() - t < ms; await wait(50)) { const r = test(); if (r) return r; } return null; };
  const shown = e => !!e && e.getClientRects().length > 0;
  const path = a => { try { return decodeURIComponent(new URL(a.href).pathname).toLowerCase(); } catch (_) { return ''; } };
  const ITEM = 'yt-list-item-view-model, ytd-menu-service-item-renderer, ytd-menu-navigation-item-renderer, ytd-toggle-menu-service-item-renderer';
  const openItems = () => [...document.querySelectorAll('ytd-popup-container, tp-yt-iron-dropdown')].flatMap(p => [...p.querySelectorAll(ITEM)]).filter(shown).filter((e, i, a) => a.indexOf(e) === i);
  const about = e => ({ tag: e.tagName.toLowerCase(), text: e.innerText.trim().split('\n')[0].slice(0, 60), role: e.getAttribute('role') || e.querySelector('[role]')?.getAttribute('role') || null, icon: (e.querySelector('svg path')?.getAttribute('d') || '').slice(0, 24) });
  const close = async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true })); if (!await until(() => !openItems().length, 800)) document.body.click(); await until(() => !openItems().length, 800); };

  const cards = [...document.querySelectorAll('ytd-rich-item-renderer')].filter(shown);
  const channel = c => { const a = c.querySelector('a[href^="/@"], a[href^="/channel/"]'); return a ? path(a) : ''; };
  // Channels in the sidebar, the only place on Home that says who you follow.
  const guide = new Set([...document.querySelectorAll('ytd-guide-section-renderer ytd-guide-entry-renderer a[href^="/@"], ytd-guide-section-renderer ytd-guide-entry-renderer a[href^="/channel/"]')].map(path));
  const inGuide = cards.filter(c => guide.has(channel(c))), others = cards.filter(c => channel(c) && !guide.has(channel(c)));
  const report = {
    byte: 'curate-1', browser: navigator.brave ? 'brave' : /firefox/i.test(navigator.userAgent) ? 'firefox' : 'chromium', lang: document.documentElement.lang,
    page: location.pathname === '/' ? 'home' : 'other', signedIn: !!document.querySelector('#avatar-btn'),
    cards: cards.length, guideOpen: shown(document.querySelector('ytd-guide-renderer')), guideChannels: guide.size,
    guideHasMore: !!document.querySelector('ytd-guide-section-renderer ytd-guide-collapsible-entry-renderer'), cardsFromGuideChannels: inGuide.length,
    watchedLines: document.querySelectorAll('.ytThumbnailOverlayProgressBarHostWatchedProgressBarSegment, ytd-thumbnail-overlay-resume-playback-renderer #progress').length, menus: [],
  };
  const y = scrollY;
  for (const [from, c] of [...inGuide.slice(0, 2).map(c => ['a channel in the sidebar', c]), ...others.slice(0, 2).map(c => ['another channel', c])]) {
    const b = [...c.querySelectorAll('button')].filter(e => shown(e) && e.closest('ytd-menu-renderer, .ytLockupMetadataViewModelMenuButton, button-view-model')).pop();
    if (!b) { report.menus.push({ from, error: 'no menu button' }); continue; }
    const t = performance.now();
    b.click();
    const found = await until(() => openItems().length && openItems());
    report.menus.push({ from, button: { label: b.getAttribute('aria-label'), wrapper: b.closest('ytd-menu-renderer, .ytLockupMetadataViewModelMenuButton, button-view-model').tagName.toLowerCase() }, ms: Math.round(performance.now() - t), popup: found ? found[0].closest('ytd-popup-container > *')?.tagName.toLowerCase() : null, items: (found || []).map(about) });
    await close();
  }
  scrollTo(0, y);
  report.closed = !openItems().length;
  window.byteCurate = JSON.stringify(report, null, 1);
  try { await navigator.clipboard.writeText(window.byteCurate); console.log('BYTE: copied. Paste it to Claude.'); } catch (_) { console.log('BYTE: now run  copy(byteCurate)  and paste it to Claude.'); }
  console.log(window.byteCurate);
})();
