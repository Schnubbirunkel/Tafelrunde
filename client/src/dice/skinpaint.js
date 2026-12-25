// Paints the pictures of the dice: one for the colours, one with height, roughness and metal
// in red, green and blue, and for glowing numbers one with the light. All drawn in code.
import { SKINS, FONTS, palette, rgba, mix, contrast } from './skins.js'

/** The look needs its font before anything is painted; without it the numbers come in a standard font. */
export const loadFont = (key) => Promise.race([document.fonts.load(FONTS[SKINS[key].font], '0123456789').catch(() => {}), new Promise(r => setTimeout(r, 1500))])
const random = (s) => () => { s = (s + 0x6d2b79f5) | 0; let x = Math.imul(s ^ (s >>> 15), 1 | s); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296 }
const surf = (height, [rough, metal]) => `rgb(${Math.round(height * 255)},${Math.round(rough * 255)},${Math.round(metal * 255)})`
const FLAT = 0.8

/* Patterns: x colours, h height/roughness/metal, W size of the picture, C size of one face, p palette, r random, s skin */
const both = (x, h, f) => { f(x); f(h) }
function curve(c, pts) { c.beginPath(); c.moveTo(...pts[0]); for (let i = 1; i < pts.length - 1; i++) { const [a, b] = pts[i], [d, e] = pts[i + 1]; c.quadraticCurveTo(a, b, (a + d) / 2, (b + e) / 2) } c.stroke() }
function clouds(x, W, C, colors, r, n = 5) { for (let i = 0; i < n * (W / C) ** 2; i++) { const a = r() * W, b = r() * W, R = C * (0.2 + r() * 0.5), g = x.createRadialGradient(a, b, 0, a, b, R), c = colors[i % colors.length]; g.addColorStop(0, rgba(c, 0.5)); g.addColorStop(1, rgba(c, 0)); x.fillStyle = g; x.fillRect(a - R, b - R, 2 * R, 2 * R) } }
/** a jagged line that branches */
function crack(x, a, b, dir, len, r, w, out = []) { x.lineWidth = w; x.beginPath(); x.moveTo(a, b); for (let i = 0; i < 6; i++) { dir += (r() - 0.5) * 1.1; a += Math.cos(dir) * len / 6; b += Math.sin(dir) * len / 6; x.lineTo(a, b); if (w > 1.2 && r() < 0.4) out.push([a, b, dir + (r() < 0.5 ? 0.8 : -0.8), len * 0.5, w * 0.55]) } x.stroke(); out.splice(0).forEach(o => crack(x, o[0], o[1], o[2], o[3], r, o[4])) }
const PATTERNS = {
  scales(x, h, W, C, p, r, s) {
    const R = C / 6.5, bright = mix(p.base, '#ffffff', 0.16)
    for (let j = Math.ceil(W / R) + 1; j >= -1; j--) for (let i = -1; i <= W / R / 1.6 + 1; i++) {
      const a = (i + (j % 2 ? 0.5 : 0)) * R * 1.6, b = j * R * 0.8, g = x.createRadialGradient(a, b - R * 0.1, R * 0.1, a, b, R)
      g.addColorStop(0, r() < 0.12 ? mix(bright, p.trim, 0.25) : bright); g.addColorStop(0.75, p.base); g.addColorStop(1, p.alt); x.fillStyle = g; x.beginPath(); x.arc(a, b, R, 0, 7); x.fill()
      h.fillStyle = surf(0.5, s.surf); h.beginPath(); h.arc(a, b, R, 0, 7); h.fill(); h.fillStyle = surf(FLAT, s.surf); h.beginPath(); h.arc(a, b - R * 0.08, R * 0.86, 0, 7); h.fill()
    }
  },
  wood(x, h, W, C, p, r, s) {
    for (let y = -C; y < W + C; y += C / 26) { const dark = r(), w = 0.6 + r() * C / 45, a = C * 0.05, f = r() * 6, pts = Array.from({ length: 24 }, (_, i) => [i * W / 22, y + Math.sin(i * 0.9 + y / C * 2.2) * a + Math.sin(i * 0.37 + f * 0.1) * a]); x.strokeStyle = rgba(dark > 0.25 ? p.alt : mix(p.base, '#ffffff', 0.25), 0.2 + dark * 0.45); h.strokeStyle = surf(0.62, [s.surf[0] + 0.15, 0]); both(x, h, c => { c.lineWidth = w; curve(c, pts) }) }
    for (let i = 0; i < (W / C) ** 2 / 2; i++) { const a = r() * W, b = r() * W; for (let k = 5; k > 0; k--) { x.strokeStyle = rgba(p.alt, 0.6); x.lineWidth = 1.2; x.beginPath(); x.ellipse(a, b, k * C / 34, k * C / 60, 0, 0, 7); x.stroke() } }
  },
  tentacles(x, h, W, C, p, r, s) {
    clouds(x, W, C, [mix(p.base, '#000000', 0.5), p.alt], r)
    for (let i = 0; i < 6 * (W / C) ** 2; i++) {
      let a = r() * W, b = r() * W, dir = r() * 7; const turn = (r() < 0.5 ? 1 : -1) * 0.1, pts = []; for (let k = 0; k < 26; k++) { dir += turn * (0.4 + k / 9); a += Math.cos(dir) * C / 30; b += Math.sin(dir) * C / 30; pts.push([a, b, (1 - k / 27) * C / 20]) }
      pts.forEach(([u, v, w]) => { h.fillStyle = surf(0.92, [0.34, 0.1]); x.fillStyle = mix(p.base, p.alt, 0.85); both(x, h, c => { c.beginPath(); c.arc(u, v, w, 0, 7); c.fill() }) })
      pts.forEach(([u, v, w], k) => { if (k % 2) return; x.fillStyle = rgba(mix(p.alt, '#ffffff', 0.35), 0.6); x.beginPath(); x.arc(u, v, w * 0.35, 0, 7); x.fill() })
    }
  },
  worn(x, h, W, C, p, r, s) {
    clouds(x, W, C, [p.alt, mix(p.base, '#ffffff', 0.12)], r, 4)
    for (let i = 0; i < 26 * (W / C) ** 2; i++) { const a = r() * W, b = r() * W, d = r() * 7, l = r() ** 3 * C * 0.4; x.strokeStyle = rgba(r() < 0.5 ? '#c9cdbd' : '#14180e', 0.12 + r() * 0.3); h.strokeStyle = surf(0.66, [0.35, 0.9]); both(x, h, c => { c.lineWidth = 0.6 + (i % 3) * 0.4; c.beginPath(); c.moveTo(a, b); c.lineTo(a + Math.cos(d) * l, b + Math.sin(d) * l); c.stroke() }) }
  },
  rain(x, h, W, C, p, r, s) {
    clouds(x, W, C, [p.alt, mix(p.base, '#e0508c', 0.6), mix(p.base, '#000000', 0.4)], r, 3)
    for (let i = 0; i < 34 * (W / C) ** 2; i++) { const a = r() * W, b = r() * W, l = C * (0.05 + r() * 0.25), g = x.createLinearGradient(0, b, 0, b + l); g.addColorStop(0, rgba('#cfefff', 0)); g.addColorStop(1, rgba('#cfefff', 0.15 + r() * 0.3)); x.strokeStyle = g; h.strokeStyle = surf(0.92, [0.05, 0.2]); both(x, h, c => { c.lineWidth = 1 + r(); c.beginPath(); c.moveTo(a, b); c.lineTo(a - l * 0.12, b + l); c.stroke() }) }
  },
  circuit(x, h, W, C, p, r, s) {
    clouds(x, W, C, [mix(p.base, p.alt, 0.35), mix(p.base, '#000000', 0.5)], r, 3); const u = C / 16
    for (let i = 0; i < 11 * (W / C) ** 2; i++) {
      let a = Math.round(r() * W / u) * u, b = Math.round(r() * W / u) * u, d = Math.floor(r() * 8); const pts = [[a, b]]; for (let k = 0; k < 3; k++) { const l = (1 + Math.floor(r() * 3)) * u; a += Math.round(Math.cos(d * Math.PI / 4)) * l; b += Math.round(Math.sin(d * Math.PI / 4)) * l; pts.push([a, b]); d += r() < 0.5 ? 1 : -1 }
      x.strokeStyle = x.fillStyle = rgba(i % 3 ? p.alt : p.ink, 0.6); h.strokeStyle = h.fillStyle = surf(0.92, [0.25, 0.8]); both(x, h, c => { c.lineWidth = C / 90; c.beginPath(); pts.forEach(q => c.lineTo(...q)); c.stroke(); c.beginPath(); c.arc(a, b, C / 60, 0, 7); c.fill() })
    }
  },
  lattice(x, h, W, C, p, r, s) {
    clouds(x, W, C, [mix(p.base, '#000000', 0.45), p.alt], r, 3); const u = C / 8
    x.strokeStyle = rgba(p.alt, 0.7); h.strokeStyle = surf(0.6, s.surf); both(x, h, c => { c.lineWidth = C / 110; c.beginPath(); for (let i = -W; i < 2 * W; i += u) { c.moveTo(i, 0); c.lineTo(i + W, W); c.moveTo(i, 0); c.lineTo(i - W, W) } c.stroke() })
    x.fillStyle = rgba(p.trim, 0.55); for (let j = 0; j <= W / u * 2; j++) for (let i = 0; i <= W / u; i++) { x.beginPath(); x.arc((i + (j % 2) / 2) * u, j * u / 2, C / 110, 0, 7); x.fill() }
  },
  bone(x, h, W, C, p, r, s) {
    clouds(x, W, C, [mix(p.base, p.alt, 0.5), mix(p.base, '#ffffff', 0.6)], r, 4)
    for (let i = 0; i < 60 * (W / C) ** 2; i++) { const a = r() * W, b = r() * W, w = 0.6 + r() * C / 90; x.fillStyle = rgba(p.alt, 0.2 + r() * 0.4); h.fillStyle = surf(0.6, [0.8, 0]); both(x, h, c => { c.beginPath(); c.ellipse(a, b, w * 0.7, w * 1.6, 0.3, 0, 7); c.fill() }) }
    x.strokeStyle = rgba(p.alt, 0.55); h.strokeStyle = surf(0.55, [0.8, 0]); for (let i = 0; i < 1.5 * (W / C) ** 2; i++) { const q = [r() * W, r() * W, r() * 7, C * 0.45], k = Math.floor(r() * 1e9); both(x, h, c => crack(c, ...q, random(k), 1.3)) }
  },
  veins(x, h, W, C, p, r, s) {
    clouds(x, W, C, [mix(p.base, '#5a4a86', 0.45), '#000000'], r, 4)
    x.strokeStyle = rgba(p.alt, 0.85); h.strokeStyle = surf(0.7, METAL); for (let i = 0; i < 1.8 * (W / C) ** 2; i++) { const q = [r() * W, r() * W, r() * 7, C * 0.8], k = Math.floor(r() * 1e9); both(x, h, c => crack(c, ...q, random(k), C / 75)) }
  },
  galaxy(x, h, W, C, p, r) {
    clouds(x, W, C, [p.alt, mix(p.base, '#2b8fd0', 0.7), mix(p.base, '#000000', 0.6)], r, 9)
    for (let i = 0; i < 70 * (W / C) ** 2; i++) { x.fillStyle = rgba('#ffffff', 0.25 + r() * 0.75); x.beginPath(); x.arc(r() * W, r() * W, 0.4 + r() ** 5 * C / 60, 0, 7); x.fill() }
  },
  cracks(x, h, W, C, p, r, s) {
    clouds(x, W, C, ['#ffffff', mix(p.base, '#2f8fc0', 0.6)], r, 6)
    x.strokeStyle = rgba('#ffffff', 0.85); h.strokeStyle = surf(0.7, [0.35, 0]); for (let i = 0; i < 2.5 * (W / C) ** 2; i++) { const q = [r() * W, r() * W, r() * 7, C * 0.7], k = Math.floor(r() * 1e9); both(x, h, c => crack(c, ...q, random(k), C / 90)) }
  },
  bubbles(x, h, W, C, p, r) {
    clouds(x, W, C, [p.alt, mix(p.base, '#5a2200', 0.5), p.alt], r, 6)
    for (let i = 0; i < 16 * (W / C) ** 2; i++) { const a = r() * W, b = r() * W, w = 1 + r() ** 3 * C / 28; x.strokeStyle = rgba('#fff3c8', 0.6); x.lineWidth = 1; x.beginPath(); x.arc(a, b, w, 0, 7); x.stroke(); x.fillStyle = rgba('#ffffff', 0.7); x.beginPath(); x.arc(a - w * 0.35, b - w * 0.35, w * 0.3, 0, 7); x.fill() }
  },
  facets(x, h, W, C, p, r) {
    for (let i = 0; i < 12 * (W / C) ** 2; i++) { const a = r() * W, b = r() * W, R = C * (0.2 + r() * 0.3), d = r() * 7; x.fillStyle = rgba(i % 2 ? p.alt : mix(p.base, '#000000', 0.45), 0.24); x.beginPath(); for (let k = 0; k < 3; k++) x.lineTo(a + Math.cos(d + k * 2.1) * R, b + Math.sin(d + k * 2.1) * R); x.fill() }
  },
  brushed(x, h, W, C, p, r, s) {
    for (let i = 0; i < W * 1.4; i++) { const y = r() * W, a = r() * W, l = C * (0.3 + r()); x.strokeStyle = rgba(r() < 0.5 ? '#ffffff' : p.alt, 0.05 + r() * 0.14); h.strokeStyle = surf(FLAT - r() * 0.08, [s.surf[0] + r() * 0.14, s.surf[1]]); both(x, h, c => { c.lineWidth = 1; c.beginPath(); c.moveTo(a, y); c.lineTo(a + l, y); c.stroke() }) }
  },
  marble(x, h, W, C, p, r) {
    clouds(x, W, C, [p.alt, mix(p.base, '#ffffff', 0.45)], r, 3)
    for (let i = 0; i < 8 * (W / C) ** 2; i++) { let a = r() * W, b = r() * W, d = r() * 7; x.strokeStyle = rgba(i % 2 ? '#ffffff' : p.alt, 0.25 + r() * 0.35); x.lineWidth = 0.7 + r() * C / 45; curve(x, Array.from({ length: 8 }, () => { d += (r() - 0.5) * 1.3; return [a += Math.cos(d) * C / 9, b += Math.sin(d) * C / 9] })) }
  },
}
const METAL = [0.28, 0.9]

