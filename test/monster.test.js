import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
process.env.DATA_DIR = fs.mkdtempSync('/tmp/tafelrunde-test-')
const { run, createGame, newId } = await import('../server/db.js'), { room } = await import('../server/room.js'), { processChat } = await import('../server/chat.js')
const { MONSTERS, monster } = await import('../client/src/monsters.js')
for (const u of ['u_gm', 'u_p']) run("INSERT INTO users(id,name,pass,guest,admin,settings,created) VALUES(?,?,NULL,0,1,'{}',0)", u, u)
const rm = room(createGame('u_gm', 'T')), scene = newId('d'); rm.put({ id: scene, type: 'scene', name: 'S' })
const client = (uid, gm) => { const got = [], c = { uid, gm, name: uid, sceneId: scene, got, send: m => got.push(m), raw: s => got.push(JSON.parse(s)) }; rm.clients.add(c); return c }
const gm = client('u_gm', true), pl = client('u_p', false)
const make = (x = {}) => rm.create(gm, { type: 'item', kind: 'token', sceneId: scene, layer: 'token', x: 0, y: 0, w: 70, h: 70, name: 'Grimzahn', showName: true, desc: 'Fürchtet Feuer', bars: [{ v: 7, m: 13, vis: '' }], initFormula: '1d20+3', ...x })
const got = () => JSON.stringify(pl.got.splice(0))

test('hidden hit points never reach the players, not even when they change', () => {
  const it = make(), first = got(); assert.ok(first.includes('Grimzahn')); assert.ok(!/:13[,}\]]|Feuer|1d20/.test(first))
  assert.deepEqual(rm.view(it, pl).bars, [null])
  rm.update(gm, it.id, { bars: [{ v: 2, m: 13, vis: '' }] }); assert.equal(got(), '[]')
  assert.throws(() => processChat(rm, pl, { text: '/r 1d1+@{selected|bar1}', sel: it.id }), /kennst du nicht/)
  assert.throws(() => processChat(rm, pl, { text: '/r 1d1+@{selected|bar1_max}', sel: it.id }), /kennst du nicht/)
  assert.ok(processChat(rm, gm, { text: '/r 1d1+@{selected|bar1}', sel: it.id }).length)
})
test('the bar alone gives no numbers away, all shows them', () => {
  const it = make({ bars: [{ v: 7, m: 13, vis: 'pct' }] }); assert.deepEqual(rm.view(it, pl).bars, [{ p: 0.55, vis: 'pct' }])
  for (const [v, p] of [[0, 0], [1, 0.05], [999, 0.95], [1000, 1]]) assert.equal(rm.view({ ...it, bars: [{ v, m: 1000, vis: 'pct' }] }, pl).bars[0].p, p)
  rm.update(gm, it.id, { bars: [{ v: 7, m: 13, vis: 'all' }] }); assert.equal(rm.view(rm.docs.get(it.id), pl).bars[0].v, 7)
  rm.update(gm, it.id, { showDesc: true }); assert.ok(got().includes('Feuer')); rm.update(gm, it.id, { showDesc: false }); assert.equal(rm.view(rm.docs.get(it.id), pl).desc, undefined)
})
test('a name the players may not know stays out of initiative and chat', () => {
  const it = make({ name: 'Geheimling', showName: false }); got(); rm.rollInit(gm, [it.id])
  const g = got(); assert.ok(!g.includes('Geheimling') && g.includes('???')); assert.equal(rm.combat().entries.find(e => e.ref === it.id).name, 'Geheimling')
  rm.update(gm, it.id, { showName: true }); assert.ok(got().includes('"name":"Geheimling"') && rm.view(rm.combat(), pl).entries.some(e => e.name === 'Geheimling'))
})
test('the monster list belongs to the GM', () => {
  const d = rm.create(gm, { type: 'monster', name: 'Drache', hp: 200 }); assert.ok(d); assert.equal(got(), '[]')
  assert.equal(rm.create(pl, { type: 'monster', name: 'X' }), undefined); rm.update(pl, d.id, { hp: 1 }); assert.equal(rm.docs.get(d.id).hp, 200)
})
test('every monster face draws in any colour', () => { for (const k in MONSTERS) { const s = monster(k, '#123456'); assert.ok(MONSTERS[k][0].includes('|') && !/undefined|NaN/.test(s), k) } })
