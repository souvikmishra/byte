// Design review round 7: three caption treatments for storyboard v2, each on
// the same moments. One composition; props pick the treatment and the shot.
//   tr:   'split' | 'cards' | 'callouts'
//   shot: 'stopped' | 'kept' | 'toggle' | 'end', or for title cards also
//         'card-stopped' | 'card-kept' | 'card-toggle' (the full-screen type cards)
//   clip: true plays moment (b) as a short clip (its own timing).
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import page from '../gen/page.json';
import { Stage } from '../Stage';
import { Layout, REACT, Script } from '../script';
import { Results, SCENE_CSS, Watch, QUERY } from './Scenes';

const P = page as any;
const R = P.r7;
export type Tr = 'split' | 'cards' | 'callouts';
export type Props = { tr: Tr; shot: string; clip?: boolean };

const INK = '#141416', WHITE = '#F4F4F5', GREY = '#9F9FA8', LIME = '#C6F135';
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const EASE = Easing.bezier(0.2, 0.8, 0.2, 1);

// ── The popup's faces (real copy from lib/core.js pageCopy and FEATURES) ──
const setWhere = (h: string, w: string) => h.replace('<span class="pp-where">your home feed</span>', `<span class="pp-where">${w}</span>`);
const textFace = (h: string, hl: string, sub: string) => h.replace(/<div class="pp-win">[\s\S]*?Hold to compare<\/span><\/div>/,
  `<div class="pp-win"><div><p class="pp-hl" style="font-size:15px;font-weight:600;letter-spacing:0">${hl}</p><p class="pp-sub" style="max-width:250px">${sub}</p></div><span class="pp-compare">${R.compare}Hold to compare</span></div>`);
const FACE = {
  // Watch page, Keep playing off, the cursor on its row: the feature's picture.
  keepHover: setWhere(R.popup.miniplayer, ''),
  // Watch page, Keep playing on (pageCopy: status.page === 'watch' && miniplayer).
  keepOn: textFace(setWhere(R.popup.idle, ''), 'Keep playing is on', 'Search or browse; this video keeps playing in the corner.'),
  shortsHover: R.popup.shorts,
  // Watch page header (no "your home feed"); only its header and rows show under a hover face.
  watchIdle: setWhere(R.popup.idle, ''),
  allOn: R.allOn,
};

// Popup geometry (unscaled): head 50, window 168 + 8, rows 36px from y 226.
const rowY = (r: number) => 244 + 36 * r;
const ROW = { shorts: 0, grid: 1, promos: 2, thumbs: 3, keep: 4, bar: 5 };
const switchPt = (pop: Layout, r: number) => ({ x: pop.x + 289 * pop.s - 4, y: pop.y + rowY(r) * pop.s + 2 });
const OFF = { shorts: 0, promos: 0, thumbs: 0, mini: 0, bar: 0 };

const script = (o: Partial<Script>): Script => ({
  duration: 3, camera: [{ t: 0, l: { x: 28, y: 191, s: 0.8 } }], popup: [[-1, 99]], window: [{ t: 0, id: 'idle' }],
  rowHover: [{ t: 0, row: -1 }], switches: {}, shorts: [], per: [], promoHide: null, barOpen: null, barClose: null,
  mini: null, scroll: null, cursor: { show: [], keys: [], clicks: [] }, captions: [], sfx: [], endCard: null,
  fixed: OFF, bar: false, popMask: 449, ...o,
});

// ── Layouts per treatment ──
const L = {
  split: { a: { x: 700, y: 195, s: 0.79 }, b: { x: 600, y: 250, s: 0.72 }, end: { x: 800, y: 235, s: 0.7 } },
  side: { x: 28, y: 191, s: 0.8 },
  call: {
    stopped: { s: 1.25, x: 610 - 549 * 1.25, y: 440 - 373 * 1.25 },   // the player
    kept: { s: 1.25, x: 640 - 1123 * 1.25, y: 540 - 628 * 1.25 },      // the mini player
    toggle: { s: 1, x: -210, y: -200 },                                // the Shorts shelf (mini guide just off the left edge)
  },
};
const POP = {
  split: { x: 1252, y: 56, s: 2 },
  side: { x: 1240, y: 91, s: 2 },
  callA: { x: 1248, y: 64, s: 2 },    // Keep playing row at y 840
  callB: { x: 1248, y: 272, s: 2 },   // Hide Shorts row at y 760
  end: { x: 1180, y: 91, s: 2 },
};

