// Measuring and mixing the film's audio.
//
// measure(): integrated loudness, true peak and loudness range of a file (the ffmpeg that ships with
// Remotion; its loudnorm filter is EBU R128). mixPremium(): the film's mix from its three stems (see
// below). muxPlain(): the picture plus the mix, AAC, measured. Node only, no particular ffmpeg build.
'use strict';
const { spawnSync } = require('child_process');
const path = require('path');

const VIDEO = path.join(__dirname, '..');
// measure() only reads the report; these are loudnorm's required arguments, not a target.
const TARGET = { I: -16, TP: -1.5, LRA: 11 };

// loudnorm prints its report (JSON) on stderr.
const ffErr = args => {
  const r = spawnSync('npx', ['remotion', 'ffmpeg', '-hide_banner', '-nostdin', ...args], { cwd: VIDEO, encoding: 'utf8', maxBuffer: 64 << 20 });
  if (r.status !== 0) throw new Error(`ffmpeg failed: ${r.stderr.slice(-800)}`);
  return r.stderr;
};
const report = text => {
  const m = text.match(/\{\s*"input_i"[\s\S]*?\}/);
  if (!m) throw new Error('loudnorm report not found');
  return JSON.parse(m[0]);
};

// Integrated loudness (LUFS), true peak (dBTP) and loudness range (LU) of a file's first audio stream.
function measure(file) {
  const j = report(ffErr(['-i', file, '-map', '0:a:0', '-af', `loudnorm=I=${TARGET.I}:TP=${TARGET.TP}:LRA=${TARGET.LRA}:print_format=json`, '-f', 'null', '-']));
  return { I: +j.input_i, TP: +j.input_tp, LRA: +j.input_lra, thresh: +j.input_thresh };
}


const fs = require('fs');
function readWav(file) {
  const b = fs.readFileSync(file);
  let o = 12, fmt = null, data = null;
  while (o + 8 <= b.length) {
    const id = b.toString('ascii', o, o + 4), n = b.readUInt32LE(o + 4);
    if (id === 'fmt ') fmt = { ch: b.readUInt16LE(o + 10), sr: b.readUInt32LE(o + 12), bits: b.readUInt16LE(o + 22) };
    if (id === 'data') { data = b.subarray(o + 8, o + 8 + Math.min(n, b.length - o - 8)); break; }
    o += 8 + n + (n & 1);
  }
  if (!fmt || !data || fmt.bits !== 16) throw new Error(`${file}: expected 16-bit PCM WAV`);
  const pcm = new Int16Array(data.buffer.slice(data.byteOffset, data.byteOffset + (data.length & ~1)));
  const x = new Float32Array(pcm.length);
  for (let i = 0; i < pcm.length; i++) x[i] = pcm[i] / 32768;
  return { ch: fmt.ch, sr: fmt.sr, x };
}
// 24-bit out, so the gain added here doesn't raise the 16-bit floor.
function writeWav24(file, ch, sr, x) {
  const n = x.length, buf = Buffer.alloc(44 + n * 3);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 3, 4); buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(ch, 22); buf.writeUInt32LE(sr, 24);
  buf.writeUInt32LE(sr * ch * 3, 28); buf.writeUInt16LE(ch * 3, 32); buf.writeUInt16LE(24, 34);
  buf.write('data', 36); buf.writeUInt32LE(n * 3, 40);
  for (let i = 0, o = 44; i < n; i++, o += 3) buf.writeIntLE(Math.max(-8388608, Math.min(8388607, Math.round(x[i] * 8388607))), o, 3);
  fs.writeFileSync(file, buf);
}
// Gain, then a lookahead limiter linked across channels: the gain falls at once to keep the loudest
// sample in the next `look` under the ceiling (the signal is delayed by `look`), and recovers exponentially.
function limit(src, ch, sr, gain, ceilingDb = -2.5, releaseS = 0.08) {
  const frames = src.length / ch, look = Math.round(0.005 * sr), rel = Math.exp(-1 / (releaseS * sr)), ceil = 10 ** (ceilingDb / 20);
  const peak = new Float32Array(frames);
  for (let f = 0; f < frames; f++) { let m = 0; for (let c = 0; c < ch; c++) m = Math.max(m, Math.abs(src[f * ch + c] * gain)); peak[f] = m; }
  // Sliding max of peak[f .. f+look] (a monotonic deque).
  const ahead = new Float32Array(frames), dq = new Int32Array(frames); let h = 0, t = 0;
  for (let f = frames - 1; f >= 0; f--) {
    while (t > h && peak[dq[t - 1]] <= peak[f]) t--;
    dq[t++] = f;
    while (dq[h] > f + look) h++;
    ahead[f] = peak[dq[h]];
  }
  const out = new Float32Array(src.length);
  let g = 1, reduced = 0;
  for (let f = 0; f < frames; f++) {
    const want = ahead[f] > ceil ? ceil / ahead[f] : 1;
    g = want < g ? want : 1 - (1 - g) * rel;
    reduced = Math.min(reduced, 20 * Math.log10(g));
    for (let c = 0; c < ch; c++) out[f * ch + c] = src[f * ch + c] * gain * g;
  }
  return { out, maxReductionDb: reduced };
}
// fxWav: the film without music; musicWav: the music alone (or null). Both from Remotion, same length.


