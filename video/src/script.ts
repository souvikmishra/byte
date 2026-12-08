// What happens when, in seconds. The film and the README GIF loop share every
// component and differ only in their script.
//
// BYTE's motion (lib/core.js MOTION, content.js transition/arrive): leaving
// content fades for HIDE_MS 200 (a full-width row inside the FLIPping grid only
// fades and lifts 4px), then BYTE commits and the grid FLIPs for FLIP_MS 300;
// arrivals fade in for SHOW_MS 260; the channel bar unfolds in UNFOLD_MS 280.
// All on cubic-bezier(.2,.8,.2,1). The film plays every one of them at SLOW x
// length so it reads on video. Order, curve and keyframes are BYTE's.
// Storyboard v2: 1.3x (the v1 film was rendered at 2x; its FILM timeline was tuned for that).
export const SLOW = 1.3;
export const MS = { hide: 0.2 * SLOW, flip: 0.3 * SLOW, show: 0.26 * SLOW, unfold: 0.28 * SLOW, fold: 0.2 * SLOW };
// The page reacts to a popup click on the next storage event: a few frames here.
export const REACT = 0.1;

export type Layout = { x: number; y: number; s: number };
// Laptop (1474 x 873 unscaled) placements on the 1920 x 1080 canvas.
// Focus helper: put laptop point (lx, ly) at canvas point (cx, cy) at scale s.
const focus = (s: number, lx: number, ly: number, cx: number, cy: number): Layout => ({ s, x: cx - lx * s, y: cy - ly * s });
export const L = {
  hookA: focus(1.26, 773, 336, 960, 540),  // the whole page, browser chrome under the caption band
  hookB: focus(1.30, 773, 336, 960, 540),
  side: { x: 28, y: 200, s: 0.8 },           // beside the popup (laptop base ends at x≈1207, popup at 1240)
  bar: { s: 1.7, x: 40 - 231 * 1.7, y: 20 - 74 * 1.7 }, // the channel bar, close up: content from x=40, the mini guide just off the left edge, the masthead at y=20
  end: { x: 800, y: 243, s: 0.68 },          // beside the end card (120px right margin, like the text's left)
};
// Popup at exactly 2x, so its 24px logo lands on a 48px pixel grid.
export const POP = { x: 1240, y: 72, s: 2 };

export type WindowId = 'idle' | 'shorts' | 'grid' | 'promos' | 'miniplayer';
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
  endCard: number | null;
  // Optional (round 7 reviews): switch states that don't change, the popup's
  // placement and fade line, its markup per window, and the page's channel bar.
  fixed?: Partial<Record<SwitchKey, number>>;
  pop?: { x: number; y: number; s: number };
  popMask?: number;                        // unscaled popup px where its bottom fade ends
  popupFor?: (key: string) => string | undefined;
  bar?: boolean;                           // the channel bar on the page (default on)
  per0?: number;                           // videos per row before any change (default 4)
};

// The promo shelf sits after this many videos: two full rows at 6 per row, so it
// shows above the fold without scrolling (the channel bar must stay in view).
export const PROMO_AT = 12;

// Popup geometry (unscaled popup px): head 50, window 168 + 8, then 36px rows.
const rowY = (r: number) => 226 + 18 + 36 * r;
const SWITCH_X = 289, PLUS_X = 293;
export const popupPoint = (x: number, y: number) => ({ x: POP.x + x * POP.s - 4, y: POP.y + y * POP.s + 2 });
const SW_SHORTS = popupPoint(SWITCH_X, rowY(0));
const PLUS = popupPoint(PLUS_X, rowY(1));
const SW_PROMOS = popupPoint(SWITCH_X, rowY(2));
// The channel bar's chevron, in unscaled laptop px (screen at 135,30; bar row 12px under the chips).
const barChevron = (l: Layout) => ({ x: l.x + 1308 * l.s - 6, y: l.y + 209 * l.s - 4 });
export const SCREEN = { x: 135, y: 30, w: 1204, h: 753, bar: 44 };
const capSide = L.side.x + (SCREEN.x + SCREEN.w / 2) * L.side.s;

const out = { x: 1960, y: 1120 };

