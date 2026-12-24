// Geometry of drawn maps, in cells. Rooms, corridors and caves are merged into one floor; its outline
// gives the walls on the picture and the walls that block light on the table. No DOM in here.
import C from 'clipper-lib'
import { isHex, fromAxial, toAxial, snap, snapPoint, segDist, simplify, bbox, inPoly } from '../geo.js'

const K = 1000, TAU = Math.PI * 2
const I = (p) => p.map(([x, y]) => ({ X: Math.round(x * K), Y: Math.round(y * K) }))
export const F = (ps) => ps.map(p => p.map(q => [q.X / K, q.Y / K]))
const NZ = C.PolyFillType.pftNonZero
export const gridOf = (type) => ({ type: type || 'square', size: 1, ox: 0, oy: 0 })

/* ---------------------------------------------------------------- random */
export const rnd = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
const hash = (x, y, s) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296 }
function noise(x, y, s) { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, f = (t) => t * t * (3 - 2 * t), a = f(u), b = f(v); return ((hash(i, j, s) * (1 - a) + hash(i + 1, j, s) * a) * (1 - b) + (hash(i, j + 1, s) * (1 - a) + hash(i + 1, j + 1, s) * a) * b) * 2 - 1 }
/** Shake an outline. The shift depends only on the place, so neighbouring shapes still fit together. */
export function shake(pts, amp, closed = true, freq = 1.3) {
  const out = [], n = pts.length
  for (let i = 0; i < (closed ? n : n - 1); i++) { const a = pts[i], b = pts[(i + 1) % n], k = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.24)); for (let j = 0; j < k; j++) out.push([a[0] + (b[0] - a[0]) * j / k, a[1] + (b[1] - a[1]) * j / k]) }
  if (!closed) out.push(pts[n - 1])
  return out.map(([x, y]) => [x + amp * (noise(x * freq, y * freq, 1) + 0.45 * noise(x * freq * 2.7, y * freq * 2.7, 2)), y + amp * (noise(x * freq, y * freq, 3) + 0.45 * noise(x * freq * 2.7, y * freq * 2.7, 4))])
}
/** Curve through all points. */
export function curve(p, closed) {
  if (p.length < 3) return p
  const n = p.length, at = (i) => (closed ? p[(i + n) % n] : p[Math.max(0, Math.min(n - 1, i))]), out = []
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)], k = Math.max(2, Math.min(14, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) * 4)))
    for (let j = 0; j < k; j++) { const t = j / k, f = (m) => 0.5 * (2 * b[m] + (c[m] - a[m]) * t + (2 * a[m] - 5 * b[m] + 4 * c[m] - d[m]) * t * t + (3 * b[m] - a[m] - 3 * c[m] + d[m]) * t * t * t); out.push([f(0), f(1)]) }
  }
  if (!closed) out.push(p[n - 1])
  return out
}
export const turn = (p, deg, cx, cy) => { if (!deg) return p; const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return p.map(([x, y]) => [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c]) }

/* ------------------------------------------------------ shapes to outlines */
const box = (el) => { const [a, b] = el.pts; return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])] }
export function cellPoly(g, q, r) {
  if (!isHex(g)) return [[q, r], [q + 1, r], [q + 1, r + 1], [q, r + 1]]
  const [x, y] = fromAxial(g, q, r), R = 1 / Math.sqrt(3) + 0.0008, a0 = g.type === 'hexr' ? 30 : 0; return Array.from({ length: 6 }, (_, i) => { const a = (a0 + i * 60) * Math.PI / 180; return [x + R * Math.cos(a), y + R * Math.sin(a)] })
}
export const cellAt = (g, x, y) => (isHex(g) ? toAxial(g, x, y) : [Math.floor(x), Math.floor(y)])
const offset = (paths, d, round = true) => { const o = new C.ClipperOffset(3, 12), out = new C.Paths(); o.AddPaths(paths, round ? C.JoinType.jtRound : C.JoinType.jtMiter, C.EndType.etClosedPolygon); o.Execute(out, d * K); return out }
export const grow = (paths, d, round) => (paths.length ? offset(paths, d, round) : [])

