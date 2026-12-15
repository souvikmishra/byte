// The film's type (title cards, callouts, the end card) and the popup's extra
// faces. Shared by the film and the round 7 review composition.
import React from 'react';
import { AbsoluteFill, Easing, interpolate, spring } from 'remotion';
import page from '../gen/page.json';
import { Layout, rowY } from '../script';

const P = page as any;
const R = P.r7;
export const INK = '#141416', WHITE = '#F4F4F5', GREY = '#9F9FA8', LIME = '#C6F135';
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const EASE = Easing.bezier(0.2, 0.8, 0.2, 1);

export const TYPE_CSS = `
.t-h { margin: 0; color: ${WHITE}; font-family: var(--sys); font-weight: 680; letter-spacing: -.025em; }
.t-s { margin: 0; color: ${GREY}; font-family: var(--sys); font-weight: 450; letter-spacing: -.005em; }
`;

// ── The popup's faces (real copy: popup.js COPY.paused, lib/core.js pageCopy) ──
export const setWhere = (h: string, w: string) => h.replace('<span class="pp-where">your home feed</span>', `<span class="pp-where">${w}</span>`);
// A sentence instead of the mirror (popup.css #window.fallback: 15px/600 headline, sub max 250px).
export const textFace = (h: string, hl: string, sub: string) => h.replace(/<div class="pp-win">[\s\S]*?Hold to compare<\/span><\/div>/,
  `<div class="pp-win"><div><p class="pp-hl" style="font-size:15px;font-weight:600;letter-spacing:0">${hl}</p><p class="pp-sub" style="max-width:250px">${sub}</p></div><span class="pp-compare">${R.compare}Hold to compare</span></div>`);
// Paused (design/screenshots/popup/paused-dark.png): the pause button turns accent with the play
// icon, "BYTE is paused", Hold to compare disabled (popup.css #compare:disabled), the feature
// rows at .4 and inert (body.paused #rows); Colour and Theme, below the film's crop, stay as they are. No "where".
const paused = (() => {
  let h = textFace(setWhere(R.popup.idle, ''), 'BYTE is paused', 'Your YouTube is back to normal.');
  const btn = /<span class="pp-pause">[\s\S]*?<\/svg><\/span>/;
  if (!btn.test(h) || !h.includes('<div><div class="pp-row')) throw new Error('popup markup changed: paused face');
  h = h.replace(btn, `<span class="pp-pause" style="background:${LIME};border-color:${LIME};color:#141414">${P.playIcon}</span>`);
  h = h.replace('<span class="pp-compare">', '<span class="pp-compare" style="opacity:.45;box-shadow:none">');
  return h.replace('<div><div class="pp-row', '<div style="opacity:.4"><div class="pp-row');
})();
export const FACE: Record<string, string> = {
  paused,
  // Watch page, Keep playing on (pageCopy: status.page === 'watch' && miniplayer).
  keepOn: textFace(setWhere(R.popup.idle, ''), 'Keep playing is on', 'Search or browse; this video keeps playing in the corner.'),
  // Watch page header and rows (no "your home feed").
  watchIdle: setWhere(R.popup.idle, ''),
  // Watch page, nothing hidden and Keep playing off (receiptCopy: nothing to hide).
  nothing: textFace(setWhere(R.popup.idle, ''), 'Nothing to hide here', 'BYTE is on and keeps watching as the page loads.'),
  // Round 7 only.
  keepHover: setWhere(R.popup.miniplayer, ''),
  shortsHover: R.popup.shorts,
  allOn: R.allOn,
};

export const Logo: React.FC<{ h: 48 | 72 | 96; style?: React.CSSProperties }> = ({ h, style }) => (
  <div style={{ height: h, ...style }} dangerouslySetInnerHTML={{ __html: P.logo[h] }} />
);

// Words rise 12px and fade in over `d` from t0.
export const rise = (now: number, t0: number, d = 0.22, dist = 12) => ({
  opacity: interpolate(now, [t0, t0 + d], [0, 1], clamp),
  translate: `0px ${(dist * (1 - interpolate(now, [t0, t0 + d], [0, 1], { ...clamp, easing: EASE }))).toFixed(2)}px`,
});

