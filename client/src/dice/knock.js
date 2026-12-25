// The sound of dice: single hits cut from real recordings (client/public/dice, CC0), one for each impact
// the physics reports. Every file holds hits of 0.3 s each, sorted from quiet to hard.
export const TABLES = { tisch: 'Holztisch|Wooden table', brett: 'Spielbrett auf dem Tisch|Game board on a table', dielen: 'Holzdielen|Wooden floor' }
export const tableFor = (k) => (Object.hasOwn(TABLES, k || '') ? k : 'tisch')
const SLOT = 0.3, files = new Map()
/** Loads a surface once; a failed try does not block the next one. */
export function loadHits(c, key) {
  if (!files.has(key)) files.set(key, fetch(`/dice/${key}.flac`).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer() }).then(b => c.decodeAudioData(b)).then(buf => ({ buf, n: Math.round(buf.duration / SLOT) })).catch(e => { files.delete(key); throw e }))
  return files.get(key)
}
let before = -1
/**
 * One impact. hit: { f: force 0..1, pan: -1..1, size: radius of the die, die: against another die }, at: time in the audio clock.
 * Quiet impacts take quiet recordings and lose their highs, as on a real table; no hit comes twice in a row.
 */
export function strike(c, out, { buf, n }, { f, pan = 0, size = 1.16, die }, at, level) {
  let i = Math.round(f ** 0.6 * (n - 1) + (Math.random() - 0.5) * n * 0.5); i = Math.max(0, Math.min(n - 1, i)); if (i === before) i = i ? i - 1 : 1; before = i
  const s = c.createBufferSource(), low = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner(); s.buffer = buf
  s.playbackRate.value = (1.16 / size) ** 0.7 * (die ? 1.45 : 1) * (0.95 + Math.random() * 0.1)
  low.type = 'lowpass'; low.Q.value = 0.3; low.frequency.value = 1800 + 14000 * f; g.gain.value = level * (0.05 + 0.95 * f ** 1.25) * (die ? 0.55 : 1); p.pan.value = Math.max(-0.6, Math.min(0.6, pan * 0.6))
  s.connect(low).connect(g).connect(p).connect(out); s.start(at, i * SLOT, SLOT - 0.01)
}
/** Many dice at once add up; this keeps them from distorting. */
export function limiter(c) { const l = c.createDynamicsCompressor(); l.threshold.value = -10; l.knee.value = 8; l.ratio.value = 8; l.attack.value = 0.002; l.release.value = 0.12; l.connect(c.destination); return l }