const memo = new WeakMap()
/** The area of one drawn shape as clean outlines. */
export function shapePaths(el, type) {
  const m = memo.get(el); if (m && m.type === type) return m.p
  const g = gridOf(type); let p = []
  if (el.s === 'rect' || el.s === 'ellipse') {
    const [x0, y0, x1, y1] = box(el), w = x1 - x0, h = y1 - y0, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2; let q
    if (el.s === 'ellipse') { const n = Math.max(24, Math.min(96, Math.round((w + h) * 5))); q = Array.from({ length: n }, (_, i) => [cx + w / 2 * Math.cos(i / n * TAU), cy + h / 2 * Math.sin(i / n * TAU)]) }
    else { const r = Math.min(el.r || 0, w / 2, h / 2); q = r > 0.02 ? [[x1 - r, y0 + r, -90], [x1 - r, y1 - r, 0], [x0 + r, y1 - r, 90], [x0 + r, y0 + r, 180]].flatMap(([x, y, a]) => { const n = el.cut ? 1 : Math.max(4, Math.round(r * 5)); return Array.from({ length: n + 1 }, (_, i) => { const b = (a + 90 * i / n) * Math.PI / 180; return [x + r * Math.cos(b), y + r * Math.sin(b)] }) }) : [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] }
    p = [I(turn(q, el.rot, cx, cy))]
  } else if (el.s === 'poly') p = [I(el.smooth ? curve(el.pts, true) : el.pts)]
  else if (el.s === 'cells') p = el.pts.map(([q, r]) => I(cellPoly(g, q, r)))
  else if (el.s === 'path') {
    const pts = el.smooth ? curve(el.pts, false) : el.pts, w = el.w || 1
    if (pts.length === 1) { const [x, y] = pts[0], h = w / 2; p = [I(el.round ? Array.from({ length: 28 }, (_, i) => [x + h * Math.cos(i / 28 * TAU), y + h * Math.sin(i / 28 * TAU)]) : [[x - h, y - h], [x + h, y - h], [x + h, y + h], [x - h, y + h]])] }
    else { const o = new C.ClipperOffset(3, 12), out = new C.Paths(); o.AddPath(I(pts), el.round || el.smooth ? C.JoinType.jtRound : C.JoinType.jtMiter, el.round ? C.EndType.etOpenRound : C.EndType.etOpenSquare); o.Execute(out, w / 2 * K); p = out }
  }
  // cells may touch and lines may cross themselves: clean up before shaking
  p = p.filter(q => q.length > 2).map(q => (C.Clipper.Orientation(q) ? q : [...q].reverse()))
  if (p.length) p = el.s === 'cells' || el.s === 'poly' ? C.Clipper.SimplifyPolygons(p, NZ) : p
  if (el.rough > 0 && p.length) p = C.Clipper.SimplifyPolygons(F(p).map(q => I(shake(q, el.rough))), NZ)
  memo.set(el, { type, p }); return p
}
function clip(op, a, b) { const c = new C.Clipper(), out = new C.Paths(); if (a.length) c.AddPaths(a, C.PolyType.ptSubject, true); if (b.length) c.AddPaths(b, C.PolyType.ptClip, true); c.Execute(op, out, NZ, NZ); return out }
export const union = (a, b) => clip(C.ClipType.ctUnion, a, b)
export const minus = (a, b) => (a.length ? clip(C.ClipType.ctDifference, a, b) : [])

