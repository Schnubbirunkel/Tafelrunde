// HTTPS without any setup, same as in Remote Booth: one port takes both HTTP (e.g. from the Cloudflare tunnel) and HTTPS.
// The certificate is self-signed and stays in the data folder, so browsers recognise the exception once it was allowed.
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import https from 'node:https'
import { X509Certificate, createPrivateKey } from 'node:crypto'
import { execFileSync } from 'node:child_process'

function loadCert(dir) {
  const keyFile = path.join(dir, 'key.pem'), certFile = path.join(dir, 'cert.pem')
  const read = () => {
    const key = fs.readFileSync(keyFile), cert = fs.readFileSync(certFile), x = new X509Certificate(cert)
    if (!x.checkPrivateKey(createPrivateKey(key))) throw new Error('key does not match')
    return { key, cert, left: Date.parse(x.validTo) - Date.now() }
  }
  try { const c = read(); if (c.left > 30 * 864e5) return c } catch { /* missing or damaged: issue a new one */ }
  fs.mkdirSync(dir, { recursive: true })
  execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-sha256', '-days', '3650',
    '-subj', '/CN=Tafelrunde', '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1', '-keyout', keyFile, '-out', certFile], { stdio: ['ignore', 'ignore', 'pipe'], timeout: 30000 })
  try { fs.chmodSync(keyFile, 0o600) } catch { /* file system without permissions */ }
  return read()
}

/** Listens on the port and hands each connection to HTTP or HTTPS, going by its first byte. Without a certificate only HTTP runs.
 *  Call it after all listeners are on `server`, they are copied. `cb(on)` says whether HTTPS works. */
export function listen(server, port, dir, cb) {
  let cert
  try { cert = loadCert(dir) } catch (e) {
    console.warn(`Eingebautes HTTPS ist aus / built-in HTTPS is off: ${String(e.stderr || e.message).trim()}`)
    return server.listen(port, () => cb(false))
  }
  const tls = https.createServer({ key: cert.key, cert: cert.cert })
  for (const ev of ['request', 'upgrade']) for (const fn of server.listeners(ev)) tls.on(ev, fn)
  const front = net.createServer({ noDelay: true }, (sock) => {
    const drop = () => sock.destroy()
    sock.on('error', drop); sock.setTimeout(60000, drop) // a connection that never says anything
    sock.once('data', (first) => {
      sock.pause(); sock.setTimeout(0); sock.off('timeout', drop); sock.off('error', drop); sock.unshift(first)
      if (first[0] === 0x16) tls.emit('connection', sock) // TLS handshake
      else { server.emit('connection', sock); sock.resume() }
    })
  })
  // neither server listens by itself; the event starts their watch over stalled requests
  return front.listen(port, () => { server.emit('listening'); tls.emit('listening'); cb(true) })
}
