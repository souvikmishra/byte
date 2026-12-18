// What happens when, in seconds. The film and the README GIF loop share every
// component and differ only in their script.
//
// BYTE's motion (lib/core.js MOTION, content.js transition/arrive): leaving
// content fades for HIDE_MS 200 (a full-width row inside the FLIPping grid only
// fades and lifts 4px), then BYTE commits and the grid FLIPs for FLIP_MS 300;
// arrivals fade in for SHOW_MS 260; the channel bar unfolds in UNFOLD_MS 280.
// All on cubic-bezier(.2,.8,.2,1). The film plays every one of them at SLOW x
// length so it reads on video (1.3x; the v1 film used 2x). Order, curve and keyframes are BYTE's.
export const SLOW = 1.3;
export const MS = { hide: 0.2 * SLOW, flip: 0.3 * SLOW, show: 0.26 * SLOW, unfold: 0.28 * SLOW, fold: 0.2 * SLOW };
// The page reacts to a popup click on the next storage event: a few frames here.
export const REACT = 0.1;

export type Layout = { x: number; y: number; s: number };
// Laptop (1474 x 873 unscaled; screen at 135,30, page under its 44px browser bar) on the 1920 x 1080 canvas.
// Focus helper: put laptop point (lx, ly) at canvas point (cx, cy) at scale s.
export const focus = (s: number, lx: number, ly: number, cx: number, cy: number): Layout => ({ s, x: cx - lx * s, y: cy - ly * s });
// Page px (under the browser bar) to laptop px.
const lx = (px: number) => 135 + px, ly = (py: number) => 74 + py;
export const L = {
  // Beside the popup: the whole laptop, 80px clear of it, centred on the popup's visible height (48..946).
  side: { x: 48, y: 166, s: 0.76 },
  // The feature tour: the same laptop, top-aligned with the popup, so the callouts sit under it.
  tour: { x: 48, y: 48, s: 0.76 },
  // The watch page's player, its title and channel row, and the up-next thumbnails (page x 6..996,
  // y 60..617): the top edge falls in the gap under YouTube's header and the right edge in the gap
  // between the thumbnails (824..992) and their titles (1000..), so nothing is cut through.
  player: { s: 1.94, x: 1920 - lx(996) * 1.94, y: -ly(60) * 1.94 },
  // The search box (page 247,8 640x40), centred on the typed query (page x 264..509) and close
  // enough to read it on a phone: 16px type at 59px (12px at 390 wide). The box's right end runs off frame.
  search: focus(3.7, lx(400), ly(28), 960, 360),
  // The whole page from YouTube's header down (the browser bar is above the frame), placed so the
  // mini player's corner box sits as far from the frame's bottom edge as from its right (100px).
  page: { s: 1.4, x: -42, y: -ly(0) * 1.4 },
  // Film v4 (bare Stage, no laptop): the whole page fitted to the frame's height (709px of page → 1080),
  // centred; the 43px either side is YouTube's own background, so it reads as full-bleed.
  full: { s: 1080 / 709, x: (1920 - 1204 * (1080 / 709)) / 2 - 135 * (1080 / 709), y: -ly(0) * (1080 / 709) },
  // Film v4: the page under a 170px band for the line (one place to read, never over the product):
  // 709px of page fills the 910px below the band, centred left to right.
  under: { s: 910 / 709, x: (1920 - 1204 * (910 / 709)) / 2 - 135 * (910 / 709), y: 170 - ly(0) * (910 / 709) },
};
// Page rects (page px) the film points at, measured from the copy's CSS.
export type PageRect = { x: number; y: number; w: number; h: number };
export const RECT = {
  searchBox: { x: 247, y: 8, w: 640, h: 40 },
  player: { x: 24, y: 76, w: 776, h: 436.5 },
  // The subtitle line on the playing video (.w-cap: 62px above the player's bottom, centred on it).
  caption: { x: 286, y: 416, w: 252, h: 34 },
  // YouTube's mini player (.yt-mp: right 16, bottom 16, 400 wide; its video 400x225, then the title row).
  mini: { x: 788, y: 408, w: 400, h: 285 },
  miniVid: { x: 788, y: 408, w: 400, h: 225 },
  screen: { x: 0, y: 0, w: 1204, h: 709 },
};

// Typing: about 10 characters a second (a quick, believable hand; at 13 the strikes smeared together), with seeded jitter so every render is the same.
export const TYPE_CPS = 10;
export const rng = (seed: number) => {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
};
// The time of each keystroke: the first at `start`, then gaps that average 1/cps
// (each 0.55-1.45x, a little longer around spaces, as hands do).
export function keystrokes(text: string, start: number, cps: number, seed: number): number[] {
  const r = rng(seed);
  const gaps = [...text].slice(1).map((c, i) => (0.55 + 0.9 * r()) * (c === ' ' || text[i] === ' ' ? 1.25 : 1));
  const k = (gaps.length / cps) / gaps.reduce((a, b) => a + b, 0);
  const out = [start];
  for (const g of gaps) out.push(out[out.length - 1] + g * k);
  return out;
}
// Popup at exactly 2x, so its 24px logo lands on a 48px pixel grid; one anchor for the whole film
// (rows at y = 536 + 72r; it fades out under the Channel bar row, at y 946).
export const POP = { x: 1248, y: 48, s: 2 };

