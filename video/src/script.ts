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
export const L = {
  // Beside the popup: the whole laptop, 80px clear of it, centred on the popup's visible height (48..946).
  side: { x: 48, y: 166, s: 0.76 },
  // The feature tour: the same laptop, top-aligned with the popup, so the callouts sit under it.
  tour: { x: 48, y: 48, s: 0.76 },
  // The page, the whole laptop in frame: the search box and the player.
  page: focus(1.12, 737, 436, 960, 540),
  // The page's bottom-right corner, where YouTube's mini player sits (empty when nothing plays).
  corner: focus(1.45, 1000, 540, 1060, 560),
};
// Popup at exactly 2x, so its 24px logo lands on a 48px pixel grid; one anchor for the whole film
// (rows at y = 536 + 72r; it fades out under the Channel bar row, at y 946).
export const POP = { x: 1248, y: 48, s: 2 };

export type WindowId = string; // a key of the popup's faces (page.json popup, or the script's popupFor)
export type SwitchKey = 'shorts' | 'promos' | 'thumbs' | 'mini' | 'bar';
export type Caption = { text: string; in: number; out: number; cx: number; bottom?: boolean };
export type CursorKey = { t: number; x: number; y: number };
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
  sfx: { t: number; file: string; volume: number }[];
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
