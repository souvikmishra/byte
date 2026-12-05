// BYTE feed diagnostics: the "Most relevant" shelf and channel avatars. Dev tool, not part of the extension.
//
// 1. Open YouTube signed in, go to Subscriptions, scroll down a little and back up.
// 2. Open DevTools > Console (Cmd+Option+J), paste this whole file, press Enter.
//    (Chrome/Brave may ask you to type "allow pasting" first.)
// 3. The report is copied to your clipboard; paste it to whoever is debugging.
//    To re-run after clicking the shelf's "Show more": copy(byteFeedReport())
(() => {
  const page = document.querySelector('ytd-page-manager#page-manager > :not([hidden])') || document;
  const vars = [
    '--ytd-rich-grid-items-per-row', '--ytd-rich-grid-slim-items-per-row', '--ytd-rich-shelf-items-count',
    '--ytd-rich-grid-item-min-width', '--ytd-rich-grid-item-max-width', '--ytd-rich-grid-item-margin',
  ];
  const attrs = el => el ? [...el.attributes].map(a => a.value === '' ? a.name : `${a.name}=${a.value.slice(0, 60)}`) : null;
  const chain = el => { const out = []; for (let p = el; p && p.tagName && out.length < 7; p = p.parentElement) out.push(p.tagName.toLowerCase() + (p.id ? '#' + p.id : '')); return out; };
  const cssVars = el => el ? Object.fromEntries(vars.map(v => [v, getComputedStyle(el).getPropertyValue(v).trim()])) : null;
  const width = el => el ? Math.round(el.getBoundingClientRect().width) : null;

  function shelfReport() {
    const shelves = [...page.querySelectorAll('ytd-rich-shelf-renderer')];
    return shelves.slice(0, 3).map(shelf => {
      const items = [...shelf.querySelectorAll('ytd-rich-item-renderer')];
      const shown = items.filter(i => i.offsetWidth > 0);
      const contents = shelf.querySelector('#contents');
      return {
        title: shelf.querySelector('#title')?.textContent.trim() || null,
        chain: chain(shelf),
        shelfAttrs: attrs(shelf),
        sectionAttrs: attrs(shelf.closest('ytd-rich-section-renderer')),
        shelfVars: cssVars(shelf),
        contentsVars: cssVars(contents),
        contentsDisplay: contents ? getComputedStyle(contents).display + ' / ' + getComputedStyle(contents).gridTemplateColumns : null,
        contentsWidth: width(contents),
        items: items.length,
        shownItems: shown.length,
        firstItemAttrs: attrs(items[0]),
        itemWidths: shown.slice(0, 6).map(width),
        itemVars: cssVars(items[0]),
        buttons: [...shelf.querySelectorAll('button, [role=button]')].slice(0, 8)
          .map(b => (b.getAttribute('aria-label') || b.textContent.trim()).slice(0, 40)).filter(Boolean),
      };
    });
  }

  function avatarReport() {
    const cards = [...page.querySelectorAll('ytd-rich-grid-renderer #contents > ytd-rich-item-renderer')];
    const avatarImg = c => c.querySelector('yt-avatar-shape img, yt-decorated-avatar-view-model img, #avatar img');
    const withSrc = cards.filter(c => avatarImg(c)?.getAttribute('src'));
    const noImg = cards.filter(c => !avatarImg(c));
    const emptySrc = cards.filter(c => avatarImg(c) && !avatarImg(c).getAttribute('src'));
    const vh = innerHeight;
    const inView = c => { const r = c.getBoundingClientRect(); return r.bottom > -200 && r.top < vh + 200; };
    const sample = noImg[0] || emptySrc[0];
    return {
      cards: cards.length,
      avatarWithSrc: withSrc.length,
      avatarImgEmptySrc: emptySrc.length,
      noAvatarImg: noImg.length,
      withSrcInView: withSrc.filter(inView).length,
      missingInView: [...noImg, ...emptySrc].filter(inView).length,
      sampleMissingAvatarHTML: sample ? (sample.querySelector('a[href^="/@"]')?.closest('[class*="avatar" i], #avatar, yt-decorated-avatar-view-model, a') || sample.querySelector('a[href^="/@"]'))?.outerHTML.slice(0, 900) : null,
      sampleOkAvatarHTML: withSrc[0] ? avatarImg(withSrc[0]).closest('yt-avatar-shape, yt-decorated-avatar-view-model, a')?.outerHTML.slice(0, 600) : null,
    };
  }

  window.byteFeedReport = () => JSON.stringify({
    url: location.pathname,
    viewport: [innerWidth, innerHeight],
    byteGridStyle: !!document.getElementById('byte-grid-style'),
    shelves: shelfReport(),
    avatars: avatarReport(),
  }, null, 2);
  try { copy(window.byteFeedReport()); console.log('BYTE feed report copied to the clipboard.'); }
  catch (_) { console.log(window.byteFeedReport()); }
})();