export type WindowId = string; // a key of the popup's faces (page.json popup, or the script's popupFor)
// The dim around a small focus (canvas px, or page px that follow the camera). null = no dim.
export type SpotRect = { space: 'page' | 'canvas'; x: number; y: number; w: number; h: number; r?: number };
export const pageSpot = (r: PageRect, pad = 8, radius = 14): SpotRect => ({ space: 'page', x: r.x - pad, y: r.y - pad, w: r.w + 2 * pad, h: r.h + 2 * pad, r: radius });
export type SwitchKey = 'shorts' | 'promos' | 'thumbs' | 'mini' | 'bar';
export type Caption = { text: string; in: number; out: number; cx: number; bottom?: boolean };
export type CursorKey = { t: number; x: number; y: number };
// The film's sound layers: the effects, the popup's open/close (effect set B), the closing note.
export type SfxLayer = 'fx' | 'popup' | 'note';
export type Script = {
  duration: number;
  camera: { t: number; l: Layout }[];
  popup: [number, number][];                 // visible windows [in, out]
  window: { t: number; id: WindowId }[];      // the popup's top panel: stats, or the hovered feature's picture
  rowHover: { t: number; row: number }[];     // -1 = none
  switches: Partial<Record<SwitchKey, { t: number; on: boolean }[]>>;
  shorts: { t: number; hidden: boolean }[];   // page transitions start (t = popup click + REACT)
  per: { t: number; per: number }[];          // videos per row changes (FLIP starts at t)
  promoHide: number | null;
  barOpen: number | null;
  barClose: number | null;
  mini: number | null;
  scroll: { from: number; to: number; y: number } | null; // y: where the promo's top lands under the chips
  cursor: { show: [number, number][]; keys: CursorKey[]; clicks: number[] };
  captions: Caption[];
  // file: a path under public/ (pixabay/fx/...); tone: pitch factor (toneFrequency);
  // trim: [in, out] seconds of the file to play.
  // layer: which sound layer the cue belongs to; group: which sound it is (typing, clicks, ...). Stage's
  // SfxLayers decides which play. Defaults: layer 'fx', no group.
  sfx: { t: number; file: string; volume: number; tone?: number; trim?: [number, number]; layer?: SfxLayer; group?: string }[];
  // Optional (round 7 reviews): switch states that don't change, the popup's
  // placement and fade line, its markup per window, and the page's channel bar.
  fixed?: Partial<Record<SwitchKey, number>>;
  pop?: { x: number; y: number; s: number };
  popMask?: number;                        // unscaled popup px where its bottom fade ends
  popupFor?: (key: string) => string | undefined;
  bar?: boolean;                           // the channel bar on the page (default on)
  per0?: number;                           // videos per row before any change (default 4)
  // Storyboard v2:
  base?: { t: number; key: string }[];     // the popup's header and rows (default 'idle'); paused dims the rows
  highlight?: { t: number; f: string | null }[]; // the popup's hover outline on the page (Core.HIGHLIGHT_SELECTORS)
  thumbs?: { t: number; hidden: boolean }[];     // Hide thumbnails (only at 6 per row with the promo gone)
  barShow?: number;                        // the channel bar arrives (Channel bar switched on); absent before
  picture?: (key: string, now: number) => string | undefined; // a window face drawn per frame (the hover picture)
  // Storyboard v3:
  spot?: { t: number; r: SpotRect | SpotRect[] | null }[]; // the dim outside the focus (one or more holes); each change cross-fades in SPOT_T
  ghost?: { t: number; r: PageRect; chip?: [string, string]; fill?: boolean; hairline?: boolean }[]; // film annotations: a dashed outline (+ chip), or a white hairline
  promo?: boolean;                         // the promo shelf on Home (default on)
  ext?: boolean;                           // BYTE's toolbar icon in the browser bar (default on; act 1 has no BYTE)
  perLead?: number;                        // the popup's Videos per row number changes this long before the grid FLIPs (the page reacts a few frames after the click)
};

// The promo shelf sits after this many videos: two full rows at 6 per row, so it
// shows above the fold without scrolling (the channel bar must stay in view).
export const PROMO_AT = 12;

// Popup geometry (unscaled popup px): head 50, window 168 + 8, then 36px rows (row r's centre).
export const rowY = (r: number) => 244 + 36 * r;
export const ROW = { shorts: 0, grid: 1, promos: 2, thumbs: 3, keep: 4, bar: 5 } as const;
// Where the cursor clicks: the switch's left half (so the knob stays in view) and the + button.
export const SWITCH_X = 280, PLUS_X = 293;
export const SCREEN = { x: 135, y: 30, w: 1204, h: 753, bar: 44 };
// A point on the popup (unscaled px) on the canvas; the cursor's tip sits a little up-left of it.
export const popPoint = (pop: Layout, x: number, y: number) => ({ x: pop.x + x * pop.s - 4, y: pop.y + y * pop.s + 2 });
// A point on the YouTube page (page px, under the browser bar) on the canvas, for a laptop layout.
export const pagePoint = (l: Layout, x: number, y: number) => ({ x: l.x + (SCREEN.x + x) * l.s, y: l.y + (SCREEN.y + SCREEN.bar + y) * l.s });