/** Merge shapes in drawing order. Runs of the same kind are done at once and remembered, so adding a room stays quick on big maps. */
function fold(els, type, old = []) {
  const runs = []; for (const e of els) { const l = runs.at(-1); if (l && l.op === (e.op || 'add')) l.els.push(e); else runs.push({ op: e.op || 'add', els: [e] }) }
  let acc = [], same = true
  runs.forEach((r, i) => { const o = old[i]; same = same && !!o && o.type === type && o.op === r.op && o.els.length === r.els.length && o.els.every((e, j) => e === r.els[j]); r.type = type; if (same) acc = r.out = o.out; else { const p = r.els.flatMap(e => shapePaths(e, type)); acc = r.out = r.op === 'sub' ? minus(acc, p) : union(acc, p) } })
  return { runs, out: acc }
}
let last = { key: null }
export const layersOf = (map) => (map.layers?.length ? map.layers : [{ id: 'l1', name: 'Karte|Map' }])
/** Everything that has to be worked out from the shapes: floors, terrain and outlines per layer. */
export function compute(map, cache = last) {
  const layers = layersOf(map), first = layers[0].id, ids = new Set(layers.map(l => l.id)), by = new Map(layers.map(l => [l.id, []]))
  for (const e of map.els) by.get(ids.has(e.l) ? e.l : first).push(e)
  const out = [], prev = cache.layers || new Map(), next = new Map()
  for (const l of layers) {
    const els = by.get(l.id), sh = els.filter(e => e.k === 'shape'), p = prev.get(l.id) || {}, fl = fold(sh.filter(e => !e.mat), map.grid, p.floor), mats = [], groups = new Map()
    for (const e of sh) if (e.mat) { const k = e.mat + (e.clip === false ? '!' : '') + (e.color || ''); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(e) }
    const pm = {}; for (const [k, es] of groups) { const f = fold(es, map.grid, p.mats?.[k]); pm[k] = f.runs; mats.push({ mat: es[0].mat, color: es[0].color, clip: es[0].clip !== false, paths: f.out }) }
    next.set(l.id, { floor: fl.runs, mats: pm }); out.push({ l, els, floor: fl.out, mats })
  }
  cache.layers = next
  return out
}

/* --------------------------------------------------------- inside or not */
/** Fast test for many points: edges are sorted into rows. */
export function insideOf(paths) {
  const rows = new Map(), H = 0.5
  for (const p of F(paths)) for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const a = p[j], b = p[i]; if (a[1] === b[1]) continue; for (let r = Math.floor(Math.min(a[1], b[1]) / H); r <= Math.floor(Math.max(a[1], b[1]) / H); r++) { let l = rows.get(r); if (!l) rows.set(r, (l = [])); l.push(a, b) } }
  return (x, y) => { const l = rows.get(Math.floor(y / H)); let c = false; if (l) for (let i = 0; i < l.length; i += 2) { const a = l[i], b = l[i + 1]; if (a[1] > y !== b[1] > y && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c } return c }
}

