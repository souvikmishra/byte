import React, { createContext, useContext, useLayoutEffect, useRef, useState } from 'react';
import {
  AbsoluteFill,
  Easing,
  Sequence,
  continueRender,
  delayRender,
  interpolate,
  interpolateColors,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { Audio } from '@remotion/media';
import page from './gen/page.json';
import { Layout, MS, POP, PROMO_AT, SCREEN, Script, SfxLayer, SpotRect, WindowId } from './script';
import { GhostSlot } from './film/parts';

const P = page as any;
const EASE = Easing.bezier(0.2, 0.8, 0.2, 1); // MOTION.EASE = popup.css --ease
const CAM = Easing.bezier(0.65, 0, 0.35, 1);
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const ScriptCtx = createContext<Script | null>(null);

// Time in seconds at the current frame.
const useNow = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return { now: frame / fps, frame, fps, f: (s: number) => s * fps };
};
const useScript = () => useContext(ScriptCtx)!;
const prog = (now: number, t: number, dur: number, ease = EASE) => interpolate(now, [t, t + dur], [0, 1], { ...clamp, easing: ease });
const lastAt = <T extends { t: number }>(list: T[], now: number) => {
  let hit: T | null = null;
  for (const e of list) if (e.t <= now) hit = e;
  return hit;
};
const settle = (v: number) => (Math.abs(1 - v) < 0.003 ? 1 : v); // land on exactly 1 so pixel art is crisp

// ─────────────────────────── Page state, as a function of time ───────────────────────────
const perAt = (s: Script, now: number) => lastAt(s.per, now)?.per ?? s.per0 ?? 4;

// The Shorts shelf (a full-width row inside the rich grid, so it only fades and lifts while the grid FLIPs).
function shelfAt(s: Script, now: number) {
  const e = lastAt(s.shorts, now);
  if (!e) return { present: true, opacity: 1, ty: 0, flipT: 1, dir: 0 };
  if (e.hidden) {
    if (now < e.t + MS.hide) { const p = prog(now, e.t, MS.hide); return { present: true, opacity: 1 - p, ty: -4 * p, flipT: 1, dir: 0 }; }
    return { present: false, opacity: 0, ty: 0, flipT: prog(now, e.t + MS.hide, MS.flip), dir: 1 };
  }
  // Shown again: commit at once, FLIP the grid down, fade the shelf in (SHOW_MS).
  const p = prog(now, e.t, MS.show);
  return { present: true, opacity: p, ty: -4 * (1 - p), flipT: prog(now, e.t, MS.flip), dir: -1 };
}

// ─────────────────────────── Measuring (once per tab) ───────────────────────────
type Rect = { x: number; y: number; w: number };
type Measure = { r4: Rect[]; r5: Rect[]; r6: Rect[]; r6n: Rect[]; r6t: Rect[]; shelfDy: number; promoDy: number; panelH: number; promoTop: number; barH: number };
const rectsOf = (el: HTMLElement | null): Rect[] =>
  el ? [...el.querySelectorAll<HTMLElement>('[data-i]')].map(c => ({ x: c.offsetLeft, y: c.offsetTop, w: c.offsetWidth })) : [];

const Promo: React.FC<{ style?: React.CSSProperties }> = ({ style }) => (
  // A generic membership-style banner: invented, no brand, no red.
  <div className="promo" style={style}>
    <div className="promo-art"><i /><i /><i /></div>
    <div className="promo-txt">
      <div className="promo-h">More from the channels you love</div>
      <div className="promo-p">Members get bonus videos, badges and early access. First month free.</div>
      <div className="promo-btns"><span className="promo-b on">Join</span><span className="promo-b">Not now</span></div>
    </div>
    <span className="promo-x">×</span>
  </div>
);

// Grid children in DOM order: row 1, the Shorts shelf, more videos, the promo shelf (before PROMO_AT), the rest.
const GridItems: React.FC<{ shelf: boolean; promo: boolean; noThumbs?: boolean; card?: (i: number) => React.CSSProperties; shelfStyle?: React.CSSProperties; promoStyle?: React.CSSProperties }> = ({ shelf, promo, noThumbs, card, shelfStyle, promoStyle }) => {
  const items: React.ReactNode[] = [];
  (noThumbs ? P.cardsNoThumb : P.cards).forEach((html: string, i: number) => {
    if (i === 4 && shelf) items.push(<section key="shelf" className="sh-shelf in-grid" style={shelfStyle} dangerouslySetInnerHTML={{ __html: P.shelf }} />);
    if (i === PROMO_AT && promo) items.push(<Promo key="promo" style={promoStyle} />);
    items.push(<div key={i} data-i={i} style={card?.(i)} dangerouslySetInnerHTML={{ __html: html }} />);
  });
  return <>{items}</>;
};

