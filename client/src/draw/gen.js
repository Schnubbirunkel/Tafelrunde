// Ready-made starting points: dungeon, cave and house. Everything that comes out is ordinary, editable drawing.
import { rnd, shapePaths, union, F } from './geom.js'
import { simplify } from '../geo.js'

const mk = (r) => { let n = 0; const p = Math.floor(r() * 1e9).toString(36); return (d) => ({ id: 'e' + p + (n++).toString(36), l: 'l1', ...d }) }
const pick = (r, a) => a[Math.floor(r() * a.length)], int = (r, a, b) => a + Math.floor(r() * (b - a + 1))
export const generate = (kind, o) => ({ dungeon, cave, house })[kind]({ w: 40, h: 30, size: 2, density: 2, furnish: true, seed: 1, ...o })
const TORCH = { bright: 2, dim: 5, color: '#ffb35c', flicker: true }

/* --------------------------------------------------------------- dungeon */
function dungeon(o) {
  const r = rnd(o.seed), el = mk(r), { w, h } = o, max = [0, 5, 7, 10][o.size], want = Math.round(w * h / [0, 130, 85, 60][o.density] / (o.size === 3 ? 1.7 : o.size === 1 ? 0.8 : 1)), rooms = []
  for (let n = 0; n < want * 40 && rooms.length < Math.max(3, want); n++) {
    const a = int(r, 3, max), b = int(r, 3, max), x = int(r, 2, w - a - 2), y = int(r, 2, h - b - 2); if (x < 2 || y < 2) continue
    if (rooms.some(q => x < q.x + q.w + 2 && x + a + 2 > q.x && y < q.y + q.h + 2 && y + b + 2 > q.y)) continue
    const big = Math.min(a, b) >= 5, k = r(); rooms.push({ x, y, w: a, h: b, form: big && k < 0.16 ? 'round' : big && k < 0.3 ? 'cut' : 'rect', links: 0 })
  }
  if (!rooms.length) rooms.push({ x: 2, y: 2, w: Math.max(3, w - 4), h: Math.max(3, h - 4), form: 'rect', links: 0 })
  const shapes = [], doors = new Map(), els = [], inn = (q, x, y) => x >= q.x && x < q.x + q.w && y >= q.y && y < q.y + q.h, mid = (q) => [q.x + (q.w >> 1), q.y + (q.h >> 1)]
  for (const q of rooms) shapes.push(el({ k: 'shape', op: 'add', s: q.form === 'round' ? 'ellipse' : 'rect', pts: [[q.x, q.y], [q.x + q.w, q.y + q.h]], ...(q.form === 'cut' ? { r: 1, cut: true } : {}) }))
  // every room is reached, plus a few loops
  const links = [], done = new Set([0]), d2 = (a, b) => { const [p, q] = mid(rooms[a]), [s, t] = mid(rooms[b]); return Math.abs(p - s) + Math.abs(q - t) }
  while (done.size < rooms.length) { let b = null; for (const i of done) for (let j = 0; j < rooms.length; j++) if (!done.has(j) && (!b || d2(i, j) < b[2])) b = [i, j, d2(i, j)]; links.push([b[0], b[1]]); done.add(b[1]) }
  for (let i = 0; i < rooms.length * 0.35; i++) { const a = int(r, 0, rooms.length - 1), b = rooms.map((_, j) => j).filter(j => j !== a && !links.some(l => l.includes(a) && l.includes(j))).sort((x, y) => d2(a, x) - d2(a, y))[0]; if (b !== undefined && d2(a, b) < (w + h) / 3) links.push([a, b]) }
  const used = new Set()
  for (const [a, b] of links) {
    const A = rooms[a], B = rooms[b], path = walk(w, h, mid(A), mid(B), (x, y) => { if (inn(A, x, y) || inn(B, x, y)) return 1; if (rooms.some(q => inn(q, x, y))) return 40; if (used.has(x + ',' + y)) return 0.6; return rooms.some(q => x >= q.x - 1 && x <= q.x + q.w && y >= q.y - 1 && y <= q.y + q.h) ? 2.4 : 1 }); if (!path) continue
    let i = path.findIndex(([x, y]) => !inn(A, x, y)), j = path.findIndex(([x, y], n) => n >= i && inn(B, x, y)); if (i < 1 || j < 0) continue
    for (let n = i; n < j; n++) used.add(path[n].join())
    const reach = (q, n, s) => (q.form === 'rect' ? n : s > 0 ? path.length - 1 : 0), cs = path.slice(reach(A, i - 1, -1), reach(B, j, 1) + 1).map(([x, y]) => [x + 0.5, y + 0.5])
    els.push(el({ k: 'shape', op: 'add', s: 'path', w: 1, pts: simplify(cs, 0.01) })); A.links++; B.links++
    for (const [p, q] of [[path[i - 1], path[i]], [path[j - 1], path[j]]]) { const x = (p[0] + q[0]) / 2 + 0.5, y = (p[1] + q[1]) / 2 + 0.5, k = x + ',' + y; if (!doors.has(k)) doors.set(k, { x, y, rot: p[0] === q[0] ? 0 : 90 }) }
  }
  const D = []; for (const d of doors.values()) { const k = r(), t = k < 0.46 ? 'door' : k < 0.53 ? 'secret' : k < 0.59 ? 'bars' : k < 0.7 ? 'arch' : null; if (t) D.push(el({ k: 'door', t, w: 1, ...d, ...(t === 'door' && r() < 0.16 ? { lock: true } : {}) })) }
  const obj = [], put = (t, x, y, w = 1, h = 1, e = {}) => obj.push(el({ k: 'obj', t, x, y, w, h, rot: 0, ...e })), order = rooms.map((_, i) => i).sort((a, b) => rooms[a].y - rooms[b].y || rooms[a].x - rooms[b].x)
  order.forEach((id, n) => { const q = rooms[id]; obj.push(el({ k: 'text', x: q.x + q.w / 2, y: q.y + q.h - (q.form === 'rect' ? 0.55 : 1), text: String(n + 1), size: 0.7, gm: true })) })
  if (o.furnish) order.forEach((id, n) => {
    const q = rooms[id], cx = q.x + q.w / 2, cy = q.y + q.h / 2, free = (x, y) => ![...doors.values()].some(d => Math.hypot(d.x - x, d.y - y) < 1.2), corner = () => { for (const [x, y] of [[q.x + 0.5, q.y + 0.5], [q.x + q.w - 0.5, q.y + 0.5], [q.x + 0.5, q.y + q.h - 0.5], [q.x + q.w - 0.5, q.y + q.h - 0.5]].sort(() => r() - 0.5)) if (q.form === 'rect' && free(x, y) && !obj.some(e => e.k === 'obj' && Math.hypot(e.x - x, e.y - y) < 0.9)) return [x, y] }
    const inCorner = (t, e) => { const c = corner(); if (c) put(t, c[0], c[1], 1, 1, { rot: 0, ...e }) }
    if (n === 0) put('stairs', q.x + 0.5 + Math.floor((q.w - 1) / 2), q.y + 1, 1, 2)
    else if (n === order.length - 1) put('spiral', q.x + Math.floor(q.w / 2) + 0.5, q.y + Math.floor(q.h / 2) + 0.5, 1, 1)
    else if (q.w >= 6 && q.h >= 6 && q.form !== 'round' && r() < 0.7) for (const x of [q.x + 1.5, q.x + q.w - 1.5]) for (const y of [q.y + 1.5, q.y + q.h - 1.5]) put('column', x, y)
    else if (q.form === 'round' && r() < 0.7) { if (r() < 0.5) put('circle', cx, cy, 3, 3); else els.push(el({ k: 'shape', op: 'add', s: 'ellipse', mat: 'water', pts: [[cx - q.w / 4, cy - q.h / 4], [cx + q.w / 4, cy + q.h / 4]], rough: 0.06 })) }
    else { const k = r(); if (k < 0.16) put('altar', cx, q.y + 1, 2, 1); else if (k < 0.32) { put('sarcophagus', q.x + 1.5, cy, 1, 2); if (q.w > 4) put('sarcophagus', q.x + q.w - 1.5, cy, 1, 2) } else if (k < 0.5) { put('table', cx, cy, 2, 1); put('chair', cx - 0.5, cy + 0.85, 0.6, 0.6, { rot: 180 }); put('chair', cx + 0.5, cy - 0.85, 0.6, 0.6) } else if (k < 0.62) put('statue', cx, q.y + 0.6); else if (k < 0.72) put('trap', cx, cy, 1, 1, { gm: true }) }
    if (n && r() < 0.4) inCorner('chest', { gm: false }); if (r() < 0.35) { inCorner('barrel'); inCorner('crate') } if (r() < 0.25) inCorner('rubble', { rot: int(r, 0, 3) * 90 }); if (r() < 0.45) inCorner('brazier', { light: TORCH })
  })
  return [...shapes, ...els, ...D, ...obj]
}
/** Shortest way that prefers straight lines. */
function walk(w, h, a, b, cost) {
  const key = (x, y, d) => (y * w + x) * 5 + d, best = new Map([[key(...a, 4), 0]]), from = new Map(), heap = [[0, a[0], a[1], 4]], DIR = [[1, 0], [0, 1], [-1, 0], [0, -1]]
  const push = (n) => { heap.push(n); let i = heap.length - 1; while (i && heap[(i - 1) >> 1][0] > heap[i][0]) { const p = (i - 1) >> 1; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p } }
  const pop = () => { const t = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; for (let i = 0; ;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= heap[i][0]) break; [heap[c], heap[i]] = [heap[i], heap[c]]; i = c } } return t }
  while (heap.length) {
    const [, x, y, d] = pop(), k = key(x, y, d); if (x === b[0] && y === b[1]) { const out = [[x, y]]; let q = k; while (from.has(q)) { q = from.get(q); const c = (q - q % 5) / 5; out.unshift([c % w, Math.floor(c / w)]) } return out }
    DIR.forEach(([dx, dy], n) => { const X = x + dx, Y = y + dy; if (X < 1 || Y < 1 || X >= w - 1 || Y >= h - 1) return; const c = best.get(k) + cost(X, Y) + (d !== 4 && d !== n ? 0.7 : 0), q = key(X, Y, n); if (c < (best.get(q) ?? Infinity)) { best.set(q, c); from.set(q, k); push([c + (Math.abs(X - b[0]) + Math.abs(Y - b[1])) * 0.6, X, Y, n]) } })
  }
  return null
}

