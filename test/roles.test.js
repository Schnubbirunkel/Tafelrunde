import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import net from 'node:net'
import { spawn } from 'node:child_process'
import { DatabaseSync } from 'node:sqlite'

// a data folder from before the roles: one admin, one who runs a game, one co-GM, one player
const dir = fs.mkdtempSync('/tmp/tafelrunde-test-'), old = new DatabaseSync(dir + '/tafelrunde.db')
old.exec(`CREATE TABLE users(id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, pass TEXT, guest INT DEFAULT 0, admin INT DEFAULT 0, settings TEXT DEFAULT '{}', created INT);
CREATE TABLE games(id TEXT PRIMARY KEY, name TEXT, owner TEXT, invite TEXT UNIQUE, data TEXT, created INT, updated INT);
CREATE TABLE members(game_id TEXT, user_id TEXT, role TEXT, joined INT, PRIMARY KEY(game_id,user_id));
INSERT INTO users VALUES('u_a','Admin',NULL,0,1,'{}',1),('u_l','Leitung',NULL,0,0,'{}',2),('u_c','Helferin',NULL,0,0,'{}',3),('u_s','Spieler',NULL,0,0,'{}',4),('u_g','Gast',NULL,1,0,'{}',5);
INSERT INTO games VALUES('g_0000000000000001','Alt','u_l','ABCDEFGHJK','{"allowGuests":true}',1,1);
INSERT INTO members VALUES('g_0000000000000001','u_l','gm',1),('g_0000000000000001','u_c','gm',1),('g_0000000000000001','u_s','player',1)`)
old.close()
const port = await new Promise(ok => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => ok(p)) }) })
const srv = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { env: { ...process.env, PORT: port, DATA_DIR: dir, REGISTRATION: 'open' }, stdio: ['ignore', 'pipe', 'inherit'] })
after(() => srv.kill())
await new Promise((ok, no) => { srv.stdout.once('data', ok); srv.once('exit', () => no(new Error('server did not start'))) })
process.env.DATA_DIR = dir
const { newSession, get } = await import('../server/db.js')
const as = (c) => async (method, p, body) => { const r = await fetch(`http://127.0.0.1:${port}/api${p}`, { method, headers: { 'x-tr': '1', 'content-type': 'application/json', cookie: c ? 'tr=' + c : '' }, body: body && JSON.stringify(body) }); return { s: r.status, j: await r.json(), c: /tr=([\w-]+)/.exec(r.headers.get('set-cookie') || '')?.[1] } }
const user = (id) => as(newSession(id)), G = '/games/g_0000000000000001'

test('accounts from before keep what they had: whoever leads a game may go on opening games', () => {
  assert.deepEqual(['u_a', 'u_l', 'u_c', 'u_s', 'u_g'].map(id => get('SELECT host FROM users WHERE id=?', id).host), [1, 1, 1, 0, 0])
})
test('a new account is a player: it can join, but not open, copy or restore a game', async () => {
  const reg = await as()('POST', '/register', { name: 'Neu', pass: 'geheim123' }), me = as(reg.c); assert.equal((await me('GET', '/me')).j.user.host, false)
  assert.equal((await me('POST', '/games', { name: 'X' })).s, 403); assert.equal((await me('POST', '/import', { asset: 'a_1' })).s, 403); assert.equal((await me('GET', '/library')).s, 403)
  assert.equal((await me('POST', '/join/ABCDEFGHJK')).s, 200); assert.equal((await me('GET', '/games')).j.length, 1)
  // GM inside somebody else's game: may use the library there, still no games of one's own
  const id = (await me('GET', '/me')).j.user.id, boss = user('u_l'); assert.equal((await boss('PATCH', `${G}/members/${id}`, { role: 'gm' })).s, 200)
  assert.equal((await me('GET', '/library')).s, 200); assert.equal((await me('POST', G + '/duplicate')).s, 403)
  // only the admin promotes; it counts at once
  assert.equal((await me('PATCH', '/admin/users/' + id, { host: true })).s, 403); assert.equal((await boss('PATCH', '/admin/users/' + id, { host: true })).s, 403)
  const admin = user('u_a'); assert.equal((await admin('PATCH', '/admin/users/' + id, { host: true })).s, 200)
  const g = await me('POST', '/games', { name: 'Eigene' }); assert.equal(g.s, 200)
  assert.equal((await admin('PATCH', '/admin/users/' + id, { host: false })).s, 200); assert.equal((await me('POST', '/games', { name: 'Y' })).s, 403)
  assert.equal((await me('GET', '/games')).j.find(x => x.id === g.j.id).role, 'gm') // games opened before stay
})
test('a guest who sets a password becomes a player, guests cannot be promoted', async () => {
  const admin = user('u_a'), guest = user('u_g'); assert.equal((await admin('PATCH', '/admin/users/u_g', { host: true })).s, 400)
  assert.equal((await guest('PATCH', '/me', { pass: 'geheim123' })).s, 200)
  const u = (await guest('GET', '/me')).j.user; assert.deepEqual([u.guest, u.host], [false, false]); assert.equal((await guest('POST', '/games', {})).s, 403)
})
test('accounts the admin creates are players too', async () => {
  const r = await user('u_a')('POST', '/admin/users', { name: 'Angelegt', pass: 'geheim123' }); assert.equal(get('SELECT host FROM users WHERE id=?', r.j.id).host, 0)
})
