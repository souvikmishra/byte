// Film v4 (Cinetic Studio), round 8 review: three different first seconds for the launch film,
// as silent 6-second proofs at 60 fps. Each opens in the middle of an action and hands off into
// a second consequence, so the opening can be judged in motion, not as a still.
//
// The visual rule the whole v4 film develops: the video never stops. The sourdough tutorial is
// the one object the film carries; BYTE changes the page around it while its clock keeps running.
//
//   A · the outcome first: you already searched, and the video is still playing in the corner.
//   B · the interrupted action: the search stops the video; then the same search with BYTE.
//   C · a detail becomes the whole: tight on the Shorts shelf, which leaves as the camera pulls back.
//
// No laptop (the bare Stage): the page is the picture, under a band for the line (L.under). Type: the system sans, one
// centred line at 64px (about 6% of the frame height), arriving with a small shift into focus.
import React from 'react';
import { AbsoluteFill, Easing, Sequence, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import { SPOT_T, Stage, camera } from '../Stage';
import { L, Layout, RECT, Script, TYPE_CPS, focus, keystrokes, pageSpot } from '../script';
import { MiniFly, Results, SCENE_CSS, V3, Watch, clockText } from '../r7/Scenes';
import { FACE } from '../film/parts';

export const V4_FPS = 60;
export const OPEN_SECONDS = 6;
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const EASE = Easing.bezier(0.2, 0.8, 0.2, 1);
const Q = V3.query!;
const STORED = { shorts: 0, promos: 0, thumbs: 0, mini: 0, bar: 0 };

export const script = (o: Partial<Script>): Script => ({
  duration: OPEN_SECONDS, camera: [{ t: 0, l: L.under }], popup: [], window: [{ t: 0, id: 'idle' }], rowHover: [{ t: 0, row: -1 }],
  switches: {}, shorts: [], per: [], promoHide: null, barOpen: null, barClose: null, mini: null, scroll: null,
  cursor: { show: [], keys: [], clicks: [] }, captions: [], sfx: [], fixed: STORED, bar: false, per0: 4, popMask: 449,
  popupFor: k => FACE[k], promo: false, ext: false, ...o,
});

export const useNow = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return frame / fps;
};

// ── The line ──
// Over a full page the line sits in the band above it (L.under: the page starts 170px down), its
// 64px type centred in the band; over a close-up it sits on a scrim in the frame's dark middle.
const BAND = 0.044;
// One centred line. A word group arrives with a small shift into focus (10 frames: 12px rise,
// 8px blur to sharp) and leaves on a 9-frame fade. `parts` share one baseline: each later part
// takes its reserved slot at its own time, so the first part never moves.
type Part = { text: string; at: number; color?: string };
export const Line: React.FC<{ parts: Part[]; out: number; y?: number; size?: number }> = ({ parts, out, y = BAND, size = 64 }) => {
  const now = useNow();
  const leave = interpolate(now, [out, out + 0.15], [1, 0], clamp);
  if (now < parts[0].at || leave <= 0) return null;
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: Math.round(1080 * y), display: 'flex', justifyContent: 'center', pointerEvents: 'none' }}>
      <div style={{ font: `560 ${size}px/1.15 var(--sys)`, letterSpacing: '-0.02em', color: '#F4F4F5', whiteSpace: 'pre', opacity: leave,
        textShadow: '0 2px 24px rgba(0,0,0,.65)' }}>
        {parts.map(p => {
          const k = interpolate(now, [p.at, p.at + 10 / V4_FPS], [0, 1], { ...clamp, easing: EASE });
          return <span key={p.text} style={{ display: 'inline-block', opacity: k, translate: `0px ${(12 * (1 - k)).toFixed(2)}px`, filter: k < 1 ? `blur(${(8 * (1 - k)).toFixed(2)}px)` : undefined, color: p.color }}>{p.text}</span>;
        })}
      </div>
    </div>
  );
};

// A soft dark band behind the line, so it reads over any part of the page (in for 8 frames).
export const Scrim: React.FC<{ from: number; to: number; y?: number }> = ({ from, to, y = 0.17 }) => {
  const now = useNow();
  const k = interpolate(now, [from, from + 8 / V4_FPS, to, to + 0.15], [0, 1, 1, 0], clamp);
  if (k <= 0) return null;
  const cy = 1080 * y + 37;
  return <div style={{ position: 'absolute', inset: 0, opacity: k, pointerEvents: 'none',
    background: `radial-gradient(ellipse 1150px 210px at 960px ${cy}px, rgba(8,8,9,.94), rgba(8,8,9,.8) 45%, rgba(8,8,9,0) 100%)` }} />;
};