/* ------------------------------------------------------------------ cave */
function cave(o) {
  const r = rnd(o.seed), el = mk(r), { w, h } = o, fill = [0, 0.49, 0.455, 0.42][o.density], at = (g, x, y) => x < 1 || y < 1 || x >= w - 1 || y >= h - 1 || g[y * w + x]
  let g = Array.from({ length: w * h }, () => r() < fill)
  for (let n = 0; n < 5; n++) g = g.map((_, i) => { const x = i % w, y = Math.floor(i / w); let c = 0, c2 = 0; for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) if (at(g, x + a, y + b)) { c2++; if (Math.abs(a) < 2 && Math.abs(b) < 2) c++ } return c >= 5 || (n < 2 && o.size < 3 && c2 <= 2) })
  // keep the caverns of some size and dig tunnels between them
  const seen = new Set(), caves = []
  for (let i = 0; i < g.length; i++) { const x0 = i % w, y0 = Math.floor(i / w); if (seen.has(i) || at(g, x0, y0)) continue; const c = [], st = [i]; seen.add(i); while (st.length) { const j = st.pop(); c.push(j); const x = j % w, y = Math.floor(j / w); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const q = (y + b) * w + x + a; if (!at(g, x + a, y + b) && !seen.has(q)) { seen.add(q); st.push(q) } } } if (c.length >= 9) caves.push(c) }
  if (!caves.length) return [el({ k: 'shape', op: 'add', s: 'ellipse', pts: [[2, 2], [w - 2, h - 2]], rough: 0.35 })]
  caves.sort((a, b) => b.length - a.length)
  const shapes = [], tunnels = [], cells = caves.map(c => c.map(i => [i % w, Math.floor(i / w)]))
  const near = (a, b) => { let m = [Infinity]; const s = Math.ceil(b.length / 160); for (let i = 0; i < a.length; i += Math.ceil(a.length / 160)) for (let j = 0; j < b.length; j += s) { const d = Math.hypot(a[i][0] - b[j][0], a[i][1] - b[j][1]); if (d < m[0]) m = [d, a[i], b[j]] } return m }
  const joined = [cells[0]]; for (const c of cells.slice(1)) { const m = joined.map(q => near(q, c)).sort((a, b) => a[0] - b[0])[0], [p, q] = [m[1], m[2]].map(([x, y]) => [x + 0.5, y + 0.5]), k = (r() - 0.5) * Math.min(3, m[0] * 0.5); tunnels.push(el({ k: 'shape', op: 'add', s: 'path', w: pick(r, [1, 1.4, 1.8]), round: true, smooth: true, rough: 0.18, pts: [p, [(p[0] + q[0]) / 2 + k, (p[1] + q[1]) / 2 - k], q] })); joined.push(c) }
  const soft = (p) => { for (let n = 0; n < 2; n++) p = p.flatMap((a, i) => { const b = p[(i + 1) % p.length]; return [[a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]] }); const s = simplify([...p, p[0]], 0.09).slice(0, -1).map(([x, y]) => [Math.round(x * 100) / 100, Math.round(y * 100) / 100]); return s.length > 2 ? s : p }
  const area = (p) => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1] }, 0) / 2, holes = []
  for (const c of cells) for (const p of F(union(shapePaths({ k: 'shape', s: 'cells', pts: c }, 'square'), []))) { const e = el({ k: 'shape', op: area(p) < 0 ? 'sub' : 'add', s: 'poly', pts: soft(p), rough: 0.16 }); (e.op === 'sub' ? holes : shapes).push(e) }
  const out = [...shapes, ...holes, ...tunnels]
  if (o.furnish) {
    const taken = [], spot = (gap) => { for (let n = 0; n < 60; n++) { const c = pick(r, cells.slice(0, 4)), [x, y] = pick(r, c); let ok = true; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (at(g, x + a, y + b)) ok = false; if (ok && !taken.some(q => Math.hypot(q[0] - x, q[1] - y) < gap)) { taken.push([x, y]); return [x + 0.5, y + 0.5] } } }
    const n = Math.max(1, Math.round(w * h / 420))
    for (let i = 0; i < n; i++) { const p = spot(5); if (p) { const a = 1.2 + r() * 1.8, m = 7; out.push(el({ k: 'shape', op: 'add', s: 'poly', smooth: true, mat: 'water', rough: 0.05, pts: Array.from({ length: m }, (_, j) => { const q = j / m * Math.PI * 2, s = a * (0.7 + r() * 0.5); return [p[0] + Math.cos(q) * s, p[1] + Math.sin(q) * s * 0.75] }) })) } }
    for (let i = 0; i < n * 5; i++) { const p = spot(1.6), t = pick(r, ['stalagmite', 'stalagmite', 'rock', 'rubble', 'mushrooms', 'bones']), s = 0.7 + r() * 0.5; if (p) out.push(el({ k: 'obj', t, x: p[0], y: p[1], w: s, h: s, rot: int(r, 0, 23) * 15 })) }
    const c = spot(3); if (c) out.push(el({ k: 'obj', t: 'campfire', x: c[0], y: c[1], w: 1, h: 1, rot: 0, light: { ...TORCH, bright: 3, dim: 6 } }))
    for (let i = 0; i < n; i++) { const p = spot(3); if (p) out.push(el({ k: 'obj', t: 'crystals', x: p[0], y: p[1], w: 1, h: 1, rot: 0, light: { bright: 1, dim: 3, color: '#8dd8ff', flicker: false } })) }
  }
  return out
}