// Title card: full-screen ink, huge words, the accent once at most.
// `delays`: when each line rises (default: together, 40ms apart).
export const Card: React.FC<{ kicker?: string; kickerLime?: boolean; lines: string[]; color?: string; now?: number; left?: number; size?: number; delays?: number[]; colors?: (string | undefined)[] }> = ({ kicker, kickerLime, lines, color, now, left = 168, size = 168, delays, colors }) => (
  <AbsoluteFill style={{ background: INK, justifyContent: 'center', paddingLeft: left }}>
    {kicker && <p className="t-h" style={{ fontSize: 56, lineHeight: '64px', color: kickerLime ? LIME : GREY, marginBottom: 20 }}>{kicker}</p>}
    {lines.map((l, i) => (
      <p key={l} className="t-h" style={{ fontSize: size, lineHeight: `${size + 8}px`, letterSpacing: '-.035em', whiteSpace: 'nowrap', color: colors?.[i] ?? color, ...(now === undefined ? {} : rise(now, delays?.[i] ?? 0.04 * i)) }}>{l}</p>
    ))}
  </AbsoluteFill>
);

// The maker card: two sentences, the second 1.5s later, so each is read on its own.
// (The first runs over two lines at this size.)
export const MakerCard: React.FC<{ now?: number; left?: number }> = ({ now, left }) => (
 <Card lines={['I got tired of', 'fighting YouTube.', 'So I built BYTE.']} size={150} left={left} now={now} delays={[0, 0.04, 1.5]} />
);

// Callout: the feature's popup label in the accent, then what it does, pinned left of its popup row.
export const Callout: React.FC<{ pop: Layout; row: number; name: string; words: string; style?: React.CSSProperties }> = ({ pop, row, name, words, style }) => {
  const y = pop.y + rowY(row) * pop.s;
  return (
    <div style={{ position: 'absolute', right: 1920 - pop.x + 24, top: y, translate: '0 -50%' }}>
     <div style={{ display: 'flex', alignItems: 'center', ...style }}>
      <div style={{ padding: '22px 34px 26px', borderRadius: 24, background: 'rgba(20,20,22,.94)', boxShadow: '0 0 0 1px rgba(255,255,255,.14), 0 24px 60px -12px rgba(0,0,0,.8)' }}>
        <p className="t-h" style={{ fontSize: 44, lineHeight: '52px', color: LIME }}>{name}</p>
        <p className="t-h" style={{ fontSize: 72, lineHeight: '80px', whiteSpace: 'nowrap', marginTop: 4 }}>{words}</p>
      </div>
      <span style={{ width: 24, height: 2, background: 'rgba(255,255,255,.5)' }} />
     </div>
    </div>
  );
};

// The film's callout: one fixed place under the laptop (left edge on the screen's left edge), so the
// eye never hunts for it, with a leader line to the popup row it names.
export const CALLOUT = { left: 151, cy: 852, elbowX: 1212 };
const LINE = 'rgba(255,255,255,.5)';
export const LeaderCallout: React.FC<{ pop: Layout; row: number; name: string; words: string; style?: React.CSSProperties }> = ({ pop, row, name, words, style }) => {
  const ry = pop.y + rowY(row) * pop.s, { left, cy, elbowX } = CALLOUT;
  const top = Math.min(cy, ry), h = Math.abs(cy - ry);
  return (
    <div style={{ position: 'absolute', inset: 0, ...style }}>
      <div style={{ position: 'absolute', left, width: elbowX - left + 1, top: cy, translate: '0 -50%', display: 'flex', alignItems: 'center' }}>
        <div style={{ flex: 'none', padding: '22px 36px 26px', borderRadius: 24, background: 'rgba(20,20,22,.94)', boxShadow: '0 0 0 1px rgba(255,255,255,.14), 0 24px 60px -12px rgba(0,0,0,.8)' }}>
          <p className="t-h" style={{ fontSize: 56, lineHeight: '64px', color: LIME }}>{name}</p>
          <p className="t-h" style={{ fontSize: 72, lineHeight: '80px', whiteSpace: 'nowrap', marginTop: 2 }}>{words}</p>
        </div>
        <span style={{ flex: 1, height: 2, marginLeft: 16, background: LINE }} />
      </div>
      <span style={{ position: 'absolute', left: elbowX - 1, top: top - 1, width: 2, height: h + 2, background: LINE }} />
      <span style={{ position: 'absolute', left: elbowX - 1, top: ry - 1, width: pop.x - 8 - elbowX + 1, height: 2, background: LINE }} />
      <span style={{ position: 'absolute', left: pop.x - 12, top: ry - 4, width: 8, height: 8, borderRadius: 4, background: LIME }} />
    </div>
  );
};