/* ------------------------------------------------------------- hatching */
/** Short parallel strokes in patches around the rooms. Each patch is a Voronoi cell, so patches meet without overlapping. */
export function hatch(floor, size, w, h) {
  const band = insideOf(grow(floor, size)), deep = floor.length ? insideOf(grow(floor, -0.45)) : () => false, s = 0.62, out = [], pt = (i, j) => [(i + 0.12 + hash(i, j, 11) * 0.76) * s, (j + 0.12 + hash(i, j, 12) * 0.76) * s]
  const b = bbox(F(floor).flat()); if (!floor.length) return out
  const i0 = Math.floor(Math.max(-1, b.x - size) / s), i1 = Math.ceil(Math.min(w + 1, b.x + b.w + size) / s), j0 = Math.floor(Math.max(-1, b.y - size) / s), j1 = Math.ceil(Math.min(h + 1, b.y + b.h + size) / s)
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
    const [px, py] = pt(i, j); if (!band(px, py) || deep(px, py)) continue
    const a = hash(i, j, 13) * Math.PI, dx = Math.cos(a), dy = Math.sin(a), nb = []
    for (let u = -2; u <= 2; u++) for (let v = -2; v <= 2; v++) if (u || v) { const q = pt(i + u, j + v), nx = q[0] - px, ny = q[1] - py; nb.push(nx, ny, (nx * nx + ny * ny) / 2 - 0.022 * Math.hypot(nx, ny)) }
    for (let n = -4; n <= 4; n++) {
      const o = (n + hash(i * 9 + n, j, 14) * 0.3) * 0.135, ox = -dy * o, oy = dx * o; let t0 = -1.2, t1 = 1.2
      for (let k = 0; k < nb.length; k += 3) { const d = dx * nb[k] + dy * nb[k + 1], r = nb[k + 2] - ox * nb[k] - oy * nb[k + 1]; if (Math.abs(d) < 1e-6) { if (r < 0) t1 = t0 } else if (d > 0) t1 = Math.min(t1, r / d); else t0 = Math.max(t0, r / d) }
      if (t1 - t0 > 0.09) out.push(px + ox + dx * t0, py + oy + dy * t0, px + ox + dx * t1, py + oy + dy * t1)
    }
  }
  return out
}
/** Dots that get rarer away from the rooms. */
export function stipple(floor, size, w, h) {
  const out = []; if (!floor.length) return out
  const near = [1 / 3, 2 / 3, 1].map(k => insideOf(grow(floor, size * k))), deep = insideOf(grow(floor, -0.3)), s = 0.13, b = bbox(F(floor).flat())
  for (let i = Math.floor(Math.max(0, b.x - size) / s); i <= Math.min(w, b.x + b.w + size) / s; i++) for (let j = Math.floor(Math.max(0, b.y - size) / s); j <= Math.min(h, b.y + b.h + size) / s; j++) {
    const r = hash(i, j, 21); if (r > 0.62) continue; const x = (i + hash(i, j, 22)) * s, y = (j + hash(i, j, 23)) * s
    if ((r < 0.1 ? near[2] : r < 0.3 ? near[1] : near[0])(x, y) && !deep(x, y)) out.push(x, y, 0.018 + hash(i, j, 24) * 0.022)
  }
  return out
}

