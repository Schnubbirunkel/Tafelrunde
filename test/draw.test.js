import test from 'node:test'
import assert from 'node:assert/strict'
import { compute, tableWalls, F, cut, snapDoor, rotateEl, boxOf, moveEl, hits, extent } from '../client/src/draw/geom.js'
import { generate } from '../client/src/draw/gen.js'
import { SYM, CATS, blocks } from '../client/src/draw/symbols.js'
import { sightPoly, inPoly } from '../client/src/geo.js'
const sh = (id, s, pts, x = {}) => ({ id, l: 'l1', k: 'shape', op: 'add', s, pts, ...x }), map = (els, x = {}) => ({ w: 40, h: 30, grid: 'square', layers: [{ id: 'l1' }], els, ...x })
const area = (ps) => Math.abs(F(ps).reduce((s, p) => s + p.reduce((q, a, i) => { const b = p[(i + 1) % p.length]; return q + a[0] * b[1] - b[0] * a[1] }, 0) / 2, 0))
const see = (m, a, b, open) => { const segs = tableWalls(m, compute(m, {}), blocks).filter(w => !w.noSight && !(open && w.door)).flatMap(w => w.pts.slice(1).map((p, i) => [...w.pts[i], ...p])); return inPoly(...b, sightPoly(a[0] + 0.013, a[1] + 0.017, segs, 60)) }
const two = [sh('a', 'rect', [[2, 2], [7, 7]]), sh('b', 'path', [[6.5, 4.5], [12.5, 4.5]], { w: 1 }), sh('c', 'rect', [[12, 2], [17, 7]])], door = (x) => ({ id: 'd', l: 'l1', k: 'door', t: 'door', x: 7, y: 4.5, rot: 90, w: 1, ...x })

