// How smooth BYTE is in a real, signed-in profile (KIV-6). Read-only: it counts
// frames while you use the page, and says what BYTE was showing meanwhile. The
// report has no titles, names, links or ids: copy it whole.
//
// On youtube.com, open the console, paste all of this and press Enter. Then use
// BYTE for a minute: open and close the channel bar, open Tools, run Analyze
// feed, start Curate, scroll, pick a video and take it back. Then: copy(bytePerf())
(() => {
  const has = sel => !!document.querySelector(sel);
  const doing = () => [
    location.pathname === '/' ? 'home' : location.pathname.split('/')[1].replace(/^@.*/, 'channel') || 'other',
    has('#byte-insight[data-loading]') && 'loading the feed',
    has('.byte-tools:not([inert])') && (has('.byte-tool[data-on]#byte-tool-curate') ? 'Tools: Curate' : 'Tools: Analyze'),
    has('.byte-sort-menu') && 'Sort menu',
    has('html[data-byte-curate]') && 'picking',
    has('.byte-d-check') && 'review', has('.byte-d-hold') && 'undo time', has('#byte-dust') && 'removing',
    has('#byte-insight[data-expanded]') && 'channel list open', has('#byte-insight[data-peek]') && 'channel list under the stuck row',
    performance.now() - scrolled < 150 && 'scrolling',
  ].filter(Boolean).join(' + ');
  let last = 0, scrolled = -1000, on = true, gaps = [];
  const seen = new Map(), started = performance.now();
  addEventListener('scroll', () => { scrolled = performance.now(); }, { passive: true, capture: true });
  const step = t => {
    if (last && !document.hidden) {
      const gap = t - last, what = doing(), s = seen.get(what) || { frames: 0, over20: 0, over50: 0, worst: 0 };
      if (gaps.length < 600) gaps.push(gap);
      s.frames++;
      if (gap > 20) s.over20++;
      if (gap > 50) s.over50++;
      s.worst = Math.max(s.worst, Math.round(gap));
      seen.set(what, s);
    }
    last = document.hidden ? 0 : t;
    if (on) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
  window.bytePerf = () => {
    on = false;
    gaps = gaps.sort((a, b) => a - b);
    return JSON.stringify({
      seconds: Math.round((performance.now() - started) / 1000),
      browser: (navigator.userAgent.match(/(Firefox|Edg|Chrome)\/\d+/) || ['other'])[0],
      screenHz: Math.round(1000 / (gaps[gaps.length >> 1] || 16.7)),
      cards: document.querySelectorAll('ytd-rich-item-renderer').length,
      styles: [...document.querySelectorAll('style[id^="byte-"]')].map(s => s.id),
      moments: Object.fromEntries([...seen].sort((a, b) => b[1].over20 - a[1].over20)),
    }, null, 1);
  };
  return 'Counting frames. Use BYTE for a minute, then: copy(bytePerf())';
})();
