// Service worker: initialises storage on first install and keeps the toolbar
// icon in the chosen accent colour. Chrome loads the libs with importScripts;
// Firefox loads them through manifest background.scripts.
if (typeof importScripts === 'function') importScripts('lib/core.js', 'lib/mark.js');

const ICON_SIZES = [16, 32];
const imageSet = pixels => Object.fromEntries(ICON_SIZES.map(px => [px, new ImageData(pixels(px), px, px)]));

async function accentState() {
  const { ACCENT, PAUSED } = ByteCore.STORAGE;
  const stored = await chrome.storage.local.get([ACCENT, PAUSED]);
  return { accent: ByteCore.paletteFor(stored[ACCENT]).accent, paused: stored[PAUSED] === true };
}

async function syncToolbarIcon() {
  try {
    const { accent, paused } = await accentState();
    const pixels = paused
      ? px => ByteMark.markOutlinePixels(px, ByteMark.OUTLINE_HEX)
      : px => ByteMark.markPixels(px, accent);
    await chrome.action.setIcon({ imageData: imageSet(pixels) });
    await chrome.action.setTitle?.({ title: paused ? 'BYTE (Paused)' : 'BYTE' });
  } catch (e) {
    console.warn('BYTE: could not update the toolbar icon', e);
  }
  // Tabs BYTE gave their own accent tile (after a health failure) follow too.
  queueIcons(async () => {
    const icons = await loadTabIcons();
    const { accent, paused } = await accentState();
    for (const [tabId, kind] of icons) {
      if (kind !== 'accent') continue;
      try {
        await setTabIcon(tabId, paused ? 'outline' : 'accent', accent);
        await chrome.action.setTitle?.({ tabId, title: paused ? 'BYTE (Paused)' : 'BYTE' });
      } catch (_) { icons.delete(tabId); } // closed meanwhile
    }
    await saveTabIcons();
  });
}

// ── Page health: icon 2 (round 3) ──
// content.js reports [{feature, check}] when its page's health changes. A
// failure gets the outline tile on that tab only, named in the tooltip; a
// healthy page gets the accent tile back. A tab's own icon can't be cleared,
// only replaced, so BYTE remembers which tabs have one (in storage.session,
// which outlives the worker) and re-tints those when the accent changes.
const TAB_ICONS_KEY = 'byte_tab_icons';
let tabIcons = null; // Map tabId -> 'outline' | 'accent', loaded once

// Icon work runs one job at a time, in order: a quick failure-then-healthy
// (or the reverse) must end on the last state, whatever each await takes.
let iconQueue = Promise.resolve();
function queueIcons(job) {
  iconQueue = iconQueue.then(job).catch(e => console.warn('BYTE: could not update the tab icon', e));
  return iconQueue;
}

async function loadTabIcons() {
  if (tabIcons) return tabIcons;
  let saved = {};
  try { saved = (await chrome.storage.session.get(TAB_ICONS_KEY))[TAB_ICONS_KEY] || {}; } catch (_) { /* no storage.session */ }
  if (!tabIcons) tabIcons = new Map(Object.entries(saved).map(([id, kind]) => [Number(id), kind]));
  return tabIcons;
}

async function saveTabIcons() {
  try { await chrome.storage.session.set({ [TAB_ICONS_KEY]: Object.fromEntries(tabIcons) }); } catch (_) { /* memory only */ }
}

async function setTabIcon(tabId, kind, accent) {
  const pixels = kind === 'outline'
    ? px => ByteMark.markOutlinePixels(px, ByteMark.OUTLINE_HEX)
    : px => ByteMark.markPixels(px, accent);
  await chrome.action.setIcon({ tabId, imageData: imageSet(pixels) });
}

// Unqueued: call it only from inside a queueIcons job.
async function applyTabHealth(tabId, health) {
  const icons = await loadTabIcons();
  const { accent, paused } = await accentState();
  const kind = health.length ? 'outline' : 'accent';
  icons.set(tabId, kind);
  await saveTabIcons();
  await setTabIcon(tabId, paused || kind === 'outline' ? 'outline' : 'accent', accent); // rejects if the tab closed meanwhile
  await chrome.action.setTitle?.({ tabId, title: paused ? 'BYTE (Paused)' : ByteCore.healthTitle(health) });
}

function setTabHealth(tabId, health) {
  return queueIcons(() => applyTabHealth(tabId, health));
}

chrome.runtime.onMessage?.addListener((msg, sender) => {
  if (!msg || msg.type !== 'HEALTH' || !sender || !sender.tab || !Number.isInteger(sender.tab.id)) return;
  const health = Array.isArray(msg.health) ? msg.health.filter(h => h && typeof h.feature === 'string') : [];
  setTabHealth(sender.tab.id, health);
});

// A page load in that tab starts healthy (content.js reports again if not).
// The reset runs inside this job, so it can't land behind (and overwrite) a
// report the new page queued meanwhile.
chrome.tabs?.onUpdated?.addListener((tabId, info) => {
  if (!info || info.status !== 'loading') return;
  queueIcons(async () => {
    if ((await loadTabIcons()).get(tabId) === 'outline') await applyTabHealth(tabId, []);
  });
});

chrome.tabs?.onRemoved?.addListener(tabId => {
  queueIcons(async () => {
    if ((await loadTabIcons()).delete(tabId)) await saveTabIcons();
  });
});

chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason !== 'install') { syncToolbarIcon(); return; }
  chrome.storage.local.set({
    byte_hide_shorts: true,
    byte_paused: false,
    byte_channel_bar: true,
    byte_accent: 'lime',
    byte_theme: 'system',
    byte_count: 0,
    byte_grid_columns: 3,
    byte_list_view: false,
    byte_calm_titles: false,
    byte_hide_promos: true,
    byte_miniplayer: true,
  });
});

// onInstalled and onStartup don't fire when the extension is re-enabled or the
// worker restarts, so draw the icon every time this script loads. On a fresh
// install the accent key is absent, so this draws the default accent.
syncToolbarIcon();
chrome.runtime.onStartup.addListener(syncToolbarIcon);

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && (ByteCore.STORAGE.ACCENT in changes || ByteCore.STORAGE.PAUSED in changes)) syncToolbarIcon();
});
