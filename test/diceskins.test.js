import test from 'node:test'
import assert from 'node:assert/strict'
import { SKINS, FONTS, palette, contrast, skinFor } from '../client/src/dice/skins.js'
import { fit, inset, place } from '../client/src/dice/skinpaint.js'
import { SYSTEMS } from '../shared/systems.js'

test('every game system has its own look, unknown settings fall back to it', () => {
  const looks = Object.keys(SYSTEMS).map(s => skinFor('', s)); assert.equal(new Set(looks).size, looks.length)
  for (const s of Object.keys(SYSTEMS)) assert.ok(SKINS[skinFor(undefined, s)].sys.includes(s), s)
  assert.equal(skinFor('metal', 'dnd5e'), 'metal'); assert.equal(skinFor('nope', 'coc7'), 'deep'); assert.equal(skinFor('toString', 'coc7'), 'deep'); assert.equal(skinFor('', 'd_custom'), 'lantern')
})
test('numbers are readable on every look, also when dyed', () => {
  for (const k of Object.keys(SKINS)) {
    assert.ok(FONTS[SKINS[k].font], k)
    for (const c of [undefined, '#c8332c', '#f4efe2', '#000000', '#ffffff', '#808080', '#2f6fd0', '#ffbe3d', 'rubbish']) { const p = palette(k, c); assert.ok(contrast(p.ink, p.base) >= 4, `${k} ${c}: ${contrast(p.ink, p.base)}`) }
    assert.equal(palette(k, '#c8332c').base, '#c8332c', 'a colour with a meaning stays that colour')
  }
})
test('labels stay inside their face', () => {
  const ngon = (n) => Array.from({ length: n }, (_, i) => [Math.cos(Math.PI / 2 + i * 2 * Math.PI / n), Math.sin(Math.PI / 2 + i * 2 * Math.PI / n)])
  for (const n of [3, 4, 5]) for (const [hw, hh] of [[20, 36], [45, 36], [150, 40]]) {
    const room = inset(ngon(n), 0.1), [k, y] = place(room, hw, hh); assert.ok(k > 0)
    assert.ok(fit(room, 0, y, hw * k, hh * k) >= 1 - 1e-9)
    for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) assert.ok(ngon(n).every(([a, b], i, all) => { const [c, d] = all[(i + 1) % n]; return (c - a) * (y + z * hh * k - b) - (d - b) * (x * hw * k - a) > 0 }))
  }
})