const Measurer: React.FC<{ onDone: (m: Measure) => void; promo?: boolean }> = ({ onDone, promo: hasPromo = true }) => {
  const g4s = useRef<HTMLDivElement>(null), g4 = useRef<HTMLDivElement>(null), g5 = useRef<HTMLDivElement>(null);
  const g6 = useRef<HTMLDivElement>(null), g6n = useRef<HTMLDivElement>(null), g6t = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null), bar = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const r4s = rectsOf(g4s.current), r4 = rectsOf(g4.current), r6 = rectsOf(g6.current), r6n = rectsOf(g6n.current);
    onDone({
      r4, r5: rectsOf(g5.current), r6, r6n, r6t: rectsOf(g6t.current),
      barH: bar.current?.offsetHeight ?? 0,
      shelfDy: r4s[4].y - r4[4].y,
      promoDy: r6[PROMO_AT].y - r6n[PROMO_AT].y,
      panelH: panel.current?.offsetHeight ?? 0,
      promoTop: (g6.current?.querySelector<HTMLElement>('.promo')?.offsetTop) ?? 0,
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const grid = (ref: React.RefObject<HTMLDivElement>, per: number, shelf: boolean, promo: boolean, noThumbs = false) => (
    <div className={`${per === 6 ? 'per6' : ''}${noThumbs ? ' no-thumbs' : ''}`}>
      <div ref={ref} className="yt-grid" style={{ position: 'relative', ['--per-row' as any]: per }}>
        <GridItems shelf={shelf} promo={promo} noThumbs={noThumbs} />
      </div>
    </div>
  );
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: 0, visibility: 'hidden', pointerEvents: 'none' }} aria-hidden>
      {grid(g4s, 4, true, hasPromo)}{grid(g4, 4, false, hasPromo)}{grid(g5, 5, false, hasPromo)}{grid(g6, 6, false, true)}{grid(g6n, 6, false, false)}{grid(g6t, 6, false, false, true)}
      <div className="bb"><div ref={panel} dangerouslySetInnerHTML={{ __html: P.barPanel }} /></div>
      <div ref={bar} className="bb"><div dangerouslySetInnerHTML={{ __html: P.barRow }} /></div>
    </div>
  );
};

// The popup's hover outline (content.js applyHighlight, Core.buildHighlightCSS: outline only, so
// what BYTE hides stays hidden), on the copy's stand-ins for Core.HIGHLIGHT_SELECTORS.
const HIGHLIGHT: Record<string, string> = {
  shorts: '.yt .sh-shelf.in-grid, .yt .m-shorts',
  grid: '.yt .yt-grid > [data-i]',
  promos: '.yt .promo',
  thumbs: '.yt .yt-grid .vc-thumb',
  channelBar: '.yt .bb .bb-row', // the bar's row: .bb's own box runs to the scroll box's clipped edges
};