/* ------------------------------------------------------ walls for the table */
export const doorEnds = (d) => { const a = (d.rot || 0) * Math.PI / 180, x = Math.cos(a) * d.w / 2, y = Math.sin(a) * d.w / 2; return [[d.x - x, d.y - y], [d.x + x, d.y + y]] }
const lies = (d, a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 1e-6) return null; const ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l, r = (d.rot || 0) * Math.PI / 180; if (Math.abs(ux * Math.sin(r) - uy * Math.cos(r)) > 0.38) return null; if (Math.abs((d.x - a[0]) * uy - (d.y - a[1]) * ux) > 0.3) return null; const t = (d.x - a[0]) * ux + (d.y - a[1]) * uy, k = d.w / 2; return t + k <= 0 || t - k >= l ? null : [(t - k) / l, (t + k) / l] }
/** Cut the openings of doors and windows out of a line. */
export function cut(pts, doors) {
  const out = []; let cur = null
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], at = (t) => (t <= 0 ? a : t >= 1 ? b : [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); let keep = [[0, 1]]
    for (const d of doors) { const h = lies(d, a, b); if (h) keep = keep.flatMap(([s, e]) => (h[1] <= s || h[0] >= e ? [[s, e]] : [[s, h[0]], [h[1], e]].filter(([p, q]) => q - p > 1e-4))) }
    if (!keep.length || keep[0][0] > 0) cur = null
    for (const [s, e] of keep) { if (cur && s === 0) cur.push(at(e)); else out.push((cur = [at(s), at(e)])); if (e < 1) cur = null }
  }
  // a ring that starts in the middle of a wall: join its last piece with its first
  if (out.length > 1 && pts[0][0] === pts.at(-1)[0] && pts[0][1] === pts.at(-1)[1]) { const f = out[0], l = out.at(-1); if (f[0][0] === l.at(-1)[0] && f[0][1] === l.at(-1)[1]) { out.pop(); out[0] = [...l, ...f.slice(1)] } }
  return out
}
const ray = (x, y, dx, dy, segs) => { let best = Infinity; for (const [a, b, c, d] of segs) { const ex = c - a, ey = d - b, k = dx * ey - dy * ex; if (Math.abs(k) < 1e-9) continue; const t = ((a - x) * ey - (b - y) * ex) / k, u = ((a - x) * dy - (b - y) * dx) / k; if (t > 1e-6 && t < best && u >= -1e-6 && u <= 1 + 1e-6) best = t } return best }
export const DOOR = { door: { door: 'door' }, double: { door: 'door' }, secret: { door: 'secret' }, bars: { door: 'door', noSight: true }, window: { noSight: true }, curtain: { noMove: true }, arch: null }
const shown = (c) => c.l.on !== false && !c.l.gm
/** Walls, doors and windows as the table needs them, in cells. `blocks` tells which objects stop light. */
export function tableWalls(map, comp, blocks = () => false) {
  const out = []
  for (const c of comp) {
    if (!shown(c)) continue
    const doors = c.els.filter(e => e.k === 'door' && !e.gm), lines = []
    if (c.l.walls !== false) for (const p of F(c.floor)) { const r = simplify([...p, p[0]], 0.045); if (r.length > 3) lines.push(r) }
    for (const e of c.els) if (e.k === 'wall' && !e.gm) { const p = e.smooth ? simplify(curve(e.pts, e.closed), 0.045) : e.pts; lines.push(e.closed ? [...p, p[0]] : p) }
    for (const l of lines) for (const pts of cut(l, doors)) out.push({ pts })
    const segs = lines.flatMap(l => l.slice(1).map((b, i) => [...l[i], ...b]))
    for (const d of doors) {
      const x = DOOR[d.t]; if (!x) continue; let [a, b] = doorEnds(d); const r = (d.rot || 0) * Math.PI / 180, dx = Math.cos(r), dy = Math.sin(r)
      if (!segs.some(s => lies(d, [s[0], s[1]], [s[2], s[3]]))) { // across a corridor: reach the walls on both sides, also in a crooked cave
        const p = ray(d.x, d.y, dx, dy, segs), q = ray(d.x, d.y, -dx, -dy, segs); if (p > d.w * 0.2 && p < d.w / 2 + 0.7) b = [d.x + dx * (p + 0.02), d.y + dy * (p + 0.02)]; if (q > d.w * 0.2 && q < d.w / 2 + 0.7) a = [d.x - dx * (q + 0.02), d.y - dy * (q + 0.02)]
      }
      out.push({ pts: [a, b], ...x, ...(d.lock && x.door ? { lock: true } : {}), src: d.id })
    }
    for (const e of c.els) if (e.k === 'obj' && !e.gm && blocks(e)) { const round = blocks(e) === 'round', n = round ? 10 : 4, w = e.w / 2 * 0.86, h = e.h / 2 * 0.86, p = round ? Array.from({ length: n }, (_, i) => [e.x + w * Math.cos(i / n * TAU), e.y + h * Math.sin(i / n * TAU)]) : [[e.x - w, e.y - h], [e.x + w, e.y - h], [e.x + w, e.y + h], [e.x - w, e.y + h]], q = turn(p, e.rot, e.x, e.y); out.push({ pts: [...q, q[0]] }) }
  }
  return out
}

