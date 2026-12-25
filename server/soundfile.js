// Turns a studio WAV into something a table can load quickly: even loudness,
// a seam that cannot be heard for ambience, and MP3 instead of 20 MB of samples.
import { availableParallelism } from 'node:os'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { Mp3Encoder } from '@breezystack/lamejs'

/** Looping MP3s carry this many seconds of their own beginning at the end, so the player can loop inside the file (see Loop in client/src/audio.js). */
export const TAIL = 0.5, LONG = 150 // longer files are streamed and need no tail

/** Bytes per second of a WAV, from its beginning; 0 if it is none. */
export const wavRate = (b) => { if (b.length < 44 || b.toString('latin1', 0, 4) !== 'RIFF') return 0; const p = b.indexOf('fmt ', 12, 'latin1'); return p > 0 && p + 20 <= b.length ? b.readUInt32LE(p + 16) : 0 }
export function readWav(b) {
  if (b.length < 44 || b.toString('latin1', 0, 4) !== 'RIFF' || b.toString('latin1', 8, 12) !== 'WAVE') return null
  let f, d
  for (let p = 12; p + 8 <= b.length;) { const id = b.toString('latin1', p, p + 4), n = b.readUInt32LE(p + 4), at = p + 8; if (id === 'fmt ') f = { fmt: b.readUInt16LE(at), ch: b.readUInt16LE(at + 2), rate: b.readUInt32LE(at + 4), bits: b.readUInt16LE(at + 14), sub: n >= 26 ? b.readUInt16LE(at + 24) : 0 }; else if (id === 'data') { d = b.subarray(at, Math.min(b.length, at + n)); break } p = at + n + (n & 1) }
  if (!f || !d || !f.ch) return null
  const kind = f.fmt === 0xfffe ? f.sub : f.fmt, w = f.bits / 8, step = w * f.ch, n = Math.floor(d.length / step)
  const get = kind === 3 && w === 4 ? (o) => d.readFloatLE(o) : kind !== 1 ? null : { 1: (o) => (d[o] - 128) / 128, 2: (o) => d.readInt16LE(o) / 32768, 3: (o) => d.readIntLE(o, 3) / 8388608, 4: (o) => d.readInt32LE(o) / 2147483648 }[w]
  if (!get || !n) return null
  return { rate: f.rate, ch: Array.from({ length: Math.min(2, f.ch) }, (_, c) => { const x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = get(i * step + c * w); return x }) }
}
/** 88.2 kHz and more down to what MP3 knows, with a low-pass so nothing folds back. */
function slower({ rate, ch }) {
  const k = Math.ceil(rate / 48000); if (k < 2) return { rate, ch }
  const m = 16 * k, h = Array.from({ length: 2 * m + 1 }, (_, i) => { const x = (i - m) / k; return (x ? Math.sin(Math.PI * x * 0.92) / (Math.PI * x) : 0.92) * (0.5 + 0.5 * Math.cos((Math.PI * (i - m)) / (m + 1))) }), sum = h.reduce((a, b) => a + b)
  return { rate: rate / k, ch: ch.map(x => { const o = new Float32Array(Math.floor(x.length / k)); for (let i = 0; i < o.length; i++) { let s = 0; for (let j = 0; j < h.length; j++) s += (x[i * k + j - m] || 0) * h[j]; o[i] = s / sum } return o }) }
}
/** Blend the end into the beginning. */
const seam = (x, n) => { const o = x.slice(n); for (let i = 0; i < n; i++) { const a = (i / n) * (Math.PI / 2); o[o.length - n + i] = o[o.length - n + i] * Math.cos(a) + x[i] * Math.sin(a) } return o }

/** Returns { data, dur, ext } or null if the file is not a WAV this can read. `gain` in dB; `loop`: 'ready' (already seamless) or 'make'; `cut`: the file goes on, so the end needs care. */
export function convert(buf, { gain = 0, loop, cut } = {}) {
  let w = readWav(buf); if (!w) return null
  let { rate, ch } = slower(w); if (![32000, 44100, 48000, 22050, 24000, 16000].includes(rate)) return null
  if (cut && loop) loop = 'make'; else if (cut) { const n = Math.min(ch[0].length, rate * 6); for (const x of ch) for (let i = 1; i <= n; i++) x[x.length - i] *= i / n }
  if (loop === 'make' && ch[0].length > rate * 8) ch = ch.map(x => seam(x, rate * 2))
  const dur = ch[0].length / rate, tail = !!loop && dur <= LONG; if (tail) ch = ch.map(x => { const n = Math.min(x.length, Math.round(rate * TAIL)), o = new Float32Array(x.length + n); o.set(x); o.set(x.subarray(0, n), x.length); return o })
  const g = 10 ** (gain / 20) * 32767, pcm = ch.map(x => Int16Array.from(x, v => Math.max(-32768, Math.min(32767, Math.round(v * g)))))
  const enc = new Mp3Encoder(pcm.length, rate, pcm.length > 1 ? 192 : 128), out = [], N = 1152 * 20
  for (let i = 0; i < pcm[0].length; i += N) out.push(Buffer.from(enc.encodeBuffer(...pcm.map(x => x.subarray(i, i + N)))))
  out.push(Buffer.from(enc.flush())); return { data: Buffer.concat(out), dur, tail, ext: 'mp3' }
}
const THREADS = Math.max(1, availableParallelism() - 1), ROOM = 120 * 1048576, queue = []; let jobs = 0, held = 0
const next = () => { while (queue.length && (!jobs || (jobs < THREADS && held + queue[0].buf.length <= ROOM))) { const { buf, opt, ok, no } = queue.shift(); jobs++; held += buf.length; aside(buf, opt).then(ok, no).finally(() => { jobs--; held -= buf.length; next() }) } }
/** The same in a thread of its own: a long file takes seconds, and the tables must not wait for it. Several run at once, limited by processor and memory. */
export const convertAside = (buf, opt) => new Promise((ok, no) => { queue.push({ buf, opt, ok, no }); next() })
const aside = (buf, opt) => new Promise((ok, no) => { const w = new Worker(new URL(import.meta.url), { workerData: { soundfile: true, buf, opt } }); w.once('message', r => ok(r && { ...r, data: Buffer.from(r.data) })); w.once('error', no); w.once('exit', c => c && no(new Error('soundfile ' + c))) })
if (!isMainThread && workerData?.soundfile) parentPort.postMessage(convert(Buffer.from(workerData.buf), workerData.opt))