// The tutorial's clock: it reads 14:30 at the moment of the search in every opening.
export const T_SEARCH = 14 * 60 + 30;

// ── A · The outcome first ──
// 0.00 the results page, the tutorial already playing in the corner (its clock running);
// 0.10 "You searched." 0.85 "It kept playing." joins on the same baseline; a hairline marks the
// corner. 2.70 a hard cut to Home: the same video, still in the corner, still running.
// 3.20 Shorts leave (BYTE's own motion); 3.05 "And Shorts are off your Home page."
const A = { cut: 2.7, shorts: 3.35 };
const ResultsPlaying: React.FC<{ from: number }> = ({ from }) => {
  const now = useNow();
  return <Results data={V3} fly={1} at={from + now} />;
};
const OpenA: React.FC = () => {
  const s1 = script({ camera: [{ t: 0, l: L.under }], ghost: [{ t: 0.35, r: RECT.mini, hairline: true }] });
  const s2 = script({ camera: [{ t: 0, l: L.under }], shorts: [{ t: A.shorts - A.cut, hidden: true }] });
  return (
    <AbsoluteFill>
      <style>{SCENE_CSS}</style>
      <Sequence durationInFrames={Math.round(A.cut * V4_FPS)}>
        <Stage bare script={s1} screen={<ResultsPlaying from={T_SEARCH + 1} />} />
      </Sequence>
      <Sequence from={Math.round(A.cut * V4_FPS)}>
        <Stage bare script={s2}><HomeMini from={T_SEARCH + 1 + A.cut} /></Stage>
      </Sequence>
      <Line parts={[{ text: 'You searched. ', at: 0.1 }, { text: 'It kept playing.', at: 0.85, color: '#C6F135' }]} out={A.cut - 0.15} />
      <Line parts={[{ text: 'And Shorts are off your Home page.', at: A.cut + 0.35 }]} out={OPEN_SECONDS} />
    </AbsoluteFill>
  );
};
// The mini player over Stage's Home, in canvas space: the page rect at L.under.
// With `cam` (the segment's script), it follows that camera, so it stays fixed to the page's window.
// With `closeAt`, it is closed then (its ✕ clicked): it fades out over 11 frames.
export const HomeMini: React.FC<{ from: number; cam?: Script; closeAt?: number }> = ({ from, cam, closeAt }) => {
  const now = useNow();
  const l = cam ? camera(cam, now) : L.under;
  const shut = closeAt === undefined ? 1 : interpolate(now, [closeAt, closeAt + 11 / V4_FPS], [1, 0], { ...clamp, easing: EASE });
  if (shut <= 0) return null;
  return (
    <div style={{ position: 'absolute', left: l.x + 135 * l.s, top: l.y + (30 + 44) * l.s, width: 1204, height: 709, scale: String(l.s), transformOrigin: '0 0', opacity: shut }}>
      <div className="yt r7" style={{ position: 'relative', width: 1204, height: 709, background: 'transparent' }}>
        <MiniFly data={V3} fly={1} at={from + now} />
      </div>
    </div>
  );
};

