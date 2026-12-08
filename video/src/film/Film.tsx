// The launch film (storyboard v2) and the README GIF loop.
//
// Every popup and page state on screen is one BYTE can really be in. The
// stored settings for the whole film: Keep playing on, Videos per row 4, every
// other feature off. So:
//   1. Paused, YouTube is untouched: a search from the watch page ends the video.
//   2. Resume brings back what is on, which is Keep playing alone: the same
//      search moves the video to YouTube's mini player, YouTube goes to Home
//      first (content.js "Mini player on browse"), then the results load.
//   3. On Home each feature is switched on in turn, so each change is BYTE's own
//      animation, and the popup's hover outline (HIGHLIGHT) has something to outline.
import React from 'react';
import { AbsoluteFill, Sequence, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { Audio } from '@remotion/media';
import page from '../gen/page.json';
import { Stage, YouTube } from '../Stage';
import { L, PLUS_X, POP, REACT, ROW, SWITCH_X, Script, pagePoint, popPoint, rowY } from '../script';
import { Results, SCENE_CSS, Watch, QUERY } from '../r7/Scenes';
import { CALLOUT, Card, EndCardType, FACE, TYPE_CSS, TimedCallout } from './parts';
import { Hover, Settings, makePicture } from './picture';

const P = page as any;
const FPS = 30;
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const SFX = {
  toggle: { file: 'soft-interaction.toggle.wav', volume: 0.5 },
  open: { file: 'soft-overlay.open.wav', volume: 0.3 },
  tap: { file: 'soft-interaction.tap.wav', volume: 0.8 },
  success: { file: 'soft-notification.success.wav', volume: 0.22 },
};
// Stored settings: Keep playing on, the rest off (Videos per row has no off; it is 4).
const STORED = { shorts: 0, promos: 0, thumbs: 0, mini: 1, bar: 0 };

const script = (o: Partial<Script>): Script => ({
  duration: 1, camera: [{ t: 0, l: L.side }], popup: [], window: [{ t: 0, id: 'idle' }], rowHover: [{ t: 0, row: -1 }],
  switches: {}, shorts: [], per: [], promoHide: null, barOpen: null, barClose: null, mini: null, scroll: null,
  cursor: { show: [], keys: [], clicks: [] }, captions: [], sfx: [], fixed: STORED, bar: false, per0: 4, popMask: 449,
  popupFor: k => FACE[k], ...o,
});

// ── The search, from the watch page (local seconds) ──
// click: the cursor clicks the search box (the popup closes); typing runs from `type` to `typed`;
// enter: the search. Paused: the results load and the video is gone. Keep playing: BYTE presses
// YouTube's `i`, YouTube shows its mini player and goes Home first, then BYTE replays the search.
type Search = { click: number; type: number; typed: number; enter: number };
const NAV = 0.05;     // the page changes a frame or two after Enter
const HOME_FOR = 0.3; // on Home with the mini player before the results (about 1.8s live, signed in)
const SearchScreen: React.FC<{ keep: boolean; at: Search }> = ({ keep, at }) => {
  const now = useCurrentFrame() / FPS;
  const n = Math.round(interpolate(now, [at.type, at.typed], [0, QUERY.length], clamp));
  const nav = at.enter + NAV;
  if (now < nav) return <Watch query={QUERY.slice(0, n)} caret={now >= at.click} played={0.38 + 0.004 * now} />;
  if (!keep) return <Results />;
  if (now < nav + HOME_FOR) return <YouTube />;
  return <Results mini={1} t={now - nav} />;
};

const SEARCH_BOX = { x: 520, y: 28 }; // in the masthead's search box, page px
const RESUME = popPoint(POP, 294, 26); // the pause/resume button (popup head, right)
// After the results load, the camera drifts to the page's bottom-right corner: empty
// when paused, YouTube's mini player with Keep playing. Same move in both, for the contrast.
const searchCamera = (at: Search, resultsAt: number, end: number) => [
  { t: 0, l: L.side }, { t: at.click, l: L.side }, { t: at.click + 0.5, l: L.page },
  { t: resultsAt + 0.15, l: L.page }, { t: end, l: L.corner },
];

// 1 · Paused. The popup says so; the search ends the video.
const S1_AT: Search = { click: 1.1, type: 1.25, typed: 1.85, enter: 1.95 };
const S1: Script = (() => {
  const box = pagePoint(L.side, SEARCH_BOX.x, SEARCH_BOX.y);
  const duration = 3.0;
  return script({
    duration,
    camera: searchCamera(S1_AT, S1_AT.enter + NAV, duration),
    popup: [[-1, S1_AT.click]],
    base: [{ t: 0, key: 'paused' }], window: [{ t: 0, id: 'paused' }],
    cursor: { show: [[0.55, S1_AT.click + 0.25]], keys: [{ t: 0.55, x: 1220, y: 560 }, { t: S1_AT.click - 0.07, ...box }, { t: S1_AT.click + 0.25, ...box }], clicks: [S1_AT.click] },
  });
})();

// 2 · Resume (Keep playing comes back), the same search: it keeps playing.
const S2_AT: Search = { click: 1.5, type: 1.65, typed: 2.2, enter: 2.3 };
const RESUME_T = 0.45;
const S2: Script = (() => {
  const box = pagePoint(L.side, SEARCH_BOX.x, SEARCH_BOX.y);
  const duration = 3.95;
  return script({
    duration,
    camera: searchCamera(S2_AT, S2_AT.enter + NAV + HOME_FOR, duration - 0.2),
    popup: [[-1, S2_AT.click]],
    base: [{ t: 0, key: 'paused' }, { t: RESUME_T, key: 'watchIdle' }],
    window: [{ t: 0, id: 'paused' }, { t: RESUME_T, id: 'keepOn' }],
    mini: S2_AT.enter + NAV,
    cursor: {
      show: [[0.05, S2_AT.click + 0.25]],
      keys: [{ t: 0.05, x: 1700, y: 420 }, { t: RESUME_T - 0.07, ...RESUME }, { t: RESUME_T + 0.45, ...RESUME }, { t: S2_AT.click - 0.07, ...box }, { t: S2_AT.click + 0.25, ...box }],
      clicks: [RESUME_T, S2_AT.click],
    },
    sfx: [{ t: RESUME_T, ...SFX.toggle }, { t: S2_AT.enter + NAV, ...SFX.open }],
  });
})();

// 3 · Home: each feature on in turn, with its callout. One framing for the whole tour.
const sw = (r: number) => popPoint(POP, SWITCH_X, rowY(r));
const PLUS = popPoint(POP, PLUS_X, rowY(ROW.grid));
const T = {
  hoverS: 0.55, clickS: 0.85, hoverG: 2.2, plus1: 2.45, plus2: 2.95, hoverP: 3.7, clickP: 3.95,
  hoverT: 5.2, onT: 5.45, offT: 6.25, hoverK: 6.72, hoverB: 6.88, clickB: 7.1, end: 8.6,
};
const CALLOUTS = [
  { at: T.clickS, out: 2.2, row: ROW.shorts, name: 'Hide Shorts', words: 'Shorts, gone.' },
  { at: 2.35, out: 3.65, row: ROW.grid, name: 'Videos per row', words: 'More per row.' },
  { at: T.clickP, out: 5.15, row: ROW.promos, name: 'Hide promos', words: 'Banners, gone.' },
  { at: T.onT, out: 6.75, row: ROW.thumbs, name: 'Hide thumbnails', words: 'Just titles.' },
  { at: T.clickB, out: T.end + 1, row: ROW.bar, name: 'Channel bar', words: 'Who fills your feed.' },
];
const tourSettings = (t: number): Settings => ({
  hideShorts: t >= T.clickS, hidePromos: t >= T.clickP, hideThumbs: t >= T.onT && t < T.offT, channelBar: t >= T.clickB,
  gridColumns: t < T.plus1 ? 4 : t < T.plus2 ? 5 : 6,
});
// The cursor crosses Keep playing on its way down to Channel bar: a real, brief hover.
const TOUR_HOVERS: Hover[] = [
  { feature: 'shorts', from: T.hoverS, to: T.hoverG }, { feature: 'grid', from: T.hoverG, to: T.hoverP },
  { feature: 'promos', from: T.hoverP, to: T.hoverT }, { feature: 'thumbs', from: T.hoverT, to: T.hoverK },
  { feature: 'miniplayer', from: T.hoverK, to: T.hoverB }, { feature: 'channelBar', from: T.hoverB, to: 99 },
];
const ROW_OF: Record<string, number> = { shorts: ROW.shorts, grid: ROW.grid, promos: ROW.promos, thumbs: ROW.thumbs, miniplayer: ROW.keep, channelBar: ROW.bar };
const TOUR: Script = script({
  duration: T.end,
  bar: true, // arrives at barShow
  camera: [{ t: 0, l: L.tour }],
  popup: [[0, 99]],
  window: [{ t: 0, id: 'idle' }, ...TOUR_HOVERS.map(h => ({ t: h.from, id: h.feature }))],
  rowHover: [{ t: 0, row: -1 }, ...TOUR_HOVERS.map(h => ({ t: h.from, row: ROW_OF[h.feature] }))],
  highlight: TOUR_HOVERS.map(h => ({ t: h.from, f: h.feature })),
  switches: { shorts: [{ t: T.clickS, on: true }], promos: [{ t: T.clickP, on: true }], bar: [{ t: T.clickB, on: true }], thumbs: [{ t: T.onT, on: true }, { t: T.offT, on: false }] },
  popupFor: k => (k === 'idle' ? undefined : FACE[k]),
  picture: makePicture(TOUR_HOVERS, { shorts: [T.clickS], grid: [T.plus1, T.plus2], promos: [T.clickP], thumbs: [T.onT, T.offT], channelBar: [T.clickB] }, tourSettings),
  shorts: [{ t: T.clickS + REACT, hidden: true }],
  per: [{ t: T.plus1 + REACT, per: 5 }, { t: T.plus2 + REACT, per: 6 }],
  promoHide: T.clickP + REACT,
  barShow: T.clickB + REACT,
  thumbs: [{ t: T.onT + REACT, hidden: true }, { t: T.offT + REACT, hidden: false }],
  cursor: {
    show: [[0.2, T.end + 0.2]],
    keys: [
      { t: 0.2, x: 1700, y: 1110 }, { t: T.clickS - 0.07, ...sw(ROW.shorts) }, { t: 1.95, ...sw(ROW.shorts) },
      { t: T.plus1 - 0.07, ...PLUS }, { t: 3.45, ...PLUS }, { t: T.clickP - 0.07, ...sw(ROW.promos) }, { t: 4.95, ...sw(ROW.promos) },
      { t: T.onT - 0.07, ...sw(ROW.thumbs) }, { t: 6.55, ...sw(ROW.thumbs) }, { t: T.clickB - 0.07, ...sw(ROW.bar) }, { t: T.end + 0.2, ...sw(ROW.bar) },
    ],
    clicks: [T.clickS, T.plus1, T.plus2, T.clickP, T.onT, T.offT, T.clickB],
  },
  sfx: [{ t: T.clickS, ...SFX.toggle }, { t: T.plus1, ...SFX.tap }, { t: T.plus2, ...SFX.tap }, { t: T.onT, ...SFX.toggle }, { t: T.clickB, ...SFX.toggle }],
});

type CalloutAt = { at: number; out: number; row: number; name: string; words: string };
const TourCallouts: React.FC<{ list: CalloutAt[] }> = ({ list }) => {
  const now = useCurrentFrame() / FPS;
  return <>{list.map(c => <TimedCallout key={c.name} now={now} pop={POP} {...c} />)}</>;
};

// ── The cut list (seconds) ──
// Title cards line up with the screen's left edge in the shots around them.
const CardAt: React.FC<{ lines: string[]; still?: boolean }> = ({ lines, still }) => {
  const now = useCurrentFrame() / FPS;
  return <Card lines={lines} left={CALLOUT.left} now={still ? undefined : now} />;
};
const EndAt: React.FC = () => {
  const now = useCurrentFrame() / FPS;
  return <EndCardType now={now} />;
};
const SEGMENTS: { id: string; len: number; el: React.ReactNode }[] = [
  // The first frame is the thumbnail on X: the card is already up.
  { id: 'without', len: 0.9, el: <CardAt lines={['YouTube,', 'without BYTE']} still /> },
  { id: 'paused', len: S1.duration, el: <Stage script={S1} screen={<SearchScreen keep={false} at={S1_AT} />} /> },
  { id: 'stops', len: 1.25, el: <CardAt lines={['Search, and', 'your video stops.']} /> },
  { id: 'with', len: 0.7, el: <CardAt lines={['With BYTE']} /> },
  { id: 'resume', len: S2.duration, el: <Stage script={S2} screen={<SearchScreen keep at={S2_AT} />} /> },
  { id: 'keeps', len: 1.0, el: <CardAt lines={['It keeps', 'playing.']} /> },
  { id: 'tour', len: TOUR.duration, el: <Stage script={TOUR}><TourCallouts list={CALLOUTS} /></Stage> },
  { id: 'end', len: 2.6, el: <><EndAt /><Sequence from={3} name="sfx success"><Audio src={staticFile(`sfx/${SFX.success.file}`)} volume={SFX.success.volume} /></Sequence></> },
];
export const BEATS = (() => {
  let t = 0;
  return SEGMENTS.map(s => { const b = { id: s.id, from: Math.round(t * FPS), frames: Math.round(s.len * FPS) }; t += s.len; return b; });
})();
export const FILM_FRAMES = BEATS[BEATS.length - 1].from + BEATS[BEATS.length - 1].frames;

const Frame: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <AbsoluteFill data-yt="dark" className="art" style={{ background: '#141416', fontFamily: 'var(--sys)', WebkitFontSmoothing: 'antialiased' }}>
    <style>{`${P.css}\n${SCENE_CSS}\n${TYPE_CSS}`}</style>
    {children}
  </AbsoluteFill>
);