// ─────────────────────────── The YouTube copy ───────────────────────────
export const YouTube: React.FC = () => {
  const s = useScript();
  const { now } = useNow();
  const [m, setM] = useState<Measure | null>(null);
  const [handle] = useState(() => delayRender('measure page'));
  const done = (v: Measure) => { setM(v); continueRender(handle); };

  const per = perAt(s, now);
  const shelf = shelfAt(s, now);
  // Videos-per-row FLIP: from the previous layout's rects to this one's, scaled by the width ratio (Core.flipDelta).
  const perEv = lastAt(s.per, now);
  const prevPer = perEv ? (s.per[s.per.indexOf(perEv) - 1]?.per ?? s.per0 ?? 4) : per;
  const flipT = perEv ? prog(now, perEv.t, MS.flip) : 1;
  // Promo shelf: fades and lifts, then the rows below FLIP up.
  const pr = s.promoHide;
  const promoPresent = s.promo !== false && (pr === null || now < pr + MS.hide);
  const promoP = pr === null ? 0 : prog(now, pr, MS.hide);
  const promoFlip = pr === null || now < pr + MS.hide ? 1 : prog(now, pr + MS.hide, MS.flip);
  // Scroll target: the promo shelf's top lands s.scroll.y px under the chips (bar row 46px + the open panel above the grid).
  const scrollTo = s.scroll && m ? 46 + (s.barOpen !== null && s.barClose === null ? m.panelH : 0) + m.promoTop - s.scroll.y : 0;
  const scrollY = s.scroll ? interpolate(now, [s.scroll.from, s.scroll.to], [0, scrollTo], { ...clamp, easing: Easing.inOut(Easing.cubic) }) : 0;
  // Channel bar panel: Core.expandKeyframes over UNFOLD_MS (box 0 → full, opacity 0 until 40%, then in);
  // folding is Core.collapseKeyframes over FOLD_MS (opacity gone by 60%, box → 0).
  const folding = s.barClose !== null && now >= s.barClose;
  const bp = s.barOpen === null ? 0 : folding ? 1 - prog(now, s.barClose!, MS.fold) : prog(now, s.barOpen, MS.unfold);
  const panelOp = folding ? Math.max(0, 1 - (1 - bp) / 0.6) : bp < 0.4 ? 0 : (bp - 0.4) / 0.6;
  const mini = s.mini === null ? 0 : prog(now, s.mini, 0.3, Easing.out(Easing.cubic));
  // Channel bar switched on: BYTE inserts it above the grid's contents; inside the FLIPping grid it
  // fades in lifting 4px (SHOW_MS) while the cards FLIP down from where they were (FLIP_MS).
  const barOn = s.bar !== false && (s.barShow === undefined || now >= s.barShow);
  const barIn = s.barShow === undefined ? 1 : prog(now, s.barShow, MS.show);
  const barFlip = s.barShow === undefined ? 1 : prog(now, s.barShow, MS.flip);
  // Hide thumbnails: the thumbnails fade lifting 4px (HIDE_MS), then BYTE commits (titles only, the
  // length added to the metadata row) and the cards FLIP up without scaling. Showing them again
  // commits at once (the thumbnails are inside moving cards, so they don't fade) and the cards FLIP down.
  const th = lastAt(s.thumbs ?? [], now);
  const noThumbs = !!th && th.hidden && now >= th.t + MS.hide;
  const thumbOp = th && th.hidden && !noThumbs ? 1 - prog(now, th.t, MS.hide) : 1;
  const thumbFlip = !th ? 1 : th.hidden ? (noThumbs ? prog(now, th.t + MS.hide, MS.flip) : 1) : prog(now, th.t, MS.flip);
  const hl = lastAt(s.highlight ?? [], now)?.f ?? null;

  const rects: Record<number, Rect[]> = m ? { 4: m.r4, 5: m.r5, 6: s.promo === false ? m.r6n : m.r6 } : {};
  const card = (i: number): React.CSSProperties => {
    if (!m) return {};
    let dx = 0, dy = 0, sc = 1;
    if (flipT < 1 && rects[prevPer] && rects[per]) {
      const b = rects[prevPer][i], a = rects[per][i], k = 1 - flipT;
      dx = (b.x - a.x) * k; dy = (b.y - a.y) * k; sc = 1 + (b.w / a.w - 1) * k;
    }
    if (i >= 4 && shelf.dir !== 0) dy += shelf.dir * m.shelfDy * (1 - shelf.flipT);
    if (i >= PROMO_AT && !promoPresent) dy += m.promoDy * (1 - promoFlip);
    if (th && thumbFlip < 1) {
      const [b, a] = th.hidden ? [m.r6n[i], m.r6t[i]] : [m.r6t[i], m.r6n[i]];
      dx += (b.x - a.x) * (1 - thumbFlip); dy += (b.y - a.y) * (1 - thumbFlip);
    }
    if (!dx && !dy && sc === 1) return {};
    return { translate: `${dx}px ${dy}px`, scale: String(sc), transformOrigin: '0 0' };
  };
  const shorts = P.icons;
  const tab = (() => {
    const e = lastAt(s.shorts, now);
    if (!e) return { present: true, opacity: 1, sc: 1 };
    if (e.hidden) { const p = prog(now, e.t, MS.hide); return { present: now < e.t + MS.hide, opacity: 1 - p, sc: 1 - 0.04 * p }; }
    const p = prog(now, e.t, MS.show); return { present: true, opacity: p, sc: 0.96 + 0.04 * p };
  })();

  return (
    <div className={`yt${per === 6 ? ' per6' : ''}`} style={{ width: SCREEN.w, height: SCREEN.h - SCREEN.bar, ['--per-row' as any]: per }}>
      <div dangerouslySetInnerHTML={{ __html: P.mast }} />
      <div className="yt-body">
        <nav className="yt-mini">
          <div className="m-item on" dangerouslySetInnerHTML={{ __html: `${shorts.home}Home` }} />
          {/* A narrow target: BYTE fades it (scale .96); the items below snap at commit, as in BYTE (no FLIP outside the grid). */}
          {tab.present && <div className="m-item m-shorts" style={{ opacity: tab.opacity, scale: String(tab.sc) }} dangerouslySetInnerHTML={{ __html: `${shorts.short}Shorts` }} />}
          <div className="m-item" dangerouslySetInnerHTML={{ __html: `${shorts.subs}Subscriptions` }} />
          <div className="m-item" dangerouslySetInnerHTML={{ __html: `${shorts.you}You` }} />
        </nav>
        <main className="yt-main">
          <div dangerouslySetInnerHTML={{ __html: P.chips }} />
          <div style={{ position: 'relative', height: SCREEN.h - SCREEN.bar - 112, overflow: 'hidden' }}>
            <div style={{ translate: `0px ${-scrollY}px` }}>
              <Measurer onDone={done} promo={s.promo !== false} />
              {barOn && (
                <div className={`bb${bp > 0 ? ' open' : ''}`} style={barIn < 1 ? { opacity: barIn, translate: `0px ${-4 * (1 - barIn)}px` } : undefined}>
                  <style>{`.bb .bb-row .chev-i { transform: rotate(${180 * bp}deg) !important; }`}</style>
                  <div dangerouslySetInnerHTML={{ __html: P.barRow }} />
                  {bp > 0 && m && (
                    <div style={{ height: m.panelH * bp, overflow: 'hidden', opacity: panelOp, translate: `0px ${-4 * (1 - bp)}px`, scale: String(0.98 + 0.02 * bp) }}
                      dangerouslySetInnerHTML={{ __html: P.barPanel }} />
                  )}
                </div>
              )}
              {hl && HIGHLIGHT[hl] && <style>{`${HIGHLIGHT[hl]} { outline: 2px dashed #C6F135 !important; outline-offset: 2px !important; }`}</style>}
              {thumbOp < 1 && <style>{`.yt-grid .vc-thumb { opacity: ${thumbOp.toFixed(3)}; translate: 0px ${(-4 * (1 - thumbOp)).toFixed(2)}px; }`}</style>}
              <div className={`${per === 6 ? 'per6' : ''}${noThumbs ? ' no-thumbs' : ''}`} style={barFlip < 1 && m ? { translate: `0px ${-m.barH * (1 - barFlip)}px` } : undefined}>
                <div className="yt-grid" style={{ position: 'relative' }}>
                  <GridItems
                    shelf={shelf.present}
                    promo={promoPresent}
                    noThumbs={noThumbs}
                    card={card}
                    shelfStyle={{ opacity: shelf.opacity, translate: `0px ${shelf.ty}px` }}
                    promoStyle={{ opacity: 1 - promoP, translate: `0px ${-4 * promoP}px` }}
                  />
                </div>
              </div>
            </div>
          </div>
        </main>
      </div>
      {mini > 0 && (() => {
        // Playing: the progress bar runs and the picture drifts, so it reads as video, not a still.
        const t = Math.max(0, now - (s.mini ?? 0));
        return (
          <div style={{ opacity: mini, translate: `0px ${16 * (1 - mini)}px` }}>
            <style>{`.yt-mp .mp-vid { background-size: 116% auto !important; background-position: ${(10 + 11 * t).toFixed(2)}% 50% !important; }`}</style>
            <div dangerouslySetInnerHTML={{ __html: P.miniPlayer.replace('width:38%', `width:${(38 + 3 * t).toFixed(2)}%`) }} />
          </div>
        );
      })()}
    </div>
  );
};

