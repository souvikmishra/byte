// Storyboard v2's new YouTube scenes, in the round 5 copy's style (no logo, no
// red, made-up channels): a watch page, the search box being typed into, and
// the results page with YouTube's mini player. Storyboard v3 passes `data`
// (page.json v3: the sourdough tutorial and the flour search), a playing clock,
// and `fly`: the video moving from the player into the mini player.
import React from 'react';
import { Easing, interpolate } from 'remotion';
import page from '../gen/page.json';
import { RECT, SCREEN } from '../script';

const P = page as any;
const R = P.r7;
type V = { title: string; ch: string; photo: string; thumb: string; dur: string; views: string; age: string; desc?: string };
export type SceneData = { playing: V; upNext: V[]; results: V[]; shorts: { title: string; views: string; thumb: string }[]; miniPlayer?: string; query?: string };
export const V3: SceneData = P.v3;
const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
const durSec = (d: string) => d.split(':').reduce((a, b) => a * 60 + Number(b), 0);
export const clockText = clock;

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]);
export const QUERY = 'sourdough starter';

// focus: YouTube's focused search box (its border turns blue; the empty box shows the caret).
const mast = (query: string, caret: boolean, focus = false) => P.mast.replace('<span class="in">Search</span>',
  query || focus
    ? `<span class="in${focus ? ' focus' : ''}" style="color:var(--yt-text)">${esc(query)}${caret ? '<i class="caret"></i>' : ''}</span>`
    : '<span class="in">Search</span>');

const Ico: React.FC<{ d: string; className?: string }> = ({ d, className }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden dangerouslySetInnerHTML={{ __html: d }} />
);
const PLAY = '<path d="M8 5.5v13l10.5-6.5z"/>';
const PAUSE = '<path d="M7 5.5h3.2v13H7zM13.8 5.5H17v13h-3.2z"/>';
const NEXT = '<path d="M6 6.5v11l8.5-5.5zM16 6.5h2.2v11H16z"/>';
const VOL = '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15 9a4 4 0 0 1 0 6M17.5 6.5a7.5 7.5 0 0 1 0 11" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>';
const GEAR = '<circle cx="12" cy="12" r="3.2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 3.5v3M12 17.5v3M3.5 12h3M17.5 12h3M6 6l2.1 2.1M15.9 15.9 18 18M6 18l2.1-2.1M15.9 8.1 18 6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>';
const FULL = '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" fill="none" stroke="currentColor" stroke-width="1.8"/>';

const Thumb: React.FC<{ v: V; className: string }> = ({ v, className }) => (
  <span className={className} style={{ background: v.thumb }}><span className="vc-dur">{v.dur}</span></span>
);

