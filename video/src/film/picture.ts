// The popup's hover picture, frame by frame: popup/wireframe.js's markup and
// preview loop (outline the part at 450ms, apply the change at 1150ms, start
// over at 3200ms; a setting changing under the hovered row restarts it, as
// popup.js does), with popup.css's transitions computed here because the
// film turns CSS transitions off. Classes are renamed .wf → .rwf (page.json
// wireframeCSS) so the round 5 page's own .wf rules don't apply.
import { Easing } from 'remotion';
import page from '../gen/page.json';

const P = page as any;
const SAMPLE = [34, 27, 22, 12, 10, 8, 7, 6, 5], LOOP = 3, YOUTUBE_COLS = 3, FEWER_COLS = 2, MAX_COLS = 40;
const FLAG_AT = 0.45, CHANGE_AT = 1.15, RESTART_AT = 3.2;
const EASE = Easing.bezier(0.2, 0.8, 0.2, 1), CSS_EASE = Easing.bezier(0.25, 0.1, 0.25, 1);

export type Settings = { hideShorts: boolean; hidePromos: boolean; hideThumbs: boolean; channelBar: boolean; gridColumns: number };
type View = { shorts: number; promos: number; thumbs: number; bar: number; mini: number; cols: number };
type Field = keyof View;
// popup.css transition lengths (s) for each part's main property.
const DUR: Record<Field, number> = { shorts: 0.45, promos: 0.45, thumbs: 0.4, bar: 0.4, mini: 0.4, cols: 0.45 };

// wireframe.js view() and previewViews().
const view = (s: Settings): View => ({ shorts: +s.hideShorts, promos: +s.hidePromos, thumbs: +s.hideThumbs, bar: +s.channelBar, mini: 0, cols: s.gridColumns ?? YOUTUBE_COLS });
const FIELD: Record<string, Field> = { shorts: 'shorts', promos: 'promos', thumbs: 'thumbs', channelBar: 'bar', miniplayer: 'mini' };
const previewViews = (feature: string, s: Settings): [View, View] => {
  const now = view(s);
  const f = FIELD[feature];
  if (f) return [{ ...now, [f]: 0 }, { ...now, [f]: 1 }];
  if (feature === 'grid') return [{ ...now, cols: FEWER_COLS }, now];
  return [now, now];
};

type Track = { from: number; to: number; t0: number };
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

// What the picture shows at `now`, for a hover of `feature` that started at `hover`,
// restarted at each of `restarts` (setting changes while hovered).
function pictureState(feature: string, hover: number, restarts: number[], settingsAt: (t: number) => Settings, now: number) {
  const starts = [hover, ...restarts.filter(r => r > hover && r <= now)].sort((a, b) => a - b);
  const events: { t: number; v: View }[] = [];
  const flags: [number, number][] = [];
  starts.forEach((r, i) => {
    const until = starts[i + 1] ?? now;
    const [before, after] = previewViews(feature, settingsAt(r));
    for (let t = r; t <= until; t += RESTART_AT) {
      events.push({ t, v: before });
      if (t + FLAG_AT <= until) flags.push([t + FLAG_AT, Math.min(t + CHANGE_AT, until)]);
      if (t + CHANGE_AT <= until) events.push({ t: t + CHANGE_AT, v: after });
    }
  });
  // Each field eases from where it was to the new target (popup.css transitions).
  const first = view(settingsAt(hover));
  const tracks = {} as Record<Field, Track>;
  (Object.keys(first) as Field[]).forEach(k => { tracks[k] = { from: first[k], to: first[k], t0: hover }; });
  const valueAt = (k: Field, t: number) => {
    const tr = tracks[k];
    return tr.from + (tr.to - tr.from) * EASE(clamp01((t - tr.t0) / DUR[k]));
  };
  for (const e of events) {
    if (e.t > now) break;
    (Object.keys(tracks) as Field[]).forEach(k => { tracks[k] = { from: valueAt(k, e.t), to: e.v[k], t0: e.t }; });
  }
  const v = {} as View;
  (Object.keys(tracks) as Field[]).forEach(k => { v[k] = valueAt(k, now); });
  const target = tracks.cols.to, fromCols = tracks.cols.from;
  const colsP = EASE(clamp01((now - tracks.cols.t0) / DUR.cols));
  // outline-color 200ms in and out.
  let flag = 0;
  for (const [a, b] of flags) {
    if (now >= a && now < b + 0.2) flag = Math.max(flag, clamp01((now - a) / 0.2) * (now < b ? 1 : 1 - clamp01((now - b) / 0.2)));
  }
  return { v, cols: { from: fromCols, to: target, p: colsP }, flag };
}

const px = (n: number) => `${n.toFixed(2)}px`;
const width = (c: number) => { const n = Math.min(c, MAX_COLS), g = Math.min(5, 40 / n); return `((100% - ${(n - 1) * g}px) / ${n})`; };