test('touching rooms become one floor, removing cuts holes', () => {
  const c = compute(map(two), {}); assert.equal(c[0].floor.length, 1); assert.ok(Math.abs(area(c[0].floor) - 55) < 0.05)
  const h = compute(map([sh('a', 'rect', [[0, 0], [10, 10]]), sh('b', 'rect', [[4, 4], [6, 6]], { op: 'sub' })]), {}); assert.equal(h[0].floor.length, 2); assert.ok(Math.abs(area(h[0].floor) - 96) < 0.05)
})
test('adding step by step gives the same as all at once', () => { const cache = {}; for (let i = 1; i <= two.length; i++) compute(map(two.slice(0, i)), cache); assert.ok(Math.abs(area(compute(map(two), cache)[0].floor) - 55) < 0.05); assert.ok(Math.abs(area(compute(map(two.slice(0, 1)), cache)[0].floor) - 25) < 0.05) })
test('a closed door blocks the view, an open one does not', () => {
  assert.ok(see(map(two), [4, 4.5], [14, 4.5])); const m = map([...two, door()]); assert.ok(!see(m, [4, 4.5], [14, 4.5])); assert.ok(see(m, [4, 4.5], [14, 4.5], true)); assert.ok(!see(m, [4, 4.5], [30, 20]))
  assert.ok(!see(map([...two, door({ t: 'secret' })]), [4, 4.5], [14, 4.5])); assert.ok(see(map([...two, door({ t: 'bars' })]), [4, 4.5], [14, 4.5])); assert.ok(see(map([...two, door({ t: 'arch' })]), [4, 4.5], [14, 4.5]))
})
test('doors open up the walls they sit in', () => {
  assert.deepEqual(cut([[0, 0], [10, 0]], [{ x: 5, y: 0, w: 2, rot: 0 }]), [[[0, 0], [4, 0]], [[6, 0], [10, 0]]]); assert.deepEqual(cut([[0, 0], [10, 0]], [{ x: 5, y: 0, w: 2, rot: 90 }]), [[[0, 0], [10, 0]]])
  const ring = [[0, 0], [4, 0], [4, 4], [0, 4], [0, 0]], r = cut(ring, [{ x: 2, y: 0, w: 1, rot: 0 }]); assert.equal(r.length, 1); assert.deepEqual(r[0][0], [2.5, 0]); assert.deepEqual(r[0].at(-1), [1.5, 0])
  const m = map([sh('a', 'rect', [[2, 2], [10, 10]]), { id: 'w', l: 'l1', k: 'wall', pts: [[6, 2], [6, 10]] }, door({ x: 6, y: 5.5 })]); assert.ok(!see(m, [4, 5.5], [8, 5.5])); assert.ok(see(m, [4, 5.5], [8, 5.5], true)); assert.ok(!see(m, [4, 8.5], [8, 8.5], true))
})
test('doors reach the walls of a crooked cave', () => { const m = map([sh('b', 'path', [[2, 5], [18, 5]], { w: 1.3, round: true, rough: 0.1 }), door({ x: 10, y: 5 })]); assert.ok(!see(m, [4, 5], [16, 5])) })
test('secret layers never reach the table', () => { const m = map([...two, sh('x', 'rect', [[20, 20], [25, 25]], { l: 'g' }), door({ l: 'g', id: 'q' })], { layers: [{ id: 'l1' }, { id: 'g', gm: true }] }); assert.ok(tableWalls(m, compute(m, {}), blocks).every(w => !w.door && w.pts.every(p => p[0] < 19))) })
test('doors find their place', () => {
  const m = map(two), c = compute(m, {}), a = snapDoor(m, c, 7.15, 4.4, 1); assert.deepEqual([a.x, a.y, a.rot], [7, 4.5, 90]); const b = snapDoor(m, c, 4.4, 2.1, 1); assert.deepEqual([b.x, b.y, b.rot], [4.5, 2, 0])
})
test('moving, turning and hitting', () => {
  const e = sh('a', 'rect', [[2, 2], [6, 4]]), q = rotateEl(e, 90, 4, 3), b = boxOf(q, 'square'); assert.deepEqual([b.x, b.y, b.w, b.h], [3, 1, 2, 4]); assert.deepEqual(boxOf(moveEl(e, 1, 2), 'square'), { x: 3, y: 4, w: 4, h: 2 }); assert.ok(hits(e, 3, 3, 'square')); assert.ok(!hits(e, 7, 3, 'square'))
  const c = moveEl({ id: 'c', k: 'shape', s: 'cells', pts: [[1, 1]] }, 2, 3, 'square'); assert.deepEqual(c.pts, [[3, 4]])
})
test('generated maps are complete and connected', () => {
  for (const kind of ['dungeon', 'cave', 'house']) for (let seed = 1; seed <= 25; seed++) {
    const m = map(generate(kind, { w: 40, h: 30, seed, size: 1 + seed % 3, density: 1 + seed % 3 })), c = compute(m, {}), b = extent(m)
    assert.deepEqual(m.els, generate(kind, { w: 40, h: 30, seed, size: 1 + seed % 3, density: 1 + seed % 3 })); assert.equal(new Set(m.els.map(e => e.id)).size, m.els.length)
    assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= 40 && b.y + b.h <= 30, `${kind} ${seed} leaves the map`); assert.ok(m.els.every(e => e.k !== 'obj' || SYM[e.t]))
    const outer = c[0].floor.filter(p => p.reduce((s, a, i) => { const n = p[(i + 1) % p.length]; return s + a.X * n.Y - n.X * a.Y }, 0) > 0).length; assert.equal(outer, 1, `${kind} ${seed} has ${outer} separate parts`)
  }
  for (const [w, h] of [[14, 12], [120, 120]]) for (const kind of ['dungeon', 'cave', 'house']) assert.ok(generate(kind, { w, h, seed: 3 }).length)
})
test('symbols are complete', () => { const cs = new Set(CATS.map(c => c[0])); for (const [k, s] of Object.entries(SYM)) { assert.ok(cs.has(s.cat), k); assert.ok(s.name.includes('|') && s.w > 0 && s.h > 0, k) } })
