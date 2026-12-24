// Turns a drawn map into a picture. The context is in cells; the caller sets the scale.
import { isHex, fromAxial, R3 } from '../geo.js'
import { F, grow, hatch, stipple, shake, curve, layersOf, doorEnds, rnd, gridOf, union, textSize, compute } from './geom.js'
import { SYM, TONES, Pen } from './symbols.js'

const TAU = Math.PI * 2
/* -------------------------------------------------------------- colours */
const rgb = (h) => { const n = parseInt((h || '#000000').slice(1, 7), 16); return [n >> 16, (n >> 8) & 255, n & 255] }
export const mix = (a, b, k) => { const p = rgb(a), q = rgb(b); return '#' + p.map((v, i) => Math.round(v + (q[i] - v) * k).toString(16).padStart(2, '0')).join('') }
const lum = (h) => { const [r, g, b] = rgb(h); return (r * 0.3 + g * 0.59 + b * 0.11) / 255 }
const alpha = (h, a) => `rgba(${rgb(h).join()},${a})`
const plain = (h, st) => mix(st.floor || '#ffffff', st.ink, (1 - lum(h)) * 0.42) // for ink-only styles

/* --------------------------------------------------------------- styles */
const BASE = { bg: '#ffffff', bgMat: '', floor: '#ffffff', floorMat: '', ink: '#1d1d1f', wall: 0.11, wallFill: '', hatch: 'lines', hatchColor: '#1d1d1f', hatchSize: 0.95, hatchW: 0.035, shadow: 0, grid: 'line', gridColor: '#1d1d1f', gridAlpha: 0.22, gridAll: false, wobble: 0, mono: false, text: '#1d1d1f' }
export const STYLES = {
  classic: ['Klassisch schraffiert|Classic crosshatch', { wobble: 0.35, mono: true }],
  oldblue: ['Alte Schule, blau|Old-school blue', { bg: '#2f7fb8', ink: '#1f5f92', floor: '#f7fbfd', hatch: 'none', gridColor: '#2f7fb8', gridAlpha: 0.75, wall: 0.06, mono: true, text: '#1f5f92' }],
  parchment: ['Pergament|Parchment', { bg: '#e6d3a8', floor: '#f4e8c9', ink: '#4a331c', hatchColor: '#6d4d2c', gridColor: '#6d4d2c', gridAlpha: 0.28, wobble: 0.5, shadow: 0.25, text: '#4a331c' }],
  stone: ['Steinverlies|Stone dungeon', { bg: '#25272b', bgMat: '', floor: '#b9b3a5', floorMat: 'stone', ink: '#17181a', hatch: 'solid', hatchColor: '#3a3d43', hatchSize: 0.55, wall: 0.2, wallFill: '#6f6c66', gridColor: '#000000', gridAlpha: 0.18, shadow: 0.7, text: '#17181a' }],
  cavern: ['Dunkle Höhle|Dark cavern', { bg: '#1c1916', floor: '#8d7a63', floorMat: 'dirt', ink: '#14100c', hatch: 'lines', hatchColor: '#4b4035', hatchW: 0.05, wall: 0.16, gridColor: '#000000', gridAlpha: 0.16, wobble: 0.8, shadow: 0.8, text: '#f0e4cf' }],
  house: ['Haus und Taverne|House and tavern', { bg: '#7f9c5b', bgMat: 'grass', floor: '#bf9464', floorMat: 'wood', ink: '#2b1d12', hatch: 'none', wall: 0.22, wallFill: '#8b7b69', gridColor: '#000000', gridAlpha: 0.16, shadow: 0.55, text: '#2b1d12' }],
  wild: ['Wildnis|Wilderness', { bg: '#8aa85c', bgMat: 'grass', floor: '#c9b083', floorMat: 'dirt', ink: '#3a3420', hatch: 'none', wall: 0.05, gridColor: '#1c2412', gridAlpha: 0.22, gridAll: true, wobble: 0.6, shadow: 0, text: '#24210f' }],
  winter: ['Winter|Winter', { bg: '#e9f0f4', bgMat: 'snow', floor: '#cfdbe2', floorMat: 'stone', ink: '#33434f', hatch: 'dots', hatchColor: '#8ba0ae', gridColor: '#33434f', gridAlpha: 0.22, gridAll: true, wall: 0.13, shadow: 0.3, text: '#33434f' }],
  desert: ['Wüste|Desert', { bg: '#e2c78f', bgMat: 'sand', floor: '#d3a96a', floorMat: 'tiles', ink: '#5a3917', hatch: 'dots', hatchColor: '#a87b3f', gridColor: '#5a3917', gridAlpha: 0.22, wall: 0.18, wallFill: '#c08d50', shadow: 0.45, text: '#5a3917' }],
  blueprint: ['Blaupause|Blueprint', { bg: '#173f6b', floor: '#1c4a7c', ink: '#dcecff', hatch: 'none', gridColor: '#bcd8f7', gridAlpha: 0.22, gridAll: true, wall: 0.08, mono: true, text: '#eaf4ff' }],
  neon: ['Neon und Beton|Neon and concrete', { bg: '#0c0f16', floor: '#262d3a', floorMat: 'metal', ink: '#38e1d2', hatch: 'rings', hatchColor: '#1d5f6b', hatchSize: 0.6, gridColor: '#38e1d2', gridAlpha: 0.16, wall: 0.09, shadow: 0.6, text: '#ff5fae' }],
  modern: ['Grundriss|Floor plan', { bg: '#f4f5f6', floor: '#ffffff', ink: '#22262b', hatch: 'none', wall: 0.2, gridColor: '#22262b', gridAlpha: 0.12, text: '#22262b' }],
}
export const styleOf = (map) => ({ ...BASE, ...map.style })
export const preset = (k) => ({ ...BASE, ...STYLES[k][1], key: k })

