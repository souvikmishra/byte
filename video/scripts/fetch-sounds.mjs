// Downloads the film's Pixabay sounds (sounds/manifest.json) into public/pixabay/,
// which is git-ignored: the Pixabay Content License forbids redistributing the
// files as they are, so they never go in the repo. Mixing them into the rendered
// film is allowed (a derivative work).
//
//   node scripts/fetch-sounds.mjs            # download what is missing, cut the typing hits
//   node scripts/fetch-sounds.mjs --force    # download everything again
//
// Pixabay's pages answer 403 to scripts, but the CDN files download with a
// browser User-Agent and a pixabay.com Referer, no login. Node stdlib only.
//
// The typing source's single key hits (manifest `hits`, seconds in the file) are
// cut into public/pixabay/hits/<key>-<n>.wav: the MP3 is decoded once with the
// ffmpeg that ships with Remotion, then each hit is sliced here:
//   - folded to mono (the recording's right channel runs about 10 dB hot),
//   - its transient shaved by up to 6 dB (a 1 ms lookahead peak limiter with a
//     20 ms release), so a strike's peak sits closer to its body and the film can
//     reach -16 LUFS without the keys pushing past -1 dBTP,
//   - its peak normalised to -12 dBFS (`gain` in the manifest then scales it),
//   - with a 2 ms fade in and an 8 ms fade out, so it starts and ends on silence.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const VIDEO = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(VIDEO, 'public', 'pixabay');
const HITS = path.join(DIR, 'hits');
const manifest = JSON.parse(fs.readFileSync(path.join(VIDEO, 'sounds', 'manifest.json'), 'utf8'));
const force = process.argv.includes('--force');
const HEADERS = { 'User-Agent': 'Mozilla/5.0', Referer: 'https://pixabay.com/' };

fs.mkdirSync(HITS, { recursive: true });

for (const s of manifest.sounds) {
  const dest = path.join(DIR, s.file);
  if (!force && fs.existsSync(dest) && fs.statSync(dest).size > 0) continue;
  const res = await fetch(s.cdn, { headers: HEADERS, redirect: 'follow' });
  if (!res.ok) throw new Error(`${s.key}: ${res.status} ${res.statusText} from ${s.cdn}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 1000 || buf.subarray(0, 3).toString() !== 'ID3' && buf[0] !== 0xff) throw new Error(`${s.key}: not an MP3 (${buf.length} bytes)`);
  fs.writeFileSync(dest, buf);
  console.log(`${s.file}  ${(buf.length / 1024).toFixed(0)} KB  (${s.title}, ${s.author})`);
}

// ── The typing hits ──
// A 16-bit PCM WAV reader/writer (ffmpeg's output: RIFF, fmt, then data).
function readWav(file) {
  const b = fs.readFileSync(file);
  let o = 12, fmt = null, data = null;
  while (o + 8 <= b.length) {
    const id = b.toString('ascii', o, o + 4), n = b.readUInt32LE(o + 4);
    if (id === 'fmt ') fmt = { ch: b.readUInt16LE(o + 10), sr: b.readUInt32LE(o + 12), bits: b.readUInt16LE(o + 22) };
    if (id === 'data') { data = b.subarray(o + 8, o + 8 + Math.min(n, b.length - o - 8)); break; }
    o += 8 + n + (n & 1);
  }
  if (!fmt || !data || fmt.bits !== 16) throw new Error(`${file}: expected 16-bit PCM`);
  return { ...fmt, pcm: new Int16Array(data.buffer, data.byteOffset, data.length >> 1) };
}
function writeWav(file, ch, sr, pcm) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length * 2, 4); h.write('WAVEfmt ', 8);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(ch, 22); h.writeUInt32LE(sr, 24);
  h.writeUInt32LE(sr * ch * 2, 28); h.writeUInt16LE(ch * 2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(pcm.length * 2, 40);
  fs.writeFileSync(file, Buffer.concat([h, Buffer.from(pcm.buffer, pcm.byteOffset, pcm.length * 2)]));
}

for (const s of manifest.sounds.filter(x => x.hits?.length)) {
  const want = s.hits.map((_, i) => path.join(HITS, `${s.key}-${i}.wav`));
  if (!force && want.every(f => fs.existsSync(f))) continue;
  const full = path.join(HITS, `${s.key}-full.wav`);
  execFileSync('npx', ['remotion', 'ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-i', path.join(DIR, s.file), '-ac', '2', '-ar', '48000', '-c:a', 'pcm_s16le', full], { cwd: VIDEO, stdio: 'inherit' });
  const w = readWav(full);
  s.hits.forEach((h, i) => {
    const a = Math.round(h.in * w.sr), z = Math.round(h.out * w.sr), n = z - a;
    const mono = new Float32Array(n);
    for (let f = 0; f < n; f++) { let v = 0; for (let c = 0; c < w.ch; c++) v += w.pcm[(a + f) * w.ch + c]; mono[f] = v / w.ch / 32768; }
    let peak = 0; for (const v of mono) peak = Math.max(peak, Math.abs(v));
    // Peak limiter: the gain follows the loudest sample in the next 1 ms down at once, and recovers over 20 ms.
    const thr = peak * 10 ** (-6 / 20), look = Math.round(0.001 * w.sr), rel = Math.exp(-1 / (0.02 * w.sr));
    const lim = new Float32Array(n);
    let g = 1;
    for (let f = 0; f < n; f++) {
      let m = 0; for (let k = f; k < Math.min(n, f + look); k++) m = Math.max(m, Math.abs(mono[k]));
      const want = m > thr ? thr / m : 1;
      g = want < g ? want : 1 - (1 - g) * rel;
      lim[f] = mono[f] * g;
    }
    let p2 = 0; for (const v of lim) p2 = Math.max(p2, Math.abs(v));
    const norm = p2 > 0 ? 10 ** (-12 / 20) / p2 : 1;
    const fin = Math.round(0.002 * w.sr), fout = Math.round(0.008 * w.sr);
    const out = new Int16Array(n * 2);
    for (let f = 0; f < n; f++) {
      const v = Math.round(lim[f] * norm * Math.min(1, f / fin, (n - 1 - f) / fout) * 32767);
      out[f * 2] = v; out[f * 2 + 1] = v;
    }
    writeWav(want[i], 2, w.sr, out);
  });
  fs.unlinkSync(full);
  console.log(`${s.key}: ${s.hits.length} hits cut into public/pixabay/hits/`);
}
