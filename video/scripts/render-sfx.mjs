// Renders the film's sounds from sensory-ui's `soft` pack, offline, into
// public/sfx/. Only needed to remake the WAVs; they are committed.
//
//   git clone https://github.com/shadcn-labs/sensory-ui /path/to/sensory-ui
//   git -C /path/to/sensory-ui checkout d82a67d34d5ab6e86eabf1a196d4ed55e6f3eebb
//   node scripts/render-sfx.mjs /path/to/sensory-ui [role ...]
//
// With roles (e.g. interaction.subtle), only those files are written; the rest
// still render, so the seeded random stream is the same as in a full run.
// CHROME_PATH=<a Chromium or headless shell> uses that browser instead of
// Playwright's own (Remotion's is under node_modules/.remotion/).
//
// Each sound's Web Audio synth runs in Playwright's Chromium (the repo root's
// dev dependency) through an OfflineAudioContext at 48 kHz, with Math.random
// seeded so noise-based sounds repeat. The tail below
// -80 dBFS is trimmed (+20 ms) and the cut gets a 10 ms fade.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const VIDEO = path.join(HERE, '..');
const REPO = path.join(VIDEO, '..');
const OUT = path.join(VIDEO, 'public', 'sfx');
const PACK = 'soft';
// The film uses five of these. All six render, in this order, from one seeded
// random stream, as when the committed WAVs were made (interaction.subtle, the
// pack's keyboard click, was added last so the others' stream is unchanged). A
// re-render matches them in sound and peak, but not byte for byte: Chromium's
// offline render varies the tail under -80 dBFS between runs, which moves the
// (inaudible) trim point.
const ROLES = ['interaction.toggle', 'overlay.collapse', 'notification.success', 'interaction.tap', 'overlay.open', 'interaction.subtle'];
const USED = new Set(['interaction.toggle', 'notification.success', 'interaction.tap', 'overlay.open', 'interaction.subtle']);
const ONLY = new Set(process.argv.slice(3));
const SR = 48000;

const sensory = process.argv[2];
const packs = sensory && path.resolve(sensory, 'components/ui/sensory-ui/sounds/packs');
if (!packs || !fs.existsSync(path.dirname(packs))) {
  console.error('Usage: node scripts/render-sfx.mjs <path to a sensory-ui checkout>');
  process.exit(1);
}

// esbuild comes with Remotion's bundler; Playwright with the repo's dev tooling.
const esbuild = createRequire(path.join(VIDEO, 'package.json'))('esbuild');
const { chromium } = createRequire(path.join(REPO, 'package.json'))('playwright');

const { outputFiles } = await esbuild.build({
  stdin: { contents: `import { soundPacks } from ${JSON.stringify(packs)}; globalThis.SENSORY = { soundPacks };`, resolveDir: sensory, loader: 'ts' },
  bundle: true, write: false, format: 'iife', platform: 'browser', logLevel: 'error',
});
const bundle = outputFiles[0].text;

function wav(chans, sr) {
  const n = chans[0].length, nc = chans.length, buf = Buffer.alloc(44 + n * nc * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * nc * 2, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(nc, 22);
  buf.writeUInt32LE(sr, 24); buf.writeUInt32LE(sr * nc * 2, 28); buf.writeUInt16LE(nc * 2, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(n * nc * 2, 40);
  let o = 44;
  for (let i = 0; i < n; i++) for (let c = 0; c < nc; c++) { const v = Math.max(-1, Math.min(1, chans[c][i])); buf.writeInt16LE(Math.round(v * 32767), o); o += 2; }
  return buf;
}

const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
try {
  const page = await browser.newPage();
  await page.setContent('<!doctype html><title>sfx</title>');
  await page.evaluate(() => { let a = 12345; Math.random = () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; });
  await page.addScriptTag({ content: bundle });
  fs.mkdirSync(OUT, { recursive: true });
  for (const role of ROLES) {
    const chans = await page.evaluate(async ({ pack, role, SR }) => {
      const synth = window.SENSORY.soundPacks[pack]?.[role];
      if (!synth) throw new Error(`${pack} ${role}: not in this sensory-ui checkout`);
      const ctx = new OfflineAudioContext(2, SR * 2.5, SR);
      synth(ctx, { volume: 1, playbackRate: 1, onEnd: () => {} });
      const buf = await ctx.startRendering();
      return [...Array(buf.numberOfChannels)].map((_, c) => Array.from(buf.getChannelData(c)));
    }, { pack: PACK, role, SR });
    let peak = 0, last = 0;
    for (const ch of chans) ch.forEach((v, i) => { const a = Math.abs(v); if (a > peak) peak = a; if (a > 1e-4) last = Math.max(last, i); });
    const end = Math.min(chans[0].length, last + Math.round(SR * 0.02));
    const trimmed = chans.map(ch => Float32Array.from(ch.slice(0, end)));
    const f = Math.min(end, Math.round(SR * 0.01));
    for (const ch of trimmed) for (let i = 0; i < f; i++) ch[end - 1 - i] *= i / f;
    if (!USED.has(role) || (ONLY.size && !ONLY.has(role))) continue;
    const file = `${PACK}-${role}.wav`;
    fs.writeFileSync(path.join(OUT, file), wav(trimmed, SR));
    console.log(`${file}  ${(end / SR * 1000).toFixed(0)} ms  peak ${(20 * Math.log10(peak || 1e-9)).toFixed(1)} dBFS`);
  }
} finally {
  await browser.close();
}