// ── Text overlays ──
const Logo: React.FC<{ h: 48 | 72 | 96; style?: React.CSSProperties }> = ({ h, style }) => (
  <div style={{ height: h, ...style }} dangerouslySetInnerHTML={{ __html: P.logo[h] }} />
);
const fadeIn = (now: number, t0: number, d = 0.25) => ({
  opacity: interpolate(now, [t0, t0 + d], [0, 1], clamp),
  translate: `0px ${Math.round(12 * (1 - interpolate(now, [t0, t0 + d], [0, 1], { ...clamp, easing: EASE })))}px`,
});

// 1 · Split: a caption column on the left at store-shot scale.
const SplitCol: React.FC<{ head: string; sub: string; style?: React.CSSProperties }> = ({ head, sub, style }) => (
  <>
    <Logo h={48} style={{ position: 'absolute', left: 96, top: 72 }} />
    <div style={{ position: 'absolute', left: 96, top: 0, bottom: 0, width: 560, display: 'flex', flexDirection: 'column', justifyContent: 'center', ...style }}>
      <p className="t-h" style={{ fontSize: 84, lineHeight: '92px' }}>{head}</p>
      <p className="t-s" style={{ fontSize: 36, lineHeight: '46px', marginTop: 24 }}>{sub}</p>
    </div>
  </>
);

// 2 · Title cards: full-screen ink, huge white words, the accent once at most.
const Card: React.FC<{ kicker?: string; kickerLime?: boolean; lines: string[] }> = ({ kicker, kickerLime, lines }) => (
  <AbsoluteFill style={{ background: INK, justifyContent: 'center', paddingLeft: 168 }}>
    {kicker && <p className="t-h" style={{ fontSize: 56, lineHeight: '64px', color: kickerLime ? LIME : GREY, marginBottom: 20 }}>{kicker}</p>}
    {lines.map(l => <p key={l} className="t-h" style={{ fontSize: 168, lineHeight: '176px', letterSpacing: '-.035em' }}>{l}</p>)}
  </AbsoluteFill>
);

// 3 · Callouts: a label pinned beside the switch being flipped.
const Callout: React.FC<{ pop: Layout; row: number; name: string; words: string; style?: React.CSSProperties }> = ({ pop, row, name, words, style }) => {
  const y = pop.y + rowY(row) * pop.s;
  return (
    <div style={{ position: 'absolute', right: 1920 - pop.x + 24, top: y, translate: '0 -50%', display: 'flex', alignItems: 'center', gap: 0, ...style }}>
      <div style={{ padding: '22px 34px 26px', borderRadius: 24, background: 'rgba(20,20,22,.94)', boxShadow: '0 0 0 1px rgba(255,255,255,.14), 0 24px 60px -12px rgba(0,0,0,.8)' }}>
        <p className="t-h" style={{ fontSize: 44, lineHeight: '52px', color: LIME }}>{name}</p>
        <p className="t-h" style={{ fontSize: 72, lineHeight: '80px', whiteSpace: 'nowrap', marginTop: 4 }}>{words}</p>
      </div>
      <span style={{ width: 24, height: 2, background: 'rgba(255,255,255,.5)' }} />
    </div>
  );
};