const Laptop: React.FC<{ popupOpen: boolean; screen?: React.ReactNode }> = ({ popupOpen, screen }) => (
  <>
    <div className="lap-shadow" />
    <div className="lap-base" />
    <div className="lap-hinge" />
    <div className="lap-lid">
      <span className="lap-cam" />
      <div className="lap-screen">
        <div className="win" style={{ left: 0, top: 0, width: SCREEN.w, height: SCREEN.h, borderRadius: 0, boxShadow: 'none' }}>
          <div className="win-bar">
            <span className="win-dots"><i /><i /><i /></span>
            <span className="win-url" dangerouslySetInnerHTML={{ __html: `${P.icons.lock}<span>youtube.com</span>` }} />
            {/* The icon itself is drawn on the canvas (ToolbarIcon), on whole pixels; this is its button. */}
            <span className={`win-ext${popupOpen ? ' on' : ''}`} />
          </div>
          {screen ?? <YouTube />}
        </div>
      </div>
    </div>
  </>
);

// BYTE's toolbar icon as it ships (icons/icon16.png, icon32.png: 16 cells at 16px, 32 at 32px), drawn
// in canvas px at the size nearest its 16 CSS px at this camera scale (16, 32, 64, 96...: whole
// pixels a cell) and on whole pixels, so it is never resampled. The browser bar's extension button
// is centred at laptop (1311, 52): the screen's right edge, less the bar's 14px padding and half the 28px button.
const EXT_AT = { x: SCREEN.x + SCREEN.w - 14 - 14, y: SCREEN.y + 22 };
const ToolbarIcon: React.FC<{ lap: Layout }> = ({ lap }) => {
  const s = useScript();
  if (s.ext === false) return null;
  const want = 16 * lap.s;
  const sizes = [16, 32, 64, 96, 128];
  const size = sizes.reduce((a, b) => (Math.abs(Math.log(b / want)) < Math.abs(Math.log(a / want)) ? b : a));
  const x = Math.round(lap.x + EXT_AT.x * lap.s - size / 2), y = Math.round(lap.y + EXT_AT.y * lap.s - size / 2);
  if (x > 1920 || y > 1080 || x + size < 0 || y + size < 0) return null;
  const svg = (P.toolbar[size === 16 ? 16 : 32] as string).replace('<svg ', `<svg style="display:block;width:${size}px;height:${size}px" `);
  return <div style={{ position: 'absolute', left: x, top: y, width: size, height: size }} dangerouslySetInnerHTML={{ __html: svg }} />;
};

