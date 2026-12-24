import test from 'node:test'
import assert from 'node:assert/strict'
import { roll, calc, checks, outcome } from '../shared/dice.js'
import { TEMPLATES, dieExpr, dieCmd } from '../shared/dicekit.js'
const seq = (...a) => { let i = 0; return () => a[i++ % a.length] }
const T = (e, ...a) => roll(e, seq(...a)).total

test('arithmetic', () => {
  assert.equal(calc('2+3*4'), 14); assert.equal(calc('floor((8-10)/2)'), -1); assert.equal(calc('2**3**2'), 512)
  assert.equal(calc('-(3+2)'), -5); assert.equal(calc('max(1,5,3)'), 5); assert.equal(calc('1d6'), 0); assert.equal(calc('if(gte(5,5),2,1)'), 2)
})
test('keep and drop', () => {
  assert.equal(T('4d6kh3', 1, 4, 5, 6), 15); assert.equal(T('2d20kl1', 7, 18), 7); assert.equal(T('4d6dl1', 1, 4, 5, 6), 15); assert.equal(T('4d6d1', 2, 3, 3, 3), 9)
})
test('explode, compound, penetrate, reroll', () => {
  assert.equal(T('1d6!', 6, 6, 2), 14); assert.equal(T('1d6!!', 6, 3), 9); assert.equal(T('1d6!p', 6, 3), 8)
  assert.equal(T('2d6r<2', 1, 5, 4), 9); assert.equal(T('1d6ro1', 1, 1), 1); assert.equal(T('1d6!>5', 5, 1), 6)
})
test('success counting', () => {
  assert.equal(T('5d10>7', 7, 8, 1, 2, 10), 3); assert.equal(T('5d10>7f1', 7, 8, 1, 2, 10), 2)
})
test('groups, german w, labels, fudge, percent', () => {
  assert.equal(T('{2d6,1d12}kh1', 3, 3, 9), 9); assert.equal(T('{4d6+2d8}kh2', 1, 2, 3, 4, 7, 8), 15); assert.equal(T('2w6+1', 3, 4), 8); assert.equal(T('1d8[Feuer]+2[STR]', 5), 7)
  assert.equal(T('4dF', 1, 2, 3, 3), 1); assert.equal(T('d%', 42), 42); assert.equal(T('(1+1)d6', 2, 3), 5); assert.equal(T('10%3', 1), 1)
})
test('limits and errors', () => {
  assert.throws(() => roll('9999d6', seq(1))); assert.throws(() => roll('1d6+', seq(1))); assert.throws(() => roll('1d6!>1', seq(3))); assert.throws(() => roll('1/0', seq(1)))
  assert.equal(roll('1d20+3', seq(20)).crit, 1); assert.equal(roll('1d20cs>19', seq(19)).crit, 1); assert.equal(roll('2d20kh1', seq(1, 14)).crit, 0)
})
test('system checks', () => {
  assert.equal(checks.coc(60, 0, seq(4, 10)).total, 4)
  assert.equal(checks.coc(60, 0, seq(10, 10)).tone, 'bad')
  assert.equal(checks.coc(60, 1, seq(5, 8, 2)).total, 25); assert.equal(checks.coc(60, -1, seq(5, 8, 2)).total, 85)
  assert.equal(checks.dg(50, 0, seq(44)).tone, 'crit'); assert.equal(checks.dg(50, 0, seq(66)).tone, 'bad'); assert.equal(checks.dg(50, 20, seq(65)).tone, 'good')
  assert.equal(checks.dsa([12, 13, 14], 7, 0, seq(14, 10, 15)).total, 4); assert.equal(checks.dsa([12, 13, 14], 7, 0, seq(1, 1, 15)).tone, 'crit')
})
test('digit dice: d66 and friends', () => {
  assert.equal(T('d66', 6, 3), 63); assert.equal(T('1w66', 5, 4), 54); assert.equal(T('d666', 1, 2, 3), 123); assert.equal(T('d66+2', 6, 3), 65)
  assert.equal(T('2d66', 1, 1, 2, 2), 33); assert.equal(T('2d66kh1', 1, 6, 2, 2), 22); assert.throws(() => roll('d66!', seq(1)))
  assert.equal(T('digits(1d6,1d6)', 3, 6), 36); assert.equal(T('digitshi(1d6,1d6)', 3, 6), 63); assert.equal(T('digitslo(1d6,1d6)', 6, 3), 36)
  const r = roll('digits(1d6[Zehner][#c8372d],1d6[Einer])', seq(6, 3))
  assert.deepEqual(r.parts[0].rolls, [{ v: 6, l: 'Zehner', c: '#c8372d' }, { v: 3, l: 'Einer', c: undefined }]); assert.equal(r.dice[0].c, '#c8372d'); assert.equal(r.expr, 'digits(1d6[Zehner],1d6[Einer])')
  assert.equal(T('digits(1d10,1d10)', 10, 7), 7); assert.equal(T('digits0(1d10,1d10)', 10, 10), 100); assert.throws(() => T('digits(1d20,1d6)', 15, 1))
})
test('dice with own faces', () => {
  assert.equal(T('3d{-1,0,+1}', 1, 3, 3), 1); assert.equal(T('2d{1,3,5}kh1', 1, 3), 5)
  assert.deepEqual(roll('4d{Treffer,2 Treffer+Schild,-}', seq(1, 1, 2, 3)).syms, { Treffer: 4, Schild: 1 })
  assert.throws(() => roll('1d{a}', seq(1))); assert.equal(roll('1d6', seq(1)).syms, undefined)
})
test('outcome texts', () => {
  const o = '11-16=Patzer; 66: Volltreffer; 70+=Wow; *=Nichts'
  assert.deepEqual([12, 66, 71, 40].map(n => outcome(o, n)), ['Patzer', 'Volltreffer', 'Wow', 'Nichts']); assert.equal(outcome('', 3), '')
})
test('dice kit commands can be rolled', () => {
  for (const [, , , o] of TEMPLATES) for (let i = 0; i < 40; i++) roll(dieExpr(o), n => 1 + Math.floor(Math.random() * n))
  const P = { mode: 'pool', dice: [{ n: 3, s: 6 }] }
  assert.equal(T(dieExpr({ ...P, rule: 'succ', min: 5, ex: true, ones: true }), 6, 5, 1, 2), 1)
  assert.equal(T(dieExpr({ ...P, rule: 'kh', k: 2, plus: '-1' }), 2, 5, 6), 10)
  assert.equal(T(dieExpr({ ...P, dice: [{ n: 1, s: 8 }, { n: 2, s: 6 }], rule: 'kh', k: 2 }), 7, 1, 4), 11)
  assert.equal(T(dieExpr({ ...P, re: true, ex: true }), 1, 6, 2, 3, 4), 15)
  assert.equal(dieCmd({ mode: 'formula', f: '/r 1d6 # x', out: '1=A\n2=B' }, 'Test', '/gr', 2), '/gr 1d6 + 2 ?? 1=A; 2=B # Test')
})
