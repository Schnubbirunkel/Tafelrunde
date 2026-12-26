import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import net from 'node:net'
import { spawn } from 'node:child_process'
import { WebSocket } from 'ws'
import { MAX, cover, fit, zoomAt } from '../client/src/crop.js'

const dir = fs.mkdtempSync('/tmp/tafelrunde-test-'), port = await new Promise(ok => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => ok(p)) }) })
const srv = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { env: { ...process.env, PORT: port, DATA_DIR: dir, REGISTRATION: 'open' }, stdio: ['ignore', 'pipe', 'inherit'] })
after(() => srv.kill())
await new Promise((ok, no) => { srv.stdout.once('data', ok); srv.once('exit', () => no(new Error('server did not start'))) })
const as = (c) => async (method, p, body) => { const r = await fetch(`http://127.0.0.1:${port}/api${p}`, { method, headers: { 'x-tr': '1', 'content-type': body instanceof Uint8Array ? 'application/octet-stream' : 'application/json', cookie: c ? 'tr=' + c : '' }, body: body instanceof Uint8Array ? body : body && JSON.stringify(body) }); return { s: r.status, j: await r.json(), c: /tr=([\w-]+)/.exec(r.headers.get('set-cookie') || '')?.[1] } }
const account = async (name) => { const r = await as()('POST', '/register', { name, pass: 'geheim123' }), f = as(r.c); return Object.assign(f, { cookie: r.c, id: (await f('GET', '/me')).j.user.id }) }
const file = async (me, name = 'Profilbild.webp', folder = 'Profilbild') => { const b = new Uint8Array([1, 2, 3]), { j } = await me('POST', '/assets', { name, size: 3, folder }); await me('PUT', `/assets/${j.id}/chunk?o=0`, b); await me('POST', `/assets/${j.id}/finish`, {}); return j.id }
const has = async (me, id) => (await me('GET', '/assets')).j.some(a => a.id === id), mine = async (me) => (await me('GET', '/me')).j.user.settings.img
const boss = await account('Leitung'), ann = await account('Ann'), bob = await account('Bob')
const g = (await boss('POST', '/games', { name: 'Runde' })).j.id, code = (await boss('GET', '/games')).j[0].invite
await ann('POST', '/join/' + code); await bob('POST', '/join/' + code)

test('a picture reaches everyone at the table at once, also when its owner is not there', async () => {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?game=${g}`, { headers: { cookie: 'tr=' + bob.cookie, origin: `http://127.0.0.1:${port}` } }), got = []
  let wake; ws.on('message', m => { got.push(JSON.parse(m)); wake?.() })
  const until = async (f) => { const end = Date.now() + 4000; while (!got.some(f)) { if (Date.now() > end) assert.fail('nothing arrived'); await new Promise(ok => { wake = ok; setTimeout(ok, 200) }) } }
  await until(m => m.t === 'init')
  const id = await file(ann); assert.equal((await ann('PUT', '/me/picture', { asset: id })).j.img, id)
  await until(m => m.t === 'members' && m.m.find(x => x.id === ann.id).img === id); ws.close()
  assert.equal((await bob('GET', '/games')).j[0].members.find(x => x.id === ann.id).img, id)
})
test('a new picture clears the old one away, unless it is in use elsewhere or was a normal upload', async () => {
  const a = await mine(ann), b = await file(ann); await ann('PUT', '/me/picture', { asset: b }); assert.equal(await has(ann, a), false)
  await ann('PATCH', '/me', { settings: { other: b } }); const own = await file(ann, 'Foto.png', ''); await ann('PUT', '/me/picture', { asset: own }); assert.equal(await has(ann, b), true)
  await ann('PUT', '/me/picture', { asset: null }); assert.equal(await mine(ann), undefined); assert.equal(await has(ann, own), true)
})
test('only an image of one’s own, and only through its own route', async () => {
  const id = await file(ann); assert.equal((await bob('PUT', '/me/picture', { asset: id })).s, 404); assert.equal((await ann('PUT', '/me/picture', { asset: await file(ann, 'x.pdf') })).s, 404)
  await ann('PUT', '/me/picture', { asset: id }); await ann('PATCH', '/me', { settings: { img: 'https://example.com/x.png', color: '#112233' } }); assert.equal(await mine(ann), id)
  assert.equal((await bob('PATCH', '/admin/users/' + ann.id, { img: null })).s, 403)
})
test('a deleted file and the admin both leave no broken picture behind', async () => {
  await ann('DELETE', '/assets/' + await mine(ann)); assert.equal(await mine(ann), undefined)
  await ann('PUT', '/me/picture', { asset: await file(ann) }); assert.equal((await boss('PATCH', '/admin/users/' + ann.id, { img: null })).s, 200); assert.equal(await mine(ann), undefined)
})
test('the section always fills the frame, zoom keeps the point under the pointer', () => {
  const c = cover(400, 200); assert.equal(c.k * 200, 1)
  assert.deepEqual(fit({ ...c, x: 9, y: 9 }, 400, 200), { ...c, x: 0.5, y: 0 }); assert.deepEqual(fit({ ...c, rot: 1, x: 9, y: 9 }, 400, 200), { ...c, rot: 1, x: 0, y: 0.5 })
  const z = zoomAt(c, 2, 0.2, 0.1, 400, 200); assert.ok(Math.abs((0.2 - z.x) / z.k - 0.2 / c.k) < 1e-9); assert.equal(zoomAt(c, 99, 0, 0, 400, 200).k, c.k * MAX); assert.equal(zoomAt(c, 0.1, 0, 0, 400, 200).k, c.k)
})
