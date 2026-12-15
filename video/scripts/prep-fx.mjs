// Prepares the film's recorded effects (sounds/manifest.json entries with `hits` or `cut`)
// into public/pixabay/fx/ (git-ignored, like the MP3s they come from). Run after
// scripts/fetch-sounds.mjs.
//
//   node scripts/prep-fx.mjs
//
// Each clip is cut from its recording, folded to mono, cleaned of rumble (80 Hz
// high-pass), optionally low-passed (`lowpass`) or pitched (`semitones`), and given
// short fades so it starts and ends on silence. Nothing is limited or compressed:
// a strike keeps its natural attack. Instead every clip is matched on loudness: its
// loudest 50 ms is brought to -24 dBFS RMS (the click, the sharpest, then peaks at about -3.5 dBFS), so a volume in the film means the same
// thing for every sound.
// A typing recording is levelled as a whole, not strike by strike: its typical letter (the median of
// the letters' loudest 50 ms) goes to -24 dBFS, and every strike keeps its own difference from that,
// held within ±3 dB, so a space bar or Enter still lands a little heavier and the letters vary as a
// real hand does.
//
// Typing strikes are also cut so their click sits 4 ms in (CLICK_AT), which keeps sound and letter in step.
//
// Output: fx/<key>.wav for a `cut`, fx/<key>-<n>.wav for each of a typing entry's `hits` (in order).
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const VIDEO = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(VIDEO, 'public', 'pixabay');
const OUT = path.join(SRC, 'fx');
const manifest = JSON.parse(fs.readFileSync(path.join(VIDEO, 'sounds', 'manifest.json'), 'utf8'));
const SR = 48000;
const TARGET_DB = -24;

// The ffmpeg on PATH if there is one, else the one that ships with Remotion.
const ff = (() => {
  try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); return ['ffmpeg']; } catch { return ['npx', 'remotion', 'ffmpeg']; }
})();

function decode(file, from, to, filters) {
  const args = ['-v', 'error', '-ss', String(from), '-to', String(to), '-i', file, '-ac', '1', '-ar', String(SR), '-af', filters.join(','), '-f', 'f32le', '-'];
  const raw = execFileSync(ff[0], [...ff.slice(1), ...args], { cwd: VIDEO, maxBuffer: 1 << 28 });
  return new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
}

function loudest50ms(x) {
  const w = Math.round(0.05 * SR);
  let best = 0, sum = 0;
  for (let i = 0; i < x.length; i++) {
    sum += x[i] * x[i];
    if (i >= w) sum -= x[i - w] * x[i - w];
    best = Math.max(best, sum / Math.min(i + 1, w));
  }
  return 10 * Math.log10(best + 1e-12);
}

function writeWav(file, x) {
  const pcm = new Int16Array(x.length);
  for (let i = 0; i < x.length; i++) pcm[i] = Math.max(-32768, Math.min(32767, Math.round(x[i] * 32767)));
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length * 2, 4); h.write('WAVEfmt ', 8);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(SR, 24);
  h.writeUInt32LE(SR * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(pcm.length * 2, 40);
  fs.writeFileSync(file, Buffer.concat([h, Buffer.from(pcm.buffer)]));
}

// A keystroke's click is where the strike first reaches a fifth of its peak. Typing clips are
// cut so it sits exactly CLICK_AT into the clip; the film starts each one on its letter's frame.
const CLICK_AT = 0.004;
function alignClick(x) {
  let peak = 0; for (const v of x) peak = Math.max(peak, Math.abs(v));
  let on = 0; while (on < x.length && Math.abs(x[on]) < 0.2 * peak) on++;
  const lead = Math.round(CLICK_AT * SR);
  if (on >= lead) return x.subarray(on - lead);
  const y = new Float32Array(x.length + lead - on); y.set(x, lead - on); return y;
}

function prep(s, from, to, fadeOut, level, align = false) {
  const filters = ['highpass=f=80'];
  if (s.lowpass) filters.push(`lowpass=f=${s.lowpass}`);
  if (s.semitones) {
    const r = 2 ** (s.semitones / 12);
    filters.push(`asetrate=${Math.round(SR * r)}`, `aresample=${SR}`);
  }
  const x = (a => align ? alignClick(a) : a)(decode(path.join(SRC, s.file), from, to, filters));
  const gain = 10 ** (((level ? level(loudest50ms(x)) : TARGET_DB) - loudest50ms(x)) / 20);
  const fin = Math.round(0.002 * SR), fout = Math.round(fadeOut * SR);
  for (let i = 0; i < x.length; i++) x[i] *= gain * Math.min(1, i / fin, (x.length - 1 - i) / fout);
  let peak = 0; for (const v of x) peak = Math.max(peak, Math.abs(v));
  return { x, peakDb: 20 * Math.log10(peak + 1e-12) };
}

fs.mkdirSync(OUT, { recursive: true });
for (const s of manifest.sounds) {
  if (s.cut) {
    const { x, peakDb } = prep(s, s.cut.in, s.cut.out, Math.min(0.3, (s.cut.out - s.cut.in) / 4));
    writeWav(path.join(OUT, `${s.key}.wav`), x);
    console.log(`fx/${s.key}.wav  ${(x.length / SR).toFixed(2)} s  peak ${peakDb.toFixed(1)} dBFS`);
  }
  if (s.kind === 'typing' && s.hits && s.option) {
    const raw = s.hits.map(h => loudest50ms(decode(path.join(SRC, s.file), h.in, h.out, ['highpass=f=80'])));
    const keys = raw.filter((_, i) => s.hits[i].role === 'key').sort((a, b) => a - b);
    const median = keys[Math.floor(keys.length / 2)];
    const level = db => TARGET_DB + Math.max(-3, Math.min(3, db - median));
    const peaks = s.hits.map((h, i) => {
      const { x, peakDb } = prep(s, h.in, h.out, 0.03, level, true);
      writeWav(path.join(OUT, `${s.key}-${i}.wav`), x);
      return peakDb.toFixed(1);
    });
    console.log(`fx/${s.key}-0..${s.hits.length - 1}.wav  ${s.hits.length} hits, peaks ${peaks.join(' ')} dBFS`);
  }
}