// ─────────────────────────── The popup (2x) ───────────────────────────
// Every switch and row is tagged so the frame can drive it; labels and numbers are the review page's.
const SWITCHES = ['shorts', 'promos', 'thumbs', 'mini', 'bar'];
const tagPopup = (html: string, per: number) => {
  let r = 0, k = 0;
  return html
    .replace(/<div class="pp-row( hov)?"/g, () => `<div class="pp-row" data-r="${r++}"`)
    .replace(/<span class="tg-sw( on)?">/g, () => `<span class="tg-sw sw-${SWITCHES[k++]}">`)
    .replace(/<output>\d+<\/output>/, `<output>${per}</output>`);
};
const switchOn = (s: Script, key: string, now: number) => {
  // Hide thumbnails off; Keep playing and Channel bar on (install defaults), unless the script says otherwise.
  const fixed: Record<string, number> = { thumbs: 0, mini: 1, bar: 1, ...s.fixed };
  const evs = (s.switches as any)[key] as { t: number; on: boolean }[] | undefined;
  if (!evs?.length) return fixed[key] ?? 0;
  let v = 0;
  for (const e of evs ?? []) if (e.t <= now) v = e.on ? prog(now, e.t, 0.15) : 1 - prog(now, e.t, 0.15); // --snap 150ms
  return v;
};
const windowKey = (id: WindowId, per: number) => (id === 'grid' ? `grid${per}` : id);

const Popup: React.FC = () => {
  const s = useScript();
  const { now } = useNow();
  const fr = 1 / 30;
  const win = s.popup.find(([a, b]) => now >= a - 0.01 && now < b + 0.4);
  if (!win) return null;
  const [inT, outT] = win;
  const per = perAt(s, now + (s.perLead ?? 0)); // the stepper's number changes on the click, the grid a few frames later
  // The top panel: the stats, or the hovered feature's picture. Old fades out (3 frames), then new fades in (4).
  const changes: { t: number; key: string }[] = [];
  for (const e of s.window) changes.push({ t: e.t, key: windowKey(e.id, perAt(s, e.t)) });
  for (const p of s.per) {
    const id = lastAt(s.window, p.t)?.id;
    if (id === 'grid') changes.push({ t: p.t, key: windowKey('grid', p.per) });
  }
  changes.sort((a, b) => a.t - b.t);
  let cur = changes[0], prev: typeof cur | null = null;
  for (const c of changes) {
    if (c.t > now) break;
    if (c.key !== cur.key) { prev = cur; cur = c; }
  }
  // Same picture with new columns (grid4 → grid5): the new one fades in over the old. Otherwise old out, then new in.
  const sameKind = !!prev && prev.key.startsWith('grid') && cur.key.startsWith('grid');
  const curOp = !prev ? 1 : sameKind ? interpolate(now, [cur.t, cur.t + 4 * fr], [0, 1], clamp) : interpolate(now, [cur.t + 3 * fr, cur.t + 7 * fr], [0, 1], clamp);
  const prevOp = !prev ? 0 : sameKind ? 1 : interpolate(now, [cur.t, cur.t + 3 * fr], [1, 0], clamp);
  const html = (key: string) => tagPopup(s.popupFor?.(key) ?? P.popup[key] ?? P.popup.idle, per);
  const face = (key: string) => { const h = s.picture?.(key, now); return h ? tagPopup(h, per) : html(key); };
  const bases = s.base ?? [{ t: 0, key: 'idle' }];
  const bCur = lastAt(bases, now) ?? bases[0];
  const baseNow = { key: bCur.key, prev: bases[bases.indexOf(bCur) - 1]?.key as string | undefined };
  const baseIn = prog(now, bCur.t, 0.15);

  // Row hover wash.
  const hv = lastAt(s.rowHover, now)!;
  const hvPrev = s.rowHover[s.rowHover.indexOf(hv) - 1];
  const hIn = interpolate(now, [hv.t, hv.t + 3 * fr], [0, 1], clamp);
  let css = '.pp-base .pp-win > * { opacity: 0 !important; }\n';
  if (hv.row >= 0) css += `.pp-base .pp-row[data-r="${hv.row}"] { background: color-mix(in srgb, var(--pp-wash) ${(hIn * 100).toFixed(1)}%, transparent); }\n`;
  if (hvPrev && hvPrev.row >= 0 && hvPrev.row !== hv.row) css += `.pp-base .pp-row[data-r="${hvPrev.row}"] { background: color-mix(in srgb, var(--pp-wash) ${((1 - hIn) * 100).toFixed(1)}%, transparent); }\n`;
  for (const k of SWITCHES) {
    const v = switchOn(s, k, now);
    css += `.pp .sw-${k} .track { background: ${interpolateColors(v, [0, 1], ['#3a3a40', '#C6F135'])} !important; }
.pp .sw-${k} .track::after { transform: translateX(${(12 * v).toFixed(3)}px) !important; background: ${interpolateColors(v, [0, 1], ['#e4e4e7', '#141414'])} !important; }\n`;
  }
  const clip = 'inset(50px 12px calc(100% - 218px) 12px round 12px)'; // pp-head 50px; pp-win 168px, 12px side margins
  const opacity = interpolate(now, [inT, inT + 0.23, outT, outT + 0.27], [0, 1, 1, 0], clamp);
  const pop = s.pop ?? POP;
  const tx = now < outT
    ? interpolate(now, [inT, inT + 0.33], [36, 0], { ...clamp, easing: EASE })
    : interpolate(now, [outT, outT + 0.27], [0, 30], { ...clamp, easing: Easing.in(Easing.cubic) });
  return (
    <div style={{
      position: 'absolute', left: pop.x, top: pop.y, width: 320, transformOrigin: '0 0', scale: String(pop.s), opacity, translate: `${tx}px 0px`,
      // The popup is taller than the frame at 2x: it fades out right under the Channel bar row,
      // so the rows below (Colour, Theme) never show half-dimmed.
      WebkitMaskImage: `linear-gradient(#000 0, #000 ${(s.popMask ?? 449) - 11}px, transparent ${s.popMask ?? 449}px)`,
    }}>
      <style>{css}</style>
      {/* The header and rows. A change (Resume: the rows undim, the play button turns back into pause) cross-fades over --snap 150ms. */}
      {baseNow.prev && baseIn < 1 && <div className="pp-base" dangerouslySetInnerHTML={{ __html: html(baseNow.prev) }} />}
      <div className="pp-base" style={baseNow.prev && baseIn < 1 ? { position: 'absolute', inset: 0, opacity: baseIn } : undefined} dangerouslySetInnerHTML={{ __html: html(baseNow.key) }} />
      {prev && prevOp > 0 && <div style={{ position: 'absolute', inset: 0, clipPath: clip, opacity: prevOp }} dangerouslySetInnerHTML={{ __html: face(prev.key) }} />}
      <div style={{ position: 'absolute', inset: 0, clipPath: clip, opacity: curOp }} dangerouslySetInnerHTML={{ __html: face(cur.key) }} />
    </div>
  );
};

