// Audit stills: renders frames of a composition as JPEGs into out/<dir>/.
//
//   node scripts/stills.cjs <dir> <composition> name=seconds [name=seconds ...]
//
// Bundles once. Dev-only (the render-audit loop); nothing here ships.
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const VIDEO = path.join(__dirname, '..');
const [dir, id, ...shots] = process.argv.slice(2);
if (!dir || !id || !shots.length) {
  console.error('Usage: node scripts/stills.cjs <dir> <composition> name=seconds ...');
  process.exit(1);
}

(async () => {
  execFileSync(process.execPath, [path.join(__dirname, 'build-page.cjs')], { cwd: VIDEO, stdio: 'inherit' });
  const { bundle } = require('@remotion/bundler');
  const { renderStill, selectComposition } = require('@remotion/renderer');
  const out = path.join(VIDEO, 'out', dir);
  fs.mkdirSync(out, { recursive: true });
  const serveUrl = await bundle({ entryPoint: path.join(VIDEO, 'src', 'index.ts') });
  const composition = await selectComposition({ serveUrl, id });
  for (const shot of shots) {
    const [name, sec] = shot.split('=');
    const frame = Math.min(composition.durationInFrames - 1, Math.round(Number(sec) * composition.fps));
    await renderStill({ composition, serveUrl, frame, output: path.join(out, `${name}.jpg`), imageFormat: 'jpeg', jpegQuality: 88 });
    console.log(`${name}  frame ${frame}`);
  }
})().catch(e => { console.error(e); process.exit(1); });