// The watch page. `frozen` 0..1: the player stops (greys out, shows its play button).
// `at`: the playing video's time in seconds (v3); it drives the clock, the progress bar and a slow drift of the picture.
// `caption`: a line of YouTube's subtitles on the player (v3.1), faded by `captionOpacity`.
export const Watch: React.FC<{ query?: string; caret?: boolean; focus?: boolean; frozen?: number; played?: number; at?: number; data?: SceneData; caption?: string; captionOpacity?: number }> = ({ query = '', caret = false, focus = false, frozen = 0, played = 0.38, at, data, caption, captionOpacity = 1 }) => {
  const v: V = (data ?? R).playing;
  const up: V[] = (data ?? R).upNext;
  const fr = at === undefined ? played : at / durSec(v.dur);
  const art: React.CSSProperties = at === undefined ? { backgroundSize: 'cover' } : { backgroundSize: '112% auto', backgroundPosition: `${(30 + 6 * (at % 60)).toFixed(2)}% 50%` };
  return (
    <div className="yt r7" style={{ width: SCREEN.w, height: SCREEN.h - SCREEN.bar, position: 'relative', overflow: 'hidden' }}>
      <div dangerouslySetInnerHTML={{ __html: mast(query, caret, focus) }} />
      <div className="w-body">
        <div className="w-pri">
          <div className="w-player">
            <div className="w-art" style={{ background: v.thumb, ...art, filter: `grayscale(${frozen}) brightness(${1 - 0.45 * frozen})` }} />
            <div className="w-prog"><i style={{ width: `${fr * 100}%` }} /></div>
            <div className="w-ctl">
              <Ico d={frozen > 0.5 ? PLAY : PAUSE} /><Ico d={NEXT} /><Ico d={VOL} />
              <span className="w-time">{`${at === undefined ? '14:25' : clock(at)} / ${v.dur}`}</span><span className="sp" /><Ico d={GEAR} /><Ico d={FULL} />
            </div>
            {caption && captionOpacity > 0 && <span className="w-cap" style={{ opacity: captionOpacity }}>{caption}</span>}
            {frozen > 0 && <div className="w-big" style={{ opacity: frozen, scale: String(0.9 + 0.1 * frozen) }}><Ico d={PLAY} /></div>}
          </div>
          <div className="w-title">{v.title}</div>
          <div className="w-ch">
            <img src={v.photo} alt="" />
            <div><div className="n">{v.ch}</div><div className="s">412K subscribers</div></div>
            <span className="w-sub">Subscribe</span><span className="sp" />
            <span className="w-pill">12K</span><span className="w-pill">Share</span><span className="w-pill">Save</span>
          </div>
        </div>
        <div className="w-sec">
          {up.map(u => (
            <div className="cc" key={u.title}>
              <Thumb v={u} className="cc-th" />
              <div style={{ minWidth: 0 }}><div className="cc-t">{u.title}</div><div className="cc-s">{u.ch}</div><div className="cc-s">{`${u.views} views · ${u.age}`}</div></div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

// The search results. Hide Shorts is off, so YouTube's Shorts shelf shows; `mini` 0..1 brings in
// YouTube's mini player (Keep playing), `t` seconds into it moves its progress and picture.
// v3: `fly` 0..1 moves the video from the watch page's player into the mini player (then its
// title row fades in), and `at` is the playing video's time.
export const Results: React.FC<{ query?: string; mini?: number; t?: number; shortsShelf?: boolean; data?: SceneData; fly?: number; at?: number }> = ({ query: q, mini = 0, t = 0, shortsShelf = true, data, fly, at = 0 }) => {
  const D = data ?? R;
  const res: V[] = D.results;
  const query: string = q ?? D.query ?? QUERY;
  const item = (v: V) => (
    <div className="rr" key={v.title}>
      <Thumb v={v} className="rr-th" />
      <div style={{ minWidth: 0 }}>
        <div className="rr-t">{v.title}</div>
        <div className="rr-m">{`${v.views} views · ${v.age}`}</div>
        <div className="rr-c"><img src={v.photo} alt="" />{v.ch}</div>
        <div className="rr-d">{v.desc ?? "Everything I wish I'd known about starters, from the first feed to a loaf you'd serve to friends."}</div>
      </div>
    </div>
  );
  const shelf = (
    <section className="sh-shelf r-shelf" key="shelf">
      <div className="sh-h">Shorts</div>
      <div className="sh-row">{(D.shorts as { title: string; views: string; thumb: string }[]).map(s => (
        <div className="sc" key={s.title}><span className="sc-thumb" style={{ background: s.thumb }} /><div className="sc-t">{s.title}</div><div className="sc-v">{s.views}</div></div>
      ))}</div>
    </section>
  );
  const chips = ['All', 'Shorts', 'Videos', 'Unwatched', 'Watched', 'Recently uploaded', 'Live'];
  return (
    <div className="yt r7" style={{ width: SCREEN.w, height: SCREEN.h - SCREEN.bar, position: 'relative', overflow: 'hidden' }}>
      <div dangerouslySetInnerHTML={{ __html: mast(query, false) }} />
      <div className="yt-body">
        <nav className="yt-mini">
          <div className="m-item" dangerouslySetInnerHTML={{ __html: `${P.icons.home}Home` }} />
          {shortsShelf && <div className="m-item" dangerouslySetInnerHTML={{ __html: `${P.icons.short}Shorts` }} />}
          <div className="m-item" dangerouslySetInnerHTML={{ __html: `${P.icons.subs}Subscriptions` }} />
          <div className="m-item" dangerouslySetInnerHTML={{ __html: `${P.icons.you}You` }} />
        </nav>
        <main className="yt-main">
          <div className="yt-chips">{chips.map((c, i) => <span key={c} className={`chip${i ? '' : ' on'}`}>{c}</span>)}</div>
          <div className="r-list">{data
            // v3: two results, then the Shorts shelf, so the page reads as results, not Shorts.
            ? [item(res[0]), item(res[1]), shortsShelf ? shelf : null, item(res[2])]
            : [item(res[0]), shortsShelf ? shelf : null, item(res[1]), item(res[2])]}</div>
        </main>
      </div>
      {fly !== undefined && <MiniFly data={D} fly={fly} at={at} />}
      {mini > 0 && (
        <div style={{ position: 'absolute', inset: 0, opacity: mini, translate: `0px ${16 * (1 - mini)}px` }}>
          <style>{`.yt-mp .mp-vid { background-size: 116% auto !important; background-position: ${(10 + 11 * t).toFixed(2)}% 50% !important; }`}</style>
          <div dangerouslySetInnerHTML={{ __html: P.miniPlayer.replace('width:38%', `width:${(38 + 3 * t).toFixed(2)}%`) }} />
        </div>
      )}
    </div>
  );
};

// The video leaves the player for YouTube's mini player: the picture moves and shrinks from the
// player's rect to the mini player's (0..0.8 of fly), then the mini player's title row fades in.
export const MiniFly: React.FC<{ data: SceneData; fly: number; at: number }> = ({ data, fly, at }) => {
  const v = data.playing;
  const p = Easing.bezier(0.2, 0.8, 0.2, 1)(Math.min(1, fly / 0.8));
  const a = RECT.player, b = RECT.miniVid;
  const lerp = (k: keyof typeof a) => a[k] + (b[k] - a[k]) * p;
  const fr = at / durSec(v.dur);
  const drift = `${(30 + 6 * (at % 60)).toFixed(2)}% 50%`;
  if (fly < 0.8) {
    return (
      <div style={{ position: 'absolute', left: lerp('x'), top: lerp('y'), width: lerp('w'), height: lerp('h'), borderRadius: 12, overflow: 'hidden', zIndex: 5, boxShadow: '0 16px 40px -8px rgba(0,0,0,.6)' }}>
        <div style={{ position: 'absolute', inset: 0, background: v.thumb, backgroundSize: '112% auto', backgroundPosition: drift }} />
      </div>
    );
  }
  const info = interpolate(fly, [0.8, 1], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const html = (data.miniPlayer ?? P.miniPlayer).replace('width:38%', `width:${(fr * 100).toFixed(2)}%`);
  return (
    <div>
      <style>{`.yt-mp .mp-vid { background-size: 112% auto !important; background-position: ${drift} !important; } .yt-mp .mp-info { opacity: ${info.toFixed(3)}; }`}</style>
      <div dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  );
};

export const SCENE_CSS = `
.r7 .yt-search .in.focus { border-color: #1c62b9; }
.r7 .caret { display: inline-block; width: 1.5px; height: 20px; margin-left: 1px; background: var(--yt-text); vertical-align: -4px; }
.r7 .sp { flex: 1; }
.w-body { display: flex; gap: 24px; padding: 20px 24px 0; }
.w-pri { flex: none; width: 776px; }
.w-player { position: relative; width: 776px; aspect-ratio: 16 / 9; border-radius: 12px; overflow: hidden; background: #000; }
.w-art { position: absolute; inset: 0; background-size: cover; }
.w-prog { position: absolute; left: 12px; right: 12px; bottom: 46px; height: 3px; background: rgba(255,255,255,.3); z-index: 2; }
.w-prog i { display: block; height: 100%; background: #f1f1f1; }
.w-ctl { position: absolute; left: 0; right: 0; bottom: 0; height: 48px; padding: 0 14px; display: flex; align-items: center; gap: 14px; color: #fff;
  background: linear-gradient(transparent, rgba(0,0,0,.6)); font: 500 13px/1 var(--yt-font); }
.w-ctl svg { width: 22px; height: 22px; fill: currentColor; flex: none; }
.w-time { opacity: .92; }
.w-big { position: absolute; left: 50%; top: 50%; width: 88px; height: 88px; margin: -44px 0 0 -44px; border-radius: 50%; background: rgba(0,0,0,.6); display: grid; place-items: center; }
.w-big svg { width: 44px; height: 44px; fill: #fff; margin-left: 4px; }
/* YouTube's subtitles: white on a dark translucent box, centred above the controls (the copy's stand-in for .ytp-caption-segment). */
.w-cap { position: absolute; left: 50%; bottom: 62px; translate: -50% 0; z-index: 3; padding: 2px 8px 3px; border-radius: 2px; background: rgba(8,8,8,.75); color: #fff; font: 400 22px/30px var(--yt-font); white-space: nowrap; }
.w-title { margin-top: 12px; font: 600 20px/28px var(--yt-font); color: var(--yt-text); }
.w-ch { display: flex; align-items: center; gap: 12px; margin-top: 12px; }
.w-ch img { width: 40px; height: 40px; border-radius: 50%; }
.w-ch .n { font: 500 16px/22px var(--yt-font); color: var(--yt-text); }
.w-ch .s { font: 400 12px/18px var(--yt-font); color: var(--yt-text2); }
.w-sub { margin-left: 12px; height: 36px; padding: 0 16px; border-radius: 18px; background: #f1f1f1; color: #0f0f0f; font: 500 14px/36px var(--yt-font); }
.w-pill { height: 36px; padding: 0 16px; border-radius: 18px; background: var(--yt-raised); color: var(--yt-text); font: 500 14px/36px var(--yt-font); }
.w-sec { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 10px; }
.cc { display: flex; gap: 8px; }
.cc-th { position: relative; flex: none; width: 168px; aspect-ratio: 16 / 9; border-radius: 8px; overflow: hidden; }
.cc-t { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; font: 500 14px/20px var(--yt-font); color: var(--yt-text); margin-bottom: 2px; }
.cc-s { font: 400 12px/18px var(--yt-font); color: var(--yt-text2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.r-list { display: flex; flex-direction: column; gap: 16px; padding: 4px 24px 0; max-width: 1060px; }
.rr { display: flex; gap: 16px; }
.rr-th { position: relative; flex: none; width: 360px; aspect-ratio: 16 / 9; border-radius: 12px; overflow: hidden; }
.rr-t { font: 400 18px/26px var(--yt-font); color: var(--yt-text); }
.rr-m, .rr-d { font: 400 12px/18px var(--yt-font); color: var(--yt-text2); }
.rr-m { margin-top: 2px; }
.rr-c { display: flex; align-items: center; gap: 8px; margin: 12px 0; font: 400 12px/18px var(--yt-font); color: var(--yt-text2); }
.rr-c img { width: 24px; height: 24px; border-radius: 50%; }
.r-shelf { padding: 4px 0; }
.r-shelf .sh-row { grid-template-columns: repeat(5, 150px); }
`;