// ─────────────────────────── The dim around one focus (storyboard v3) ───────────────────────────
// Everything outside the focus darkens and blurs a little. A focus in page px follows the camera.
// A change of focus cross-fades the two holes over SPOT_T; to or from no focus, the dim fades.
export const SPOT_T = 0.3;
const DIM = 0.55, BLUR = 3;
const toCanvas = (r: SpotRect, lap: Layout) => r.space === 'canvas'
  ? { x: r.x, y: r.y, w: r.w, h: r.h, r: r.r ?? 14 }
  : { x: lap.x + (SCREEN.x + r.x) * lap.s, y: lap.y + (SCREEN.y + SCREEN.bar + r.y) * lap.s, w: r.w * lap.s, h: r.h * lap.s, r: (r.r ?? 14) * lap.s };
const Spotlight: React.FC<{ lap: Layout; blur?: boolean }> = ({ lap, blur = true }) => {
  const s = useScript();
  const { now } = useNow();
  const list = s.spot ?? [];
  const cur = lastAt(list, now);
  if (!cur) return null;
  const set = (r: SpotRect | SpotRect[] | null | undefined) => (r ? (Array.isArray(r) ? r : [r]) : null);
  const prev = set(list[list.indexOf(cur) - 1]?.r), next = set(cur.r);
  const p = prog(now, cur.t, SPOT_T, Easing.inOut(Easing.quad));
  let alpha = 1;
  const holes: [SpotRect, number][] = [];
  const key = (r: SpotRect) => JSON.stringify(r);
  if (prev && next) {
    // A hole in both stays fully open; the others cross-fade.
    const keep = new Set(prev.map(key).filter(k => next.some(r => key(r) === k)));
    for (const r of prev) holes.push([r, keep.has(key(r)) ? 1 : 1 - p]);
    for (const r of next) if (!keep.has(key(r))) holes.push([r, p]);
  } else if (next) { alpha = p; for (const r of next) holes.push([r, 1]); }
  else if (prev) { alpha = 1 - p; for (const r of prev) holes.push([r, 1]); }
  if (alpha <= 0.001) return null;
  const rects = holes.filter(([, w]) => w > 0.001).map(([r, w]) => {
    const c = toCanvas(r, lap);
    return `<rect x="${c.x.toFixed(1)}" y="${c.y.toFixed(1)}" width="${c.w.toFixed(1)}" height="${c.h.toFixed(1)}" rx="${c.r.toFixed(1)}" fill="#000" fill-opacity="${w.toFixed(3)}"/>`;
  }).join('');
  const maskOf = (holes: string) => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080"><defs><mask id="m" maskUnits="userSpaceOnUse" x="0" y="0" width="1920" height="1080"><rect width="1920" height="1080" fill="#fff"/>${holes}</mask></defs><rect width="1920" height="1080" fill="#fff" mask="url(#m)"/></svg>`;
    const m = `url("data:image/svg+xml;utf8,${encodeURIComponent(svg)}")`;
    return { WebkitMaskImage: m, maskImage: m, WebkitMaskSize: '1920px 1080px', maskSize: '1920px 1080px' } as React.CSSProperties;
  };
  // The popup's header (the logo) never dims or blurs: the logo is always full accent and near-white.
  const pop = s.pop ?? POP;
  const popOpen = s.popup.some(([a, b]) => now >= a - 0.01 && now < b + 0.4);
  const head = popOpen ? `<rect x="${pop.x}" y="${pop.y}" width="${320 * pop.s}" height="${50 * pop.s}" fill="#000"/>` : '';
  return (
    <>
      {blur && <div style={{ position: 'absolute', inset: 0, backdropFilter: `blur(${(BLUR * alpha).toFixed(2)}px)`, ...maskOf(rects + head) }} />}
      <div style={{ position: 'absolute', inset: 0, background: `rgba(8,8,10,${(DIM * alpha).toFixed(3)})`, ...maskOf(rects + head) }} />
    </>
  );
};

