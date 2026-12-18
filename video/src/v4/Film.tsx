// Film v4, the launch film (Cinetic Studio, round 8 picks: opening C, lo-fi music).
// 1920 × 1080 at 60 fps, 18.4 s, readable on mute. The one idea: the video never stops. The
// sourdough tutorial is the one object the film carries; BYTE changes the page around it.
//
// Cut on the music: "Lo-Fi Chillhop" (AtlasAudio, Pixabay) runs at 75 BPM, a beat every 0.8 s, and
// film 0 sits on a downbeat. Every cut lands on a beat (4.8, 8.0, 12.0 s = beats 6, 10, 15). The lengths
// came from Cinetic's pace review: a first cut at 20.8 s held three still passages (3.5-6.3, 8.1-10.3 and
// 15.3-19.5 s), so each section lost its dead beats instead of gaining filler.
//
//   0.0  C · Shorts close-up: "Shorts, gone." the shelf leaves as the camera pulls back;
//        "More on every row." the grid goes from 4 to 5 a row.
//   4.8  Search: tight on the search box over the tutorial; Enter; the video flies into the
//        corner and keeps playing. "Search, and it keeps playing."
//   8.0  Home with the video still in the corner; the channel bar arrives and unfolds.
//        "See which channels fill your feed."
//  12.0  End: the BYTE logo, "Free and open source.", where it runs (Chrome, Edge and Brave; Firefox
//        coming soon) and the share link, the corner video still playing. A pointer comes in and
//        closes the mini player on a beat (15.2 s): the viewer, not YouTube, stops the video. Then a
//        clean 2.5 s hold.
import React from 'react';
import { AbsoluteFill, Audio, Easing, Sequence, interpolate, staticFile, useVideoConfig } from 'remotion';
import { Stage } from '../Stage';
import { L, RECT, TYPE_CPS, focus, keystrokes } from '../script';
import { Results, SCENE_CSS, V3, Watch } from '../r7/Scenes';
import { INK, LIME, Logo } from '../film/parts';
import manifest from '../../sounds/manifest.json';
import { C, HomeMini, Line, OpenC, T_SEARCH, V4_FPS, script, useNow } from './Openings';

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const EASE = Easing.bezier(0.2, 0.8, 0.2, 1);
const Q = V3.query!;
const BEAT = 0.8;
const SEG = { open: 6 * BEAT, search: 4 * BEAT, bar: 5 * BEAT, end: 8 * BEAT };
const AT = { search: SEG.open, bar: SEG.open + SEG.search, end: SEG.open + SEG.search + SEG.bar };
export const V4_SECONDS = AT.end + SEG.end;
export const V4_FRAMES = Math.round(V4_SECONDS * V4_FPS);

// ── Sound ── volumes from the approved mix (sounds/manifest.json `mix.levels`, effect set B), all
// raised by the same LIFT so the stems sit well above the noise floor; the master is normalised after.
const M = manifest as any;
const LIFT = 6;
const lv = (g: string) => 10 ** ((M.mix?.levels?.[g] ?? 0) / 20);
const FX = 'pixabay/fx';
const AIR_PEAK = M.sounds.find((x: any) => x.key === 'air').peakAt as number;
const SFX = {
  click: { file: `${FX}/click.wav`, volume: 0.1 * lv('clicks') },
  land: { file: `${FX}/air.wav`, volume: 0.16 * lv('land') },
  hush: { file: `${FX}/air.wav`, volume: 0.075 * lv('hush') },
  pop: { file: `${FX}/pop.wav`, volume: 0.11 * lv('popup') },
};
const MUSIC = M.sounds.find((x: any) => x.key === 'loFiChillhop');
const DOWNBEAT = 0.4341; // the track's first downbeat in source seconds (Cinetic rhythm.py)
const MUSIC_BED = 0.055;

