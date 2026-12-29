// A fake signed-in Home for Curate's specs: cards as YouTube marks them up, and
// its card menu with the structure seen live on 25 Dec 2026. Every press of a
// menu entry is written down in window.__pressed as [video id, entry].
const { expect } = require('@playwright/test');
const { open } = require('./offline');

const id = i => `vid${String(i).padStart(8, '0')}`;
const LABELS = { less: 'Not interested', stop: 'Don\'t recommend channel' };

function build({ n, more, dark, special }) {
  document.documentElement.toggleAttribute('dark', dark);
  document.body.style.cssText = `margin:0;font-family:sans-serif;background:${dark ? '#0f0f0f' : '#fff'};color:${dark ? '#f1f1f1' : '#0f0f0f'}`;
  if (!dark) document.head.insertAdjacentHTML('beforeend', '<style>:root{--yt-sys-color-baseline--text-primary:#0f0f0f;--yt-sys-color-baseline--text-secondary:#606060;--yt-sys-color-baseline--outline:rgba(0,0,0,.1);--yt-sys-color-baseline--base-background:#fff;--yt-sys-color-baseline--additive-background:rgba(0,0,0,.05)}</style>');
  document.head.insertAdjacentHTML('beforeend', '<style>ytd-rich-grid-renderer a{color:inherit;text-decoration:none}ytd-rich-item-renderer img{width:100%;height:120px;border-radius:12px;display:block;object-fit:cover}ytd-rich-item-renderer h3{margin:8px 0 2px;font-size:14px}</style>');
  // ch0…ch6 have several videos each; one0, one1… have one.
  const M = 'ytContentMetadataViewModelMetadataText', vid = i => `vid${String(i).padStart(8, '0')}`;
  // special: { card number: 'mix' | 'id' | names } - a mix has no channel; 'id': its channel
  // links by /channel/<id>; names: made by several channels, as seen live on 28 Dec 2026.
  const who = (i, ch) => { const is = special[i]; return is === 'mix' ? '' : is === 'id' ? '<a href="/channel/UCplain">Plain Id</a>' : is ? `<yt-avatar-stack-view-model role="button" aria-label="Collaboration channels"></yt-avatar-stack-view-model><span class="${M}">${is}</span>` : `<a href="/@${ch}">Channel ${ch}</a>`; };
  const card = i => { const ch = i % 12 === 11 ? `one${(i - 11) / 12}` : `ch${(i * i) % 7}`; return `<ytd-rich-item-renderer data-n="${i}"${special[i] === 'mix' ? ' data-mix' : ''}><img src="https://i.ytimg.com/vi/${vid(i)}/hq.jpg"><h3 title="Video number ${i}"><a href="/watch?v=${vid(i)}">Video number ${i}</a></h3>${who(i, ch)} <span class="${M}">${i === 9 ? '312' : '12 thousand'} views</span> <span class="${M}">${i % 13 === 0 ? '9 years' : '2 weeks'} ago</span><div class="ytBadgeShapeText">${i % 10 === 3 ? '2:30' : '12:30'}</div><button-view-model><button aria-label="More actions">⋮</button></button-view-model></ytd-rich-item-renderer>`; };
  const manager = document.querySelector('ytd-page-manager');
  manager.style.cssText = 'display:block;margin:56px 24px 0';
  manager.append(window.__page('home', Array.from({ length: n }, (_, i) => card(i)).join('') + (more ? '<ytd-continuation-item-renderer style="display:block;height:200px"></ytd-continuation-item-renderer>' : '')));
}

// YouTube's card menu, for any page of cards.
function cardMenu(labels) {
  document.querySelector('ytd-app').insertAdjacentHTML('beforeend', '<ytd-popup-container><tp-yt-iron-dropdown style="display:none;position:fixed;right:20px;top:80px;background:#333;color:#fff;z-index:2202"><yt-list-view-model></yt-list-view-model></tp-yt-iron-dropdown></ytd-popup-container>');
  const drop = document.querySelector('tp-yt-iron-dropdown'), list = drop.firstChild;
  window.__pressed = [];
  // As YouTube draws it (seen on its own code, 28 Dec 2026): no link, no id.
  const box = '<yt-lockup-view-model><div class="ytDismissibleItemReplacedContent"><notification-multi-action-renderer tabindex="-1"><span>Video removed</span><button>Undo</button><button>Tell us why</button></notification-multi-action-renderer></div></yt-lockup-view-model>';
  window.__menu = { delay: 60, labels, opened: 0, seen: 0, box };
  const close = () => { drop.style.display = 'none'; };
  document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
  document.querySelector('#contents').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b || b.closest('.ytDismissibleItemReplacedContent')) return;
    const from = b.closest('ytd-rich-item-renderer');
    window.__menu.opened++;
    setTimeout(() => {
      list.replaceChildren(...['Add to queue', window.__menu.labels.less, from.hasAttribute('data-mix') ? '' : window.__menu.labels.stop, 'Report'].filter(Boolean).map(text => {
        const item = document.createElement('yt-list-item-view-model'), button = document.createElement('button');
        button.setAttribute('role', 'menuitem');
        button.textContent = text;
        item.append(button);
        button.addEventListener('click', () => {
          window.__pressed.push([/v=([\w-]+)/.exec(from.innerHTML)[1], text]);
          close();
          from.innerHTML = window.__menu.box;
        });
        return item;
      }));
      drop.style.display = 'block';
      if (getComputedStyle(drop).opacity !== '0') window.__menu.seen++;
      list.querySelector('button').focus();
    }, window.__menu.delay);
  });
}