// End cards. Copy: owner's v2 line.
const END_H = ['Hide Shorts', 'for YouTube,', 'and much more.'];
const EndLeft: React.FC<{ size?: number }> = ({ size = 88 }) => (
  <div style={{ position: 'absolute', left: 96, top: 0, bottom: 0, width: 700, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
    <Logo h={96} style={{ marginBottom: 48 }} />
    {END_H.map(l => <p key={l} className="t-h" style={{ fontSize: size, lineHeight: `${size + 8}px` }}>{l}</p>)}
    <p className="t-s" style={{ fontSize: 40, lineHeight: '50px', marginTop: 28 }}>Free for Chrome and Firefox</p>
  </div>
);
const EndCardType: React.FC = () => (
  <AbsoluteFill style={{ background: INK, justifyContent: 'center', alignItems: 'center', textAlign: 'center' }}>
    <Logo h={96} style={{ marginBottom: 56 }} />
    <p className="t-h" style={{ fontSize: 120, lineHeight: '132px', letterSpacing: '-.03em' }}>Hide Shorts for YouTube,</p>
    <p className="t-h" style={{ fontSize: 120, lineHeight: '132px', letterSpacing: '-.03em' }}>and much more.</p>
    <p className="t-s" style={{ fontSize: 44, lineHeight: '54px', marginTop: 36 }}>Free for Chrome and Firefox</p>
  </AbsoluteFill>
);

const R7_CSS = `${SCENE_CSS}
.t-h { margin: 0; color: ${WHITE}; font-family: var(--sys); font-weight: 680; letter-spacing: -.025em; }
.t-s { margin: 0; color: ${GREY}; font-family: var(--sys); font-weight: 450; letter-spacing: -.005em; }
`;

// ── The shots ──
export const Round7: React.FC<Props> = ({ tr, shot, clip = false }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const now = frame / fps;

  // Moment (b): Hide Shorts flips on. Clips start earlier so the caption/card/push-in comes first.
  const toggleT = !clip ? 1.0 : tr === 'cards' ? 1.35 : tr === 'callouts' ? 1.45 : 1.0;
  const toggle = (l: Layout, pop: Layout, extra: Partial<Script> = {}) => {
    const sw = switchPt(pop, ROW.shorts);
    return script({
      camera: [{ t: 0, l }], pop, window: [{ t: 0, id: 'shorts' }], rowHover: [{ t: 0, row: ROW.shorts }],
      switches: { shorts: [{ t: toggleT, on: true }] }, shorts: [{ t: toggleT + REACT, hidden: true }],
      cursor: clip
        ? { show: [[toggleT - 0.6, 3]], keys: [{ t: toggleT - 0.6, x: sw.x + 120, y: 1110 }, { t: toggleT - 0.07, ...sw }, { t: 3, ...sw }], clicks: [toggleT] }
        : { show: [[0, 9]], keys: [{ t: 0, ...sw }, { t: 9, ...sw }], clicks: [toggleT] },
      popupFor: k => (k === 'shorts' ? FACE.shortsHover : undefined),
      ...extra,
    });
  };
  const stopped = (l: Layout, pop: Layout | null) => script({
    camera: [{ t: 0, l }], pop: pop ?? undefined, popup: pop ? [[-1, 99]] : [],
    window: [{ t: 0, id: 'miniplayer' }], rowHover: [{ t: 0, row: ROW.keep }], popupFor: k => (k === 'miniplayer' ? FACE.keepHover : k === 'idle' ? FACE.watchIdle : undefined),
  });
  const kept = (l: Layout, pop: Layout | null) => script({
    camera: [{ t: 0, l }], pop: pop ?? undefined, popup: pop ? [[-1, 99]] : [], fixed: { ...OFF, mini: 1 },
    popupFor: k => (k === 'idle' ? FACE.keepOn : undefined),
  });
  const endHome = (l: Layout) => script({
    camera: [{ t: 0, l }], popup: [], bar: true, fixed: { shorts: 1, promos: 1, thumbs: 0, mini: 1, bar: 1 },
    per0: 6, shorts: [{ t: -9, hidden: true }], promoHide: -9, mini: -9,
  });

  const watchFrozen = <Watch query={QUERY} frozen={1} />;
  const results = <Results mini={1} t={6} />;
  let body: React.ReactNode = null;

  if (tr === 'split') {
    if (shot === 'stopped') body = <Stage script={stopped(L.split.a, null)} screen={watchFrozen}><SplitCol head="Search, and it stops." sub="Without BYTE, YouTube ends your video when you leave its page." /></Stage>;
    if (shot === 'kept') body = <Stage script={kept(L.split.a, null)} screen={results}><SplitCol head="With BYTE, it keeps playing." sub="Search or browse, and the video keeps going in the corner." /></Stage>;
    if (shot === 'toggle') body = <Stage script={toggle(L.split.b, POP.split)}><SplitCol head="Shorts, gone." sub="The Shorts shelf and the Shorts tab disappear." style={clip ? fadeIn(now, 0.15, 0.3) : undefined} /></Stage>;
    if (shot === 'end') body = <Stage script={endHome(L.split.end)}><EndLeft /></Stage>;
  }
  if (tr === 'cards') {
    if (shot === 'card-stopped') body = <Card kicker="Without BYTE" lines={['Search,', 'and it stops.']} />;
    if (shot === 'card-kept') body = <Card kicker="With BYTE" kickerLime lines={['It keeps', 'playing.']} />;
    if (shot === 'card-toggle' || (clip && shot === 'toggle' && now < 0.8)) body = <Card lines={['Shorts,', 'gone.']} />;
    else if (shot === 'stopped') body = <Stage script={stopped(L.side, POP.side)} screen={watchFrozen} />;
    else if (shot === 'kept') body = <Stage script={kept(L.side, POP.side)} screen={results} />;
    else if (shot === 'toggle') body = <Stage script={toggle(L.side, POP.side)} />;
    if (shot === 'end') body = <EndCardType />;
  }
  if (tr === 'callouts') {
    if (shot === 'stopped') body = <Stage script={stopped(L.call.stopped, POP.callA)} screen={watchFrozen}><Callout pop={POP.callA} row={ROW.keep} name="Keep playing" words="Off: search stops it." /></Stage>;
    if (shot === 'kept') body = <Stage script={kept(L.call.kept, POP.callA)} screen={results}><Callout pop={POP.callA} row={ROW.keep} name="Keep playing" words="On: it keeps going." /></Stage>;
    if (shot === 'toggle') {
      // Clip: from the wide shot, push in on the page while the label lands beside the switch.
      const l = clip ? push(now, L.side, L.call.toggle, 0.15, 0.95) : L.call.toggle;
      body = <Stage script={toggle(l, POP.callB)}><Callout pop={POP.callB} row={ROW.shorts} name="Hide Shorts" words="The shelf is gone." style={clip ? fadeIn(now, 0.95, 0.3) : undefined} /></Stage>;
    }
    if (shot === 'end') body = <Stage script={script({ camera: [{ t: 0, l: { x: 3000, y: 0, s: 0.1 } }], pop: POP.end, per0: 6, fixed: { shorts: 1, promos: 1, thumbs: 0, mini: 1, bar: 1 }, popupFor: k => (k === 'idle' ? FACE.allOn : undefined) })}><EndLeft /></Stage>;
  }
  return (
    <AbsoluteFill data-yt="dark" className="art" style={{ background: 'linear-gradient(160deg, #222226, #121214)', fontFamily: 'var(--sys)', WebkitFontSmoothing: 'antialiased' }}>
      <style>{`${P.css}\n${R7_CSS}`}</style>
      {body}
    </AbsoluteFill>
  );
};

// A camera move between two layouts (the Stage camera takes one fixed key per frame here).
function push(now: number, a: Layout, b: Layout, t0: number, t1: number): Layout {
  const p = interpolate(now, [t0, t1], [0, 1], { ...clamp, easing: Easing.bezier(0.65, 0, 0.35, 1) });
  return { x: a.x + (b.x - a.x) * p, y: a.y + (b.y - a.y) * p, s: a.s + (b.s - a.s) * p };
}
