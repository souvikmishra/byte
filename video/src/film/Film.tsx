// The launch film (storyboard v3) and the README GIF loop.
//
// The story: this is how it is (you search mid-tutorial and the video is gone),
// see how easily it's solved (Keep playing), this is how it should be, then two
// more features, the maker's line and the end card.
//
// Every popup and page state on screen is one BYTE can really be in. The stored
// settings start with every feature off and Videos per row at 4, so:
//   1. Without BYTE's Keep playing, a search from the watch page ends the video.
//   2. Keep playing switched on, the same search moves the video into YouTube's
//      mini player in the corner (BYTE presses YouTube's `i`; the trip through
//      Home that YouTube makes first is cut, the results are what you land on).
//   3. On Home, Hide Shorts and Videos per row are switched on in turn (Keep
//      playing stays on), so each change is BYTE's own animation.
//
// Frame rules: one change at a time; the camera moves only between actions; a
// callout comes after its change and holds 1.2s or more; outside a small focus
// the frame dims; the cursor shows only while it acts (after a popup click it drifts
// off and hides, and the hover outline goes before the page changes); 0.8s of hold
// after a change. Act 1 (beats 2-3) has no BYTE: no toolbar icon.
import React from 'react';
import { AbsoluteFill, Freeze, Sequence, getInputProps, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { Audio } from '@remotion/media';
import page from '../gen/page.json';
import manifest from '../../sounds/manifest.json';
import { SPOT_T, SfxLayers, Stage } from '../Stage';
import {
  L, MS, PLUS_X, POP, RECT, REACT, ROW, SWITCH_X, Script, SfxLayer, SpotRect, TYPE_CPS,
  keystrokes, pagePoint, pageSpot, popPoint, rng, rowY,
} from '../script';
import { Results, SCENE_CSS, V3, Watch, clockText } from '../r7/Scenes';
import { CALLOUT, Card, EndCardType, FACE, GREY, INK, LIME, MakerCard, TYPE_CSS, TimedCallout, TimedSpotCallout, rise, setWhere } from './parts';
import { Hover, Settings, makePicture } from './picture';

const P = page as any;
const FPS = 30;
// ── Sounds: real recordings, only on physical actions, each levelled on its own ──
// All from Pixabay (sounds/manifest.json, fetched into public/pixabay/ and never committed), cut and
// matched by scripts/prep-fx.mjs into public/pixabay/fx/: every clip's loudest 50 ms sits at -24 dBFS,
// so these volumes compare like for like. No limiting anywhere: each strike keeps its own attack.
// Levels (after the review mix's fixed +21.6 dB, scripts/sound-review.cjs): keys about -21 dBFS over
// their loudest 50 ms, clicks a little under the keys, the landing whoosh the loudest moment, the
// shelf and grid whooshes well under it. Peaks stay near -6 dBFS or lower, so nothing is squashed.
const FX = 'pixabay/fx';
// Each sound's group, and the mix's per-group trim in dB (sounds/manifest.json `mix.levels`: music,
// typing, clicks, land, hush, popup, tick, note; 0 or missing = as set here). The review page's
// sliders set these; they scale the volumes below, so the film plays exactly what was heard there.
const LEVELS: Record<string, number> = (manifest as any).mix?.levels ?? {};
const lv = (group: string) => 10 ** ((LEVELS[group] ?? 0) / 20);
const grouped = <T extends Record<string, { volume: number; group: string }>>(m: T) =>
  Object.fromEntries(Object.entries(m).map(([k, v]) => [k, { ...v, volume: v.volume * lv(v.group) }])) as T;
const SFX = grouped({
  click: { file: `${FX}/click.wav`, volume: 0.1, group: 'clicks' },             // a click on the page
  toggle: { file: `${FX}/click.wav`, volume: 0.075, tone: 0.92, group: 'clicks' }, // a switch in the popup: the same click, softer and a touch lower
  land: { file: `${FX}/air.wav`, volume: 0.16, group: 'land' },               // the video lands in the mini player
  hush: { file: `${FX}/air.wav`, volume: 0.075, group: 'hush' },               // Shorts leave, the grid regroups: the same air, quieter
  tick: { file: `${FX}/tick.wav`, volume: 0.12, group: 'tick' },              // the comparison's clock starts: one tick, not one a second
  open: { file: `${FX}/pop.wav`, volume: 0.11, layer: 'popup' as const, group: 'popup' },              // set B: the popup opens
  close: { file: `${FX}/pop.wav`, volume: 0.08, tone: 0.84, layer: 'popup' as const, group: 'popup' }, // set B: and closes, lower and softer
  note: { file: `${FX}/note.wav`, volume: 0.1, layer: 'note' as const, group: 'note' }, // the closing note
});
// The air whoosh swells to its peak AIR_PEAK s in, so it starts that much before the change it marks.
const SND = (manifest as any).sounds as { key: string; file: string; in: number; out: number | null; gain: number; hits?: { in: number; out: number; role: string }[] }[];
const AIR_PEAK = (manifest as any).sounds.find((x: any) => x.key === 'air').peakAt as number;
const air = (t: number, kind: 'land' | 'hush') => ({ ...SFX[kind], t: t - AIR_PEAK });
// The keyboard: single strikes cut from one recording (manifest `hits`, prepared by prep-fx.mjs), one
// per typed character: a space-bar strike for spaces, a letter otherwise, never the same strike twice in
// a row, each a little softer or louder (seeded, within 1.5 dB) and, for a recording with `jitter`, a
// little higher or lower. Enter is a firmer strike of its own. Which recording: the `typing` input prop
// (a manifest key, for the review renders), else the manifest's `typing`. 'none' plays no letters and
// only the light laptop's Enter.
type Hit = { in: number; out: number; role: string; tone?: number };
type Typing = { key: string; hits: Hit[]; jitter?: number; filmGain?: number };
const TYPING_KEY: string = (getInputProps() as { typing?: string }).typing ?? (manifest as any).typing;
const typingEntry = (key: string) => SND.find(x => x.key === key) as unknown as Typing;
const TYPING = typingEntry(TYPING_KEY === 'none' ? 'typingE' : TYPING_KEY);
if (!TYPING) throw new Error(`typing: no "${TYPING_KEY}" in sounds/manifest.json`);
const HITS = TYPING.hits.map((h, i) => ({ ...h, file: `${FX}/${TYPING.key}-${i}.wav` }));
// Each recording's `filmGain` (manifest) sets its letters 5 to 7 dB over the music under them.
const KEY_VOL = 0.075 * (TYPING.filmGain ?? 1) * lv('typing');
// A letter shows on the first frame at or after its keystroke (SearchScreen: keys <= now), so its
// sound starts on that same frame. prep-fx.mjs cuts every strike so its click sits 4 ms into the
// clip: the click then lands 4 ms after the letter appears, for every letter.
const onLetterFrame = (t: number) => Math.ceil((t - 1e-6) * FPS) / FPS;
const keyHits = (text: string, times: number[], seed: number) => {
  if (TYPING_KEY === 'none') return [];
  const r = rng(seed);
  let last = -1;
  return times.map((t, i) => {
    const role = text[i] === ' ' ? 'space' : 'key';
    const all = HITS.map((h, j) => ({ h, j })).filter(({ h }) => h.role === role);
    const pool = all.length > 1 ? all.filter(({ j }) => j !== last) : all;
    const { h, j } = pool[Math.floor(r() * pool.length)];
    last = j;
    const tone = (h.tone ?? 1) * (TYPING.jitter ? 1 + TYPING.jitter * (2 * r() - 1) : 1);
    return { t: onLetterFrame(t), file: h.file, group: 'typing', volume: KEY_VOL * (0.84 + 0.16 * r()), ...(tone !== 1 ? { tone } : {}) };
  });
};
const enterHit = (t: number) => {
  const h = HITS.find(x => x.role === 'enter')!;
  return { t: onLetterFrame(t), file: h.file, group: 'typing', volume: KEY_VOL * 1.1, ...(h.tone ? { tone: h.tone } : {}) };
};
// Stored settings: every feature off (Videos per row has no off; it is 4).
const STORED = { shorts: 0, promos: 0, thumbs: 0, mini: 0, bar: 0 };

const script = (o: Partial<Script>): Script => ({
  duration: 1, camera: [{ t: 0, l: L.side }], popup: [], window: [{ t: 0, id: 'idle' }], rowHover: [{ t: 0, row: -1 }],
  switches: {}, shorts: [], per: [], promoHide: null, barOpen: null, barClose: null, mini: null, scroll: null,
  cursor: { show: [], keys: [], clicks: [] }, captions: [], sfx: [], fixed: STORED, bar: false, per0: 4, popMask: 449,
  popupFor: k => FACE[k], ...o,
});

// A popup row as a focus (canvas px): the row's full width, a little taller than its 36px.
const rowSpot = (r: number): SpotRect => ({ space: 'canvas', x: POP.x + 8 * POP.s, y: POP.y + (rowY(r) - 20) * POP.s, w: 304 * POP.s, h: 40 * POP.s, r: 20 });
const sw = (r: number) => popPoint(POP, SWITCH_X, rowY(r));
const PAGE_SPOT = pageSpot(RECT.screen, 0, 0);
const PLUS = popPoint(POP, PLUS_X, rowY(ROW.grid));

// ── The search, from the watch page (local seconds) ──
// The query is the gag: halfway through a bread tutorial, a baking question.
const Q = V3.query!;
const CLOCK0 = 14 * 60 + 24;        // the tutorial's time when the shot starts (14:24)
const FLY = 0.65;                   // the video's move into the mini player (0.8 of it), then its title row
// keys: one character per time; paste: the whole query at once (the second search); clock0: the
// tutorial's time at the scene's start; caption: a subtitle line on the video [in, out].
type SearchAt = { keys: number[]; paste?: number; focus: number; nav: number; clock0?: number; caption?: { text: string; in: number; out: number } };
const SearchScreen: React.FC<{ keep: boolean; at: SearchAt }> = ({ keep, at }) => {
  const now = useCurrentFrame() / FPS;
  const n = at.paste !== undefined && now >= at.paste ? Q.length : at.keys.filter(k => k <= now + 1e-6).length;
  const t = (at.clock0 ?? CLOCK0) + now;
  const c = at.caption;
  const capOp = c ? interpolate(now, [c.in, c.in + 0.12, c.out, c.out + 0.15], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) : 0;
  if (now < at.nav) return <Watch data={V3} query={Q.slice(0, n)} focus={now >= at.focus} caret={now >= at.focus} at={t} caption={c?.text} captionOpacity={capOp} />;
  if (!keep) return <Results data={V3} />;
  return <Results data={V3} fly={Math.min(1, (now - at.nav) / FLY)} at={t} />;
};
// Where the cursor clicks in the search box (page px): just inside its left end.
const BOX_PT = { x: 330, y: 28 };
// The corner callout: level with the mini player's slot, its box ending 110px short of it.
const corner = pagePoint(L.page, RECT.mini.x, RECT.mini.y + RECT.mini.h / 2);
const CORNER_TO = { x: corner.x - 12 * L.page.s, y: corner.y };
const CORNER_RIGHT = corner.x - 110;

// Beats 2 and 3 · Without Keep playing: watching (the tutorial's subtitle asks for cups, the callout says
// the scale only does grams), the search, the results; the video is gone.
const B2 = (() => {
  const capIn = 0.3;                             // the subtitle line appears on the playing video
  const capCall = capIn + 1.6;                   // the film's callout, pointed at it (the rest dims)
  const capOut = capCall + 1.6;                  // both go, and the dim lifts
  const camS = capOut + 0.35, camE = camS + 0.6; // then to the search box
  const spotIn = camE + 0.02;                    // dim all but the search box
  const curIn = spotIn + 0.2;
  const click = curIn + 0.43;
  const type0 = click + 0.15;
  const keys = keystrokes(Q, type0, TYPE_CPS, 11);
  const enter = keys[keys.length - 1] + 0.3;
  const out = enter + 0.15;                      // the dim lifts, the camera pulls back to the page
  const nav = out + 0.6 + 0.15;                  // the results load once the camera is still
  const ghost = nav + 0.8;                       // the empty corner, marked
  const call = ghost + SPOT_T + 0.15;
  const end = call + 2.0;
  return { capIn, capCall, capOut, camS, camE, spotIn, curIn, click, type0, keys, enter, out, nav, ghost, call, end };
})();
// The tutorial's time in act 1: it stops at 14:30 (the comparison's left side says so).
const CLOCK_S1 = 14 * 60 + 30 - B2.nav;
const CAPTION = { text: 'Now add 3 cups of flour.', in: B2.capIn, out: B2.capOut };
const capTop = pagePoint(L.player, RECT.caption.x + RECT.caption.w / 2, RECT.caption.y);
const CAPTION_TO = { x: capTop.x, y: capTop.y - 10 };
const S1: Script = script({
  duration: B2.end,
  ext: false, // act 1: no BYTE
  camera: [{ t: 0, l: L.player }, { t: B2.camS, l: L.player }, { t: B2.camE, l: L.search }, { t: B2.out, l: L.search }, { t: B2.out + 0.6, l: L.page }],
  spot: [
    { t: B2.capCall, r: pageSpot(RECT.caption, 4, 4) }, { t: B2.capOut, r: null },
    { t: B2.spotIn, r: pageSpot(RECT.searchBox, 10, 30) }, { t: B2.out, r: null }, { t: B2.ghost, r: pageSpot(RECT.mini, 0, 12) },
  ],
  ghost: [{ t: B2.ghost, r: RECT.mini, fill: true, chip: ['Sourdough 101', `stopped at ${clockText(CLOCK_S1 + B2.nav)}`] }],
  cursor: {
    show: [[B2.curIn, B2.click + 0.3]],
    keys: [{ t: B2.curIn, x: 1420, y: 820 }, { t: B2.click - 0.07, ...pagePoint(L.search, BOX_PT.x, BOX_PT.y) }, { t: B2.click + 0.3, ...pagePoint(L.search, BOX_PT.x, BOX_PT.y) }],
    clicks: [B2.click],
  },
  sfx: [{ t: B2.click, ...SFX.click }, ...keyHits(Q, B2.keys, 101), enterHit(B2.enter)],
});
const S1_AT: SearchAt = { keys: B2.keys, focus: B2.click, nav: B2.nav, clock0: CLOCK_S1, caption: CAPTION };

// Beat 6 · Keep playing on, the same search: the video moves into the corner and plays on.
// After the switch the cursor clicks the search box (the popup closes), a cut to beat 2's close-up of
// the box, where the same query is pasted (seen once already); Enter, and the camera pulls back to the
// whole page while YouTube navigates, as in beat 2.
const B6 = (() => {
  const popIn = 0.1;
  const spotRow = popIn + 0.35;                  // dim all but the Keep playing row
  const curIn = spotRow + 0.1;
  const hover = curIn + 0.4;                     // the cursor reaches the row: its hover picture
  const click = hover + 0.6;
  const exitPop = click + 0.17;                  // the cursor leaves the popup: the hover ends
  const boxClick = click + 0.5;                  // back on the page: the popup closes
  const cut = boxClick + 0.3;                    // the popup has gone: cut to the search box close-up
  const paste = cut + 0.15;                      // the query is pasted in
  const enter = paste + 0.55;
  const out = enter + 0.15;                      // the dim lifts, the camera pulls back to the page
  const nav = out + 0.6 + 0.15;                  // the video moves into the mini player once the camera is still
  const spot = nav + FLY + 0.8;
  const call = spot + SPOT_T + 0.15;
  const end = call + 2.2;                        // the film's key moment: the longest hold
  return { popIn, spotRow, curIn, hover, click, exitPop, boxClick, cut, paste, enter, out, nav, spot, call, end };
})();
const keepPicture = (() => {
  const off: Settings = { hideShorts: false, hidePromos: false, hideThumbs: false, channelBar: false, gridColumns: 4 };
  const pic = makePicture([{ feature: 'miniplayer', from: B6.hover, to: B6.exitPop }], { miniplayer: [B6.click] }, () => off);
  return (k: string, now: number) => { const h = pic(k, now); return h && setWhere(h, ''); }; // the watch page has no "where"
})();
const S2: Script = script({
  duration: B6.end,
  camera: [{ t: 0, l: L.side }, { t: B6.cut - 0.001, l: L.side }, { t: B6.cut, l: L.search }, { t: B6.out, l: L.search }, { t: B6.out + 0.6, l: L.page }],
  popup: [[B6.popIn, B6.boxClick]],
  base: [{ t: 0, key: 'watchIdle' }],
  window: [{ t: 0, id: 'nothing' }, { t: B6.hover, id: 'miniplayer' }, { t: B6.exitPop, id: 'keepOn' }],
  rowHover: [{ t: 0, row: -1 }, { t: B6.hover, row: ROW.keep }, { t: B6.exitPop, row: -1 }],
  switches: { mini: [{ t: B6.click, on: true }] },
  picture: keepPicture,
  spot: [
    { t: B6.spotRow, r: rowSpot(ROW.keep) }, { t: B6.boxClick, r: pageSpot(RECT.searchBox, 10, 30) },
    { t: B6.out, r: null }, { t: B6.spot, r: pageSpot(RECT.mini, 0, 12) },
  ],
  ghost: [{ t: B6.spot, r: RECT.mini, hairline: true }],
  cursor: {
    show: [[B6.curIn, B6.cut - 0.001]],
    keys: [
      { t: B6.curIn, x: 1640, y: 1060 }, { t: B6.hover, ...sw(ROW.keep) }, { t: B6.click + 0.05, ...sw(ROW.keep) },
      { t: B6.boxClick - 0.07, ...pagePoint(L.side, BOX_PT.x, BOX_PT.y) }, { t: B6.cut, ...pagePoint(L.side, BOX_PT.x, BOX_PT.y) },
    ],
    clicks: [B6.click, B6.boxClick],
  },
  sfx: [
    { t: B6.popIn, ...SFX.open }, { t: B6.click, ...SFX.toggle }, { t: B6.boxClick, ...SFX.click }, { t: B6.boxClick + 0.04, ...SFX.close },
    enterHit(B6.enter), air(B6.nav + FLY * 0.8, 'land'), // pasted: no key hits
  ],
});

// Beats 8 and 9 · Home: Hide Shorts, then Videos per row (Keep playing stays on from beat 6).
// The focus is the page and the popup row being worked: both stay sharp, the rest of the popup
// dims. The beat opens on the popup already open and the focus set. After each click the cursor
// drifts off the row and hides, so the hover (its outline on the page) ends before the page changes:
// no outline while the shelf leaves, the grid reflows or a callout is up.
const LEAVE = 0.17;                              // the drifting cursor is off the row
const PAGE_REACT = 0.25;                         // the page changes (the switch moves in 150ms; the stepper's number at once)
const B8 = (() => {
  const curIn = 0.1, hover = 0.5, click = hover + 0.6;
  const leave1 = click + LEAVE;
  const react = click + PAGE_REACT;              // the shelf fades (HIDE) and the grid FLIPs
  const done = react + MS.hide + MS.flip;
  const call = done + 0.15, callOut = call + 1.3;
  // Beat 9: one + click, 4 → 5.
  const cur2 = callOut + 0.05;                   // the cursor comes back as the callout fades
  const hoverG = cur2 + 0.3;                     // it reaches the Videos per row row
  const plus1 = hoverG + 0.6;
  const leave2 = plus1 + LEAVE;
  const flip1 = plus1 + PAGE_REACT;
  const call2 = flip1 + MS.flip + 0.15;
  const end = call2 + 1.8;
  return { curIn, hover, click, leave1, react, done, call, callOut, cur2, hoverG, plus1, leave2, flip1, call2, end };
})();
// Where the cursor drifts to after a click: down and right, off the popup's right edge, and hides.
const drift = (p: { x: number; y: number }) => ({ x: p.x + 96, y: p.y + 64 });
const TOUR_HOVERS: Hover[] = [{ feature: 'shorts', from: B8.hover, to: B8.leave1 }, { feature: 'grid', from: B8.hoverG, to: B8.leave2 }];
const tourSettings = (t: number): Settings => ({
  hideShorts: t >= B8.click, hidePromos: false, hideThumbs: false, channelBar: false, gridColumns: t < B8.plus1 ? 4 : 5,
});
const AFTER_KEEP = { ...STORED, mini: 1 };
const TOUR: Script = script({
  duration: B8.end,
  camera: [{ t: 0, l: L.tour }],
  fixed: AFTER_KEEP,
  promo: false, // the tour leaves promos out (the end card names them)
  popup: [[-1, 99]],
  window: [{ t: 0, id: 'idle' }, { t: B8.hover, id: 'shorts' }, { t: B8.leave1, id: 'idle' }, { t: B8.hoverG, id: 'grid' }, { t: B8.leave2, id: 'idle' }],
  rowHover: [{ t: 0, row: -1 }, { t: B8.hover, row: ROW.shorts }, { t: B8.leave1, row: -1 }, { t: B8.hoverG, row: ROW.grid }, { t: B8.leave2, row: -1 }],
  highlight: [{ t: B8.hover, f: 'shorts' }, { t: B8.leave1, f: null }, { t: B8.hoverG, f: 'grid' }, { t: B8.leave2, f: null }],
  switches: { shorts: [{ t: B8.click, on: true }] },
  popupFor: k => (k === 'idle' ? undefined : FACE[k]),
  picture: makePicture(TOUR_HOVERS, { shorts: [B8.click], grid: [B8.plus1] }, tourSettings),
  shorts: [{ t: B8.react, hidden: true }],
  per: [{ t: B8.flip1, per: 5 }],
  perLead: PAGE_REACT,
  spot: [{ t: -1, r: [rowSpot(ROW.shorts), PAGE_SPOT] }, { t: B8.cur2, r: [rowSpot(ROW.grid), PAGE_SPOT] }],
  cursor: {
    show: [[B8.curIn, B8.click + 0.45], [B8.cur2, B8.plus1 + 0.45]],
    keys: [
      { t: B8.curIn, x: 1700, y: 1110 }, { t: B8.hover, ...sw(ROW.shorts) }, { t: B8.click + 0.05, ...sw(ROW.shorts) }, { t: B8.click + 0.3, ...drift(sw(ROW.shorts)) }, { t: B8.click + 0.45, ...drift(sw(ROW.shorts)) },
      { t: B8.cur2, ...drift(sw(ROW.shorts)) }, { t: B8.hoverG, ...PLUS }, { t: B8.plus1 + 0.05, ...PLUS }, { t: B8.plus1 + 0.3, ...drift(PLUS) }, { t: B8.plus1 + 0.45, ...drift(PLUS) },
    ],
    clicks: [B8.click, B8.plus1],
  },
  sfx: [{ t: B8.click, ...SFX.toggle }, air(B8.react + 0.2, 'hush'), { t: B8.plus1, ...SFX.click }, air(B8.flip1 + 0.15, 'hush')],
});
const TOUR_CALLOUTS = [
  { at: B8.call, out: B8.callOut, row: ROW.shorts, name: 'Hide Shorts', words: 'Shorts, gone.' },
  { at: B8.call2, out: 99, row: ROW.grid, name: 'Videos per row', words: 'Fit more on screen.' },
];

type CalloutAt = { at: number; out: number; row: number; name: string; words: string };
const TourCallouts: React.FC<{ list: CalloutAt[] }> = ({ list }) => {
  const now = useCurrentFrame() / FPS;
  return <>{list.map(c => <TimedCallout key={c.name} now={now} pop={POP} {...c} />)}</>;
};
// Beat 2: the film's callout above the subtitle line, pointing down at it.
const CaptionCallout: React.FC = () => {
  const now = useCurrentFrame() / FPS;
  return <TimedSpotCallout now={now} at={B2.capCall} out={B2.capOut} words="But your scale only does grams." to={CAPTION_TO} above />;
};
const CornerCallout: React.FC<{ at: number; name?: string; words: string }> = ({ at, name, words }) => {
  const now = useCurrentFrame() / FPS;
  return <TimedSpotCallout now={now} at={at} name={name} words={words} right={CORNER_RIGHT} to={CORNER_TO} />;
};

// Beat 7 · How it is, and how it should be: act 1's frame, frozen on the empty corner and dimmed,
// then 0.6s later beat 6's frame, live (the mini player playing on). Its clock counts up once a second
// from 14:31, each step with a soft tick, while the left stays at "stopped at 14:30". Only one side
// changes at a time: the left is still from the moment it lands. The callouts' type, on the cards' ink.
const CMP = { k: 0.42, gap: 56, right: 0.6, len: 5.4 }; // the clock reaches 14:35 at 4.6 s, then holds 0.8 s
const PANEL = { w: Math.round(1920 * CMP.k), h: Math.round(1080 * CMP.k) };
const LEFT_AT = B2.call + 0.4;               // S1, the ghost and its chip fully in
const PLAY0 = 14 * 60 + 31;                  // the right side's clock as it lands
const RIGHT_FROM = PLAY0 - CLOCK0 - CMP.right + 0.001; // S2's time at the comparison's start, so its clock reads 14:31 as it lands
// The right-hand clock climbs a second at a time, 14:31 to 14:35, a soft tick on each, then holds:
// the video is still playing.
const TICKS = [1, 2, 3, 4].map(i => CMP.right + i);
const Panel: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div style={{ position: 'relative', width: PANEL.w, height: PANEL.h, overflow: 'hidden', borderRadius: 18, boxShadow: '0 0 0 1px rgba(255,255,255,.12)' }}>
    <div style={{ position: 'absolute', left: 0, top: 0, width: 1920, height: 1080, transformOrigin: '0 0', scale: String(CMP.k) }}>{children}</div>
  </div>
);
const Label: React.FC<{ name: string; words: string; lime?: boolean }> = ({ name, words, lime }) => (
  <div style={{ marginTop: 32 }}>
    <p className="t-h" style={{ fontSize: 56, lineHeight: '64px', color: lime ? LIME : GREY }}>{name}</p>
    <p className="t-h" style={{ fontSize: 72, lineHeight: '80px', whiteSpace: 'nowrap', marginTop: 2, fontVariantNumeric: 'tabular-nums' }}>{words}</p>
  </div>
);
const Compare: React.FC = () => {
  const now = useCurrentFrame() / FPS;
  const stopped = clockText(CLOCK_S1 + B2.nav);
  const playing = clockText(PLAY0 + TICKS.filter(t => t <= now).length);
  const quiet = (s: Script): Script => ({ ...s, ext: false }); // the toolbar icon would be 7px here: left out
  return (
    <AbsoluteFill style={{ background: INK, alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ display: 'flex', gap: CMP.gap }}>
        <div style={rise(now, 0, 0.22, 14)}>
          <div style={{ opacity: 0.5 }}>
            <Panel>
              <Freeze frame={Math.round(LEFT_AT * FPS)}>
                <Stage script={quiet(S1)} panel screen={<SearchScreen keep={false} at={S1_AT} />} />
              </Freeze>
            </Panel>
          </div>
          <Label name="Without BYTE" words={`stopped at ${stopped}`} />
        </div>
        <div style={rise(now, CMP.right, 0.22, 14)}>
          <Panel>
            <Sequence from={-Math.round(RIGHT_FROM * FPS)} layout="none">
              <Stage script={quiet(S2)} panel screen={<SearchScreen keep at={{ keys: [], paste: B6.paste, focus: B6.boxClick, nav: B6.nav }} />} />
            </Sequence>
          </Panel>
          <Label name="With BYTE" words={`still playing · ${playing}`} lime />
        </div>
      </div>
      {React.useContext(SfxLayers)('fx', 'tick') && TICKS.map(t => (
        <Sequence key={t} from={Math.round(t * FPS)} name="sfx tick" layout="none">
          <Audio src={staticFile(SFX.tick.file)} volume={SFX.tick.volume} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};

// ── The cut list (seconds) ──
// Title cards line up with the screen's left edge in the shots around them.
const CardAt: React.FC<{ lines: string[]; still?: boolean; size?: number }> = ({ lines, still, size }) => {
  const now = useCurrentFrame() / FPS;
  return <Card lines={lines} left={CALLOUT.left} size={size} now={still ? undefined : now} />;
};
const MakerAt: React.FC = () => <MakerCard now={useCurrentFrame() / FPS} left={CALLOUT.left} />;
const EndAt: React.FC = () => <EndCardType now={useCurrentFrame() / FPS} chips />;
// The note ending: one soft piano note (C, in the music's key) 1 s into the end card, ringing out
// over the last 2.3 s while the music fades. Only when the 'note' layer plays.
const NOTE_AT = 1.0;
const ClosingNote: React.FC = () => React.useContext(SfxLayers)('note', 'note')
  ? <Sequence from={Math.round(NOTE_AT * FPS)} name="sfx note" layout="none"><Audio src={staticFile(SFX.note.file)} volume={SFX.note.volume} /></Sequence>
  : null;
const SEGMENTS: { id: string; len: number; el: React.ReactNode }[] = [
  // The first frame is the thumbnail on X: the card is already up.
  { id: 'tutorial', len: 1.4, el: <CardAt lines={["You're baking along", 'with a tutorial.']} still /> },
  { id: 'search', len: S1.duration, el: <Stage script={S1} screen={<SearchScreen keep={false} at={S1_AT} />}><CaptionCallout /><CornerCallout at={B2.call} words="You only searched." /></Stage> },
  { id: 'gone', len: 1.0, el: <CardAt lines={['Every single time.']} /> },
  { id: 'with', len: 0.9, el: <CardAt lines={['With BYTE']} /> },
  { id: 'keep', len: S2.duration, el: <Stage script={S2} screen={<SearchScreen keep at={{ keys: [], paste: B6.paste, focus: B6.boxClick, nav: B6.nav }} />}><CornerCallout at={B6.call} name="Keep playing" words="Keeps going in the corner." /></Stage> },
  { id: 'compare', len: CMP.len, el: <Compare /> },
  { id: 'tour', len: TOUR.duration, el: <Stage script={TOUR}><TourCallouts list={TOUR_CALLOUTS} /></Stage> },
  { id: 'maker', len: 2.8, el: <MakerAt /> },
  { id: 'end', len: 4.0, el: <><EndAt /><ClosingNote /></> },
];
export const BEATS = (() => {
  let t = 0;
  return SEGMENTS.map(s => { const b = { id: s.id, from: Math.round(t * FPS), frames: Math.round(s.len * FPS) }; t += s.len; return b; });
})();
export const FILM_FRAMES = BEATS[BEATS.length - 1].from + BEATS[BEATS.length - 1].frames;
// The storyboard's beats in film seconds (segment start + the local split points), for stills and the README.
export const TIMELINE = (() => {
  const at = (id: string) => BEATS.find(b => b.id === id)!.from / FPS;
  const end = (id: string) => { const b = BEATS.find(x => x.id === id)!; return (b.from + b.frames) / FPS; };
  return [
    { beat: 1, what: 'card: baking along with a tutorial', from: at('tutorial'), to: end('tutorial') },
    { beat: 2, what: 'the subtitle, the grams callout, the search typed', from: at('search'), to: at('search') + B2.enter },
    { beat: 3, what: 'results; the empty corner', from: at('search') + B2.enter, to: end('search') },
    { beat: 4, what: 'card: every single time', from: at('gone'), to: end('gone') },
    { beat: 5, what: 'card: With BYTE', from: at('with'), to: end('with') },
    { beat: 6, what: 'Keep playing on, the same search, keeps going in the corner', from: at('keep'), to: end('keep') },
    { beat: 7, what: 'without BYTE / with BYTE, side by side, the clock ticking', from: at('compare'), to: end('compare') },
    { beat: 8, what: 'Hide Shorts', from: at('tour'), to: at('tour') + B8.callOut + 0.2 },
    { beat: 9, what: 'Videos per row', from: at('tour') + B8.callOut + 0.2, to: end('tour') },
    { beat: 10, what: 'maker card', from: at('maker'), to: end('maker') },
    { beat: 11, what: 'end card', from: at('end'), to: end('end') },
  ];
})();
export const LOCAL = { B2, B6, B8 };

const Frame: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <AbsoluteFill data-yt="dark" className="art" style={{ background: '#141416', fontFamily: 'var(--sys)', WebkitFontSmoothing: 'antialiased' }}>
    <style>{`${P.css}\n${SCENE_CSS}\n${TYPE_CSS}`}</style>
    {children}
  </AbsoluteFill>
);

// ── Film-level sound: the music bed, and which sound layers play ──
const segAt = (id: string) => BEATS.find(b => b.id === id)!.from / FPS;
// The music (sounds/manifest.json: `in` skips the track's intro, `gain` brings each to about -20 LUFS).
// It fades in over the opening card, ducks 3 dB under the typing, the popup's clicks and the landing
// (down in 0.25 s, back up over 0.7 s, so the dip is felt, not heard), and fades out over the last 1.5 s.
// MUSIC_BED is the v3.1 level: the review mix (scripts/sound-review.cjs) applies 6 dB less gain to
// the whole mix than v3.1's master did, which puts the music 6 dB under v3.1 and the effects where
// SFX sets them.
export const MUSIC_BED = 0.055;
const DUCK = 10 ** (-3 / 20);
const ducks: [number, number][] = [
  [segAt('search') + B2.click - 0.1, segAt('search') + B2.enter + 0.2],
  [segAt('keep') + B6.click - 0.1, segAt('keep') + B6.nav + FLY + 0.6],
  [segAt('tour') + B8.click - 0.1, segAt('tour') + B8.flip1 + 0.6],
];
const FILM_S = () => FILM_FRAMES / FPS;
const musicLevel = (t: number) => {
  const total = FILM_S();
  const fadeIn = interpolate(t, [0, 1.4], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const fadeOut = interpolate(t, [total - 1.5, total], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  let duck = 1;
  for (const [a, b] of ducks) duck = Math.min(duck, interpolate(t, [a - 0.25, a, b, b + 0.7], [1, DUCK, DUCK, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }));
  return fadeIn * fadeOut * duck;
};
// fx: 'A' the effects alone, 'B' plus the popup's soft open and close. ending: 'fade' the music fades
// out alone, 'note' adds one soft closing note. stem: one layer alone, for scripts/sound-review.cjs
// ('fx' the effects, 'popup', 'note', 'music'); 'all' renders the film as fx/ending/music say.
// only: one sound group alone (the review page's per-sound tracks), with fx/ending deciding the rest.
// only: just that sound group; skip: every group but that one (the mixer pans the mini player whoosh on its own).
export type FilmProps = { music?: string | null; typing?: string; only?: string; skip?: string; fx?: 'A' | 'B'; ending?: 'fade' | 'note'; stem?: 'all' | 'fx' | 'popup' | 'note' | 'music' };
const Music: React.FC<{ id: string }> = ({ id }) => {
  const m = SND.find(x => x.key === id);
  if (!m) throw new Error(`music: no "${id}" in sounds/manifest.json`);
  return <Audio src={staticFile(`pixabay/${m.file}`)} trimBefore={Math.round(m.in * FPS)} volume={f => MUSIC_BED * lv('music') * m.gain * musicLevel(f / FPS)} />;
};

export const Film: React.FC<FilmProps> = ({ music = null, fx = 'A', ending = 'fade', stem = 'all', only, skip }) => {
  const plays = (layer: SfxLayer, group?: string) => (stem === 'all'
    ? layer === 'fx' || (layer === 'popup' && fx === 'B') || (layer === 'note' && ending === 'note')
    : layer === stem) && (!only || group === only) && (!skip || group !== skip);
  return (
    <SfxLayers.Provider value={plays}>
      <Frame>
        {stem === 'music' ? null : SEGMENTS.map((s, i) => (
          <Sequence key={s.id} name={s.id} from={BEATS[i].from} durationInFrames={BEATS[i].frames}>{s.el}</Sequence>
        ))}
        {music && (stem === 'all' || stem === 'music') && <Sequence name={`music ${music}`} layout="none"><Music id={music} /></Sequence>}
      </Frame>
    </SfxLayers.Provider>
  );
};

// ── README GIF: beat 8 as a seamless loop (on, then off; the last frame is the first) ──
// The popup stays open; the page and the Hide Shorts row stay in focus, and the dim lifts before the end.
const LT = (() => {
  // Everything is settled (no dim, no cursor, the idle face) by about 6.5s, so the last frame is the first.
  // As in beat 8: the hover outline shows 0.6s before each click, then the cursor drifts off and the
  // outline goes before the page changes.
  const spotRow = 0.2, curIn = 0.25, hover = 0.7, on = hover + 0.6, leave1 = on + LEAVE, hide = on + PAGE_REACT;
  const call = hide + MS.hide + MS.flip + 0.15, callOut = call + 1.3;
  const cur2 = callOut + 0.05, hover2 = cur2 + 0.3, off = hover2 + 0.6, leave2 = off + LEAVE, show = off + PAGE_REACT;
  const spotOff = show + MS.flip + 0.8;
  return { spotRow, curIn, hover, on, leave1, hide, call, callOut, cur2, hover2, off, leave2, show, spotOff };
})();
const LOOP_SECONDS = 7;
const LOOP_HOVERS: Hover[] = [{ feature: 'shorts', from: LT.hover, to: LT.leave1 }, { feature: 'shorts', from: LT.hover2, to: LT.leave2 }];
export const LOOP: Script = script({
  duration: LOOP_SECONDS,
  camera: [{ t: 0, l: L.tour }],
  fixed: AFTER_KEEP,
  promo: false,
  popup: [[-1, 99]],
  window: [{ t: 0, id: 'idle' }, { t: LT.hover, id: 'shorts' }, { t: LT.leave1, id: 'idle' }, { t: LT.hover2, id: 'shorts' }, { t: LT.leave2, id: 'idle' }],
  rowHover: [{ t: 0, row: -1 }, { t: LT.hover, row: ROW.shorts }, { t: LT.leave1, row: -1 }, { t: LT.hover2, row: ROW.shorts }, { t: LT.leave2, row: -1 }],
  highlight: [{ t: LT.hover, f: 'shorts' }, { t: LT.leave1, f: null }, { t: LT.hover2, f: 'shorts' }, { t: LT.leave2, f: null }],
  switches: { shorts: [{ t: LT.on, on: true }, { t: LT.off, on: false }] },
  popupFor: k => (k === 'idle' ? undefined : FACE[k]),
  picture: makePicture(LOOP_HOVERS, { shorts: [LT.on, LT.off] }, t => ({ hideShorts: t >= LT.on && t < LT.off, hidePromos: false, hideThumbs: false, channelBar: false, gridColumns: 4 })),
  shorts: [{ t: LT.hide, hidden: true }, { t: LT.show, hidden: false }],
  spot: [{ t: LT.spotRow, r: [rowSpot(ROW.shorts), PAGE_SPOT] }, { t: LT.spotOff, r: null }],
  cursor: {
    show: [[LT.curIn, LT.on + 0.45], [LT.cur2, LT.off + 0.45]],
    keys: [
      { t: LT.curIn, x: 1700, y: 1110 }, { t: LT.hover, ...sw(ROW.shorts) }, { t: LT.on + 0.05, ...sw(ROW.shorts) }, { t: LT.on + 0.3, ...drift(sw(ROW.shorts)) }, { t: LT.on + 0.45, ...drift(sw(ROW.shorts)) },
      { t: LT.cur2, ...drift(sw(ROW.shorts)) }, { t: LT.hover2, ...sw(ROW.shorts) }, { t: LT.off + 0.05, ...sw(ROW.shorts) }, { t: LT.off + 0.3, ...drift(sw(ROW.shorts)) }, { t: LT.off + 0.45, ...drift(sw(ROW.shorts)) },
    ],
    clicks: [LT.on, LT.off],
  },
});
export const Loop: React.FC = () => (
  <Frame>
    <Stage script={LOOP}><TourCallouts list={[{ at: LT.call, out: LT.callOut, row: ROW.shorts, name: 'Hide Shorts', words: 'Shorts, gone.' }]} /></Stage>
  </Frame>
);
