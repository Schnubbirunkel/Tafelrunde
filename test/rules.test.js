import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { SYSTEMS, attr } from '../shared/systems.js'
import { checks } from '../shared/dice.js'
process.env.DATA_DIR = fs.mkdtempSync('/tmp/tafelrunde-test-')
const { tidy, match } = await import('../server/books.js')
const seq = (...v) => () => v.shift()

test('blade runner checks', () => {
  assert.deepEqual([checks.br([10, 8], 0, seq(10, 6)).total, checks.br([10, 8], 0, seq(10, 6)).tone], [3, 'crit'])
  assert.deepEqual(checks.br([8, 12], 1, seq(1, 2, 3)).pool.map(d => d.s), [12, 8, 8])
  assert.deepEqual(checks.br([8, 12], -1, seq(5)).pool.map(d => d.s), [12])
  const first = checks.br([10, 8], 0, seq(1, 4)); assert.equal(first.canPush, true)
  const pushed = checks.brPush(first.pool, 0, seq(7))
  assert.deepEqual([pushed.pool.map(d => d.v), pushed.total, pushed.pushes, pushed.dice.length], [[1, 7], 1, 1, 1])
  assert.match(pushed.outcome, /1 Schaden oder Stress/)
})
test('cyberpunk checks', () => {
  assert.deepEqual([checks.cp(12, null, seq(10, 4)).total, checks.cp(12, null, seq(10, 4)).tone], [26, 'crit'])
  assert.match(checks.cp(12, null, seq(5)).outcome, /durchschnittlich \(15\)/)
  assert.equal(checks.cp(30, 10, seq(1, 7)).tone, 'bad'); assert.equal(checks.cp(30, 10, seq(1, 2)).tone, 'fail')
  assert.equal(checks.cp(10, 15, seq(5)).tone, 'good'); assert.equal(checks.cp(10, 15, seq(4)).tone, 'fail')
})
test('derived values of the new sheets', () => {
  const b = k => attr(SYSTEMS.bladerunner, { str: 10, agi: 8, int: 8, emp: 8, replicant: 1 }, k)
  assert.equal(b('hp_max'), 7); assert.equal(b('resolve_max'), 2)
  const c = (k, hp) => attr(SYSTEMS.cyberpunk2020, { ref: 8, int: 7, cool: 6, body: 7, ma: 6, emp: 5, hp }, k)
  assert.deepEqual([c('wound', 40), c('wound', 36), c('wound', 32), c('wound', 28), c('wound', 27)], [0, 1, 2, 3, 4])
  assert.deepEqual([c('ref_e', 40), c('ref_e', 32), c('ref_e', 28), c('int_e', 28), c('ref_e', 20)], [8, 6, 4, 4, 3])
  assert.deepEqual([c('btm'), c('stun', 32), c('death', 20), c('hum_max'), c('run')], [2, 6, 6, 50, 18])
})
test('reference entries fit the sheets', () => {
  for (const f of fs.readdirSync('client/src/ref')) {
    const def = SYSTEMS[f.replace('.json', '')]; assert.ok(def, f)
    const keys = new Set(def.sections.flatMap(s => (s.fields || []).flatMap(x => [x.k, x.max, x.k + '_p']))), lists = Object.fromEntries(def.sections.filter(s => s.list).map(s => [s.list, s.cols.map(c => c.k)]))
    for (const e of JSON.parse(fs.readFileSync('client/src/ref/' + f))) {
      for (const k of Object.keys({ ...e.a?.set, ...e.a?.npc })) if (k !== 'attacks') assert.ok(keys.has(k), `${f} ${e.n}: ${k}`)
      for (const [l, rows] of Object.entries(e.a?.rows || {})) for (const r of rows) for (const c of Object.keys(r)) assert.ok(lists[l]?.includes(c), `${f} ${e.n}: ${l}.${c}`)
    }
  }
})
test('book text and search', () => {
  assert.equal(tidy('Die Stabili-\ntät sinkt\num 1W6.  D&D-\nRegel'), 'Die Stabilität sinkt um 1W6. D&D- Regel')
  const p = 'Wer den Ghul sieht, verliert Stabilität.', low = p.toLowerCase()
  assert.equal(match(p, low, ['ghul', 'drache'], 'ghul drache'), null)
  assert.ok(match(p, low, ['ghul', 'sieht'], 'ghul sieht').score > match(p, low, ['sieht', 'ghul'], 'sieht ghul').score)
})