// Film annotations on the page (the ghost slot), above the dim: they fade in over SPOT_T.
const Ghosts: React.FC<{ lap: Layout }> = ({ lap }) => {
  const s = useScript();
  const { now } = useNow();
  return (
    <>
      {(s.ghost ?? []).filter(g => now >= g.t).map((g, i) => {
        const c = toCanvas({ space: 'page', ...g.r, r: 12 }, lap);
        return <GhostSlot key={i} x={c.x} y={c.y} w={c.w} h={c.h} radius={c.r} chip={g.chip} fill={g.fill} hairline={g.hairline} opacity={prog(now, g.t, SPOT_T)} />;
      })}
    </>
  );
};

// ─────────────────────────── Cursor, captions, end card ───────────────────────────
const Cursor: React.FC = () => {
  const s = useScript();
  const { now } = useNow();
  const w = s.cursor.show.find(([a, b]) => now >= a && now <= b);
  if (!w) return null;
  const keys = s.cursor.keys.filter(k => k.t >= w[0] - 0.001 && k.t <= w[1] + 0.001);
  const ts = keys.map(k => k.t);
  const x = interpolate(now, ts, keys.map(k => k.x), { ...clamp, easing: Easing.inOut(Easing.cubic) });
  const y = interpolate(now, ts, keys.map(k => k.y), { ...clamp, easing: Easing.inOut(Easing.cubic) });
  const click = s.cursor.clicks.find(c => Math.abs(now - c) < 0.15);
  const press = click === undefined ? 1 : interpolate(now, [click - 0.07, click, click + 0.1], [1, 0.86, 1], clamp);
  return (
    <svg width={34} height={50} viewBox="0 0 17 25" style={{
      position: 'absolute', left: 0, top: 0, translate: `${x}px ${y}px`, scale: String(press), transformOrigin: '2px 2px',
      opacity: interpolate(now, [w[0], w[0] + 0.1, w[1] - 0.15, w[1]], [0, 1, 1, 0], clamp), filter: 'drop-shadow(0 3px 6px rgba(0,0,0,.45))',
    }}>
      <path d="M1.5 1.5v19.2l4.6-4.4 3.1 7.2 3.3-1.4-3.1-7.1h6.4z" fill="#fff" stroke="#111" strokeWidth="1.3" strokeLinejoin="round" />
    </svg>
  );
};

const Captions: React.FC = () => {
  const s = useScript();
  const { now, fps } = useNow();
  return (
    <>
      {s.captions.filter(c => now >= c.in && now < c.out + 0.25).map(c => {
        const pop = settle(spring({ frame: Math.round((now - c.in) * fps), fps, config: { damping: 12, stiffness: 170, mass: 0.7 } }));
        const fade = interpolate(now, [c.out, c.out + 0.2], [1, 0], clamp);
        return (
          <div key={c.text} style={{ position: 'absolute', left: Math.round(c.cx), top: c.bottom ? 1080 - 52 - 84 : 52, width: 0 }}>
            <div className="cap" style={{ translate: '-50% 0', opacity: Math.min(1, pop * 1.6) * fade, scale: String(0.88 + 0.12 * pop) }}>{c.text}</div>
          </div>
        );
      })}
    </>
  );
};

// Which sound layers play (the film's effect sets and endings, and its per-layer stems). Default: all.
export const SfxLayers = React.createContext<(layer: SfxLayer, group?: string) => boolean>(() => true);
const Sfx: React.FC = () => {
  const s = useScript();
  const { fps } = useVideoConfig();
  const plays = React.useContext(SfxLayers);
  return (
    <>
      {s.sfx.filter(e => plays(e.layer ?? 'fx', e.group)).map((e, i) => (
        <Sequence key={i} from={Math.round(e.t * fps)} name={`sfx ${e.file}`}>
          <Audio src={staticFile(e.file)} volume={e.volume} toneFrequency={e.tone}
            trimBefore={e.trim ? Math.round(e.trim[0] * fps) : undefined} trimAfter={e.trim ? Math.round(e.trim[1] * fps) : undefined} />
        </Sequence>
      ))}
    </>
  );
};

// ─────────────────────────── Stage ───────────────────────────
export const camera = (s: Script, now: number): Layout => {
  const k = s.camera;
  let l = k[0].l;
  for (let i = 0; i < k.length - 1; i++) {
    const a = k[i], b = k[i + 1];
    if (now >= b.t) { l = b.l; continue; }
    if (now >= a.t) {
      const p = interpolate(now, [a.t, b.t], [0, 1], { ...clamp, easing: CAM });
      l = { x: a.l.x + (b.l.x - a.l.x) * p, y: a.l.y + (b.l.y - a.l.y) * p, s: a.l.s + (b.l.s - a.l.s) * p };
    }
    break;
  }
  return l;
};

