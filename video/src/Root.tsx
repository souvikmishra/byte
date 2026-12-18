import { Composition } from 'remotion';
import { Film, FILM_FRAMES, FilmProps, LOOP, Loop } from './film/Film';
import { Round7, Props as R7Props } from './r7/Round7';
import { OPEN_SECONDS, Opening, OpeningProps, V4_FPS } from './v4/Openings';
import { ByteFilmV4, V4_FRAMES } from './v4/Film';

export const RemotionRoot: React.FC = () => (
  <>
    {/* The launch film (storyboard v3.1), 16:9. `music`: a key in sounds/manifest.json, or null (no music); `fx`: effect set A or B; `ending`: fade or note. */}
    <Composition id="ByteFilm" component={Film as React.FC<FilmProps>} durationInFrames={FILM_FRAMES} fps={30} width={1920} height={1080}
      defaultProps={{ music: 'loFiChillhop', fx: 'B', ending: 'fade' } as FilmProps} />
    {/* README GIF source: the film's Hide Shorts beat (beat 8) as a seamless loop (rendered at 1080p, scaled to 960 wide). */}
    <Composition id="HideShortsLoop" component={Loop} durationInFrames={LOOP.duration * 30} fps={30} width={1920} height={1080} />
    {/* Design review round 7 (caption treatments for storyboard v2): stills and short clips. */}
    <Composition id="R7" component={Round7 as React.FC<R7Props>} durationInFrames={90} fps={30} width={1920} height={1080}
      defaultProps={{ tr: 'split', shot: 'toggle', clip: false } as R7Props} />
    {/* Film v4 (Cinetic), design review round 8: three openings as silent 6 s proofs at 60 fps. */}
    {(['A', 'B', 'C'] as const).map(v => (
      <Composition key={v} id={`V4Open${v}`} component={Opening as React.FC<OpeningProps>} durationInFrames={OPEN_SECONDS * V4_FPS} fps={V4_FPS} width={1920} height={1080}
        defaultProps={{ v } as OpeningProps} />
    ))}
    {/* Film v4, the launch film (round 8 picks: opening C, lo-fi music), 60 fps. */}
    <Composition id="ByteFilmV4" component={ByteFilmV4} durationInFrames={V4_FRAMES} fps={V4_FPS} width={1920} height={1080} defaultProps={{ music: true }} />
  </>
);
