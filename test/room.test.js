import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
process.env.DATA_DIR = fs.mkdtempSync('/tmp/tafelrunde-test-')
const { run, get, createGame, putDoc, newId } = await import('../server/db.js'), { room, rooms } = await import('../server/room.js')
for (const u of ['u_1', 'u_2']) run('INSERT INTO users(id,name,pass,guest,admin,settings,created) VALUES(?,?,NULL,0,0,?,0)', u, u, '{}')
const wait = (ms) => new Promise(r => setTimeout(r, ms))
const client = (rm, uid, gm) => { const c = { uid, name: uid, gm, got: [], send: (m) => c.got.push(structuredClone(m)), raw: (s) => c.got.push(JSON.parse(s)), ws: { closed: false, close() { this.closed = true; rm.leave(c) } } }; rm.join(c); return c }
const table = (...ds) => { const g = createGame('u_1', 'Runde'); run("INSERT INTO members VALUES(?,'u_2','player',0)", g); const ids = ds.map(d => { const id = newId('d'); putDoc(g, { id, ...d }); return id }); const rm = room(g); return { g, rm, ids, gm: client(rm, 'u_1', true), pl: client(rm, 'u_2', false) } }
const last = (c, t) => c.got.filter(m => m.t === t).at(-1)

test('a deleted game sends everyone away and is never written again', async () => {
  const { g, rm, ids: [s, m], gm, pl } = table({ type: 'scene', name: 'A' }, { type: 'track', kind: 'music', src: 'x', dur: 0.2, play: { on: false } })
  rm.handle(gm, { t: 'audio', a: 'play', id: m }); rm.handle(gm, { t: 'up', id: s, p: { name: 'B' } })
  rm.close(); run('DELETE FROM games WHERE id=?', g)
  assert.ok(gm.ws.closed && pl.ws.closed && last(pl, 'kicked') && !rooms.has(g))
  rm.receive(gm, { t: 'up', id: s, p: { name: 'C' } }); rm.receive(gm, { t: 'chat', text: 'hallo' }); await wait(700) // would have thrown a foreign key error in a timer
  assert.equal(get('SELECT count(*) n FROM docs WHERE game_id=?', g).n, 0)
})
test('deleting a scene takes everyone on it somewhere else', () => {
  const { rm, ids: [a, b], gm, pl } = table({ type: 'scene', name: 'A' }, { type: 'scene', name: 'B' })
  rm.handle(gm, { t: 'activate', id: a }); rm.handle(gm, { t: 'assign', u: 'u_2', id: b }); rm.handle(gm, { t: 'view', id: b })
  assert.deepEqual([gm.sceneId, pl.sceneId], [b, b])
  rm.handle(gm, { t: 'del', id: b }); assert.deepEqual([gm.sceneId, pl.sceneId, rm.data.assign], [a, a, {}]); assert.equal(last(gm, 'scene').id, a); assert.equal(last(pl, 'scene').id, a)
  rm.handle(gm, { t: 'del', id: a }); assert.deepEqual([gm.sceneId, pl.sceneId, rm.data.activeScene], [null, null, null])
})
test('numbered changes are answered after their effects, also refused ones', () => {
  const { rm, ids: [s], gm, pl } = table({ type: 'scene', name: 'A' })
  gm.got = []; rm.receive(gm, { t: 'up', id: s, p: { name: 'B' }, n: 7 }); assert.deepEqual(gm.got, [{ t: 'up', id: s, p: { name: 'B' } }, { t: 'ok', n: 7 }])
  pl.got = []; rm.receive(pl, { t: 'up', id: s, p: { name: 'C' }, n: 1 }); assert.deepEqual(pl.got, [{ t: 'ok', n: 1 }]); assert.equal(rm.docs.get(s).name, 'B')
  const d = { id: newId('d'), type: 'handout', name: 'Brief' }, n = rm.docs.size; rm.receive(gm, { t: 'new', d, n: 8 }); rm.receive(gm, { t: 'new', d, n: 8 }); assert.equal(rm.docs.size, n + 1)
})
test('cards taken out of a deck in use do not break drawing', () => {
  const { rm, ids: [k], gm } = table({ type: 'deck', name: 'Deck', cards: [{ id: 'a', name: 'A' }], pile: ['a', 'weg'], discard: ['weg'], hands: { u_1: ['weg', 'a'] }, show: true, draw: true })
  gm.got = []; rm.handle(gm, { t: 'deck', id: k, a: 'draw', to: 'chat', n: 3 }); assert.deepEqual(last(gm, 'chat').m.cards.map(c => c.name), ['A'])
  const d = rm.docs.get(k); assert.deepEqual([d.pile, d.discard, d.hands.u_1], [[], ['a'], ['a']])
})
test('tables with fractional weights roll', () => {
  const { rm, gm } = table({ type: 'table', name: 'Wetter', rows: [{ text: 'Regen', w: 0.5 }, { text: 'Sonne', w: 1.5 }, { text: 'nie', w: 0 }], show: true })
  for (let i = 0; i < 30; i++) { gm.got = []; rm.handle(gm, { t: 'chat', text: '/table Wetter' }); assert.ok(!last(gm, 'err'), JSON.stringify(gm.got)); assert.match(JSON.stringify(last(gm, 'chat')), /Regen|Sonne/) }
})
test('a secret door is a wall until it stands open', () => {
  const { rm, ids: [s], gm, pl } = table({ type: 'scene', name: 'A' }); rm.handle(gm, { t: 'activate', id: s })
  const w = rm.create(gm, { type: 'item', kind: 'wall', sceneId: s, layer: 'light', door: 'secret', lock: true, pts: [[0, 0], [9, 0]] })
  assert.deepEqual([rm.view(w, pl).door, rm.view(w, pl).lock], ['', undefined]); rm.handle(gm, { t: 'door', id: w.id }); assert.deepEqual([last(pl, 'up').p.door, last(pl, 'up').p.open], ['secret', true])
})
test('pausing twice keeps the place in the music', () => {
  const { rm, ids: [m], gm } = table({ type: 'track', kind: 'music', src: 'x', dur: 100, play: { on: true, at: Date.now() - 20000, pos: 0 } })
  for (let i = 0; i < 2; i++) { rm.handle(gm, { t: 'audio', a: 'pause', id: m }); assert.ok(Math.abs(rm.docs.get(m).play.pos - 20) < 1) } rm.disarm(m)
})
