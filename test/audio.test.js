import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { kindOf, loops, ytId, upgradeTrack } from '../shared/audio.js'
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'tr-audio-'))
const { createGame, run, newId } = await import('../server/db.js')
const { room } = await import('../server/room.js')
const { bundled, searchSounds, isoDur, searchYoutube, fromFreesound } = await import('../server/sounds.js')

test('old tracks: refused addresses go, own files stay', () => {
  assert.equal(upgradeTrack({ src: 'https://sounds.tabletopaudio.com/1_x.mp3', by: 'tta' }), null)
  const d = upgradeTrack({ src: 'a_0123456789abcdef', by: 'tta', ref: 'x', name: 'N' }); assert.equal(d.kind, 'music'); assert.match(d.credit.text, /Tabletop Audio/); assert.ok(!('ref' in d))
  assert.equal(upgradeTrack({ src: 'a_0123456789abcdef', sfx: true }).kind, 'sfx')
})
test('youtube addresses', () => {
  for (const u of ['https://www.youtube.com/watch?v=jNQXAC9IVRw', 'https://youtu.be/jNQXAC9IVRw?t=3', 'https://www.youtube.com/watch?list=x&v=jNQXAC9IVRw', 'yt:jNQXAC9IVRw']) assert.equal(ytId(u), 'jNQXAC9IVRw')
  assert.equal(ytId('dungeon music'), undefined); assert.equal(isoDur('PT1H2M3S'), 3723); assert.equal(isoDur('P0D'), 0)
})
test('every bundled sound has a file, a source and two names', () => {
  assert.equal(new Set(bundled.map(s => s.id)).size, bundled.length)
  for (const s of bundled) { assert.ok(fs.statSync(new URL('../client/public' + s.src, import.meta.url)).size > 1000, s.id); assert.ok(s.by && s.fs && s.dur > 0 && s.name.split('|').length === 2, s.id) }
})
test('search finds bundled sounds in both languages and needs a key online', async () => {
  assert.ok((await searchSounds('regen', 'amb')).own.some(s => s.id === 'regen')); assert.ok((await searchSounds('cave', 'amb')).own.some(s => s.id === 'hoehle')); assert.equal((await searchSounds('regen', 'sfx')).own.length, 0)
  await assert.rejects(searchYoutube('x'), /API/)
  assert.equal(fromFreesound({ id: 1, name: 'a.wav', username: 'u', license: 'http://creativecommons.org/licenses/by-nc/4.0/', previews: {} }, 'amb').credit.text, 'u, CC BY-NC 4.0')
})
run('INSERT INTO users VALUES(?,?,?,?,?,?,?)', 'u_x', 'x', null, 0, 0, '{}', 0)
const table = () => {
  const rm = room(createGame('u_x', 'T')), casts = []; rm.cast = (m) => casts.push(m)
  const c = { gm: true, uid: 'u_x' }, add = (kind, x) => { const id = newId('d'); rm.put({ id, type: 'track', kind, name: kind, src: '/x', loop: kind !== 'sfx', play: { on: false }, ...x }); return id }
  return { rm, c, add, casts, on: (id) => !!rm.docs.get(id).play.on, op: (a, id, x) => rm.audioOp(c, { a, id, ...x }), end: () => { for (const t of rm.timers.values()) clearTimeout(t); clearTimeout(rm.saveT) } }
}
test('music, ambience and effects run independently', () => {
  const { add, on, op, casts, end } = table(), m1 = add('music'), m2 = add('music'), a1 = add('amb'), a2 = add('amb'), f = add('sfx')
  op('play', m1, { solo: true }); op('play', a1, { solo: true }); op('play', a2, { solo: true }); op('play', f)
  assert.ok(on(m1) && on(a1) && on(a2)); assert.ok(!on(f)); assert.equal(casts.at(-1).t, 'sfx')
  op('play', m2, { solo: true }); assert.ok(!on(m1) && on(m2) && on(a1) && on(a2))
  op('stopAll', null, { kind: 'amb' }); assert.ok(on(m2) && !on(a1)); end()
})
test('a mood starts its sounds together and queues its music', () => {
  const { rm, add, on, op, end } = table(), m1 = add('music', { dur: 100 }), m2 = add('music', { dur: 100 }), old = add('music'), a1 = add('amb'), a2 = add('amb'), mood = newId('d')
  rm.put({ id: mood, type: 'mood', name: 'M', items: [{ id: m1, vol: 0.2 }, { id: m2 }, { id: a1 }, { id: 'd_gone' }] })
  op('play', old); op('play', a1); op('play', a2); const at = rm.docs.get(a1).play.at
  op('mood', mood)
  assert.ok(on(m1) && !on(m2) && on(a1) && !on(a2) && !on(old)); assert.equal(rm.docs.get(m1).vol, 0.2); assert.equal(rm.docs.get(a1).play.at, at); assert.equal(rm.data.mood, mood)
  assert.ok(!loops(rm.docs.get(m1))); assert.ok(rm.timers.has(m1))
  rm.trackEnd(m1); assert.ok(!on(m1) && on(m2)); rm.trackEnd(m2); assert.ok(on(m1) && on(a1))
  op('stopAll'); assert.ok(!on(m1) && !on(a1)); assert.equal(rm.data.mood, null)
  assert.equal(rm.view(rm.docs.get(mood), { uid: 'p' }), null); assert.equal(kindOf({}), 'music'); end()
})
