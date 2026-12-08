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
export const Card: React.FC<{ kicker?: string; kickerLime?: boolean; lines: string[]; color?: string; now?: number; left?: number }> = ({ kicker, kickerLime, lines, color, now, left = 168 }) => (
  <AbsoluteFill style={{ background: INK, justifyContent: 'center', paddingLeft: left }}>
    {kicker && <p className="t-h" style={{ fontSize: 56, lineHeight: '64px', color: kickerLime ? LIME : GREY, marginBottom: 20 }}>{kicker}</p>}
    {lines.map((l, i) => (
      <p key={l} className="t-h" style={{ fontSize: 168, lineHeight: '176px', letterSpacing: '-.035em', color, ...(now === undefined ? {} : rise(now, 0.04 * i)) }}>{l}</p>
    ))}
  </AbsoluteFill>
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

// A callout on a timeline: rises in at `at`, fades by `out`.
export const TimedCallout: React.FC<{ now: number; at: number; out: number; pop: Layout; row: number; name: string; words: string }> = ({ now, at, out, ...c }) => {
  if (now < at || now > out + 0.2) return null;
  const r = rise(now, at, 0.22, 14);
  return <LeaderCallout {...c} style={{ ...r, opacity: r.opacity * interpolate(now, [out, out + 0.2], [1, 0], clamp) }} />;
};

// The end card (owner's line). `now` = seconds into the card; the parts spring up in turn.
export const EndCardType: React.FC<{ now?: number; fps?: number }> = ({ now, fps = 30 }) => {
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
      <p className="t-s" style={{ fontSize: 56, lineHeight: '66px', marginTop: 36, color: '#C8C8CC', ...up(0.22, 24) }}>Free for Chrome and Firefox</p>
    </AbsoluteFill>
  );
};
