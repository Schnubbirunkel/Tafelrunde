import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
process.env.DATA_DIR = fs.mkdtempSync('/tmp/tafelrunde-test-')
const { run, get, createGame, putDoc, newId, assetPath } = await import('../server/db.js'), { room } = await import('../server/room.js'), { listFiles, cleanUp } = await import('../server/storage.js')
const OLD = Date.now() - 3 * 864e5
const file = (name, { ready = 1, created = OLD, kind = 'image' } = {}) => { const id = newId('a'); fs.writeFileSync(assetPath(id), 'x'.repeat(100)); fs.writeFileSync(assetPath(id) + '.t', 'y'.repeat(10)); run('INSERT INTO assets VALUES(?,?,?,?,?,?,?,?,?,?,?)', id, 'u_1', null, name, kind, 'image/png', 100, '', '{}', ready, created); return id }
run("INSERT INTO users VALUES('u_1','Sven',NULL,0,1,'{}',0)")
const gid = createGame('u_1', 'Runde'), doc = (d) => putDoc(gid, { id: newId('d'), ...d })
const there = (id) => !!get('SELECT 1 FROM assets WHERE id=?', id) && fs.existsSync(assetPath(id))

test('files in use are recognised everywhere', () => {
  const f = Object.fromEntries(['karte', 'musik', 'buch', 'gezeichnet', 'text', 'tisch', 'chat', 'konto', 'frei'].map(n => [n, file(n)]))
  doc({ type: 'item', kind: 'image', img: f.karte }); doc({ type: 'track', kind: 'music', src: f.musik }); doc({ type: 'book', file: f.buch }); doc({ type: 'map', layers: [{ objs: [{ img: f.gezeichnet }] }] }); doc({ type: 'handout', text: `![Bild](/a/${f.text})` })
  run("UPDATE games SET data=json_set(data,'$.img',?) WHERE id=?", f.tisch, gid)
  run('INSERT INTO messages(game_id,data) VALUES(?,?)', gid, JSON.stringify({ as: { img: f.chat } })); run("UPDATE users SET settings=? WHERE id='u_1'", JSON.stringify({ pic: f.konto }))
  const ls = listFiles().files, by = (n) => ls.find(x => x.name === n)
  assert.deepEqual(ls.filter(x => !x.used).map(x => x.name), ['frei']); assert.equal(by('frei').size, 110)
  assert.deepEqual([by('karte').games[0].name, by('karte').chats, by('chat').games, by('chat').chats[0].name], ['Runde', [], [], 'Runde'])
  const all = Object.values(f)
  assert.deepEqual(cleanUp({ ids: all }), { n: 1, size: 110, kept: 8 }); assert.ok(!there(f.frei) && !fs.existsSync(assetPath(f.frei) + '.t') && there(f.karte))
  assert.equal(cleanUp({ ids: [f.karte], used: [f.karte] }).n, 1); assert.ok(!there(f.karte))
})
test('a file placed a moment ago is kept, even before the room is saved', () => {
  const id = file('neu'), rm = room(gid); rm.put({ id: newId('d'), type: 'handout', img: id })
  const pdf = file('brief.pdf', { kind: 'pdf' }); rm.put({ id: newId('d'), type: 'handout', file: pdf }); assert.equal(cleanUp({ ids: [pdf], used: [] }).kept, 1)
  assert.equal(cleanUp({ ids: [id], used: [] }).kept, 1); assert.ok(there(id))
})
test('running uploads stay, abandoned ones and stray files can go', () => {
  const now = file('läuft', { ready: 0, created: Date.now() }), dead = file('abgebrochen', { ready: 0 }), stray = newId('a'), fresh = newId('a')
  for (const s of [stray, fresh]) fs.writeFileSync(assetPath(s), 'zz')
  fs.utimesSync(assetPath(stray), OLD / 1000, OLD / 1000)
  const l = listFiles(); assert.ok(!l.files.some(x => x.id === now)); assert.ok(l.files.find(x => x.id === dead).broken); assert.deepEqual(l.strays, { n: 1, size: 2 })
  assert.deepEqual(cleanUp({ ids: [now, dead, '../tafelrunde.db'], strays: true }), { n: 2, size: 112, kept: 1 })
  assert.ok(there(now) && !there(dead) && !fs.existsSync(assetPath(stray)) && fs.existsSync(assetPath(fresh)))
})
