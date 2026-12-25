// A Home feed for the offline specs, as YouTube renders it: the grid and
// load-more element of fragments/home-continuation.html with video cards
// (lockups) whose markup and rules were copied from the live page, 25 Dec
// 2026. Titles, channels and pictures are made up.
const { open, read } = require('./offline');

const FRAGMENT = read('test/e2e/fragments/home-continuation.html');
const CSS = `
  ytd-rich-item-renderer { font: 10px Roboto, Arial, sans-serif; }
  .ytdRichItemRendererLockup { flex: 1; min-width: 0; }
  .ytLockupViewModelHost { position: relative; display: flex; flex-direction: column; }
  .ytSpecTouchFeedbackShapeHost { position: absolute; inset: 0; pointer-events: none; }
  .ytLockupViewModelContentImage { display: block; position: relative; }
  .ytThumbnailViewModelHost { display: block; position: relative; aspect-ratio: 16 / 9; border-radius: 12px; overflow: hidden; }
  .ytThumbnailViewModelImage { position: absolute; inset: 0; background: #888; }
  .ytThumbnailBottomOverlayViewModelHost { position: absolute; left: 0; right: 0; bottom: 0; }
  .ytThumbnailBottomOverlayViewModelBadgeContainer { display: flex; justify-content: flex-end; padding: 8px; }
  .ytBadgeShapeHost { display: flex; height: 18px; padding: 1px 4px; background: rgba(0,0,0,.6); color: #fff; font-size: 12px; }
  .ytThumbnailOverlayProgressBarHostWatchedProgressBar { height: 4px; background: #ccc; }
  .ytThumbnailOverlayProgressBarHostWatchedProgressBarSegment { height: 4px; background: red; }
  .ytLockupMetadataViewModelHost { display: flex; padding-top: 12px; }
  .ytLockupMetadataViewModelAvatar { width: 36px; height: 36px; margin-right: 12px; }
  .ytLockupMetadataViewModelTextContainer { display: flex; flex-direction: column; flex: 1; min-width: 0; }
  .ytLockupMetadataViewModelHeadingReset { margin: 0; }
  .ytLockupMetadataViewModelTitle { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; max-height: 44px; overflow: hidden; padding-right: 24px; font: 500 16px/22px Roboto, Arial, sans-serif; color: #0f0f0f; text-decoration: none; }
  .ytContentMetadataViewModelMetadataRow { font: 400 14px/20px Roboto, Arial, sans-serif; color: #606060; }
  .ytAttributedStringLink { color: inherit; text-decoration: none; }
  .ytThumbnailViewModelImage { top: 50%; transform: translateY(-50%); height: 100%; }
  .ytLockupMetadataViewModelMenuButton { position: relative; top: -6px; }`;

// On screen YouTube shortens; the whole words are in aria-label.
const UNITS = { h: 'hour', d: 'day', w: 'week', mo: 'month', y: 'year' }, SIZES = { K: 'thousand', M: 'million' };
const whole = s => String(s).replace(/^(\d+)(h|d|w|mo|y) ago$/, (_, n, u) => `${n} ${UNITS[u]}${n === '1' ? '' : 's'} ago`).replace(/^([\d.]+)([KM])$/, (_, n, u) => `${n} ${SIZES[u]} views`);
const text = (s, last) => `<span${whole(s) === s ? '' : ` aria-label="${whole(s)}"`} class="ytAttributedStringHost ytContentMetadataViewModelMetadataText${last ? ' ytContentMetadataViewModelMetadataTextLastPart' : ''}" dir="auto">${s}</span>`;
const DOT = '<span aria-hidden="true" class="ytContentMetadataViewModelDelimiter"> • </span>';

