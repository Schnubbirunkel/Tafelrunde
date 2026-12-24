import test from 'node:test'
import assert from 'node:assert/strict'
import { SYSTEMS, attr } from '../shared/systems.js'
test('5e derived values', () => {
  const g = k => attr(SYSTEMS.dnd5e, { dex: 16, level: 5, sk_stealth_p: 2, spell_ab: 'dex_mod' }, k)
  assert.equal(g('dex_mod'), 3); assert.equal(g('pb'), 3); assert.equal(g('sk_stealth'), 9); assert.equal(g('spell_dc'), 14); assert.equal(g('pp'), 10); assert.equal(g('str_mod'), 0)
})
test('coc and dg derived values', () => {
  const g = k => attr(SYSTEMS.coc7, { con: 60, siz: 70, dex: 80, str: 40 }, k)
  assert.equal(g('hp_max'), 13); assert.equal(g('dodge'), 40); assert.equal(g('san_max'), 99); assert.equal(g('mov'), 8)
  assert.equal(attr(SYSTEMS.deltagreen, { str: 12, con: 13 }, 'hp_max'), 13)
  assert.equal(attr(SYSTEMS.dsa5, { mu: 14, ge: 13 }, 'ini'), 14)
})
test('field keys are unique', () => {
  for (const d of Object.values(SYSTEMS)) { const ks = d.sections.flatMap(s => s.fields || []).map(f => f.k); assert.equal(new Set(ks).size, ks.length, d.id) }
})