/* ------------------------------------------------------------ materials */
export const MATS = { water: ['Wasser|Water', '#6fb3cf'], lava: ['Lava|Lava', '#e4601f'], swamp: ['Sumpf|Swamp', '#7c8b4c'], ice: ['Eis|Ice', '#c5e3ef'], chasm: ['Abgrund|Chasm', '#1d1b22'], grass: ['Gras|Grass', '#8aa85c'], forest: ['Waldboden|Forest floor', '#6b7f45'], dirt: ['Erde|Dirt', '#a98660'], sand: ['Sand|Sand', '#dcc48d'], snow: ['Schnee|Snow', '#eef3f6'], gravel: ['Schotter|Gravel', '#b6afa3'], cobble: ['Pflaster|Cobbles', '#a7a299'], stone: ['Steinplatten|Flagstones', '#c2bdb2'], tiles: ['Fliesen|Tiles', '#d8d3c5'], wood: ['Dielen|Floorboards', '#b98d5e'], carpet: ['Teppich|Carpet', '#9c3f3f'], metal: ['Metall|Metal', '#8a959c'], asphalt: ['Asphalt|Asphalt', '#55585d'] }
const N = 4 // a tile covers 4 × 4 cells
const tiles = new Map(), canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c }
/** Patterns repeat without a seam: what leaves the tile on one side comes in on the other. */
function tile(mat, base, ink, mono, px) {
  const key = [mat, base, ink, mono, px].join(); let c = tiles.get(key); if (c) return c
  if (tiles.size > 60) tiles.clear()
  c = canvas(N * px, N * px); const x = c.getContext('2d'), r = rnd(mat.length * 977 + mat.charCodeAt(0)), dk = mix(base, mono ? ink : '#000000', mono ? 0.4 : 0.28), lt = mix(base, '#ffffff', 0.3); x.scale(px, px); x.lineCap = x.lineJoin = 'round'
  x.fillStyle = base; x.fillRect(0, 0, N, N)
  const wrap = (cx, cy, s, f) => { for (const i of [-N, 0, N]) for (const j of [-N, 0, N]) if (cx + i > -s && cx + i < N + s && cy + j > -s && cy + j < N + s) { x.save(); x.translate(cx + i, cy + j); f(); x.restore() } }
  const many = (n, s, f) => { for (let i = 0; i < n; i++) { const a = r(), b = r(), q = r(); wrap(r() * N, r() * N, s, () => f(a, b, q)) } }
  const line = (col, w, ...p) => { x.strokeStyle = col; x.lineWidth = w; x.beginPath(); x.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) x.lineTo(p[i], p[i + 1]); x.stroke() }
  const stain = (n, a) => mono || many(n, 1.2, (p, q, s) => { const R = 0.5 + p * 0.6, g = x.createRadialGradient(0, 0, 0, 0, 0, R); g.addColorStop(0, alpha(s > 0.5 ? dk : lt, a * 0.6)); g.addColorStop(1, alpha(s > 0.5 ? dk : lt, 0)); x.fillStyle = g; x.fillRect(-R, -R, 2 * R, 2 * R) })
  if (mat === 'water' || mat === 'swamp') { stain(9, 0.35); many(mono ? 14 : 22, 0.6, (a, b, q) => { const w = 0.16 + a * 0.2; x.strokeStyle = alpha(q > 0.4 ? dk : lt, 0.55); x.lineWidth = 0.028; x.beginPath(); x.moveTo(-w, 0); x.quadraticCurveTo(-w / 2, -0.08, 0, 0); x.quadraticCurveTo(w / 2, 0.08, w, 0); x.stroke() }); if (mat === 'swamp') many(12, 0.3, () => line(dk, 0.03, -0.07, 0.08, -0.03, -0.1, 0, 0.08, 0.05, -0.12)) }
  else if (mat === 'lava') { stain(12, 0.4); many(14, 0.8, (a, b, q) => { x.fillStyle = q > 0.5 ? mix(base, '#ffd23d', 0.65) : mix(base, '#3a0f06', 0.6); x.beginPath(); for (let i = 0; i < 9; i++) { const t = i / 9 * TAU, R = (0.12 + a * 0.24) * (0.7 + 0.3 * Math.sin(i * 3 + b * 9)); x.lineTo(Math.cos(t) * R * 1.4, Math.sin(t) * R) } x.closePath(); x.fill() }) }
  else if (mat === 'ice') { stain(6, 0.5); many(12, 0.9, (a, b) => { const t = a * TAU, l = 0.25 + b * 0.4; line(alpha(dk, 0.55), 0.022, 0, 0, Math.cos(t) * l, Math.sin(t) * l, Math.cos(t + 0.5) * l * 1.4, Math.sin(t + 0.5) * l * 1.4) }) }
  else if (mat === 'chasm') { many(20, 0.6, (a) => { const g = x.createRadialGradient(0, 0, 0, 0, 0, 0.5); g.addColorStop(0, alpha(a > 0.5 ? '#000000' : mix(base, '#ffffff', 0.12), 0.5)); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(-0.5, -0.5, 1, 1) }) }
  else if (mat === 'grass' || mat === 'forest') { stain(14, 0.3); many(mono ? 26 : 90, 0.2, (a, b, q) => line(alpha(q > 0.45 ? dk : lt, 0.75), 0.022, -0.05, 0.04, -0.03 - a * 0.03, -0.06, 0, 0.04, 0.02 + b * 0.03, -0.08, 0.04, 0.04)); if (mat === 'forest') many(40, 0.2, (a, b, q) => { x.rotate(a * TAU); x.fillStyle = mono ? dk : ['#8a5a2c', '#a3742f', '#4c5f2c'][Math.floor(q * 3)]; x.beginPath(); x.ellipse(0, 0, 0.06, 0.03, 0, 0, TAU); x.fill() }) }
  else if (mat === 'sand' || mat === 'dirt' || mat === 'snow' || mat === 'asphalt') { stain(14, mat === 'snow' ? 0.18 : 0.32); many(mono ? 60 : 170, 0.1, (a, b, q) => { x.fillStyle = alpha(q > 0.35 ? dk : lt, mat === 'snow' ? 0.35 : 0.6); x.beginPath(); x.arc(0, 0, 0.01 + a * 0.02, 0, TAU); x.fill() }); if (mat === 'sand' || mat === 'snow') many(7, 0.8, (a) => { x.strokeStyle = alpha(dk, 0.32); x.lineWidth = 0.03; x.beginPath(); x.arc(0, 0.5, 0.6, -2.1 - a * 0.2, -1.1); x.stroke() }); if (mat === 'dirt') many(16, 0.2, (a) => { x.fillStyle = alpha(dk, 0.7); x.beginPath(); x.ellipse(0, 0, 0.035 + a * 0.03, 0.03, a, 0, TAU); x.fill() }) }
  else if (mat === 'gravel' || mat === 'cobble') { const s = mat === 'gravel' ? 0.2 : 0.4, n = N / s; x.fillStyle = dk; x.fillRect(0, 0, N, N); for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const a = r(), b = r(), q = r(); wrap((i + 0.5 + (j % 2 ? 0.25 : -0.25) + (a - 0.5) * 0.25) * s, (j + 0.5 + (b - 0.5) * 0.25) * s, s, () => { x.rotate((q - 0.5) * 0.8); x.fillStyle = mix(base, q > 0.5 ? '#ffffff' : dk, a * 0.3); x.beginPath(); x.roundRect(-s * 0.44, -s * 0.38, s * 0.88, s * 0.76, s * 0.24); x.fill() }) } }
  else if (mat === 'stone') { x.strokeStyle = alpha(dk, 0.8); x.lineWidth = 0.028; for (let j = 0; j < N; j++) { let p = r() * 0.6; const s0 = p; while (p < N + s0 - 0.45) { let w = Math.min(0.7 + r() * 0.9, N + s0 - p); if (N + s0 - p - w < 0.5) w = N + s0 - p; const q = r(), t = r(); for (const o of [0, -N]) { x.fillStyle = mix(base, t > 0.5 ? '#ffffff' : dk, q * (mono ? 0.05 : 0.2)); x.beginPath(); x.roundRect(p + o + 0.015, j + 0.015, w - 0.03, 0.97, 0.06); x.fill(); x.stroke() } p += w } } stain(8, 0.16); many(9, 0.5, (a, b) => line(alpha(dk, 0.6), 0.018, 0, 0, (a - 0.5) * 0.4, 0.14, (b - 0.5) * 0.5, 0.32)) }
  else if (mat === 'tiles') { const s = 0.5; for (let i = 0; i < N / s; i++) for (let j = 0; j < N / s; j++) { x.fillStyle = (i + j) % 2 ? mix(base, dk, 0.4) : base; x.fillRect(i * s, j * s, s, s) } x.strokeStyle = alpha(dk, 0.7); x.lineWidth = 0.02; for (let i = 0; i <= N / s; i++) { x.beginPath(); x.moveTo(i * s, 0); x.lineTo(i * s, N); x.moveTo(0, i * s); x.lineTo(N, i * s); x.stroke() } }
  else if (mat === 'wood') { const s = 0.25; for (let j = 0; j < N / s; j++) { let p = r() * 2; const s0 = p; while (p < N + s0 - 0.01) { let w = Math.min(1.4 + r() * 1.4, N + s0 - p); if (N + s0 - p - w < 0.6) w = N + s0 - p; const q = r(), t = r(); for (const o of [0, -N]) { x.fillStyle = mix(base, t > 0.5 ? '#ffffff' : dk, q * (mono ? 0.06 : 0.35)); x.fillRect(p + o, j * s, w, s); x.strokeStyle = alpha(dk, 0.85); x.lineWidth = 0.018; x.strokeRect(p + o, j * s, w, s); if (!mono) line(alpha(dk, 0.35), 0.012, p + o + 0.15, (j + 0.35 + q * 0.3) * s, p + o + w * 0.8, (j + 0.4 + t * 0.2) * s) } p += w } } }
  else if (mat === 'carpet') { x.strokeStyle = alpha(dk, 0.5); x.lineWidth = 0.02; for (let i = 0; i < N * 2; i++) for (let j = 0; j < N * 2; j++) { const a = i / 2 + 0.25, b = j / 2 + 0.25; x.beginPath(); x.moveTo(a, b - 0.14); x.lineTo(a + 0.14, b); x.lineTo(a, b + 0.14); x.lineTo(a - 0.14, b); x.closePath(); if ((i + j) % 2) { x.fillStyle = alpha(lt, 0.3); x.fill() } x.stroke() } }
  else if (mat === 'metal') { x.lineWidth = 0.025; for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { x.fillStyle = mix(base, r() > 0.5 ? '#ffffff' : dk, r() * 0.12); x.fillRect(i, j, 1, 1); x.strokeStyle = alpha(dk, 0.9); x.strokeRect(i, j, 1, 1); x.fillStyle = alpha(dk, 0.8); for (const p of [0.1, 0.9]) for (const q of [0.1, 0.9]) { x.beginPath(); x.arc(i + p, j + q, 0.022, 0, TAU); x.fill() } } }
  tiles.set(key, c); return c
}
export function matFill(ctx, mat, color, st, scale) {
  const base = color || (st.mono ? (mat === 'chasm' ? st.ink : plain(MATS[mat][1], st)) : MATS[mat][1]), px = scale > 90 ? 128 : scale > 40 ? 64 : 32, p = ctx.createPattern(tile(mat, base, st.ink, st.mono, px), 'repeat'); p.setTransform(new DOMMatrix().scale(1 / px)); return [p, base]
}