// ── 2 · Search ──
const S = (() => {
  const typedAt0 = Q.length - 9;
  const keys = keystrokes(Q.slice(typedAt0), 0.05, TYPE_CPS, 21);
  const enter = keys[keys.length - 1] + 0.18;
  const nav = enter + 0.12;
  return { typedAt0, keys, enter, nav, fly: 0.65, pulled: nav + 0.55 };
})();
// The clock reads 14:30 at the search, like the openings.
const clockAt = (filmT: number) => T_SEARCH + (filmT - (AT.search + S.nav));
const SearchScreen: React.FC = () => {
  const now = useNow();
  const at = clockAt(AT.search + now);
  if (now < S.nav) {
    const n = S.typedAt0 + S.keys.filter(k => k <= now + 1e-6).length;
    return <Watch data={V3} query={Q.slice(0, n)} focus caret={now < S.enter} at={at} />;
  }
  // BYTE already hid Shorts in the opening, so the results have no Shorts shelf either.
  return <Results data={V3} shortsShelf={false} fly={Math.min(1, (now - S.nav) / S.fly)} at={at} />;
};
const SearchSeg: React.FC = () => {
  const s = script({
    duration: SEG.search,
    camera: [{ t: 0, l: L.search }, { t: S.nav - 0.05, l: L.search }, { t: S.pulled, l: L.under }],
    ghost: [{ t: S.nav + S.fly + 0.15, r: RECT.mini, hairline: true }],
  });
  return (
    <AbsoluteFill>
      <style>{SCENE_CSS}</style>
      <Stage bare script={s} screen={<SearchScreen />} />
      <Line parts={[{ text: 'Search, ', at: 0.12 }, { text: 'and it keeps playing.', at: S.nav + 0.3, color: LIME }]} out={SEG.search - 0.15} />
    </AbsoluteFill>
  );
};

// ── 3 · The channel bar ──
const BAR = { show: 0.25, open: 1.2, push: 1.75, pushed: 2.55 };
// After it unfolds, the camera pushes in on the bar until its names read (the panel's centre, laptop px).
const BAR_CLOSE = focus(1.65, 774, 241, 960, 490);
const BarSeg: React.FC = () => {
  // Shorts already gone and five a row (as the opening left the page); the corner video carries on.
  const s = script({ duration: SEG.bar, camera: [{ t: 0, l: L.under }, { t: BAR.push, l: L.under }, { t: BAR.pushed, l: BAR_CLOSE }], bar: true, barShow: BAR.show, barOpen: BAR.open, shorts: [{ t: -10, hidden: true }], per: [{ t: -10, per: 5 }] });
  return (
    <AbsoluteFill>
      <style>{SCENE_CSS}</style>
      <Stage bare script={s}><HomeMini from={clockAt(AT.bar)} cam={s} /></Stage>
      <Line parts={[{ text: 'See which channels fill your feed.', at: 0.3 }]} out={SEG.bar - 0.15} />
    </AbsoluteFill>
  );
};

// ── 4 · End ──
const SANS = '-apple-system, BlinkMacSystemFont, Inter, "Segoe UI", Roboto, sans-serif';
// The end: words first, then the pointer. The mini player's ✕ sits at canvas (1684, 722) under L.under
// (page px 1166, 430: RECT.mini's top-right corner, 22px in). The click lands on beat 19 (film 15.2 s).
const END = { logo: 0.15, free: 0.55, where: 1.35, link: 1.75, enter: 1.85, hover: 2.85, click: 3.2, away: 3.75, gone: 4.05 };
const CLOSE_X = { x: 1684, y: 722 };
const EndCursor: React.FC = () => {
  const now = useNow();
  if (now < END.enter || now > END.gone) return null;
  const ts = [END.enter, END.hover, END.click, END.away];
  const xs = [1990, CLOSE_X.x - 2, CLOSE_X.x, CLOSE_X.x + 70];
  const ys = [1110, CLOSE_X.y - 3, CLOSE_X.y, CLOSE_X.y + 150];
  const io = Easing.inOut(Easing.cubic);
  const x = interpolate(now, ts, xs, { ...clamp, easing: io });
  const y = interpolate(now, ts, ys, { ...clamp, easing: io });
  const press = interpolate(now, [END.click - 0.07, END.click, END.click + 0.1], [1, 0.86, 1], clamp);
  const fade = interpolate(now, [END.enter, END.enter + 0.1, END.gone - 0.2, END.gone], [0, 1, 1, 0], clamp);
  // The ✕'s hover circle, as on YouTube, while the pointer rests on it.
  const hover = interpolate(now, [END.hover - 0.12, END.hover, END.click, END.click + 0.1], [0, 1, 1, 0], clamp);
  return (
    <>
      <div style={{ position: 'absolute', left: CLOSE_X.x - 26, top: CLOSE_X.y - 26, width: 52, height: 52, borderRadius: 26, background: 'rgba(255,255,255,.16)', opacity: hover }} />
      <svg width={40} height={59} viewBox="0 0 17 25" style={{
        position: 'absolute', left: 0, top: 0, translate: `${(x - 3).toFixed(2)}px ${(y - 3).toFixed(2)}px`, scale: String(press), transformOrigin: '3px 3px',
        opacity: fade, filter: 'drop-shadow(0 3px 6px rgba(0,0,0,.45))',
      }}>
        <path d="M1.5 1.5v19.2l4.6-4.4 3.1 7.2 3.3-1.4-3.1-7.1h6.4z" fill="#fff" stroke="#111" strokeWidth="1.3" strokeLinejoin="round" />
      </svg>
    </>
  );
};
const EndSeg: React.FC = () => {
  const now = useNow();
  const up = (t0: number, dist = 14) => {
    const k = interpolate(now, [t0, t0 + 10 / V4_FPS], [0, 1], { ...clamp, easing: EASE });
    return { opacity: k, translate: `0px ${(dist * (1 - k)).toFixed(2)}px`, filter: k < 1 ? `blur(${(8 * (1 - k)).toFixed(2)}px)` : undefined };
  };
  // The page sinks into ink in 12 frames; the corner video stays lit on top of it, still playing.
  const dim = interpolate(now, [0, 12 / V4_FPS], [0, 1], { ...clamp, easing: EASE });
  const s = script({ duration: SEG.end, shorts: [{ t: -10, hidden: true }], per: [{ t: -10, per: 5 }] });
  return (
    <AbsoluteFill>
      <style>{SCENE_CSS}</style>
      <Stage bare script={s} />
      <AbsoluteFill style={{ background: INK, opacity: dim }} />
      <HomeMini from={clockAt(AT.end)} closeAt={END.click} />
      <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center', textAlign: 'center', paddingBottom: 170 }}>
        <Logo h={96} style={{ marginBottom: 48, ...up(END.logo) }} />
        <p style={{ margin: 0, fontFamily: SANS, fontWeight: 560, fontSize: 64, lineHeight: 1.15, letterSpacing: '-0.02em', color: '#F4F4F5', ...up(END.free) }}>Free and open source.</p>
        <p style={{ margin: '26px 0 0', fontFamily: SANS, fontWeight: 480, fontSize: 36, lineHeight: 1.25, color: '#D4D4D8', ...up(END.where) }}>
          For Chrome, Edge and Brave. <span style={{ color: '#9F9FA8' }}>Firefox coming soon.</span></p>
        <p style={{ margin: '18px 0 0', fontFamily: SANS, fontWeight: 450, fontSize: 30, lineHeight: 1.2, color: '#9F9FA8', ...up(END.link) }}>souvikmishra.github.io/byte</p>
      </AbsoluteFill>
      <EndCursor />
    </AbsoluteFill>
  );
};