/* ----------------------------------------------------------------- house */
function house(o) {
  const r = rnd(o.seed), el = mk(r), W = Math.min(o.w - 4, [0, 10, 15, 21][o.size]), H = Math.min(o.h - 4, [0, 8, 11, 15][o.size]), X = Math.floor((o.w - W) / 2), Y = Math.floor((o.h - H) / 2), min = [0, 5, 4, 3][o.density]
  const out = [el({ k: 'shape', op: 'add', s: 'rect', pts: [[X, Y], [X + W, Y + H]] })], walls = [], rooms = [], doors = []
  const split = (q) => {
    const a = q.w >= min * 2, b = q.h >= min * 2; if ((!a && !b) || (q.w * q.h < min * min * 3 && r() < 0.5)) return rooms.push(q)
    if (a && (!b || q.w > q.h || (q.w === q.h && r() < 0.5))) { const s = int(r, min, q.w - min); walls.push({ v: true, at: q.x + s, a: q.y, b: q.y + q.h }); split({ ...q, w: s }); split({ ...q, x: q.x + s, w: q.w - s }) }
    else { const s = int(r, min, q.h - min); walls.push({ v: false, at: q.y + s, a: q.x, b: q.x + q.w }); split({ ...q, h: s }); split({ ...q, y: q.y + s, h: q.h - s }) }
  }
  split({ x: X, y: Y, w: W, h: H })
  for (const s of walls) out.push(el({ k: 'wall', pts: s.v ? [[s.at, s.a], [s.at, s.b]] : [[s.a, s.at], [s.b, s.at]] }))
  // doors: join all rooms, then a second way here and there
  const meet = (p, q) => { for (const [a, b] of [[p, q], [q, p]]) { if (a.x + a.w === b.x) { const s = Math.max(a.y, b.y), e = Math.min(a.y + a.h, b.y + b.h); if (e - s >= 1) return { x: b.x, y: int(r, s, e - 1) + 0.5, rot: 90 } } if (a.y + a.h === b.y) { const s = Math.max(a.x, b.x), e = Math.min(a.x + a.w, b.x + b.w); if (e - s >= 1) return { x: int(r, s, e - 1) + 0.5, y: b.y, rot: 0 } } } }
  const done = [rooms[0]], rest = rooms.slice(1); while (rest.length) { let hit = false; for (const q of rest) { const p = done.find(d => meet(d, q)); if (p) { doors.push({ t: 'door', ...meet(p, q) }); done.push(q); rest.splice(rest.indexOf(q), 1); hit = true; break } } if (!hit) break }
  for (let i = 0; i < rooms.length / 4; i++) { const p = pick(r, rooms), q = pick(r, rooms), m = p !== q && meet(p, q); if (m && !doors.some(d => Math.hypot(d.x - m.x, d.y - m.y) < 2)) doors.push({ t: pick(r, ['door', 'arch', 'curtain']), ...m }) }
  const hall = rooms.filter(q => q.y + q.h === Y + H).sort((a, b) => b.w * b.h - a.w * a.h)[0]; doors.push({ t: 'door', x: hall.x + Math.floor(hall.w / 2) + 0.5, y: Y + H, rot: 0 })
  const edge = (q) => [[q.y === Y, true, q.y], [q.y + q.h === Y + H, true, q.y + q.h], [q.x === X, false, q.x], [q.x + q.w === X + W, false, q.x + q.w]].filter(e => e[0])
  for (const q of rooms) for (const [, hz, v] of edge(q)) { const len = hz ? q.w : q.h, s = (hz ? q.x : q.y) + Math.floor(len / 2) + 0.5, p = hz ? { x: s, y: v, rot: 0 } : { x: v, y: s, rot: 90 }; if (!doors.some(d => Math.hypot(d.x - p.x, d.y - p.y) < 1.4)) doors.push({ t: 'window', ...p }) }
  for (const d of doors) out.push(el({ k: 'door', w: 1, ...d }))
  if (o.furnish) {
    const kinds = ['living', 'kitchen', 'bed', 'study', 'bed', 'store', 'bath'], KIT = { living: [['rug', 3, 2, 'mid'], ['table', 2, 1, 'mid'], ['fireplace', 2, 0.8, 'wall', { light: TORCH }], ['armchair', 1, 1], ['armchair', 1, 1], ['plant', 0.8, 0.8]], kitchen: [['stove', 1, 1, 'wall'], ['counter', 2, 0.8, 'wall'], ['roundtable', 1.4, 1.4, 'mid'], ['barrel', 0.8, 0.8], ['crate', 0.9, 0.9]], bed: [['bed', 1.6, 2, 'wall'], ['wardrobe', 2, 0.7, 'wall'], ['nightstand', 0.6, 0.6, 'wall'], ['rug', 2, 1.4, 'mid']], study: [['desk', 2, 1, 'mid'], ['chair', 0.6, 0.6, 'mid2'], ['bookcase', 2, 0.6, 'wall'], ['bookcase', 2, 0.6, 'wall'], ['globe', 0.7, 0.7]], store: [['crate', 1, 1], ['barrel', 0.8, 0.8], ['barrel', 0.8, 0.8], ['sacks', 1, 1], ['shelf', 2, 0.6, 'wall']], bath: [['bathtub', 2, 1, 'wall'], ['toilet', 0.7, 0.8, 'wall'], ['sink', 0.8, 0.5, 'wall']] }
    ;[hall, ...rooms.filter(q => q !== hall).sort(() => r() - 0.5)].forEach((q, i) => {
      const boxes = doors.filter(d => d.t !== 'window').map(d => [d.x - 0.8, d.y - 0.8, d.x + 0.8, d.y + 0.8]), clear = (b) => b[0] >= q.x + 0.05 && b[1] >= q.y + 0.05 && b[2] <= q.x + q.w - 0.05 && b[3] <= q.y + q.h - 0.05 && !boxes.some(c => b[0] < c[2] && b[2] > c[0] && b[1] < c[3] && b[3] > c[1])
      for (const [t, w, h, where, e] of KIT[q.w * q.h < 14 && i ? pick(r, ['store', 'bath', 'bed']) : i ? kinds[i % kinds.length] : 'living']) {
        const m = [q.x + q.w / 2, q.y + q.h / 2]; let spots = where === 'mid' ? [[...m, 0]] : where === 'mid2' ? [[m[0], m[1] + 0.9, 180]] : []
        if (!spots.length) { const g = 0.12; for (let k = 0; k < 14; k++) { const s = int(r, 0, 3), a = r(); spots.push(s === 0 ? [q.x + w / 2 + g + a * (q.w - w - 2 * g), q.y + h / 2 + g, 0] : s === 1 ? [q.x + w / 2 + g + a * (q.w - w - 2 * g), q.y + q.h - h / 2 - g, 180] : s === 2 ? [q.x + h / 2 + g, q.y + w / 2 + g + a * (q.h - w - 2 * g), 270] : [q.x + q.w - h / 2 - g, q.y + w / 2 + g + a * (q.h - w - 2 * g), 90]) } }
        for (const [x, y, rot] of spots) { const s = rot % 180 !== 0, a = (s ? h : w) / 2, b = (s ? w : h) / 2, bx = [x - a, y - b, x + a, y + b]; if (!clear(bx)) continue; if (t !== 'rug') boxes.push(bx); out.push(el({ k: 'obj', t, x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100, w, h, rot, ...e })); break }
      }
    })
  }
  return out
}