// The mixed WAV into the muted picture as it is: AAC at 192k, cut at the film's length, faststart.
function muxPlain(picture, wav, seconds, dest) {
  const r = spawnSync('npx', ['remotion', 'ffmpeg', '-hide_banner', '-loglevel', 'error', '-nostdin', '-y', '-i', picture, '-i', wav,
    '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', '-af', `apad,atrim=0:${seconds},asetpts=N/SR/TB`,
    '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-t', seconds, '-movflags', '+faststart', dest], { cwd: VIDEO, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`ffmpeg failed: ${r.stderr.slice(-800)}`);
  return measure(dest);
}

// ── The premium mix (2026-12-15) ──
// Three stems: the effects without the mini player whoosh, that whoosh alone, and the music.
//  - One small room for every effect, so they sound recorded in one space: a decaying, seeded
//    noise tail (about 0.3 s, a 12 ms pre-delay, 250 Hz-5 kHz) convolved with the effects and
//    mixed `room.wetDb` under them (loudness of the tail against the dry effects).
//  - The whoosh drifts from the centre toward the right (`drift`) as the video flies to the corner.
//  - The music loses its sub rumble (35 Hz high-pass) and 2 dB of its top (8 kHz shelf).
//  - The sum gets the fixed gain and the peak limiter. No bus compressor: the film's peaks are single
//    clicks about 30 dB over its average, so a compressor only grabbed the clicks and made the music
//    dip after each one, without making the film louder (measured 2026-12-15).
// Each step is plain JS, so the render needs no particular ffmpeg build.
function fft(re, im, inv) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = (inv ? 2 : -2) * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ur = re[i + k], ui = im[i + k], j = i + k + len / 2;
        const vr = re[j] * cr - im[j] * ci, vi = re[j] * ci + im[j] * cr;
        re[i + k] = ur + vr; im[i + k] = ui + vi; re[j] = ur - vr; im[j] = ui - vi;
        [cr, ci] = [cr * wr - ci * wi, cr * wi + ci * wr];
      }
    }
  }
  if (inv) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}