/* ------------------------------------------------------------- editing */
export const ptsBox = (el, type) => { const p = F(shapePaths(el, type)).flat(); return p.length ? bbox(p) : bbox(el.pts) }
export function boxOf(el, type) {
  if (el.k === 'shape') return ptsBox(el, type)
  if (el.k === 'wall') return bbox(el.smooth ? curve(el.pts, el.closed) : el.pts)
  const w = el.k === 'door' ? el.w : el.k === 'light' ? 0.7 : el.k === 'text' ? textSize(el)[0] : el.w, h = el.k === 'door' ? 0.4 : el.k === 'light' ? 0.7 : el.k === 'text' ? textSize(el)[1] : el.h
  return bbox(turn([[el.x - w / 2, el.y - h / 2], [el.x + w / 2, el.y - h / 2], [el.x + w / 2, el.y + h / 2], [el.x - w / 2, el.y + h / 2]], el.rot, el.x, el.y))
}
export const textSize = (el) => { const l = String(el.text || '').split('\n'), pad = el.plate ? el.size * 0.5 : 0; return [Math.max(0.3, Math.max(...l.map(s => s.length)) * el.size * 0.6) + pad, l.length * el.size * 1.2 + pad] }
export const moveEl = (el, dx, dy, type) => {
  if (el.s === 'cells') { const g = gridOf(type), hx = isHex(g), o = hx ? toAxial(g, 0.5 + dx, 0.5 + dy) : [Math.round(dx), Math.round(dy)]; return { ...el, pts: el.pts.map(([q, r]) => [q + o[0], r + o[1]]) } }
  return el.pts ? { ...el, pts: el.pts.map(([x, y]) => [x + dx, y + dy]) } : { ...el, x: el.x + dx, y: el.y + dy }
}
export function rotateEl(el, deg, cx, cy) {
  if (el.s === 'cells') return el
  if (el.s === 'rect' || el.s === 'ellipse') { const [x0, y0, x1, y1] = box(el), [m] = turn([[(x0 + x1) / 2, (y0 + y1) / 2]], deg, cx, cy), w = (x1 - x0) / 2, h = (y1 - y0) / 2, rot = (((el.rot || 0) + deg) % 360 + 360) % 360, sw = rot === 90 || rot === 270; return { ...el, pts: sw ? [[m[0] - h, m[1] - w], [m[0] + h, m[1] + w]] : [[m[0] - w, m[1] - h], [m[0] + w, m[1] + h]], rot: rot % 90 === 0 ? 0 : rot } }
  if (el.pts) return { ...el, pts: turn(el.pts, deg, cx, cy) }
  const [p] = turn([[el.x, el.y]], deg, cx, cy); return { ...el, x: p[0], y: p[1], rot: (((el.rot || 0) + deg) % 360 + 360) % 360 }
}
/** Fit an element from one box into another. */
export function scaleEl(el, a, b) {
  const fx = a.w ? b.w / a.w : 1, fy = a.h ? b.h / a.h : 1, X = (x) => b.x + (x - a.x) * fx, Y = (y) => b.y + (y - a.y) * fy
  if (el.s === 'cells') return el
  if (el.pts) return { ...el, pts: el.pts.map(([x, y]) => [X(x), Y(y)]) }
  const q = Math.round((el.rot || 0) / 90) % 2, o = { ...el, x: X(el.x), y: Y(el.y) }
  if (el.k === 'obj' || el.k === 'img') { o.w = Math.max(0.1, el.w * Math.abs(q ? fy : fx)); o.h = Math.max(0.1, el.h * Math.abs(q ? fx : fy)) } else if (el.k === 'door') o.w = Math.max(0.3, el.w * Math.abs(q ? fy : fx)); else if (el.k === 'text') o.size = Math.max(0.1, el.size * Math.abs(fy))
  return o
}
export function hits(el, x, y, type, tol = 0.15) {
  if (el.k === 'wall') { const p = el.smooth ? curve(el.pts, el.closed) : el.closed ? [...el.pts, el.pts[0]] : el.pts; return p.some((b, i) => i && segDist(x, y, ...p[i - 1], ...b) < Math.max(tol, 0.14)) }
  if (el.k === 'shape') { let c = false; for (const p of F(shapePaths(el, type))) if (inPoly(x, y, p)) c = !c; return c }
  const [[px, py]] = turn([[x, y]], -(el.rot || 0), el.x, el.y), [w, h] = el.k === 'door' ? [el.w, 0.45] : el.k === 'light' ? [0.7, 0.7] : el.k === 'text' ? textSize(el) : [el.w, el.h]
  return Math.abs(px - el.x) <= Math.max(w / 2, tol) && Math.abs(py - el.y) <= Math.max(h / 2, tol)
}
/** Smallest box around everything drawn. */
export const extent = (map) => { const b = map.els.filter(e => !(e.k === 'img' && e.trace)).map(e => boxOf(e, map.grid)); return b.length ? bbox(b.flatMap(q => [[q.x, q.y], [q.x + q.w, q.y + q.h]])) : null }

