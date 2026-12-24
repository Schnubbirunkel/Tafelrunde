import test from 'node:test'
import assert from 'node:assert/strict'
import { snap, snapPoint, pathCells, sightPoly, inPoly, toAxial, fromAxial, cross } from '../client/src/geo.js'
const sq = { type: 'square', size: 70, ox: 0, oy: 0 }, hx = { type: 'hexr', size: 70, ox: 0, oy: 0 }, hc = { type: 'hexc', size: 70, ox: 0, oy: 0 }
test('snapping', () => { assert.deepEqual(snap(sq, 80, 10), [105, 35]); assert.deepEqual(snap(sq, 80, 60, 140, 140), [70, 70]); assert.deepEqual(snapPoint(sq, 66, 38), [70, 35]) })
test('distance rules', () => {
  const p = [[35, 35], [35 + 70 * 4, 35 + 70 * 4]]
  assert.equal(pathCells(sq, p, 'cheb'), 4); assert.equal(pathCells(sq, p, 'alt'), 6); assert.equal(pathCells(sq, p, 'manh'), 8); assert.ok(Math.abs(pathCells(sq, p, 'euclid') - 5.657) < 0.01)
})
test('hex round trip', () => { for (const g of [hx, hc]) for (const [q, r] of [[0, 0], [3, -2], [-4, 5]]) assert.deepEqual(toAxial(g, ...fromAxial(g, q, r)), [q, r]); assert.equal(pathCells(hx, [fromAxial(hx, 0, 0), fromAxial(hx, 3, -1)]), 3) })
test('walls block sight and movement', () => {
  const p = sightPoly(0, 0, [[50, -50, 50, 50]], 500)
  assert.ok(inPoly(40, 0, p)); assert.ok(!inPoly(80, 0, p)); assert.ok(inPoly(-80, 0, p)); assert.ok(inPoly(60, 90, p)); assert.ok(cross(0, 0, 100, 0, 50, -50, 50, 50)); assert.ok(!cross(0, 0, 40, 0, 50, -50, 50, 50))
})