export const FILM: Script = (() => {
  const toggleShorts = 4.5, click1 = 14.1, click2 = 15.3, togglePromos = 18.0, barClick = 8.55, barFold = 12.0;
  const chev = barChevron(L.bar);
  const chevAside = { x: chev.x + 20, y: chev.y - 90 };
  return {
    duration: 24,
    camera: [
      { t: 0, l: L.hookA }, { t: 2.5, l: L.hookB }, { t: 3.2, l: L.side },
      { t: 7.2, l: L.side }, { t: 7.9, l: L.bar }, { t: 12.5, l: L.bar }, { t: 13.2, l: L.side },
      { t: 19.8, l: L.side }, { t: 20.5, l: L.end },
    ],
    popup: [[3.0, 7.2], [12.9, 19.6]],
    window: [
      { t: 0, id: 'idle' }, { t: 4.05, id: 'shorts' }, { t: 4.95, id: 'idle' },
      { t: 13.75, id: 'grid' }, { t: 16.0, id: 'idle' },
      { t: 17.6, id: 'promos' }, { t: 18.6, id: 'idle' },
    ],
    rowHover: [
      { t: 0, row: -1 }, { t: 4.05, row: 0 }, { t: 4.95, row: -1 },
      { t: 13.75, row: 1 }, { t: 16.0, row: -1 }, { t: 17.6, row: 2 }, { t: 18.6, row: -1 },
    ],
    switches: { shorts: [{ t: toggleShorts, on: true }], promos: [{ t: togglePromos, on: true }] },
    shorts: [{ t: toggleShorts + REACT, hidden: true }],
    per: [{ t: click1 + REACT, per: 5 }, { t: click2 + REACT, per: 6 }],
    promoHide: togglePromos + REACT,
    // The panel opens, then folds again before the popup is back, so the promo
    // (and the bar above it) fit on the screen in beat 5 without scrolling.
    barOpen: barClick + REACT,
    barClose: barFold + REACT,
    mini: 16.6,
    scroll: null,
    cursor: {
      show: [[3.5, 5.15], [7.9, 12.6], [13.4, 16.1], [17.3, 18.8]],
      keys: [
        { t: 3.5, x: 1600, y: 1110 }, { t: toggleShorts - 0.07, ...SW_SHORTS }, { t: toggleShorts + 0.2, ...SW_SHORTS }, { t: 5.15, ...out },
        { t: 7.9, x: 1500, y: 1110 }, { t: barClick - 0.07, ...chev }, { t: barClick + 0.25, ...chev }, { t: 9.4, ...chevAside },
        { t: 11.6, ...chevAside }, { t: barFold - 0.07, ...chev }, { t: barFold + 0.2, ...chev }, { t: 12.6, x: 1960, y: 900 },
        { t: 13.4, x: 1640, y: 1110 }, { t: click1 - 0.07, ...PLUS }, { t: click2 + 0.2, ...PLUS }, { t: 16.1, ...out },
        { t: 17.3, x: 1640, y: 1110 }, { t: togglePromos - 0.07, ...SW_PROMOS }, { t: togglePromos + 0.2, ...SW_PROMOS }, { t: 18.8, ...out },
      ],
      clicks: [toggleShorts, barClick, barFold, click1, click2, togglePromos],
    },
    captions: [
      // In before frame 0, so the first frame (the thumbnail on X) carries the line.
      { text: 'Your feed is a loop.', in: -0.35, out: 2.4, cx: 960 },
      { text: 'Shorts, gone.', in: toggleShorts + REACT + MS.hide, out: 7.1, cx: capSide },
      // Close-up: under the page, so it never sits on YouTube's controls.
      { text: 'See which channels fill your feed.', in: 7.75, out: 12.1, cx: 960, bottom: true },
      { text: 'More videos per row.', in: 13.2, out: 16.55, cx: capSide },
      { text: 'No promos. Keeps playing.', in: 17.0, out: 19.7, cx: capSide },
    ],
    // One soft sound per beat (beat 4 has one tap per + click; the fold is silent).
    sfx: [
      { t: toggleShorts, file: 'soft-interaction.toggle.wav', volume: 0.5 },
      { t: barClick, file: 'soft-overlay.open.wav', volume: 0.3 },
      { t: click1, file: 'soft-interaction.tap.wav', volume: 0.8 },
      { t: click2, file: 'soft-interaction.tap.wav', volume: 0.8 },
      { t: togglePromos, file: 'soft-interaction.toggle.wav', volume: 0.5 },
      { t: 20.3, file: 'soft-notification.success.wav', volume: 0.22 },
    ],
    endCard: 20.15,
  };
})();

// README GIF: beat 2 as a seamless loop. Hide Shorts on, then off again; the
// last frame matches the first.
export const LOOP: Script = (() => {
  const on = 1.1, off = 4.6;
  const aside = { x: SW_SHORTS.x - 180, y: SW_SHORTS.y + 6 };
  return {
    duration: 7,
    camera: [{ t: 0, l: L.side }],
    popup: [[-1, 99]],
    window: [{ t: 0, id: 'idle' }, { t: 0.75, id: 'shorts' }, { t: 5.4, id: 'idle' }],
    rowHover: [{ t: 0, row: -1 }, { t: 0.75, row: 0 }, { t: 5.4, row: -1 }],
    switches: { shorts: [{ t: on, on: true }, { t: off, on: false }] },
    shorts: [{ t: on + REACT, hidden: true }, { t: off + REACT, hidden: false }],
    per: [],
    promoHide: null,
    barOpen: null,
    barClose: null,
    mini: null,
    scroll: null,
    cursor: {
      show: [[0.3, 5.6]],
      keys: [
        { t: 0.3, x: 1600, y: 1110 }, { t: on - 0.07, ...SW_SHORTS }, { t: on + 0.25, ...SW_SHORTS },
        { t: 1.9, ...aside }, { t: 4.0, ...aside }, { t: off - 0.07, ...SW_SHORTS }, { t: off + 0.25, ...SW_SHORTS }, { t: 5.6, ...out },
      ],
      clicks: [on, off],
    },
    captions: [{ text: 'Shorts, gone.', in: on + REACT + MS.hide, out: off, cx: capSide }],
    sfx: [],
    endCard: null,
  };
})();