const BASE_CSS = `${P.css}
${P.wireframeCSS}
*, *::before, *::after { transition: none !important; animation: none !important; }
.yt-grid { row-gap: 40px; }
.per6 .yt-grid { row-gap: 24px; }
.wf.has-mp::after { content: ''; position: absolute; right: 8px; bottom: 6px; width: 34%; height: 40%; border-radius: 5px; background: linear-gradient(#C6F135, #C6F135) 9px calc(100% - 7px) / 36% 2px no-repeat, #141416; box-shadow: 0 2px 6px rgba(0,0,0,.35); }
.sh-shelf.in-grid { grid-column: 1 / -1; padding: 4px 0 0; }
.no-thumbs .vc-thumb { display: none; }
.cap { position: absolute; display: flex; align-items: center; height: 84px; padding: 0 38px; border-radius: 42px; white-space: nowrap;
  background: #18181b; color: #f4f4f5; font: 650 44px/1 var(--sys); letter-spacing: -.015em;
  box-shadow: 0 0 0 1px rgba(255,255,255,.14), 0 14px 36px -10px rgba(0,0,0,.7); }
/* A generic membership-style promo shelf (invented; no brand, no red) */
.promo { grid-column: 1 / -1; position: relative; display: flex; gap: 24px; height: 116px; border-radius: 12px; overflow: hidden; background: var(--yt-raised); }
.promo-art { position: relative; flex: none; width: 206px; background: linear-gradient(135deg, #3b2f6b, #1f5b63); }
.promo-art i { position: absolute; border-radius: 50%; }
.promo-art i:nth-child(1) { width: 84px; height: 84px; left: 24px; top: 16px; background: #8b7bd8; opacity: .55; }
.promo-art i:nth-child(2) { width: 58px; height: 58px; left: 100px; top: 44px; background: #5fc4c0; opacity: .6; }
.promo-art i:nth-child(3) { width: 28px; height: 28px; left: 158px; top: 20px; background: #f1d98a; opacity: .8; }
.promo-txt { align-self: center; min-width: 0; }
.promo-h { font: 500 20px/28px var(--yt-font); color: var(--yt-text); }
.promo-p { margin-top: 4px; font: 400 14px/20px var(--yt-font); color: var(--yt-text2); }
.promo-btns { display: flex; gap: 8px; margin-top: 10px; }
.promo-b { display: inline-flex; align-items: center; height: 32px; padding: 0 16px; border-radius: 18px; font: 500 14px/1 var(--yt-font); color: var(--yt-text); }
.promo-b.on { background: #f1f1f1; color: #0f0f0f; }
.promo-x { position: absolute; right: 16px; top: 12px; font: 400 22px/1 var(--yt-font); color: var(--yt-text2); }
`;

// `panel`: a Stage shown small inside another scene (the beat 7 comparison): no sounds, and the dim
// without its blur (a backdrop blur inside a scaled box samples the wrong part of the page).
// `bare` (film v4): no laptop. The lid, base, hinge and shadow are hidden, the browser bar keeps its place but isn't drawn, and the
// ground is YouTube's own dark background, so the page fills the frame (a camera at L.full).
const BARE_CSS = `.lap-shadow, .lap-base, .lap-hinge, .lap-cam { display: none !important; }
.lap-lid { background: none !important; box-shadow: none !important; border-radius: 0 !important; }
.lap-screen { border-radius: 0 !important; }
.win-bar { visibility: hidden; }
.lap-screen, .lap-screen .win { background: #0f0f0f !important; }`;
export const Stage: React.FC<{ script: Script; screen?: React.ReactNode; children?: React.ReactNode; panel?: boolean; bare?: boolean }> = ({ script, screen, children, panel, bare }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const now = frame / fps;
  const lap = camera(script, now);
  const popupOpen = script.popup.some(([a, b]) => now >= a && now < b + 0.2);
  return (
    <ScriptCtx.Provider value={script}>
      <AbsoluteFill data-yt="dark" className="art" style={{ background: bare ? '#0f0f0f' : 'linear-gradient(160deg, #222226, #121214)', fontFamily: 'var(--sys)', WebkitFontSmoothing: 'antialiased' }}>
        <style>{bare ? BASE_CSS + BARE_CSS : BASE_CSS}</style>
        <div className="lap" style={{ left: 0, top: 0, translate: `${lap.x}px ${lap.y}px`, scale: String(lap.s) }}>
          <Laptop popupOpen={popupOpen} screen={screen} />
        </div>
        <ToolbarIcon lap={lap} />
        <Captions />
        <Popup />
        <Spotlight lap={lap} blur={!panel} />
        <Ghosts lap={lap} />
        <Cursor />
        {children}
        {!panel && <Sfx />}
      </AbsoluteFill>
    </ScriptCtx.Provider>
  );
};