export const Film: React.FC = () => (
  <Frame>
    {SEGMENTS.map((s, i) => (
      <Sequence key={s.id} name={s.id} from={BEATS[i].from} durationInFrames={BEATS[i].frames}>{s.el}</Sequence>
    ))}
  </Frame>
);

// ── README GIF: the Hide Shorts beat as a seamless loop (on, then off; last frame = first) ──
const LT = { hover: 0.55, on: 1.1, off: 4.6, leave: 5.3 };
const LOOP_HOVERS: Hover[] = [{ feature: 'shorts', from: LT.hover, to: LT.leave }];
export const LOOP: Script = script({
  duration: 7,
  camera: [{ t: 0, l: L.tour }],
  popup: [[-1, 99]],
  window: [{ t: 0, id: 'idle' }, { t: LT.hover, id: 'shorts' }, { t: LT.leave, id: 'idle' }],
  rowHover: [{ t: 0, row: -1 }, { t: LT.hover, row: ROW.shorts }, { t: LT.leave, row: -1 }],
  highlight: [{ t: LT.hover, f: 'shorts' }, { t: LT.leave, f: null }],
  switches: { shorts: [{ t: LT.on, on: true }, { t: LT.off, on: false }] },
  popupFor: k => (k === 'idle' ? undefined : FACE[k]),
  picture: makePicture(LOOP_HOVERS, { shorts: [LT.on, LT.off] }, t => ({ hideShorts: t >= LT.on && t < LT.off, hidePromos: false, hideThumbs: false, channelBar: false, gridColumns: 4 })),
  shorts: [{ t: LT.on + REACT, hidden: true }, { t: LT.off + REACT, hidden: false }],
  cursor: {
    show: [[0.15, 5.9]],
    keys: [{ t: 0.15, x: 1700, y: 1110 }, { t: LT.on - 0.07, ...sw(ROW.shorts) }, { t: LT.off + 0.4, ...sw(ROW.shorts) }, { t: 5.9, x: 1700, y: 1110 }],
    clicks: [LT.on, LT.off],
  },
});
export const Loop: React.FC = () => (
  <Frame>
    <Stage script={LOOP}><TourCallouts list={[{ at: LT.on, out: LT.off, row: ROW.shorts, name: 'Hide Shorts', words: 'Shorts, gone.' }]} /></Stage>
  </Frame>
);