/* ---------------------------------------------------------------- paths */
const trace = (P, pts, close) => { pts.forEach(([x, y], i) => (i ? P.lineTo(x, y) : P.moveTo(x, y))); if (close) P.closePath() }
const area = (ps, st, w = 0) => { const P = new Path2D(); for (const p of F(ps)) trace(P, w && st.wobble ? shake(p, st.wobble * 0.05, true, 2.1) : p, true); return P }
const jaw = new WeakMap() // finished Path2D objects, kept as long as the outline they belong to
const keep = (o, k, f) => { let m = jaw.get(o); if (!m) jaw.set(o, (m = {})); return (m[k] ??= f()) }
function gridPath(map) {
  const P = new Path2D(), { w, h } = map, g = gridOf(map.grid)
  if (g.type === 'square') { for (let i = 0; i <= w; i++) { P.moveTo(i, 0); P.lineTo(i, h) } for (let i = 0; i <= h; i++) { P.moveTo(0, i); P.lineTo(w, i) } }
  else if (isHex(g)) { const R = 1 / R3, pt = g.type === 'hexr', a0 = pt ? 30 : 0, n = Math.ceil(Math.max(w, h) * 1.3) + 2; for (let q = -n; q <= n; q++) for (let r = -2; r <= n; r++) { const [x, y] = fromAxial(g, q, r); if (x < -1 || y < -1 || x > w + 1 || y > h + 1) continue; for (let i = 0; i <= 3; i++) { const a = (a0 + i * 60) * Math.PI / 180; P[i ? 'lineTo' : 'moveTo'](x + R * Math.cos(a), y + R * Math.sin(a)) } } }
  return P
}
let gp = {}
const theGrid = (map) => { const k = [map.grid, map.w, map.h].join(); if (gp.k !== k) gp = { k, p: gridPath(map) }; return gp.p }
function drawGrid(c, map, st) {
  if (st.grid === 'none' || map.grid === 'none') return
  c.save(); c.strokeStyle = st.gridColor; c.globalAlpha *= st.gridAlpha
  if (st.grid === 'dots') { c.lineCap = 'round'; c.lineWidth = 0.1; c.setLineDash([0, map.grid === 'square' || !map.grid ? 1 : 1 / R3]) } else { c.lineWidth = 0.028; if (st.grid === 'dash') { c.lineCap = 'butt'; c.setLineDash([0.125, 0.125]); c.lineDashOffset = 0.0625 } }
  if (st.grid === 'dots') c.globalAlpha = Math.min(1, c.globalAlpha * 1.8)
  c.stroke(theGrid(map)); c.restore()
}