/** Moves every edge of a convex polygon (counter-clockwise) inwards by w. */
export function inset(poly, w) {
  const E = poly.map(([a, b], i) => { const [c, d] = poly[(i + 1) % poly.length], l = Math.hypot(c - a, d - b), n = [-(d - b) / l, (c - a) / l]; return [...n, n[0] * a + n[1] * b + w] })
  return poly.map((_, i) => { const [a, b, c] = E[(i + E.length - 1) % E.length], [d, e, f] = E[i], D = a * e - b * d; return [(c * e - b * f) / D, (a * f - c * d) / D] })
}
/** Largest factor at which a box of 2·hw by 2·hh around (cx, cy) stays inside the polygon. */
export function fit(poly, cx, cy, hw, hh) {
  return Math.min(...poly.map(([a, b], i) => { const [c, d] = poly[(i + 1) % poly.length], l = Math.hypot(c - a, d - b), nx = -(d - b) / l, ny = (c - a) / l; return Math.max(0, (cx - a) * nx + (cy - b) * ny) / (Math.abs(nx) * hw + Math.abs(ny) * hh) }))
}
/** Best place for a label in the polygon: the height where it can be largest. */
export function place(poly, hw, hh) {
  const ys = poly.map(q => q[1]), lo = Math.min(...ys), hi = Math.max(...ys); let best = [0, 0]
  for (let i = 1; i < 40; i++) { const y = lo + (hi - lo) * i / 40, k = fit(poly, 0, y, hw, hh); if (k > best[0] + 1e-6) best = [k, y] }
  return best
}

