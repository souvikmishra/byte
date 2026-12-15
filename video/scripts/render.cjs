// Renders the launch film, its poster and the README GIF into design/store/.
//
//   node scripts/render.cjs all | film | poster | gif
//
// Uses only Remotion and the ffmpeg that ships with it (`npx remotion ffmpeg`),
// so nothing else needs installing. Intermediate files go to out/ (git-ignored).
// The Pixabay sounds are fetched first if they are missing (scripts/fetch-sounds.mjs);
// the film's music is the manifest's `music` (sounds/manifest.json), or none, and its mix the manifest's `mix`.
'use strict';
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const VIDEO = path.join(__dirname, '..');
const STORE = path.join(VIDEO, '..', 'design', 'store');
const OUT = path.join(VIDEO, 'out');
const FPS = 30;
const LOOP_SECONDS = 7;
const GIF = { width: 960, fps: 15, maxBytes: 3 * 1024 * 1024 };

const run = (args, opts = {}) => execFileSync('npx', args, { cwd: VIDEO, stdio: opts.quiet ? 'pipe' : 'inherit', encoding: 'utf8' });
const remotion = (...args) => run(['remotion', ...args, '--log=warn']);
const ffmpeg = (...args) => run(['remotion', 'ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', ...args]);
const rel = f => path.relative(path.join(VIDEO, '..'), f);
const { mixPremium, muxPlain } = require('./loudness.cjs');
const MANIFEST = JSON.parse(fs.readFileSync(path.join(VIDEO, 'sounds', 'manifest.json'), 'utf8'));
const size = f => `${(fs.statSync(f).size / 1024 / 1024).toFixed(2)} MB`;
// The film's length comes from its composition (src/film/Film.tsx sums the cut list).
let filmFrames = null;
function filmFramesOf() {
  if (filmFrames) return filmFrames;
  const list = run(['remotion', 'compositions'], { quiet: true });
  const m = list.match(/^ByteFilm\s+\d+\s+\d+x\d+\s+(\d+)/m);
  if (!m) throw new Error('ByteFilm not found in `remotion compositions`');
  return (filmFrames = Number(m[1]));
}

function film() {
  const seconds = (filmFramesOf() / FPS).toFixed(3);
  const music = MANIFEST.music ?? null;
  const raw = path.join(OUT, 'film-raw.mp4');
  const fx = path.join(OUT, 'film-fx.wav'), mu = path.join(OUT, 'film-music.wav'), mst = path.join(OUT, 'film-master.wav');
  const dest = path.join(STORE, 'film', 'byte-launch-1080p.mp4');
  // The picture. bt709 makes Remotion tag the stream yuv420p (tv range); without it
  // the JPEG frames come out as full-range yuvj420p, which some players mishandle.
  remotion('render', 'ByteFilm', raw, '--codec=h264', '--crf=18', '--pixel-format=yuv420p', '--color-space=bt709', '--muted');
  // The sound: effects, the mini player whoosh and music as stems, mixed at the manifest's fixed gain (scripts/loudness.cjs mixPremium).
  execFileSync(process.execPath, [path.join(__dirname, 'stems.cjs'), fx, ...(music ? [mu, music] : [])], { cwd: VIDEO, stdio: 'inherit' });
  const m = mixPremium({ fx, land: fx.replace(/\.wav$/, '-land.wav'), music: music ? mu : null }, mst, MANIFEST.mix);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const l = muxPlain(raw, mst, seconds, dest);
  console.log(`${rel(dest)}  ${size(dest)}  music: ${music ?? 'none'}, typing: ${MANIFEST.typing}, effects ${MANIFEST.mix.fx}, ending ${MANIFEST.mix.ending}  ${l.I} LUFS, true peak ${l.TP} dBTP (gain ${m.gainDb} dB, limiter ${m.limiterDb} dB)`);
  if (l.TP > -1) throw new Error(`true peak ${l.TP} dBTP is over -1 dBTP`);
}

function poster() {
  const raw = path.join(OUT, 'poster-raw.png');
  const dest = path.join(STORE, 'film', 'poster.png');
  // The end card, last frame. Store images must be RGB with no alpha.
  remotion('still', 'ByteFilm', raw, `--frame=${filmFramesOf() - 1}`, '--image-format=png');
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  ffmpeg('-i', raw, '-pix_fmt', 'rgb24', dest);
  console.log(`${rel(dest)}  ${size(dest)}`);
}

function gif() {
  const raw = path.join(OUT, 'loop-raw.mp4');
  const dest = path.join(STORE, 'readme-hide-shorts.gif');
  // Near-lossless intermediate; the GIF's palette is the real quality limit.
  remotion('render', 'HideShortsLoop', raw, '--codec=h264', '--crf=8', '--pixel-format=yuv420p', '--color-space=bt709', '--muted');
  // One palette for the whole loop (stats_mode=diff favours what moves), then
  // only changed rectangles are re-dithered, which keeps the file small.
  // Remotion's ffmpeg has no fps filter, so -r halves the frame rate on output.
  const filter = `scale=${GIF.width}:-1:flags=lanczos,split[a][b];` +
    `[a]palettegen=max_colors=256:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle`;
  ffmpeg('-i', raw, '-filter_complex', filter, '-r', String(GIF.fps), '-t', String(LOOP_SECONDS), '-loop', '0', dest);
  const bytes = fs.statSync(dest).size;
  console.log(`${rel(dest)}  ${size(dest)}`);
  if (bytes > GIF.maxBytes) throw new Error(`GIF is ${size(dest)}, over the 3 MB budget`);
}

const what = process.argv[2] || 'all';
const jobs = { film, poster, gif };
if (what !== 'all' && !jobs[what]) {
  console.error('Usage: node scripts/render.cjs all | film | poster | gif');
  process.exit(1);
}
fs.mkdirSync(OUT, { recursive: true });
execFileSync(process.execPath, [path.join(__dirname, 'fetch-sounds.mjs')], { cwd: VIDEO, stdio: 'inherit' }); // downloads only what is missing
execFileSync(process.execPath, [path.join(__dirname, 'build-page.cjs')], { cwd: VIDEO, stdio: 'inherit' });
for (const [name, job] of Object.entries(jobs)) if (what === 'all' || what === name) job();