// A callout for a spot on the page (no popup row): the same box, its leader line running
// level from the box to `to` (canvas px), ending in the accent dot. `right`: the box's right edge.
export const SpotCallout: React.FC<{ name?: string; words: string; right: number; to: { x: number; y: number }; style?: React.CSSProperties }> = ({ name, words, right, to, style }) => (
  <div style={{ position: 'absolute', inset: 0, ...style }}>
    <div style={{ position: 'absolute', right: 1920 - right, top: to.y, translate: '0 -50%', padding: '22px 36px 26px', borderRadius: 24, background: 'rgba(20,20,22,.94)', boxShadow: '0 0 0 1px rgba(255,255,255,.14), 0 24px 60px -12px rgba(0,0,0,.8)' }}>
      {name && <p className="t-h" style={{ fontSize: 56, lineHeight: '64px', color: LIME }}>{name}</p>}
      <p className="t-h" style={{ fontSize: 72, lineHeight: '80px', whiteSpace: 'nowrap', marginTop: name ? 2 : 0 }}>{words}</p>
    </div>
    <span style={{ position: 'absolute', left: right + 16, top: to.y - 1, width: to.x - right - 16 - 4, height: 2, background: LINE }} />
    <span style={{ position: 'absolute', left: to.x - 8, top: to.y - 4, width: 8, height: 8, borderRadius: 4, background: LIME }} />
  </div>
);
// The same box above a spot (v3.1: the subtitle line), centred on it, its leader line running
// straight down to the accent dot at `to` (the spot's top edge). `gap`: from the box to `to`.
export const AboveCallout: React.FC<{ name?: string; words: string; to: { x: number; y: number }; gap?: number; style?: React.CSSProperties }> = ({ name, words, to, gap = 72, style }) => (
  <div style={{ position: 'absolute', inset: 0, ...style }}>
    <div style={{ position: 'absolute', left: to.x, bottom: 1080 - (to.y - gap), translate: '-50% 0', padding: '22px 36px 26px', borderRadius: 24, background: 'rgba(20,20,22,.94)', boxShadow: '0 0 0 1px rgba(255,255,255,.14), 0 24px 60px -12px rgba(0,0,0,.8)' }}>
      {name && <p className="t-h" style={{ fontSize: 56, lineHeight: '64px', color: LIME }}>{name}</p>}
      <p className="t-h" style={{ fontSize: 72, lineHeight: '80px', whiteSpace: 'nowrap', marginTop: name ? 2 : 0 }}>{words}</p>
    </div>
    <span style={{ position: 'absolute', left: to.x - 1, top: to.y - gap + 16, width: 2, height: gap - 16 - 4, background: LINE }} />
    <span style={{ position: 'absolute', left: to.x - 4, top: to.y - 8, width: 8, height: 8, borderRadius: 4, background: LIME }} />
  </div>
);
export const TimedSpotCallout: React.FC<{ now: number; at: number; out?: number; name?: string; words: string; right?: number; to: { x: number; y: number }; above?: boolean }> = ({ now, at, out = 99, above, right = 0, ...c }) => {
  if (now < at || now > out + 0.2) return null;
  const r = rise(now, at, 0.22, 14);
  const style = { ...r, opacity: r.opacity * interpolate(now, [out, out + 0.2], [1, 0], clamp) };
  return above ? <AboveCallout {...c} style={style} /> : <SpotCallout {...c} right={right} style={style} />;
};

