import { Composition } from 'remotion';
import { Stage } from './Stage';
import { FILM, LOOP } from './script';
import { Round7, Props as R7Props } from './r7/Round7';

const Film: React.FC = () => <Stage script={FILM} />;
const HideShortsLoop: React.FC = () => <Stage script={LOOP} />;

export const RemotionRoot: React.FC = () => (
  <>
    {/* The launch film: 24s, 16:9. */}
    <Composition id="ByteFilm" component={Film} durationInFrames={FILM.duration * 30} fps={30} width={1920} height={1080} />
    {/* README GIF source: beat 2 as a seamless loop (rendered at 1080p, scaled to 960 wide). */}
    <Composition id="HideShortsLoop" component={HideShortsLoop} durationInFrames={LOOP.duration * 30} fps={30} width={1920} height={1080} />
    {/* Design review round 7 (caption treatments for storyboard v2): stills and short clips. */}
    <Composition id="R7" component={Round7 as React.FC<R7Props>} durationInFrames={90} fps={30} width={1920} height={1080}
      defaultProps={{ tr: 'split', shot: 'toggle', clip: false } as R7Props} />
  </>
);
