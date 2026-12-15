// Renders the film's audio as three stems (audio only, 48 kHz WAV) for
// scripts/loudness.cjs: the effects (the film without music, with the manifest's effect set and
// ending, without the mini player whoosh), that whoosh alone (<fx>-land.wav), and the music. Remotion ends each stem at its last sound; loudness.cjs pads.
// The Remotion CLI can't render WAV here (remotion.config.ts sets a CRF), so this
// uses the Node renderer.
//
//   node scripts/stems.cjs <fx.wav> [<music.wav> <music key>]
'use strict';
const path = require('path');
const { bundle } = require('@remotion/bundler');
const { renderMedia, selectComposition } = require('@remotion/renderer');

const VIDEO = path.join(__dirname, '..');
const [fxOut, musicOut, music] = process.argv.slice(2);
if (!fxOut) { console.error('Usage: node scripts/stems.cjs <fx.wav> [<music.wav> <music key>]'); process.exit(1); }

(async () => {
  const serveUrl = await bundle({ entryPoint: path.join(VIDEO, 'src', 'index.ts') });
  const stem = async (inputProps, outputLocation) => {
    const composition = await selectComposition({ serveUrl, id: 'ByteFilm', inputProps });
    await renderMedia({ composition, serveUrl, codec: 'wav', outputLocation, inputProps });
  };
  // The effects as the film plays them (sounds/manifest.json `mix`: effect set and ending), without music.
  const mix = require(path.join(VIDEO, 'sounds', 'manifest.json')).mix || {};
  const fx = { music: null, stem: 'all', fx: mix.fx || 'A', ending: mix.ending || 'fade' };
  // Without the mini player whoosh, then the whoosh alone: the mixer pans it (loudness.cjs mixPremium).
  await stem({ ...fx, skip: 'land' }, path.resolve(fxOut));
  await stem({ ...fx, only: 'land' }, path.resolve(fxOut.replace(/\.wav$/, '-land.wav')));
  if (musicOut && music) await stem({ music, stem: 'music' }, path.resolve(musicOut));
})().catch(e => { console.error(e); process.exit(1); });