/** Snap a point: div 1 = whole cells, 2 = halves. `mid` aims for the middle of cells, as odd corridors need. */
export function snapAt(type, x, y, div, mid) {
  if (!div) return [x, y]; const g = gridOf(type); if (type === 'none') return [x, y]
  if (isHex(g)) return mid ? fromAxial(g, ...toAxial(g, x, y)) : snapPoint(g, x, y)
  if (mid && div === 1) return [Math.floor(x) + 0.5, Math.floor(y) + 0.5]
  return [Math.round(x * div) / div, Math.round(y * div) / div]
}
export const snapObj = (type, x, y, w, h, rot) => { if (type === 'none') return [x, y]; const q = Math.round((rot || 0) / 90) % 2; return snap(gridOf(type), x, y, q ? h : w, q ? w : h) }
/** Where a door wants to sit: in the wall under the pointer or across the corridor. */
export function snapDoor(map, comp, x, y, w) {
  const segs = [], cand = [], sq = (map.grid || 'square') === 'square'
  for (const c of comp) { if (c.l.on === false) continue; for (const p of F(c.floor)) p.forEach((b, i) => segs.push([...(p[i - 1] || p.at(-1)), ...b])); for (const e of c.els) if (e.k === 'wall') { const p = e.smooth ? curve(e.pts, e.closed) : e.closed ? [...e.pts, e.pts[0]] : e.pts; p.forEach((b, i) => i && segs.push([...p[i - 1], ...b])) } }
  const odd = Math.round(w) % 2, along = (v) => (odd ? Math.floor(v) + 0.5 : Math.round(v))
  let best = null
  for (const s of segs) { const d = segDist(x, y, ...s); if (d < 0.5 && (!best || d < best.d)) best = { d, s } }
  if (best) { const [a, b, c, d] = best.s, l = Math.hypot(c - a, d - b) || 1, ux = (c - a) / l, uy = (d - b) / l, t = Math.max(0, Math.min(l, (x - a) * ux + (y - b) * uy)); let px = a + ux * t, py = b + uy * t, rot = (Math.atan2(uy, ux) * 180 / Math.PI + 180) % 180; if (sq && Math.abs(ux) < 0.02) { py = along(y); rot = 90 } else if (sq && Math.abs(uy) < 0.02) { px = along(x); rot = 0 } cand.push({ x: px, y: py, rot, s: best.d - 0.1 }) }
  if (sq) {
    const onWall = (p) => segs.some(s => segDist(p[0], p[1], ...s) < 0.12)
    for (const q of [{ x: Math.round(x), y: along(y), rot: 90 }, { x: along(x), y: Math.round(y), rot: 0 }]) { const [a, b] = doorEnds({ ...q, w }), fit = onWall(a) && onWall(b); if (segs.some(s => segDist(q.x, q.y, ...s) < 0.05)) continue; cand.push({ ...q, s: (q.rot ? Math.abs(x - q.x) : Math.abs(y - q.y)) - (fit ? 0.35 : -0.15) }) }
  }
  cand.sort((a, b) => a.s - b.s); return cand[0] || null
}
