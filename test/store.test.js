// The client's view of the documents while its own changes are still on their way.
import test from 'node:test'
import assert from 'node:assert/strict'
const socks = []
class WS { constructor() { this.readyState = 0; this.out = []; socks.push(this) } send(s) { const m = JSON.parse(s); if (m.t !== 'hb') this.out.push(m) } close() { this.readyState = 3 } }
Object.assign(globalThis, { document: { documentElement: {}, addEventListener() {} }, innerWidth: 1200, location: { protocol: 'http:', host: 'x' }, WebSocket: WS })
globalThis.localStorage ??= { getItem: () => null, setItem() {} }
const S = await import('../client/src/store.js')
const ws = () => socks.at(-1), say = (m) => ws().onmessage({ data: JSON.stringify(m) }), init = (docs) => say({ t: 'init', now: 0, docs, game: { id: 'g' }, me: { id: 'u', gm: true }, members: [], scene: 's', chat: [], explored: 'bild' })
const open = () => { ws().readyState = 1; ws().onopen() }, tok = (x = 0) => ({ id: 'a', type: 'item', sceneId: 's', x })
const fresh = (docs) => { S.disconnect(); S.connect('g'); open(); init(docs) }, x = () => S.get('a')?.x
test.after(() => S.disconnect())

test('late echoes do not push back newer changes', () => {
  fresh([tok()]); for (const v of [1, 2, 3]) S.up('a', { x: v }); assert.equal(x(), 3); const n = ws().out.map(m => m.n)
  say({ t: 'up', id: 'a', p: { x: 1 } }); assert.equal(x(), 3); say({ t: 'ok', n: n[0] }); assert.equal(x(), 3)
  say({ t: 'up', id: 'a', p: { y: 5 } }); assert.deepEqual([x(), S.get('a').y], [3, 5]) // someone else's change comes through at once
  for (const i of [1, 2]) { say({ t: 'up', id: 'a', p: { x: i + 1 } }); say({ t: 'ok', n: n[i] }) } assert.equal(x(), 3)
  say({ t: 'up', id: 'a', p: { x: 9 } }); assert.equal(x(), 9)
})
test('what the server refuses disappears again', () => {
  fresh([tok()]); S.up('a', { x: 5 }); S.add({ id: 'b', type: 'item', sceneId: 's' }); S.del('a'); assert.ok(!S.get('a') && S.get('b'))
  say({ t: 'ok', n: ws().out.at(-1).n }); assert.equal(x(), 0); assert.ok(!S.get('b'))
})
test('changes survive a lost connection', () => {
  fresh([tok()]); S.up('a', { x: 5 }); ws().onclose(); S.up('a', { y: 7 }); S.connect('g'); open(); init([tok()])
  assert.deepEqual([x(), S.get('a').y], [5, 7]); assert.deepEqual(ws().out.map(m => m.p), [{ x: 5 }, { y: 7 }])
})
test('changing the scene leaves nothing behind', () => {
  fresh([tok()]); S.up('a', { x: 5 }); S.add({ id: 'b', type: 'item', sceneId: 't' }); say({ t: 'scene', id: 't', docs: [{ id: 'b', type: 'item', sceneId: 't', z: 1 }], explored: null })
  assert.ok(!S.get('a') && S.get('b')); say({ t: 'ok', n: ws().out.at(-1).n }); assert.ok(!S.get('a')); assert.equal(S.get('b').z, 1); assert.equal(S.explored, null)
})