// Overlap-add convolution of x with h.
function convolve(x, h) {
  const B = 32768, N = 1 << Math.ceil(Math.log2(B + h.length)), out = new Float32Array(x.length + h.length);
  const hr = new Float64Array(N), hi = new Float64Array(N); hr.set(h); fft(hr, hi, false);
  for (let o = 0; o < x.length; o += B) {
    const re = new Float64Array(N), im = new Float64Array(N); re.set(x.subarray(o, Math.min(x.length, o + B)));
    fft(re, im, false);
    for (let k = 0; k < N; k++) { const r = re[k] * hr[k] - im[k] * hi[k]; im[k] = re[k] * hi[k] + im[k] * hr[k]; re[k] = r; }
    fft(re, im, true);
    for (let k = 0; k < N && o + k < out.length; k++) out[o + k] += re[k];
  }
  return out;
}
// RBJ biquad, in place on one channel of interleaved audio.
function biquad(x, ch, c, sr, type, f0, gainDb = 0, q = Math.SQRT1_2) {
  const w = 2 * Math.PI * f0 / sr, cs = Math.cos(w), al = Math.sin(w) / (2 * q), A = 10 ** (gainDb / 40);
  let b0, b1, b2, a0, a1, a2;
  if (type === 'highpass') { b0 = (1 + cs) / 2; b1 = -(1 + cs); b2 = b0; a0 = 1 + al; a1 = -2 * cs; a2 = 1 - al; }
  else { const s = 2 * Math.sqrt(A) * al; // high shelf
    b0 = A * ((A + 1) + (A - 1) * cs + s); b1 = -2 * A * ((A - 1) + (A + 1) * cs); b2 = A * ((A + 1) + (A - 1) * cs - s);
    a0 = (A + 1) - (A - 1) * cs + s; a1 = 2 * ((A - 1) - (A + 1) * cs); a2 = (A + 1) - (A - 1) * cs - s; }
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = c; i < x.length; i += ch) {
    const v = x[i], y = (b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1; x1 = v; y2 = y1; y1 = y; x[i] = y;
  }
}
function roomIR(sr, ch) {
  let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296) * 2 - 1;
  const pre = Math.round(0.012 * sr), len = Math.round(0.3 * sr), rt60 = 0.32;
  return Array.from({ length: ch }, () => {
    const h = new Float32Array(pre + len);
    for (let i = 0; i < len; i++) h[pre + i] = rnd() * 10 ** (-3 * (i / sr) / rt60) * Math.min(1, i / (0.004 * sr));
    biquad(h, 1, 0, sr, 'highpass', 250); biquad(h, 1, 0, sr, 'shelf', 5000, -12);
    return h;
  });
}
const energy = (x, ch = 1) => { let e = 0; for (let i = 0; i < x.length; i++) e += x[i] * x[i]; return e / (x.length / ch); };
function mixPremium({ fx, land, music }, wavOut, { gainDb, ceilingDb = -1.5, room = { wetDb: -16 }, drift = 0.35 }) {
  const F = readWav(fx), L = land ? readWav(land) : null, M = music ? readWav(music) : null, ch = 2, sr = F.sr;
  if ([F, L, M].some(s => s && (s.ch !== ch || s.sr !== sr))) throw new Error('mixPremium: stems must be 48 kHz stereo');
  const frames = Math.max(...[F, L, M].filter(Boolean).map(s => s.x.length / ch));
  const sum = new Float32Array(frames * ch);
  // Effects, dry, plus the room.
  const mono = new Float32Array(F.x.length / ch); for (let f = 0; f < mono.length; f++) mono[f] = (F.x[2 * f] + F.x[2 * f + 1]) / 2;
  const wet = roomIR(sr, ch).map(h => convolve(mono, h));
  const wetGain = Math.sqrt(energy(mono) / ((energy(wet[0]) + energy(wet[1])) / 2)) * 10 ** (room.wetDb / 20);
  for (let f = 0; f < frames; f++) for (let c = 0; c < ch; c++) sum[f * ch + c] = (F.x[f * ch + c] ?? 0) + (wet[c][f] ?? 0) * wetGain;
  // The whoosh: each burst of sound pans from the centre to `drift` (equal power).
  if (L) {
    const n = L.x.length / ch, w = Math.round(0.01 * sr), lv = new Float32Array(Math.ceil(n / w));
    for (let b = 0; b < lv.length; b++) { let e = 0; for (let f = b * w; f < Math.min(n, (b + 1) * w); f++) e += L.x[2 * f] ** 2 + L.x[2 * f + 1] ** 2; lv[b] = e; }
    const top = Math.max(...lv), on = lv.map(e => e > top * 1e-5);
    for (let b = 0; b < lv.length;) {
      if (!on[b]) { b++; continue; }
      let e = b; while (e < lv.length && (on[e] || on.slice(e, e + 20).some(Boolean))) e++;
      const f0 = b * w, f1 = Math.min(n, e * w);
      for (let f = f0; f < f1; f++) {
        const p = drift * (f - f0) / Math.max(1, f1 - f0), a = (p + 1) * Math.PI / 4;
        const m = (L.x[2 * f] + L.x[2 * f + 1]) / 2;
        sum[2 * f] += m * Math.cos(a) * Math.SQRT2; sum[2 * f + 1] += m * Math.sin(a) * Math.SQRT2;
      }
      b = e;
    }
  }
  // The music, cleaned.
  if (M) {
    const m = Float32Array.from(M.x);
    for (let c = 0; c < ch; c++) { biquad(m, ch, c, sr, 'highpass', 35); biquad(m, ch, c, sr, 'shelf', 8000, -2); }
    for (let i = 0; i < m.length; i++) sum[i] += m[i];
  }
  const g = 10 ** (gainDb / 20); for (let i = 0; i < sum.length; i++) sum[i] *= g;
  const r = limit(sum, ch, sr, 1, ceilingDb, 0.08);
  writeWav24(wavOut, ch, sr, r.out);
  return { gainDb, limiterDb: +r.maxReductionDb.toFixed(2) };
}

module.exports = { measure, mixPremium, muxPlain };