function wireframeHTML(feature: string, st: ReturnType<typeof pictureState>) {
  const { v, cols, flag } = st;
  // Opacity transitions are 300ms (CSS ease); the boxes' are 350–450ms: opacity leads.
  const op = (k: Field) => clamp01(v[k] * (DUR[k] / 0.3));
  const hi = (on: boolean) => (on && flag > 0 ? `outline-color:color-mix(in srgb, var(--hi) ${(flag * 100).toFixed(1)}%, transparent);` : '');
  const shortsOp = CSS_EASE(1 - op('shorts')), promoOp = CSS_EASE(1 - op('promos'));
  const gap = Math.min(5, 40 / Math.min(cols.to, MAX_COLS));
  const cardW = cols.p >= 1 || cols.from === cols.to ? `calc(${width(cols.to)})` : `calc(${(1 - cols.p).toFixed(4)} * ${width(cols.from)} + ${cols.p.toFixed(4)} * ${width(cols.to)})`;
  const card = `<div class="rwf-card" style="width:${cardW};${hi(feature === 'grid')}"><div class="rwf-thumb" style="padding-top:${(56 * (1 - v.thumbs)).toFixed(2)}%;${hi(feature === 'thumbs')}"></div><div class="rwf-l1"></div><div class="rwf-l2"></div></div>`;
  const chan = SAMPLE.map((n, i) => `<b class="${i < LOOP ? 'top' : ''}" style="height:${Math.round(n / SAMPLE[0] * 100)}%"></b>`).join('');
  const shelfStyle = `max-height:${px(44 * (1 - v.shorts))};padding:${px(3 * (1 - v.shorts))} 3px;margin-top:${px(-5 * v.shorts)};opacity:${shortsOp.toFixed(3)};${hi(feature === 'shorts')}`;
  const shStyle = `max-height:${px(5 * (1 - v.shorts))};margin-top:${px(-4 * v.shorts)};opacity:${shortsOp.toFixed(3)};${hi(feature === 'shorts')}`;
  const promoStyle = `max-height:${px(16 * (1 - v.promos))};margin-top:${px(-5 * v.promos)};border-width:${(1 - v.promos).toFixed(3)}px;opacity:${promoOp.toFixed(3)};${hi(feature === 'promos')}`;
  const chanStyle = `max-height:${px(12 * v.bar)};margin-top:${px(-5 * (1 - v.bar))};opacity:${CSS_EASE(op('bar')).toFixed(3)}`;
  const miniStyle = `opacity:${CSS_EASE(op('mini')).toFixed(3)};transform:translate(${px(10 * (1 - v.mini))}, ${px(10 * (1 - v.mini))}) scale(${(0.6 + 0.4 * v.mini).toFixed(3)})`;
  return `<div class="rwf" style="--cols:${Math.min(cols.to, MAX_COLS)}">`
    + `<div class="rwf-top"><i class="lg"></i><i class="sr"></i></div>`
    + `<div class="rwf-body"><div class="rwf-side"><i></i><i class="sh" style="${shStyle}"></i><i></i><i></i><i></i></div>`
    + `<div class="rwf-main"><div class="rwf-chan" style="${chanStyle}">${chan}</div>`
    + `<div class="rwf-grid" style="gap:${px(gap)}">${card.repeat(3)}</div>`
    + `<div class="rwf-shelf" style="${shelfStyle}">${'<i></i>'.repeat(6)}</div>`
    + `<div class="rwf-promo" style="${promoStyle}"></div>`
    + `<div class="rwf-grid" style="gap:${px(gap)}">${card.repeat(MAX_COLS)}</div></div></div>`
    + `<div class="rwf-mini" style="${miniStyle}"><i></i></div></div>`;
}

// The popup face for a hovered row at `now` (the round 5 face with its picture redrawn).
export type Hover = { feature: string; from: number; to: number };
export function makePicture(hovers: Hover[], restarts: Record<string, number[]>, settingsAt: (t: number) => Settings) {
  return (key: string, now: number): string | undefined => {
    const feature = /^grid\d+$/.test(key) ? 'grid' : key; // the Stage names the grid face by its columns
    const h = [...hovers].reverse().find(x => x.feature === feature && x.from <= now);
    const base = P.popup[key];
    if (!h || !base) return undefined;
    const t = Math.min(now, h.to + 0.3); // keep drawing through the face's fade-out
    const html = wireframeHTML(feature, pictureState(feature, h.from, restarts[feature] ?? [], settingsAt, t));
    return base.replace(/<div class="pp-win pic">[\s\S]*?<p class="pp-cap">/, `<div class="pp-win pic">${html}<p class="pp-cap">`);
  };
}