/* --------------------------------------------------------------- pieces */
const penFor = (c, st, el, ink = st.ink) => new Pen(c, (k) => { const s = el && SYM[el.t]; let h = k === 'A' ? el?.color || TONES[s?.c || 'pale'] : TONES[k] || k; if (st.mono && !(k === 'A' && el?.color)) h = plain(h, st); return h }, ink, 0.045)
export function drawSymbol(c, el, st) {
  const s = SYM[el.t]; if (!s) return
  c.save(); c.translate(el.x, el.y); c.rotate((el.rot || 0) * Math.PI / 180); if (el.flip) c.scale(-1, 1); c.lineJoin = c.lineCap = 'round'; if (el.alpha != null) c.globalAlpha *= el.alpha
  if (!st.mono && !s.flat && !s.open) { // only the shadow is drawn: the shape that casts it lies far outside the picture
    const m = c.getTransform(), k = Math.hypot(m.a, m.b), far = 2e4; c.save(); c.shadowColor = 'rgba(0,0,0,.42)'; c.shadowBlur = 0.16 * k; c.shadowOffsetX = far + 0.05 * k; c.shadowOffsetY = 0.07 * k; c.setTransform(m.a, m.b, m.c, m.d, m.e - far, m.f); c.fillStyle = '#000'; c.beginPath(); c.roundRect(-el.w * 0.42, -el.h * 0.42, el.w * 0.84, el.h * 0.84, Math.min(el.w, el.h) * 0.3); c.fill(); c.restore()
  }
  // pieces keep their line width, whatever their size
  s.draw(penFor(c, st, el, s.tint && el.color ? el.color : st.ink), el.w / 2, el.h / 2); c.restore()
}
function drawDoor(c, d, st, mode) {
  const t = Math.max(0.1, st.wall), w = d.w, gm = mode !== 'player', ink = st.ink
  c.save(); c.translate(d.x, d.y); c.rotate((d.rot || 0) * Math.PI / 180); c.lineJoin = c.lineCap = 'butt'
  if (d.t === 'secret') { if (mode !== 'gm') wallLine(c, [[-w / 2, 0], [w / 2, 0]], st); if (gm) { c.rotate(-(d.rot || 0) * Math.PI / 180); c.fillStyle = '#7d5bd0'; c.beginPath(); c.arc(0, 0, 0.27, 0, TAU); c.fill(); c.fillStyle = '#fff'; c.font = '700 0.42px "Bricolage Grotesque Variable",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('S', 0, 0.02) } c.restore(); return }
  if (mode === 'gm') { if (d.lock) keyhole(c, d); c.restore(); return }
  const p = penFor(c, st, null), leaf = d.color || (st.mono ? st.floor : TONES.wood)
  c.fillStyle = st.floor; c.fillRect(-w / 2 + 0.02, -t / 2 - 0.035, w - 0.04, t + 0.07)
  const jamb = () => { c.fillStyle = ink; for (const x of [-w / 2, w / 2 - 0.1]) c.fillRect(x, -t / 2 - 0.07, 0.1, t + 0.14) }
  if (d.t === 'door') { p.r(-w / 2 + 0.1, -0.13, w - 0.2, 0.26, leaf); jamb() }
  else if (d.t === 'double') { p.r(-w / 2 + 0.1, -0.13, w / 2 - 0.1, 0.26, leaf).r(0, -0.13, w / 2 - 0.1, 0.26, leaf).dot(-0.09, 0, 0.035).dot(0.09, 0, 0.035); jamb() }
  else if (d.t === 'bars') { p.l(-w / 2, 0, w / 2, 0); const n = Math.max(3, Math.round(w * 5)); for (let i = 0; i < n; i++) p.dot(-w / 2 + (i + 0.5) * w / n, 0, 0.055); jamb() }
  else if (d.t === 'window') { p.r(-w / 2 + 0.05, -t / 2, w - 0.1, t, st.mono ? st.floor : TONES.glass).thin(0.7).l(-w / 2 + 0.05, 0, w / 2 - 0.05, 0); jamb() }
  else if (d.t === 'curtain') { c.beginPath(); const n = Math.max(3, Math.round(w * 4)); c.moveTo(-w / 2, 0); for (let i = 0; i < n; i++) c.quadraticCurveTo(-w / 2 + (i + 0.5) * w / n, i % 2 ? 0.22 : -0.22, -w / 2 + (i + 1) * w / n, 0); c.lineCap = 'round'; c.strokeStyle = ink; c.lineWidth = 0.15; c.stroke(); c.strokeStyle = d.color || (st.mono ? st.floor : TONES.cloth); c.lineWidth = 0.075; c.stroke() }
  else if (d.t === 'arch') { jamb(); c.setLineDash([0.1, 0.08]); p.thin(0.7).l(-w / 2 + 0.1, 0, w / 2 - 0.1, 0); c.setLineDash([]) }
  if (d.lock && mode === 'edit') keyhole(c, d); c.restore()
}
const keyhole = (c, d) => { c.save(); c.rotate(-(d.rot || 0) * Math.PI / 180); c.translate(d.rot % 180 ? 0.32 : 0, d.rot % 180 ? 0 : -0.32); c.fillStyle = '#7d5bd0'; c.beginPath(); c.arc(0, 0, 0.17, 0, TAU); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc(0, -0.035, 0.055, 0, TAU); c.fill(); c.fillRect(-0.025, -0.03, 0.05, 0.13); c.restore() }
function wallLine(c, pts, st, closed) { const P = new Path2D(); trace(P, st.wobble ? shake(pts, st.wobble * 0.05, !!closed, 2.1) : pts, closed); strokeWall(c, P, st, 'butt') }
function strokeWall(c, P, st, cap = 'round') {
  c.lineJoin = 'miter'; c.miterLimit = 3; c.lineCap = cap; c.strokeStyle = st.ink; c.lineWidth = st.wall; c.stroke(P)
  if (st.wallFill && st.wall > 0.08) { c.strokeStyle = st.wallFill; c.lineWidth = st.wall - 0.07; c.stroke(P) }
}
export const FONTS = { text: '"Bricolage Grotesque Variable",sans-serif', serif: 'Georgia,"Times New Roman",serif', hand: '"Segoe Print","Bradley Hand","Marker Felt",cursive' }
function drawText(c, e, st) {
  const ls = String(e.text || '').split('\n'), s = e.size, [w, h] = textSize(e); c.save(); c.translate(e.x, e.y); c.rotate((e.rot || 0) * Math.PI / 180); c.textAlign = 'center'; c.textBaseline = 'middle'
  // canvas fonts below one pixel are unreliable, so set the type large and scale it down
  const k = s / 40; c.scale(k, k); c.font = `650 40px ${FONTS[e.font || 'text'] || FONTS.text}`
  if (e.plate) { const m = Math.max(...ls.map(l => c.measureText(l).width)) + 24; c.fillStyle = st.floor; c.strokeStyle = st.ink; c.lineWidth = 2.5; c.beginPath(); c.roundRect(-m / 2, -h / k / 2, m, h / k, 8); c.fill(); c.stroke() } else { c.strokeStyle = lum(e.color || st.text) > 0.5 ? 'rgba(0,0,0,.65)' : 'rgba(255,255,255,.75)'; c.lineWidth = 7; c.lineJoin = 'round'; ls.forEach((l, i) => c.strokeText(l, 0, (i - (ls.length - 1) / 2) * 48)) }
  c.fillStyle = e.color || (e.plate ? st.ink : st.text); ls.forEach((l, i) => c.fillText(l, 0, (i - (ls.length - 1) / 2) * 48 + 2)); c.restore()
}
function drawImg(c, e, img) { if (!img) return; c.save(); c.translate(e.x, e.y); c.rotate((e.rot || 0) * Math.PI / 180); if (e.flip) c.scale(-1, 1); c.globalAlpha *= e.alpha ?? 1; c.imageSmoothingQuality = 'high'; c.drawImage(img, -e.w / 2, -e.h / 2, e.w, e.h); c.restore() }

/** Hidden elements: `gm` on the element or its layer. */
const secret = (l, e) => !!(l.gm || e.gm)
export const hasSecrets = (map) => { const ls = layersOf(map).filter(l => l.on !== false), by = new Map(ls.map(l => [l.id, l])); return map.els.some(e => { const l = by.get(e.l) || ls[0]; return l && e.k !== 'light' && (secret(l, e) || (e.k === 'door' && (e.t === 'secret' || e.lock))) }) }

/**
 * mode: 'edit' everything, 'player' what everyone may see, 'gm' only the secrets, on a transparent background.
 * scale: pixels per cell. img(ref): a loaded image or null.
 */
export function paint(c, map, comp, { mode = 'edit', scale = 64, img = () => null } = {}) {
  const st = styleOf(map), { w, h } = map, see = comp.filter(x => x.l.on !== false && (mode === 'edit' || (mode === 'gm') === !!x.l.gm || mode === 'gm')), want = (l, e) => mode === 'edit' || secret(l, e) === (mode === 'gm')
  c.save(); c.beginPath(); c.rect(0, 0, w, h); c.clip()
  const full = mode !== 'gm'
  if (full) {
    c.fillStyle = st.bg; c.fillRect(0, 0, w, h); if (st.bgMat && MATS[st.bgMat]) { c.fillStyle = matFill(c, st.bgMat, st.bg, st, scale)[0]; c.fillRect(0, 0, w, h) }
    for (const x of see) for (const e of x.els) if (e.k === 'img' && e.under && want(x.l, e) && (mode === 'edit' || !e.trace)) drawImg(c, e, img(e.ref))
  }
  const terrain = (x, clip) => { for (const m of x.mats) if (m.clip === clip && m.paths.length && MATS[m.mat]) { const P = keep(m.paths, 'a' + st.wobble, () => area(m.paths, st, 1)), [f, base] = matFill(c, m.mat, m.color, st, scale), edge = mix(base, st.ink, 0.62); c.fillStyle = f; c.fill(P); c.lineJoin = 'round'
    if (['water', 'swamp', 'lava', 'ice', 'chasm', 'snow'].includes(m.mat)) { c.save(); c.clip(P); for (const [d, a] of [[0.16, 0.5], [0.34, 0.25]]) { c.strokeStyle = alpha(m.mat === 'chasm' ? '#8d8894' : edge, a); c.lineWidth = 0.03; c.stroke(keep(m.paths, 'r' + d, () => area(grow(m.paths, -d), st))) } c.restore() }
    c.strokeStyle = alpha(m.mat === 'chasm' ? st.ink : edge, ['grass', 'forest', 'dirt', 'sand', 'snow', 'gravel'].includes(m.mat) ? 0.4 : 0.9); c.lineWidth = m.mat === 'chasm' ? 0.08 : 0.045; c.stroke(P); if (m.mat === 'carpet') { c.lineWidth = 0.03; c.stroke(keep(m.paths, 'b', () => area(grow(m.paths, -0.12, false), st))) } } }
  if (full) for (const x of see) terrain(x, false)
  if (full) {
    const walled = see.filter(x => x.l.walls !== false && x.floor.length)
    if (st.hatch !== 'none' && walled.length) {
      const all = walled.length === 1 ? walled[0].floor : keep(walled[0].floor, 'u' + walled.length + walled.map(x => x.floor.length).join(), () => walled.reduce((a, x) => union(a, x.floor), [])), k = `${st.hatch}|${st.hatchSize}|${w}|${h}`
      c.fillStyle = c.strokeStyle = st.hatchColor; c.lineCap = 'round'; c.lineWidth = st.hatchW; c.lineJoin = 'round'
      if (st.hatch === 'lines') c.stroke(keep(all, k, () => { const P = new Path2D(), n = hatch(all, st.hatchSize, w, h); for (let i = 0; i < n.length; i += 4) { P.moveTo(n[i], n[i + 1]); P.lineTo(n[i + 2], n[i + 3]) } return P }))
      else if (st.hatch === 'dots') c.fill(keep(all, k, () => { const P = new Path2D(), n = stipple(all, st.hatchSize, w, h); for (let i = 0; i < n.length; i += 3) { P.moveTo(n[i] + n[i + 2], n[i + 1]); P.arc(n[i], n[i + 1], n[i + 2], 0, TAU) } return P }))
      else if (st.hatch === 'solid') c.fill(keep(all, k + st.wobble, () => area(grow(all, st.hatchSize), st, 1)))
      else if (st.hatch === 'rings') for (let i = 1; i <= 3; i++) { c.globalAlpha = 1.15 - i * 0.28; c.stroke(keep(all, k + i, () => area(grow(all, st.hatchSize * i / 3), st, 1))) } c.globalAlpha = 1
    }
    if (st.gridAll) drawGrid(c, map, st)
  }
  for (const x of see) {
    const l = x.l, body = mode === 'edit' || !!l.gm === (mode === 'gm')
    if (body) {
      if (mode === 'gm') terrain(x, false)
      if (x.floor.length) {
        const P = keep(x.floor, 'f' + st.wobble, () => area(x.floor, st, 1)), fl = l.color || st.floor
        c.fillStyle = fl; c.fill(P); if (st.floorMat && MATS[st.floorMat]) { c.fillStyle = matFill(c, st.floorMat, fl, st, scale)[0]; c.fill(P) }
        c.save(); c.clip(P); terrain(x, true); drawGrid(c, map, st)
        if (st.shadow > 0 && l.walls !== false) { c.lineJoin = 'round'; c.strokeStyle = '#000'; c.translate(0.07, 0.09); for (const [q, a] of [[0.62, 0.1], [0.42, 0.12], [0.24, 0.14]]) { c.globalAlpha = a * st.shadow * 1.6; c.lineWidth = st.wall + q; c.stroke(P) } }
        c.restore(); if (l.walls !== false) strokeWall(c, P, st)
      } else if (x.mats.some(m => m.clip)) { c.save(); c.globalAlpha *= mode === 'edit' ? 0.5 : 1; terrain(x, true); c.restore() }
    }
    const ws = x.els.filter(e => e.k === 'wall' && want(l, e)); for (const e of ws) wallLine(c, e.smooth ? curve(e.pts, e.closed) : e.pts, st, e.closed)
    const flat = x.els.filter(e => (e.k === 'obj' || (e.k === 'img' && !e.under && (mode === 'edit' || !e.trace))) && want(l, e)), one = (e) => { if (e.k === 'img') drawImg(c, e, img(e.ref)); else drawSymbol(c, e, st); if (mode === 'edit' && secret(l, e)) mark(c, e) }
    for (const e of flat) if (SYM[e.t]?.flat) one(e)
    for (const e of x.els) if (e.k === 'door') { if (mode === 'gm') { if (secret(l, e)) drawDoor(c, e, st, 'edit'); else if (e.t === 'secret' || e.lock) drawDoor(c, e, st, 'gm') } else if (mode === 'edit' || !secret(l, e)) drawDoor(c, e, st, mode) }
    for (const e of flat) if (!SYM[e.t]?.flat) one(e)
    for (const e of x.els) if (e.k === 'text' && want(l, e)) { drawText(c, e, st); if (mode === 'edit' && secret(l, e)) mark(c, { ...e, w: textSize(e)[0], h: textSize(e)[1] }) }
  }
  c.restore()
}
/** In the editor, things only the GM will see carry a violet frame. */
const mark = (c, e) => { c.save(); c.translate(e.x, e.y); c.rotate((e.rot || 0) * Math.PI / 180); c.strokeStyle = '#9a78f0'; c.lineWidth = 0.05; c.setLineDash([0.14, 0.1]); c.strokeRect(-e.w / 2 - 0.05, -e.h / 2 - 0.05, e.w + 0.1, e.h + 0.1); c.restore() }

/** The finished map as a canvas. */
export function picture(map, { mode = 'player', scale = 64, img, comp = compute(map, {}) } = {}) { const c = canvas(Math.round(map.w * scale), Math.round(map.h * scale)), x = c.getContext('2d'); x.scale(scale, scale); paint(x, map, comp, { mode, scale, img }); return c }
export function symbolIcon(t, px = 48, st = preset('modern'), color) { const s = SYM[t], c = canvas(px, px), x = c.getContext('2d'), k = px * 0.86 / Math.max(s.w, s.h); x.translate(px / 2, px / 2); x.scale(k, k); drawSymbol(x, { t, x: 0, y: 0, w: s.w, h: s.h, rot: 0, color }, st); return c.toDataURL() }
export function matIcon(mat, px = 40, st = preset('modern'), color) { const c = canvas(px, px), x = c.getContext('2d'); x.scale(px / 2, px / 2); x.fillStyle = matFill(x, mat, color, st, 32)[0]; x.fillRect(0, 0, 2, 2); return c.toDataURL() }
export { doorEnds }