const Sfx: React.FC<{ t: number; s: { file: string; volume: number } }> = ({ t, s }) => (
  <Sequence from={Math.max(0, Math.round(t * V4_FPS))} layout="none"><Audio src={staticFile(s.file)} volume={s.volume * LIFT} /></Sequence>
);
const CUES: [number, keyof typeof SFX][] = [
  [C.hide - AIR_PEAK + 0.2, 'hush'],                 // the Shorts shelf leaves
  [C.per - AIR_PEAK + 0.15, 'hush'],                 // the grid regroups
  [AT.search + S.enter, 'click'],                    // Enter
  [AT.search + S.nav + 0.3 - AIR_PEAK, 'land'],      // the video lands in the corner
  [AT.bar + BAR.show, 'pop'],                        // the channel bar arrives
  [AT.bar + BAR.open - AIR_PEAK + 0.2, 'hush'],      // and unfolds
  [AT.end + END.click - 0.01, 'click'],             // the pointer closes the mini player
];

export const ByteFilmV4: React.FC<{ music?: boolean }> = ({ music = true }) => {
  const { fps } = useVideoConfig();
  const f = (s: number) => Math.round(s * fps);
  const level = (t: number) => interpolate(t, [0, 0.25, V4_SECONDS - 2.4, V4_SECONDS - 0.2], [0, 1, 1, 0], clamp);
  return (
    <AbsoluteFill style={{ background: '#0f0f0f' }}>
      <Sequence name="C · Shorts close-up" durationInFrames={f(SEG.open)}><OpenC /></Sequence>
      <Sequence name="Search" from={f(AT.search)} durationInFrames={f(SEG.search)}><SearchSeg /></Sequence>
      <Sequence name="Channel bar" from={f(AT.bar)} durationInFrames={f(SEG.bar)}><BarSeg /></Sequence>
      <Sequence name="End" from={f(AT.end)} durationInFrames={f(SEG.end)}><EndSeg /></Sequence>
      {CUES.map(([t, k], i) => <Sfx key={i} t={t} s={SFX[k]} />)}
      {music && MUSIC && <Audio src={staticFile(`pixabay/${MUSIC.file}`)} trimBefore={Math.round(DOWNBEAT * fps)}
        volume={fr => MUSIC_BED * lv('music') * MUSIC.gain * LIFT * level(fr / fps)} />}
    </AbsoluteFill>
  );
};