// { id, title, channel, views, age, length, watched, live }
function lockup({ id, title, channel, views = '', age = '', length = '', watched = 0, live = false }) {
  const who = channel ? [text(`<span><a class="ytAttributedStringLink" href="/@${channel.replace(/\W/g, '')}">${channel}</a></span>`)] : [];
  const parts = live ? [...who, text(`${views} watching`, 1)]
    : [...who, `<span class="ytIconWrapperHost ytContentMetadataViewModelLeadingIcon"></span>${text(views)}`, text(age, 1)];
  const bar = watched ? `<yt-thumbnail-overlay-progress-bar-view-model><div class="ytThumbnailOverlayProgressBarHostWatchedProgressBar"><div class="ytThumbnailOverlayProgressBarHostWatchedProgressBarSegment" style="width: ${watched}%;"></div></div></yt-thumbnail-overlay-progress-bar-view-model>` : '';
  return `<ytd-rich-item-renderer class="ytdRichItemRendererHost style-scope ytd-rich-grid-renderer" data-id="${id}"><yt-lockup-view-model class="ytdRichItemRendererLockup"><div class="ytLockupViewModelHost ytLockupViewModelVertical">`
    + '<yt-touch-feedback-shape aria-hidden="true" class="ytSpecTouchFeedbackShapeHost"></yt-touch-feedback-shape>'
    + `<a class="ytLockupViewModelContentImage" href="/watch?v=${id}" tabindex="-1" aria-hidden="true"><yt-thumbnail-view-model class="ytThumbnailViewModelHost"><div class="ytThumbnailViewModelImage"></div>`
    + `<yt-thumbnail-bottom-overlay-view-model class="ytThumbnailBottomOverlayViewModelHost">${bar}<div class="ytThumbnailBottomOverlayViewModelBadgeContainer"><yt-thumbnail-badge-view-model><badge-shape class="ytBadgeShapeHost ${live ? 'ytBadgeShapeThumbnailLive' : 'ytBadgeShapeThumbnailDefault'}"><div class="ytBadgeShapeText">${live ? 'LIVE' : length}</div></badge-shape></yt-thumbnail-badge-view-model></div></yt-thumbnail-bottom-overlay-view-model></yt-thumbnail-view-model></a>`
    + `<div class="ytLockupViewModelMetadata"><yt-lockup-metadata-view-model class="ytLockupMetadataViewModelHost">${channel ? '<div class="ytLockupMetadataViewModelAvatar"></div>' : ''}<div class="ytLockupMetadataViewModelTextContainer">`
    + `<h3 class="ytLockupMetadataViewModelHeadingReset" title="${title}"><a class="ytLockupMetadataViewModelTitle" href="/watch?v=${id}"><span class="ytAttributedStringHost" role="text">${title}</span></a></h3>`
    + `<div class="ytLockupMetadataViewModelMetadata"><yt-content-metadata-view-model><div class="ytContentMetadataViewModelMetadataRow" role="group">${parts.join(DOT)}</div></yt-content-metadata-view-model></div></div>`
    + '<div class="ytLockupMetadataViewModelMenuButton"><button type="button" aria-label="More actions">⋮</button></div></yt-lockup-metadata-view-model></div></div></yt-lockup-view-model></ytd-rich-item-renderer>';
}

const VIDEOS = [
  { id: 'v0', title: 'THIS CHANGED EVERYTHING!!! 😱🔥', channel: 'Desk Theory', views: '4.1M', age: '2d ago', length: '18:04' },
  { id: 'v1', title: 'The quiet genius of city buses', channel: 'Transit Notes', views: '1.2M', age: '1w ago', length: '24:51', watched: 62 },
  { id: 'v2', title: 'I tried living on $1 a day and it was INSANE', channel: 'Volt Lab', views: '8.8M', age: '5h ago', length: '21:30' },
  { id: 'v3', title: 'Why the new phone can’t beat a five year old one', channel: 'Under the Hood', views: '640K', age: '3w ago', length: '9:12', watched: 100 },
  { id: 'v4', title: 'lofi radio, beats to relax and study to', channel: 'Quiet Hours', views: '1.2K', live: true },
  { id: 'v5', title: 'How a lighthouse keeper spends the winter alone on a rock in the North Sea, and what it teaches us about doing less with more time on our hands', channel: 'Far North', views: '97K', age: '6d ago', length: '1:31:15' },
  { id: 'v6', title: 'Building a tiny game in 48 hours', channel: 'Pixel Sprint', views: '154K', age: '2w ago', length: '27:33' },
  { id: 'v7', title: 'A slow train across Hokkaido', channel: 'Transit Notes', views: '640K', age: '4mo ago', length: '58:12' },
];
const MORE = [
  { id: 'm0', title: 'One pan, four dinners', channel: 'Pan and Pantry', views: '72K', age: '5d ago', length: '6:48' },
  { id: 'm1', title: 'Why old maps put east at the top', channel: 'Far North', views: '310K', age: '1h ago', length: '8:21' },
];

async function feed(page, stored = {}, { videos = VIDEOS, extra = '', width = 1500 } = {}) {
  await page.setViewportSize({ width, height: 1000 });
  const errors = await open(page, 'https://www.youtube.com/', stored);
  await page.evaluate(([html, css]) => {
    document.getElementById('yt-emulation').textContent = `body { margin: 0; } ytd-app, ytd-page-manager, ytd-browse { display: block; } ytd-page-manager > [hidden] { display: none; } ${css}`;
    const tpl = document.createElement('template');
    tpl.innerHTML = html;
    document.querySelector('ytd-page-manager').append(tpl.content.querySelector('ytd-browse'));
    window.__more = cards => document.querySelector('ytd-continuation-item-renderer').insertAdjacentHTML('beforebegin', cards);
  }, [FRAGMENT.replace('<!--CARDS-->', videos.map(lockup).join('') + extra), CSS]);
  return errors;
}

// The feed's cards top to bottom, left to right: { id, x, y, w, h }.
const cards = page => page.evaluate(() => [...document.querySelectorAll('ytd-rich-grid-renderer > #contents > ytd-rich-item-renderer')]
  .map(el => { const b = el.getBoundingClientRect(); return { id: el.dataset.id, x: Math.round(b.left), y: Math.round(b.top + scrollY), w: Math.round(b.width), h: Math.round(b.height) }; })
  .filter(b => b.h).sort((a, b) => a.y - b.y || a.x - b.x));
const order = async page => (await cards(page)).map(c => c.id).join(' ');

module.exports = { feed, cards, order, lockup, VIDEOS, MORE };
