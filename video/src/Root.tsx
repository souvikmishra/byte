import { Composition } from 'remotion';
import { Stage } from './Stage';
import { FILM, LOOP } from './script';

const Film: React.FC = () => <Stage script={FILM} />;
const HideShortsLoop: React.FC = () => <Stage script={LOOP} />;

export const RemotionRoot: React.FC = () => (
  <>
    {/* The launch film: 24s, 16:9. */}
    <Composition id="ByteFilm" component={Film} durationInFrames={FILM.duration * 30} fps={30} width={1920} height={1080} />
    {/* README GIF source: beat 2 as a seamless loop (rendered at 1080p, scaled to 960 wide). */}
    <Composition id="HideShortsLoop" component={HideShortsLoop} durationInFrames={LOOP.duration * 30} fps={30} width={1920} height={1080} />
  </>
);