// The ghost: a film annotation (not YouTube UI) marking where YouTube's mini player would be.
// A dashed accent outline; `fill` darkens the inside, so it reads as an empty slot; `chip`
// names what stopped: [title, "stopped at 14:31"], with a pause mark. `hairline`: a solid 2px
// white line instead (around something that is there, so it can't be read as BYTE's dashed hover outline).
export const GhostSlot: React.FC<{ x: number; y: number; w: number; h: number; radius?: number; chip?: [string, string]; fill?: boolean; hairline?: boolean; opacity?: number }> = ({ x, y, w, h, radius = 16, chip, fill, hairline, opacity = 1 }) => (
  <div style={{ position: 'absolute', left: x, top: y, width: w, height: h, opacity, borderRadius: radius, background: fill ? '#0e0e10' : undefined,
    outline: hairline ? `2px solid ${WHITE}` : `4px dashed ${LIME}`, outlineOffset: hairline ? 4 : 6, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
    {chip && (
      <>
        <span style={{ display: 'flex', gap: 12, marginBottom: 12 }}><i style={{ width: 14, height: 48, borderRadius: 3, background: LIME }} /><i style={{ width: 14, height: 48, borderRadius: 3, background: LIME }} /></span>
        <p className="t-h" style={{ fontSize: 60, lineHeight: '68px', whiteSpace: 'nowrap' }}>{chip[0]}</p>
        <p className="t-h" style={{ fontSize: 56, lineHeight: '64px', color: LIME, fontWeight: 600, whiteSpace: 'nowrap' }}>{chip[1]}</p>
      </>
    )}
  </div>
);

// A callout on a timeline: rises in at `at`, fades by `out`.
export const TimedCallout: React.FC<{ now: number; at: number; out: number; pop: Layout; row: number; name: string; words: string }> = ({ now, at, out, ...c }) => {
  if (now < at || now > out + 0.2) return null;
  const r = rise(now, at, 0.22, 14);
  return <LeaderCallout {...c} style={{ ...r, opacity: r.opacity * interpolate(now, [out, out + 0.2], [1, 0], clamp) }} />;
};

// The end card (owner's line). `now` = seconds into the card; the parts spring up in turn.
// v3: the features the tour skipped arrive as chips (END_CHIPS, at END_T), then the call to action.
// The chip row is laid out whole from the start (so it is centred); only each chip's opacity and rise
// are staggered, close together so the row reads as one.
export const END_CHIPS = ['Hide promos', 'Channel bar', 'Hide thumbnails'];
export const END_T = { chips: [0.45, 0.57, 0.69], free: 1.0 };
export const EndCardType: React.FC<{ now?: number; fps?: number; chips?: boolean }> = ({ now, fps = 30, chips }) => {
  const up = (delay: number, dist: number): React.CSSProperties => {
    if (now === undefined) return {};
    const t = now - delay;
    const v = spring({ frame: Math.round(t * fps), fps, config: { damping: 14, stiffness: 140, mass: 0.8 } });
    return { opacity: interpolate(t, [0, 0.2], [0, 1], clamp), translate: `0px ${Math.round((1 - v) * dist)}px` };
  };
  return (
    <AbsoluteFill style={{ background: INK, justifyContent: 'center', alignItems: 'center', textAlign: 'center' }}>
      <Logo h={96} style={{ marginBottom: 56, ...up(0, 16) }} />
      <p className="t-h" style={{ fontSize: 120, lineHeight: '132px', letterSpacing: '-.03em', ...up(0.07, 36) }}>Hide Shorts for YouTube,</p>
      <p className="t-h" style={{ fontSize: 120, lineHeight: '132px', letterSpacing: '-.03em', ...up(0.12, 36) }}>and much more.</p>
      {chips && (
        <div style={{ display: 'flex', gap: 16, marginTop: 56 }}>
          {END_CHIPS.map((c, i) => (
            <span key={c} className="t-h" style={{ display: 'flex', alignItems: 'center', gap: 14, height: 100, padding: '0 38px 0 30px', borderRadius: 50, background: '#232327',
              boxShadow: '0 0 0 1px rgba(255,255,255,.12)', fontSize: 56, fontWeight: 600, letterSpacing: '-.015em', ...up(END_T.chips[i], 20) }}>
              <span style={{ color: LIME, fontWeight: 700 }}>+</span>{c}
            </span>
          ))}
        </div>
      )}
      {chips
        ? <p className="t-h" style={{ fontSize: 60, lineHeight: '70px', marginTop: 52, color: '#EDEDF0', fontWeight: 620, letterSpacing: '-.015em', ...up(END_T.free, 24) }}>Get it free for Chrome and Firefox</p>
        : <p className="t-s" style={{ fontSize: 56, lineHeight: '66px', marginTop: 36, color: '#C8C8CC', ...up(0.22, 24) }}>Free for Chrome and Firefox</p>}
    </AbsoluteFill>
  );
};
