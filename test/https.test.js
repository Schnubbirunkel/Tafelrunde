import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import net from 'node:net'
import http from 'node:http'
import https from 'node:https'
import { spawn } from 'node:child_process'
import { WebSocket } from 'ws'

const dir = fs.mkdtempSync('/tmp/tafelrunde-test-')
const port = await new Promise(ok => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => ok(p)) }) })
let srv
const start = async (env) => { srv = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { env: { ...process.env, PORT: port, DATA_DIR: dir, REGISTRATION: 'open', ...env }, stdio: ['ignore', 'pipe', 'ignore'] }); await new Promise((ok, no) => { srv.stdout.once('data', ok); srv.once('exit', () => no(new Error('server did not start'))) }) }
const stop = () => new Promise(ok => { srv.once('exit', ok); srv.kill() })
after(() => srv.kill())
await start()
/** One request over either protocol; `fp` is the fingerprint of the certificate. */
const ask = (secure, method, p, { body, headers } = {}) => new Promise((ok, no) => {
  const q = (secure ? https : http).request({ host: '127.0.0.1', port, path: '/api' + p, method, agent: false, rejectUnauthorized: false, headers: { 'x-tr': '1', 'content-type': Buffer.isBuffer(body) ? 'application/octet-stream' : 'application/json', ...headers } }, (r) => {
    const fp = secure && r.socket.getPeerCertificate().fingerprint256; let s = ''; r.on('data', d => (s += d)); r.on('end', () => ok({ s: r.statusCode, j: JSON.parse(s), fp, cookie: String(r.headers['set-cookie'] || '') }))
  }); q.on('error', no); q.end(Buffer.isBuffer(body) ? body : body && JSON.stringify(body))
})
let session

test('one port answers http and https, and an account works over both', async () => {
  const reg = await ask(true, 'POST', '/register', { body: { name: 'Anna', pass: 'geheim123' } }); assert.equal(reg.s, 200)
  assert.doesNotMatch(reg.cookie, /secure/i); session = reg.cookie.split(';')[0]
  for (const s of [false, true]) { const r = await ask(s, 'GET', '/me', { headers: { cookie: session } }); assert.equal(r.j.user.name, 'Anna'); assert.equal(r.j.https, true) }
})
test('behind an https proxy the cookie stays secure and no other address is offered', async () => {
  const headers = { 'x-forwarded-proto': 'https', 'x-forwarded-for': '203.0.113.5' }
  assert.match((await ask(false, 'POST', '/login', { headers, body: { name: 'Anna', pass: 'geheim123' } })).cookie, /secure/i)
  assert.equal((await ask(false, 'GET', '/me', { headers })).j.https, false)
})
test('large uploads and the table connection work over https', async () => {
  const headers = { cookie: session }, body = Buffer.alloc(8 * 1048576, 7)
  const { id } = (await ask(true, 'POST', '/assets', { headers, body: { name: 'karte.png', size: body.length } })).j
  assert.equal((await ask(true, 'PUT', `/assets/${id}/chunk?o=0`, { headers, body })).j.have, body.length)
  const g = (await ask(true, 'POST', '/games', { headers, body: { name: 'Runde' } })).j.id
  for (const p of ['ws', 'wss']) {
    const ws = new WebSocket(`${p}://127.0.0.1:${port}/ws?game=${g}`, { headers, rejectUnauthorized: false, origin: `${p === 'ws' ? 'http' : 'https'}://127.0.0.1:${port}` })
    await new Promise((ok, no) => { ws.once('message', ok); ws.once('error', no) }); ws.close()
  }
})
test('the certificate survives a restart, a damaged one is replaced, and without openssl http still runs', async () => {
  const { fp } = await ask(true, 'GET', '/me'); assert.equal(fs.statSync(dir + '/tls/key.pem').mode & 0o777, 0o600)
  await stop(); await start(); assert.equal((await ask(true, 'GET', '/me')).fp, fp)
  await stop(); fs.writeFileSync(dir + '/tls/cert.pem', 'x'); await start(); assert.notEqual((await ask(true, 'GET', '/me')).fp, fp)
  await stop(); fs.rmSync(dir + '/tls', { recursive: true }); await start({ PATH: '/nowhere' })
  assert.equal((await ask(false, 'GET', '/me')).j.https, false); await assert.rejects(ask(true, 'GET', '/me'))
})
