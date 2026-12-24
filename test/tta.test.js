import test from 'node:test'
import assert from 'node:assert/strict'
import { ttaKey, ttaMatch } from '../shared/tta.js'
const list = [{ id: 1, src: 'https://sounds.tabletopaudio.com/1_The_Inner_Core.mp3' }, { id: 4, src: 'https://sounds.tabletopaudio.com/4_Solemn_Vow-a.mp3' }]
test('saved Tabletop Audio files find their entry', () => {
  assert.equal(ttaMatch('1_The_Inner_Core.mp3', list).id, 1)
  assert.equal(ttaMatch('1_The_Inner_Core (2).mp3', list).id, 1)
  assert.equal(ttaMatch('4_Solemn_Vow-a.mp3', list).id, 4)
})
test('other files are left alone', () => {
  for (const n of ['The Inner Core.mp3', '1.mp3', '', '01 Intro.mp3', '14_The_Inner_Core.mp3']) assert.equal(ttaMatch(n, list), undefined)
  assert.equal(ttaKey('%E0%A4%A.mp3'), '')
  assert.equal(ttaMatch('x.mp3', [{ src: 'a_0123456789abcdef' }]), undefined)
})
