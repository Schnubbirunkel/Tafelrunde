// Grid maths, distances and line-of-sight polygons. No DOM in here.
export const R3 = Math.sqrt(3)
export const isHex = (g) => g.type === 'hexr' || g.type === 'hexc'
const axRound = (q, r) => { let x = Math.round(q), z = Math.round(r); const y = Math.round(-q - r), dx = Math.abs(x - q), dz = Math.abs(z - r), dy = Math.abs(y + q + r); if (dx > dy && dx > dz) x = -y - z; else if (dz >= dy) z = -x - y; return [x, z] }
export function toAxial(g, x, y) { const R = g.size / R3; x -= (g.ox || 0) + g.size / 2; y -= (g.oy || 0) + g.size / 2; return g.type === 'hexr' ? axRound((R3 / 3 * x - y / 3) / R, (2 / 3 * y) / R) : axRound((2 / 3 * x) / R, (-x / 3 + R3 / 3 * y) / R) }
export function fromAxial(g, q, r) { const R = g.size / R3, ox = (g.ox || 0) + g.size / 2, oy = (g.oy || 0) + g.size / 2; return g.type === 'hexr' ? [ox + R * R3 * (q + r / 2), oy + R * 1.5 * r] : [ox + R * 1.5 * q, oy + R * R3 * (r + q / 2)] }

/** Snap a centre point so that something w×h cells large sits on the grid. */
export function snap(g, x, y, w = g.size, h = g.size) {
  if (g.type === 'none') return [x, y]
  if (isHex(g)) return fromAxial(g, ...toAxial(g, x, y))
  const s = g.size, one = (v, o, len) => { const n = Math.max(1, Math.round(len / s)); if (len < s * 0.75) { const q = s / 2; return Math.floor((v - o) / q) * q + q / 2 + o } return n % 2 ? Math.floor((v - o) / s) * s + s / 2 + o : Math.round((v - o) / s) * s + o }
  return [one(x, g.ox || 0, w), one(y, g.oy || 0, h)]
}
/** Snap to corners and cell centres, for walls and drawings. */
export function snapPoint(g, x, y, div = 2) {
  if (g.type === 'none') return [x, y]
  if (isHex(g)) { const [cx, cy] = fromAxial(g, ...toAxial(g, x, y)), R = g.size / R3, a0 = g.type === 'hexr' ? 30 : 0; let best = [cx, cy], bd = Math.hypot(x - cx, y - cy); for (let i = 0; i < 6; i++) { const a = (a0 + i * 60) * Math.PI / 180, px = cx + R * Math.cos(a), py = cy + R * Math.sin(a), d = Math.hypot(x - px, y - py); if (d < bd) { bd = d; best = [px, py] } } return best }
  const s = g.size / div; return [Math.round((x - (g.ox || 0)) / s) * s + (g.ox || 0), Math.round((y - (g.oy || 0)) / s) * s + (g.oy || 0)]
}
/** Path length in cells following the scene's distance rule. */
export function pathCells(g, pts, rule = 'cheb') {
  let sum = 0, diag = 0
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i]
    if (g.type === 'none' || (rule === 'euclid' && !isHex(g))) { sum += Math.hypot(bx - ax, by - ay) / g.size; continue }
    if (isHex(g)) { const [q1, r1] = toAxial(g, ax, ay), [q2, r2] = toAxial(g, bx, by); sum += (Math.abs(q1 - q2) + Math.abs(r1 - r2) + Math.abs(q1 + r1 - q2 - r2)) / 2; continue }
    const dx = Math.round(Math.abs(bx - ax) / g.size), dy = Math.round(Math.abs(by - ay) / g.size), mn = Math.min(dx, dy), mx = Math.max(dx, dy)
    if (rule === 'manh') sum += dx + dy
    else if (rule === 'alt') { sum += mx; for (let k = 0; k < mn; k++) if (diag++ % 2) sum++ }
    else sum += mx
  }
  return sum
}
export const cross = (ax, ay, bx, by, cx, cy, dx, dy) => {
  const d = (bx - ax) * (dy - cy) - (by - ay) * (dx - cx); if (Math.abs(d) < 1e-9) return false
  const t = ((cx - ax) * (dy - cy) - (cy - ay) * (dx - cx)) / d, u = ((cx - ax) * (by - ay) - (cy - ay) * (bx - ax)) / d
  return t > 0 && t < 1 && u >= 0 && u <= 1
}
export function inPoly(x, y, p) { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [xi, yi] = p[i], [xj, yj] = p[j]; if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c } return c }
export function segDist(px, py, ax, ay, bx, by) { const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l)) : 0; return Math.hypot(px - ax - t * dx, py - ay - t * dy) }

/** Visibility polygon from (ox,oy) within a square of half-size R. segs: flat [ax,ay,bx,by][] */
export function sightPoly(ox, oy, segs, R) {
  const S = [[ox - R, oy - R, ox + R, oy - R], [ox + R, oy - R, ox + R, oy + R], [ox + R, oy + R, ox - R, oy + R], [ox - R, oy + R, ox - R, oy - R]]
  for (const s of segs) if (Math.max(s[0], s[2]) > ox - R && Math.min(s[0], s[2]) < ox + R && Math.max(s[1], s[3]) > oy - R && Math.min(s[1], s[3]) < oy + R) S.push(s)
  const n = S.length, F = new Float64Array(n * 4), ang = []
  for (let i = 0; i < n; i++) { const s = S[i]; F[i * 4] = s[0] - ox; F[i * 4 + 1] = s[1] - oy; F[i * 4 + 2] = s[2] - s[0]; F[i * 4 + 3] = s[3] - s[1]; for (const a of [Math.atan2(s[1] - oy, s[0] - ox), Math.atan2(s[3] - oy, s[2] - ox)]) ang.push(a - 1e-5, a, a + 1e-5) }
  ang.sort((a, b) => a - b)
  const out = []; let last = NaN
  for (const a of ang) {
    if (a === last) continue; last = a
    const dx = Math.cos(a), dy = Math.sin(a); let best = Infinity
    for (let i = 0; i < n * 4; i += 4) { const ex = F[i + 2], ey = F[i + 3], d = dx * ey - dy * ex; if (d < 1e-12 && d > -1e-12) continue; const sx = F[i], sy = F[i + 1], t = (sx * ey - sy * ex) / d; if (t <= 1e-6 || t >= best) continue; const u = (sx * dy - sy * dx) / d; if (u >= -1e-9 && u <= 1 + 1e-9) best = t }
    if (best < Infinity) out.push([ox + dx * best, oy + dy * best])
  }
  return out
}
/** Ramer–Douglas–Peucker */
export function simplify(p, eps) {
  if (p.length < 3) return p
  const [a, b] = [p[0], p.at(-1)]; let m = 0, k = 0
  for (let i = 1; i < p.length - 1; i++) { const d = segDist(p[i][0], p[i][1], a[0], a[1], b[0], b[1]); if (d > m) { m = d; k = i } }
  return m > eps ? [...simplify(p.slice(0, k + 1), eps).slice(0, -1), ...simplify(p.slice(k), eps)] : [a, b]
}
export const bbox = (p) => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const [x, y] of p) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y) } return { x: a, y: b, w: c - a, h: d - b } }