// Made-up pictures in place of YouTube's.
const pictures = page => page.route('https://i.ytimg.com/**', r => { const hue = parseInt(r.request().url().replace(/\D/g, '').slice(-6), 10) * 47 % 360; return r.fulfill({ contentType: 'image/svg+xml', body: `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="hsl(${hue} 40% 38%)"/></svg>` }); });

// opts: n cards; more: still feed to load; labels: the menu's words; script: ytInitialData.
// The page data of cards made by several channels (KIV-118): people = { card number:
// [[name, handle, channel id], ...] }. pages: { path: ytInitialData } answers what BYTE
// loads to find a code. What YouTube's own code is asked to send is in window.__codes;
// window.__takes = false is YouTube saying no.
const UC = c => `UC${c.repeat(22)}`;
async function several(page, people, pages = {}) {
  await page.route(u => /^\/(channel\/|watch)/.test(u.pathname), r => {
    const u = new URL(r.request().url()), path = u.pathname + u.search;
    loads.push(path);
    return r.fulfill({ contentType: 'text/html', body: `<html><script>var ytInitialData = ${JSON.stringify(pages[path] || {})};</script></html>` });
  });
  const loads = [];
  await page.evaluate(all => {
    for (const [n, them] of Object.entries(all)) {
      const listItems = them.map(([name, handle, id]) => ({ listItemViewModel: { title: { content: name }, rendererContext: { commandContext: { onTap: { innertubeCommand: { commandMetadata: { webCommandMetadata: { url: `/@${handle}` } }, browseEndpoint: { browseId: id } } } } } } }));
      const image = { avatarStackViewModel: { rendererContext: { commandContext: { onTap: { innertubeCommand: { showDialogCommand: { panelLoadingStrategy: { inlineContent: { dialogViewModel: { customContent: { listViewModel: { listItems } } } } } } } } } } } };
      document.querySelector(`[data-n="${n}"]`).rawProps = { data: () => ({ content: { lockupViewModel: { metadata: { lockupMetadataViewModel: { image } } } } }) };
    }
    window.__codes = [];
    window.__takes = true;
    document.querySelector('ytd-app').addEventListener('yt-action', e => {
      const [, command] = e.detail.args;
      window.__codes.push(command.feedbackEndpoint.feedbackToken);
      e.detail.returnValue.push({ ajaxPromise: Promise.resolve({ data: { feedbackResponses: [{ isProcessed: window.__takes }] } }) });
    });
  }, people);
  return loads;
}
const lockup = (video, owner, code) => ({ lockupViewModel: { contentId: video, contentType: 'LOCKUP_CONTENT_TYPE_VIDEO', metadata: { lockupMetadataViewModel: { image: { browseId: owner }, menu: code ? [{ listItemViewModel: { leadingImage: { sources: [{ clientResource: { imageName: 'REMOVE' } }] }, rendererContext: { commandContext: { onTap: { innertubeCommand: { feedbackEndpoint: { feedbackToken: code } } } } } } }] : [] } } } });

async function home(page, { n = 36, more = false, labels = LABELS, dark = true, stored = {}, script = '', special = {} } = {}) {
  await pictures(page);
  const errors = await open(page, 'https://www.youtube.com/', stored, { body: script && `<script>${script}</script>` });
  await page.evaluate(build, { n, more, dark, special });
  await page.evaluate(cardMenu, labels);
  await expect(page.locator('.byte-ib-load')).toHaveText('Tools');
  return errors;
}

// Curate: puts the pointer on a card (YouTube's cards rest under BYTE's two
// choices, so Playwright's own hover() waits forever), and picks one of the two.
async function pointAt(page, card) {
  await card.scrollIntoViewIfNeeded();
  const spot = async () => { const b = await card.boundingBox(); return [b.x + Math.min(40, b.width / 4), b.y + b.height - 6]; };
  let at = await spot();
  // Under the dock: scrolled out from there, as you would.
  if (await card.evaluate((c, [x, y]) => { const on = document.elementFromPoint(x, y); return !on || !!on.closest('.byte-dock'); }, at)) {
    await card.evaluate(c => c.scrollIntoView({ block: 'center' }));
    at = await spot();
  }
  await page.mouse.move(...at);
}
async function choose(page, card, act = 'less') {
  await pointAt(page, card);
  await expect(card).toHaveAttribute('data-byte-ask', ''); // after a scroll they come a moment later
  await page.locator(`.byte-ask button[data-act="${act}"]`).click();
}

// Remove is held down, not clicked.
async function agree(page) {
  const b = page.locator('.byte-dk:not([inert]) .byte-big');
  await b.hover();
  await page.mouse.down();
  await expect(b).toHaveCount(0);
  await page.mouse.up();
}

module.exports = { several, lockup, UC, agree, home, id, LABELS, cardMenu, pictures, pointAt, choose };