// ── B · The interrupted action ──
// 0.00 tight on the search box, the question half typed over the playing tutorial; 0.85 Enter;
// the camera pulls back as the results load (1.40), and the video is gone: a dashed outline in the
// empty corner, "stopped at 14:30". 1.55 "Search, and YouTube stops your video."
// 3.40 a hard cut back to the moment before Enter, the whole page: "With BYTE, it keeps playing."
// 3.70 Enter; 3.85 the video flies into the corner and plays on.
const B = (() => {
  const typedAt0 = Q.length - 9;                       // characters already typed at frame 0
  const keys = keystrokes(Q.slice(typedAt0), 0.02, TYPE_CPS, 21);
  const enter = keys[keys.length - 1] + 0.22;
  const pull = enter + 0.08, nav = pull + 0.5;
  return { typedAt0, keys, enter, pull, nav, ghost: nav + 0.2, line: nav + 0.15, cut: 3.4, enter2: 3.7, nav2: 3.85 };
})();
const WatchTyping: React.FC = () => {
  const now = useNow();
  const n = B.typedAt0 + B.keys.filter(k => k <= now + 1e-6).length;
  const at = T_SEARCH - B.nav + now;
  if (now < B.nav) return <Watch data={V3} query={Q.slice(0, n)} focus caret at={at} />;
  return <Results data={V3} />;
};
const WatchThenFly: React.FC = () => {
  const now = useNow();
  const t = B.cut + now;
  const at = T_SEARCH - B.nav2 + t;
  if (t < B.nav2) return <Watch data={V3} query={Q} focus caret={t < B.enter2} at={at} />;
  return <Results data={V3} fly={Math.min(1, (t - B.nav2) / 0.65)} at={at} />;
};
const OpenB: React.FC = () => {
  const s1 = script({
    camera: [{ t: 0, l: L.search }, { t: B.pull, l: L.search }, { t: B.nav - 0.02, l: L.under }],
    spot: [{ t: B.ghost, r: pageSpot(RECT.mini, 0, 12) }],
    ghost: [{ t: B.ghost, r: RECT.mini, fill: true, chip: ['Sourdough 101', `stopped at ${clockText(T_SEARCH)}`] }],
  });
  const s2 = script({ camera: [{ t: 0, l: L.under }], ghost: [{ t: B.nav2 + 0.65 + 0.2 - B.cut, r: RECT.mini, hairline: true }] });
  return (
    <AbsoluteFill>
      <style>{SCENE_CSS}</style>
      <Sequence durationInFrames={Math.round(B.cut * V4_FPS)}>
        <Stage bare script={s1} screen={<WatchTyping />} />
      </Sequence>
      <Sequence from={Math.round(B.cut * V4_FPS)}>
        <Stage bare script={s2} screen={<WatchThenFly />} />
      </Sequence>
      <Line parts={[{ text: 'Search, and YouTube stops your video.', at: B.line }]} out={B.cut - 0.15} />
      <Line parts={[{ text: 'With BYTE, ', at: B.cut + 0.05, color: '#C6F135' }, { text: 'it keeps playing.', at: B.cut + 0.45 }]} out={OPEN_SECONDS} />
    </AbsoluteFill>
  );
};

// ── C · A detail becomes the whole ──
// 0.00 tight on the Shorts shelf on Home; "Shorts." 0.75 the shelf leaves (BYTE's motion: a fade,
// then the grid moves up) while the camera pulls back to the whole page; ", gone." joins the line
// on its baseline. 2.60 "More on every row." the grid goes from 4 to 5 a row (BYTE's FLIP).
// The shelf on Home (page px): the first row of four cards, then the shelf, measured from a still.
const SHELF = { x: 96, y: 318, w: 1084, h: 250 };
export const C = { hide: 0.75, pull: 0.75, pulled: 1.75, gone: 1.05, line2: 2.7, per: 3.1 };
export const OpenC: React.FC = () => {
  const tight: Layout = focus(2.2, 135 + SHELF.x + SHELF.w / 2, 74 + SHELF.y + SHELF.h / 2, 960, 640);
  const s = script({
    camera: [{ t: 0, l: tight }, { t: C.pull, l: tight }, { t: C.pulled, l: L.under }],
    shorts: [{ t: C.hide, hidden: true }],
    per: [{ t: C.per, per: 5 }],
  });
  return (
    <AbsoluteFill>
      <Stage bare script={s} />
      <Scrim from={0} to={C.line2 - 0.15} y={0.47} />
      <Line parts={[{ text: 'Shorts', at: 0.08 }, { text: ', gone.', at: C.gone, color: '#C6F135' }]} out={C.line2 - 0.15} y={0.47} />
      <Line parts={[{ text: 'More on every row.', at: C.line2 + 0.05 }]} out={OPEN_SECONDS} />
    </AbsoluteFill>
  );
};

export const OPENINGS = { A: OpenA, B: OpenB, C: OpenC } as const;
export type OpeningProps = { v: keyof typeof OPENINGS };
export const Opening: React.FC<OpeningProps> = ({ v }) => {
  const C0 = OPENINGS[v];
  return <C0 />;
};
