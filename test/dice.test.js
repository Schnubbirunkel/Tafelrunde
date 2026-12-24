import test from 'node:test'
import assert from 'node:assert/strict'
import { roll, calc, checks } from '../shared/dice.js'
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