const canvas = (w) => { const c = document.createElement('canvas'); c.width = c.height = w; return c.getContext('2d') }
/**
 * faces: [{ poly, marks: [{ l, x, y, turn, room }] | l }] in face units (y up), `unit` pixels per face unit.
 * A face with `l` gets this label in the middle; d4 faces bring three marks. One more cell at the end holds the edge colour.
 */
export function paintSkin(key, color, faces, C, unit) {
  const s = SKINS[key], p = palette(key, color), n = Math.ceil(Math.sqrt(faces.length + 1)), W = n * C, x = canvas(W), h = canvas(W), e = s.glow ? canvas(W) : null, r = random(7)
  x.fillStyle = p.base; x.fillRect(0, 0, W, W); h.fillStyle = surf(FLAT, s.surf); h.fillRect(0, 0, W, W); if (e) { e.fillStyle = '#000'; e.fillRect(0, 0, W, W) }
  x.lineCap = h.lineCap = x.lineJoin = h.lineJoin = 'round'; PATTERNS[s.pattern]?.(x, h, W, C, p, r, s)
  const font = `${FONTS[s.font]},Arial,sans-serif`, all = [x, h, e].filter(Boolean); all.forEach(c => { c.font = font; c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.lineJoin = 'round' })
  const size = (l) => { const m = x.measureText(l); return { hw: Math.max(8, (m.actualBoundingBoxLeft + m.actualBoundingBoxRight) / 2), hh: Math.max(16, (m.actualBoundingBoxAscent + m.actualBoundingBoxDescent) / 2), dx: (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2, dy: (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2 } }
  const names = faces.map(f => f.l), turned = ['6', '9'].every(l => names.includes(l)) ? ['6', '9'] : []
  const write = (l, cx, cy, turn, k, z) => { // cx, cy: middle of the label in pixels, k: scale of the 100 px font
    const go = (c, stroke) => { c.save(); c.translate(cx, cy); c.rotate(turn); c.scale(k, k); if (stroke) { c.lineWidth = stroke; c.strokeText(l, z.dx, z.dy) } else c.fillText(l, z.dx, z.dy); if (turned.includes(l)) { const y = z.hh + 9; stroke ? c.strokeRect(-20, y, 40, 9) : c.fillRect(-20, y, 40, 9) } c.restore() }
    x.strokeStyle = rgba(mix(p.base, contrast(p.ink, '#000000') < 4.5 ? '#ffffff' : '#000000', 0.55), 0.55); go(x, 16) // quiet rim, so the pattern does not run into the number
    if (s.cut) { h.strokeStyle = surf(0.55, s.surf); go(h, 9) }
    x.fillStyle = p.ink; go(x); h.fillStyle = surf(s.cut ? 0.25 : FLAT, s.inkSurf); go(h); if (e) { e.fillStyle = p.ink; go(e) }
  }
  faces.forEach((f, i) => {
    const ox = (i % n + 0.5) * C, oy = (Math.floor(i / n) + 0.5) * C, P = (q) => [ox + q[0] * unit, oy - q[1] * unit], path = (c, poly) => { c.beginPath(); poly.forEach(q => c.lineTo(...P(q))); c.closePath() }
    const R = Math.max(...f.poly.map(q => Math.hypot(...q))), g = x.createRadialGradient(ox, oy, 0, ox, oy, R * unit)
    g.addColorStop(0, rgba(p.base, 0.5)); g.addColorStop(0.55, rgba(p.base, 0.15)); g.addColorStop(1, rgba(mix(p.base, '#000000', 0.7), 0.35)); x.fillStyle = g; x.fillRect(ox - C / 2, oy - C / 2, C, C)
    if (s.frame) {
      const line = (d, w) => { path(x, inset(f.poly, d)); path(h, inset(f.poly, d)); x.strokeStyle = p.trim; h.strokeStyle = surf(0.95, s.trimSurf); x.lineWidth = h.lineWidth = Math.max(1, w * unit); x.stroke(); h.stroke() }
      if (s.frame === 'notch') { const dash = f.poly.map((q, j) => Math.hypot(q[0] - f.poly[(j + 1) % f.poly.length][0], q[1] - f.poly[(j + 1) % f.poly.length][1])), l = Math.min(...dash) * unit; [x, h].forEach(c => c.setLineDash([l * 0.22, l * 0.12])); line(R * 0.055, R * 0.03); [x, h].forEach(c => c.setLineDash([])) }
      else { line(R * 0.05, R * 0.03); if (s.frame === 'double') line(R * 0.1, R * 0.012) }
    }
    if (f.marks) return f.marks.forEach(m => { const z = size(m.l), k = Math.min(m.room / z.hh, m.room * 1.05 / z.hw); write(m.l, ...P([m.x, m.y]), m.turn, k * unit, z) })
    if (!f.l.trim()) return
    const z = size(f.l), foot = turned.length ? 18 : 0, room = inset(f.poly, R * (s.frame ? 0.16 : 0.12)), [most, y] = place(room, z.hw, z.hh + foot / 2), cap = f.cap / 36, k = Math.min(most, cap)
    // smaller than the most possible: back towards the middle of the face
    const my = k < most ? [0, y / 3, y / 1.5, y].find(v => fit(room, 0, v, z.hw, z.hh + foot / 2) >= k) ?? y : y
    write(f.l, ...P([0, my + (turned.includes(f.l) ? foot / 2 * k : 0)]), 0, k * unit, z)
  })
  const i = n * n - 1, a = (i % n) * C, b = Math.floor(i / n) * C; x.fillStyle = p.trim; x.fillRect(a, b, C, C); h.fillStyle = surf(FLAT, s.trimSurf); h.fillRect(a, b, C, C)
  return { n, color: x.canvas, data: h.canvas, light: e?.canvas, glow: s.glow || 0, opacity: s.opacity || 1 }
}

