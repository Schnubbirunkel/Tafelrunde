import './privileges.js' // must stay first
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import express from 'express'
import { WebSocketServer } from 'ws'
import { zip, unzipSync, strToU8, strFromU8 } from 'fflate'
import { db, get, all, run, tx, kvGet, kvSet, newId, ID_RE, inviteCode, hashPass, checkPass, newSession, sessionUser, dropSession, role, createGame, putDoc, assetPath, DATA } from './db.js'
import { listen } from './https.js'
import { room, rooms, flushAll } from './room.js'
import { searchSounds, importSoon, searchYoutube, youtubeInfo, sources, setKey, SourceError } from './sounds.js'
import { upgradeTrack } from '../shared/audio.js'
import { seedDemo, demoSounds } from './demo.js'
import { searchBooks, saveText, folderBooks, bookPath, textInfo } from './books.js'
import { findEntries } from './reference.js'
import { guessSystem, bookSystem } from '../shared/rulebooks.js'
import { aiState, aiSettings, saveAi, models, askRules } from './ai.js'
import { makeNpc } from './npc.js'
import { makeSoundscape } from './soundscape.js'
import { inLibrary, listLibrary, addToLibrary, setText, setSystem, renameBook, removeBook, handOver, syncBooks, syncAll } from './library.js'
import { delAsset, mentioned, listFiles, cleanUp, fixedBooks } from './storage.js'
import { systemOf, SYSTEMS } from '../shared/systems.js'

const VERSION = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url))).version
const PORT = +(process.env.PORT || 8080)
const MAX_UPLOAD = +(process.env.MAX_UPLOAD_MB || 500) * 1048576
const QUOTA = +(process.env.QUOTA_MB || 0) * 1048576
const registration = () => kvGet('registration', process.env.REGISTRATION || 'invite') // open | invite | closed
let httpsOn = false // set once the port is open
const app = express()
app.set('trust proxy', process.env.TRUST_PROXY === '0' ? false : true)
app.disable('x-powered-by')

// up to 1.3 there was a Tabletop Audio catalogue; its server refuses playback, uploaded files stay
if (!kvGet('soundKinds')) tx(() => {
  const lost = new Set()
  for (const r of all("SELECT id, game_id, data FROM docs WHERE type='track'")) { const d = upgradeTrack(JSON.parse(r.data)); if (d) putDoc(r.game_id, d); else { run('DELETE FROM docs WHERE id=?', r.id); lost.add(r.game_id) } }
  // demo games get the new sounds instead
  for (const id of lost) if (get("SELECT 1 FROM docs WHERE game_id=? AND type='item' AND data LIKE '%/demo/gruft.webp%'", id) && !get("SELECT 1 FROM docs WHERE game_id=? AND type='track'", id)) demoSounds(id, get('SELECT owner FROM games WHERE id=?', id).owner, 0)
  run("DELETE FROM kv WHERE k='tta'"); kvSet('soundKinds', true)
})

const DIST = new URL('../client/dist/', import.meta.url).pathname
app.use((q, r, n) => {
  r.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'X-Frame-Options': 'SAMEORIGIN',
    'Content-Security-Policy': "default-src 'self'; script-src 'self' 'wasm-unsafe-eval' https://www.youtube.com https://s.ytimg.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https: http:; media-src 'self' blob: https: http:; font-src 'self' data:; connect-src 'self' ws: wss: blob: data:; frame-src 'self' blob: https://www.youtube.com https://www.youtube-nocookie.com; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'" })
  n()
})
app.get('/healthz', (q, r) => r.send('ok'))

const cookie = (q) => /(?:^|;\s*)tr=([\w-]+)/.exec(q.headers.cookie || '')?.[1]
// "secure" only behind an HTTPS proxy: with the built-in HTTPS, http:// and https:// share one address, and a secure cookie would block signing in over http://
const proxied = (q) => app.get('trust proxy') && /^https\b/i.test(q.get('x-forwarded-proto') || '')
const setCookie = (q, r, t) => r.cookie('tr', t, { httpOnly: true, sameSite: 'lax', secure: !!proxied(q), maxAge: 90 * 864e5, path: '/' })
class Fail extends Error { constructor(code, msg) { super(msg); this.code = code } }
const api = express.Router()
api.use((q, r, n) => {
  // a custom header cannot be sent cross-site without CORS, which is never granted
  if (q.method !== 'GET' && q.get('x-tr') !== '1') return r.status(403).json({ error: 'forbidden' })
  q.user = sessionUser(cookie(q)); r.set('Cache-Control', 'no-store'); n()
})
const raw = express.raw({ type: () => true, limit: '20mb' }), json = express.json({ limit: '10mb' })
api.use((q, r, n) => (q.path.endsWith('/chunk') ? raw : json)(q, r, n))
const auth = (q, r, n) => (q.user ? n() : r.status(401).json({ error: 'Bitte anmelden|Please sign in' }))
const admin = (q, r, n) => (q.user?.admin ? n() : r.status(403).json({ error: 'Nur für die Verwaltung|Administrators only' }))
const W = (f) => async (q, r, n) => { try { const x = await f(q, r); if (!r.headersSent) r.json(x ?? { ok: true }) } catch (e) { n(e) } }

/* -------------------------------------------------------------- accounts */
const tries = new Map()
function throttle(key, max = 10) {
  const now = Date.now(), t = tries.get(key) || { n: 0, at: now }
  if (now - t.at > 9e5) { t.n = 0; t.at = now }
  if (t.n >= max) throw new Fail(429, 'Zu viele Versuche. Warte 15 Minuten|Too many attempts. Wait 15 minutes')
  t.n++; tries.set(key, t); if (tries.size > 5000) tries.clear()
}
const cleanName = (s) => { const n = String(s || '').trim().replace(/\s+/g, ' ').slice(0, 40); if (n.length < 2) throw new Fail(400, 'Der Name braucht mindestens 2 Zeichen|The name needs at least 2 characters'); return n }
const cleanPass = (p) => { if (String(p || '').length < 8) throw new Fail(400, 'Das Passwort braucht mindestens 8 Zeichen|The password needs at least 8 characters'); return String(p) }
const gameByInvite = (code) => code && get('SELECT * FROM games WHERE invite=?', String(code).toUpperCase())
const joinable = (g) => g && !JSON.parse(g.data).locked
const COLORS = ['#ff7a59', '#4cc9a4', '#5aa9ff', '#ffbe3d', '#c58bff', '#ff6f9f', '#9bd44a', '#43c6db', '#f2905a', '#8f9bff']
const addUser = (name, pass, guest) => {
  if (get('SELECT 1 FROM users WHERE name=?', name)) throw new Fail(409, 'Dieser Name ist schon vergeben|This name is already taken')
  const id = newId('u'), first = !get('SELECT 1 FROM users WHERE guest=0')
  const n = get('SELECT count(*) c FROM users').c
  run('INSERT INTO users(id,name,pass,guest,admin,host,settings,created) VALUES(?,?,?,?,?,?,?,?)', id, name, pass ? hashPass(pass) : null, guest ? 1 : 0, first && !guest ? 1 : 0, first && !guest ? 1 : 0, JSON.stringify({ color: COLORS[n % COLORS.length] }), Date.now())
  return id
}
const joinGame = (g, uid) => { if (!role(g.id, uid)) { run('INSERT INTO members VALUES(?,?,?,?)', g.id, uid, 'player', Date.now()); rooms.get(g.id)?.presence() } }

api.get('/me', W((q) => ({ user: q.user && { ...q.user, ai: aiState(q.user), version: VERSION }, setup: !get('SELECT 1 FROM users WHERE guest=0'), registration: registration(),
  https: httpsOn && !q.get('x-forwarded-proto') && !q.get('x-forwarded-for') }))) // the same address also answers to https://, unless a proxy is in between
api.post('/register', W((q, r) => {
  const { name, pass, invite } = q.body, first = !get('SELECT 1 FROM users WHERE guest=0'), g = gameByInvite(invite)
  if (!first && registration() !== 'open' && !(registration() === 'invite' && joinable(g))) throw new Fail(403, 'Ein neues Konto geht hier nur über den Einladungslink einer Runde|New accounts need an invite link to a game')
  throttle('reg' + q.ip, 20)
  const id = addUser(cleanName(name), cleanPass(pass)); if (joinable(g)) joinGame(g, id)
  setCookie(q, r, newSession(id)); return { game: g?.id }
}))
api.post('/login', W((q, r) => {
  const u = get('SELECT * FROM users WHERE name=? AND guest=0', String(q.body.name || '').trim())
  const key = 'login' + q.ip + String(q.body.name).toLowerCase(); throttle(key)
  if (!u || !checkPass(q.body.pass || '', u.pass)) throw new Fail(401, 'Name oder Passwort stimmt nicht|Wrong name or password')
  tries.delete(key); const g = gameByInvite(q.body.invite); if (joinable(g)) joinGame(g, u.id)
  setCookie(q, r, newSession(u.id)); return { game: g?.id }
}))
api.post('/guest', W((q, r) => {
  const g = gameByInvite(q.body.invite)
  if (!joinable(g) || !JSON.parse(g.data).allowGuests) throw new Fail(403, 'Diese Runde lässt keine Gäste zu|This game does not allow guests')
  throttle('guest' + q.ip, 20)
  const id = addUser(cleanName(q.body.name), null, true); joinGame(g, id); setCookie(q, r, newSession(id)); return { game: g.id }
}))
api.post('/logout', W((q, r) => { dropSession(cookie(q)); r.clearCookie('tr') }))
api.patch('/me', auth, W((q) => {
  const b = q.body, u = get('SELECT * FROM users WHERE id=?', q.user.id)
  if (b.pass) {
    if (u.pass && !checkPass(b.old || '', u.pass)) throw new Fail(403, 'Das bisherige Passwort stimmt nicht|The current password is wrong')
    run('UPDATE users SET pass=?, guest=0 WHERE id=?', hashPass(cleanPass(b.pass)), u.id) // turns a guest into a full account
  }
  if (b.name && b.name !== u.name) { const n = cleanName(b.name), o = get('SELECT id FROM users WHERE name=?', n); if (o && o.id !== u.id) throw new Fail(409, 'Dieser Name ist schon vergeben|This name is already taken'); run('UPDATE users SET name=? WHERE id=?', n, u.id) }
  if (b.settings) { const o = JSON.parse(u.settings), s = JSON.stringify({ ...o, ...b.settings, img: o.img }); // the picture has its own route
    if (s.length > 20000) throw new Fail(400, 'Die Einstellungen sind zu groß|The settings are too large'); run('UPDATE users SET settings=? WHERE id=?', s, u.id) }
  for (const rm of rooms.values()) for (const c of rm.clients) if (c.uid === u.id) { if (b.name) c.name = cleanName(b.name); rm.presence() }
}))
/** Profile picture: an uploaded image of one's own, `null` takes it away. Everyone at a shared table sees the change at once. */
function setPicture(uid, id) {
  const { img: old, ...s } = JSON.parse(get('SELECT settings FROM users WHERE id=?', uid).settings)
  run('UPDATE users SET settings=? WHERE id=?', JSON.stringify(id ? { ...s, img: id } : s), uid)
  // the one before was cut out for this purpose only; it stays if it has become a token or the like
  if (old && old !== id && get("SELECT 1 FROM assets WHERE id=? AND user_id=? AND folder='Profilbild'", old, uid) && !mentioned(old)) delAsset(old)
  for (const rm of rooms.values()) if (role(rm.id, uid)) rm.presence()
}
api.put('/me/picture', auth, W((q) => {
  const id = q.body.asset ?? null
  if (id !== null && !get("SELECT 1 FROM assets WHERE id=? AND user_id=? AND kind='image' AND ready=1", String(id), q.user.id)) throw new Fail(404, 'Datei nicht gefunden|File not found')
  setPicture(q.user.id, id); return { img: id }
}))

/* ----------------------------------------------------------------- games */
const mustGm = (q) => { const g = get('SELECT * FROM games WHERE id=?', q.params.id); if (!g) throw new Fail(404, 'Diese Runde gibt es nicht mehr|This game no longer exists'); if (role(g.id, q.user.id) !== 'gm') throw new Fail(403, 'Nur für die Spielleitung|GM only'); return g }
/** Opening games of one's own: only accounts the admin made GM. A GM role inside somebody else's game is not enough. */
const canHost = (q) => { if (!q.user.host) throw new Fail(403, 'Eigene Runden kann nur anlegen, wen die Verwaltung zur Spielleitung gemacht hat|Only accounts the administrator has made GM can create games') }
const noGuest = (q) => { if (q.user.guest) throw new Fail(403, 'Lege in deinem Profil ein Passwort fest, um das zu nutzen|Set a password in your profile to use this') }
/** Picture on a game's table: its own, else the map on the current scene. Only for the GM, players may not have explored it yet. */
const tableImg = (g, d) => d.img || (g.role === 'gm' && d.activeScene ? get("SELECT json_extract(data,'$.img') i FROM docs WHERE game_id=? AND type='item' AND json_extract(data,'$.sceneId')=? AND json_extract(data,'$.kind')='image' AND json_extract(data,'$.layer')='map' ORDER BY json_extract(data,'$.w')*json_extract(data,'$.h') DESC LIMIT 1", g.id, d.activeScene)?.i : undefined) || undefined
api.get('/games', auth, W((q) => all('SELECT g.*, m.role FROM games g JOIN members m ON m.game_id=g.id WHERE m.user_id=? ORDER BY g.updated DESC', q.user.id).map(g => {
  const d = JSON.parse(g.data)
  return { id: g.id, name: g.name, role: g.role, owner: g.owner, system: d.system, img: tableImg(g, d), desc: d.desc, updated: g.updated, invite: g.role === 'gm' ? g.invite : undefined, members: all('SELECT u.id,u.name,u.settings,m.role FROM members m JOIN users u ON u.id=m.user_id WHERE m.game_id=? ORDER BY m.joined', g.id).map(m => ({ id: m.id, name: m.name, role: m.role, color: JSON.parse(m.settings).color, img: JSON.parse(m.settings).img, online: [...(rooms.get(g.id)?.clients || [])].some(c => c.uid === m.id) })) }
})))
api.post('/games', auth, W((q) => {
  canHost(q); const name = String(q.body.name || '').trim().slice(0, 100) || 'Neue Runde'
  const id = createGame(q.user.id, name, { system: String(q.body.system || 'free') })
  if (q.body.demo) seedDemo(id, q.user.id, q.body.lang === 'en' ? 1 : 0)
  return { id }
}))
api.delete('/games/:id', auth, W((q) => { const g = mustGm(q); if (g.owner !== q.user.id) throw new Fail(403, 'Nur wer die Runde angelegt hat, kann sie löschen|Only the creator can delete the game'); const rm = rooms.get(g.id); rm?.close(); run('DELETE FROM games WHERE id=?', g.id) }))
api.post('/games/:id/invite', auth, W((q) => { const g = mustGm(q), code = inviteCode(); run('UPDATE games SET invite=? WHERE id=?', code, g.id); const rm = rooms.get(g.id); if (rm) { rm.invite = code; rm.setData({}) } return { invite: code } }))
api.patch('/games/:id/members/:uid', auth, W((q) => {
  const g = mustGm(q); if (q.params.uid === g.owner) throw new Fail(400, 'Die Rolle der Gründerin oder des Gründers bleibt SL|The creator always stays GM')
  run('UPDATE members SET role=? WHERE game_id=? AND user_id=?', q.body.role === 'gm' ? 'gm' : 'player', g.id, q.params.uid)
  const rm = rooms.get(g.id); if (rm) { for (const c of rm.clients) if (c.uid === q.params.uid) { c.gm = q.body.role === 'gm'; c.send({ t: 'reload' }) } rm.presence() }
}))
api.delete('/games/:id/members/:uid', auth, W((q) => {
  const g = get('SELECT * FROM games WHERE id=?', q.params.id); if (!g) throw new Fail(404, 'Diese Runde gibt es nicht mehr|This game no longer exists')
  if (q.params.uid !== q.user.id) mustGm(q)
  if (q.params.uid === g.owner) throw new Fail(400, 'Wer die Runde angelegt hat, kann sie nur löschen|The creator can only delete the game')
  run('DELETE FROM members WHERE game_id=? AND user_id=?', g.id, q.params.uid)
  const rm = rooms.get(g.id); if (rm) { for (const c of rm.clients) if (c.uid === q.params.uid) { c.send({ t: 'kicked' }); c.ws.close() } rm.presence() }
}))
api.get('/join/:code', W((q) => { const g = gameByInvite(q.params.code); if (!joinable(g)) throw new Fail(404, 'Dieser Einladungslink gilt nicht mehr. Bitte die Spielleitung um einen neuen|This invite link is no longer valid. Ask the GM for a new one'); const d = JSON.parse(g.data); return { id: g.id, name: g.name, img: d.img, guests: d.allowGuests, member: !!(q.user && role(g.id, q.user.id)) } }))
api.post('/join/:code', auth, W((q) => { const g = gameByInvite(q.params.code); if (!joinable(g)) throw new Fail(404, 'Dieser Einladungslink gilt nicht mehr|This invite link is no longer valid'); joinGame(g, q.user.id); return { id: g.id } }))

/* export, import, duplicate: all ids are rewritten, so copies never collide */
function dump(gid) {
  rooms.get(gid)?.flush()
  const g = get('SELECT * FROM games WHERE id=?', gid)
  return { format: 'tafelrunde', v: 1, name: g.name, data: JSON.parse(g.data), docs: all('SELECT data FROM docs WHERE game_id=?', gid).map(r => JSON.parse(r.data)) }
}
function load(json, uid, keepAssets, name) {
  const map = new Map()
  const text = JSON.stringify(json).replace(ID_RE, (id) => { if (id[0] === 'a' && keepAssets) return id; if (!map.has(id)) map.set(id, newId(id[0])); return map.get(id) })
  const j = JSON.parse(text)
  if (j.format !== 'tafelrunde' || !Array.isArray(j.docs)) throw new Fail(400, 'Das ist kein Tafelrunde-Export|This is not a Tafelrunde export')
  const gid = tx(() => { const id = createGame(uid, name || j.name, { ...j.data, assign: {} }); for (let d of j.docs) if (/^d_[0-9a-f]{16}$/.test(d?.id) && typeof d.type === 'string') { if (d.type === 'track' && (d = upgradeTrack(d))) d.play = { on: false }; if (d) putDoc(id, d) } return id })
  return { gid, map }
}
api.post('/games/:id/duplicate', auth, W((q) => { canHost(q); const g = mustGm(q); return { id: load(dump(g.id), q.user.id, true, g.name + ' (Kopie)').gid } }))
api.get('/games/:id/export', auth, W(async (q, r) => {
  const g = mustGm(q), d = dump(g.id); d.docs = d.docs.filter(x => x.type !== 'book') // rulebooks stay on this server
  const ids = [...new Set(JSON.stringify(d).match(/\ba_[0-9a-f]{16}\b/g) || [])]
  const files = { 'game.json': strToU8(JSON.stringify(d)) }, meta = {}
  for (const id of ids) {
    const a = get('SELECT * FROM assets WHERE id=? AND ready=1', id); if (!a || !fs.existsSync(assetPath(id))) continue
    meta[id] = { name: a.name, kind: a.kind, mime: a.mime, size: a.size, folder: a.folder, meta: JSON.parse(a.meta) }
    files['assets/' + id] = [await fs.promises.readFile(assetPath(id)), { level: 0 }]
    if (fs.existsSync(assetPath(id) + '.t')) files['assets/' + id + '.t'] = [await fs.promises.readFile(assetPath(id) + '.t'), { level: 0 }]
  }
  files['assets.json'] = strToU8(JSON.stringify(meta))
  const buf = await new Promise((ok, no) => zip(files, { level: 6 }, (e, b) => (e ? no(e) : ok(b))))
  r.set({ 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(g.name.replace(/[^\p{L}\p{N} _-]/gu, '') || 'Runde')}.zip` }).send(Buffer.from(buf))
}))
api.post('/import', auth, W((q) => {
  canHost(q); const a = get('SELECT * FROM assets WHERE id=? AND user_id=? AND ready=1', q.body.asset, q.user.id); if (!a) throw new Fail(404, 'Datei nicht gefunden|File not found')
  try {
    let z; try { z = unzipSync(fs.readFileSync(assetPath(a.id))); z['game.json'].length } catch { throw new Fail(400, 'Das ist kein Tafelrunde-Export|This is not a Tafelrunde export') }
    const { gid, map } = load(JSON.parse(strFromU8(z['game.json'])), q.user.id, false), meta = JSON.parse(strFromU8(z['assets.json'] || strToU8('{}')))
    for (const [old, m] of Object.entries(meta)) {
      const id = map.get(old), f = z['assets/' + old]; if (!id || !f || !MIME[m.mime]) continue
      fs.writeFileSync(assetPath(id), f); const t = z['assets/' + old + '.t']; if (t) fs.writeFileSync(assetPath(id) + '.t', t)
      run('INSERT INTO assets VALUES(?,?,?,?,?,?,?,?,?,1,?)', id, q.user.id, gid, String(m.name), MIME[m.mime], m.mime, f.length, String(m.folder || ''), JSON.stringify(m.meta || {}), Date.now())
    }
    return { id: gid }
  } finally { delAsset(a.id) }
}))

/* ---------------------------------------------------------------- assets */
const MIME = { 'image/png': 'image', 'image/jpeg': 'image', 'image/webp': 'image', 'image/gif': 'image', 'image/avif': 'image', 'image/svg+xml': 'image', 'video/mp4': 'video', 'video/webm': 'video', 'audio/mpeg': 'audio', 'audio/ogg': 'audio', 'audio/wav': 'audio', 'audio/webm': 'audio', 'audio/flac': 'audio', 'audio/mp4': 'audio', 'audio/aac': 'audio', 'application/pdf': 'pdf', 'application/zip': 'zip' }
const EXT = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif', svg: 'image/svg+xml', mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', wav: 'audio/wav', flac: 'audio/flac', m4a: 'audio/mp4', aac: 'audio/aac', pdf: 'application/pdf', zip: 'application/zip' }
const assetOut = (a) => ({ id: a.id, name: a.name, kind: a.kind, size: a.size, folder: a.folder, meta: JSON.parse(a.meta), mine: a.mine, created: a.created })
const myAsset = (q) => { const a = get('SELECT * FROM assets WHERE id=?', q.params.id); if (!a || (a.user_id !== q.user.id && role(a.game_id, q.user.id) !== 'gm')) throw new Fail(404, 'Datei nicht gefunden|File not found'); return a }
api.get('/assets', auth, W((q) => {
  const g = String(q.query.game || ''), gm = g && role(g, q.user.id) === 'gm'
  return all("SELECT *, (user_id=?) mine FROM assets WHERE ready=1 AND kind!='zip' AND (user_id=? OR (?=1 AND game_id=?)) ORDER BY created DESC", q.user.id, q.user.id, gm ? 1 : 0, g).map(assetOut)
}))
const space = (q, size) => { if (QUOTA && !q.user.admin && (get('SELECT sum(size) s FROM assets WHERE user_id=?', q.user.id).s || 0) + size > QUOTA) throw new Fail(413, 'Dein Speicherplatz ist voll. Lösche alte Dateien|Your storage is full. Delete old files') }
api.post('/assets', auth, W((q) => {
  const { name, size, folder, game } = q.body, ext = String(name).split('.').pop().toLowerCase(), mime = EXT[ext]
  if (!mime) throw new Fail(400, `Dieses Dateiformat geht nicht: .${ext}|Unsupported file type: .${ext}`)
  if (!(size > 0) || size > MAX_UPLOAD) throw new Fail(413, `Die Datei ist zu groß (höchstens ${MAX_UPLOAD / 1048576} MB)|The file is too large (max ${MAX_UPLOAD / 1048576} MB)`)
  space(q, size)
  const id = newId('a')
  run('INSERT INTO assets VALUES(?,?,?,?,?,?,?,?,?,0,?)', id, q.user.id, game && role(game, q.user.id) ? game : null, String(name).slice(0, 200), MIME[mime], mime, Math.floor(size), String(folder || '').slice(0, 200), '{}', Date.now())
  fs.writeFileSync(assetPath(id), ''); return { id }
}))
api.put('/assets/:id/chunk', auth, W(async (q) => {
  const a = myAsset(q); if (a.ready) throw new Fail(409, 'Schon fertig|Already complete')
  const have = fs.statSync(assetPath(a.id)).size, off = +q.query.o
  if (off < have) return { have } // repeated chunk after a lost response
  if (off !== have || have + q.body.length > a.size) throw new Fail(409, 'Upload unterbrochen|Upload interrupted')
  await fs.promises.appendFile(assetPath(a.id), q.body); return { have: have + q.body.length }
}))
api.post('/assets/:id/finish', auth, W((q) => {
  const a = myAsset(q); if (fs.statSync(assetPath(a.id)).size !== a.size) throw new Fail(409, 'Upload unvollständig|Upload incomplete')
  const { w, h, dur, thumb } = q.body
  if (thumb && /^data:image\/(webp|png|jpeg);base64,/.test(thumb)) fs.writeFileSync(assetPath(a.id) + '.t', Buffer.from(thumb.split(',')[1], 'base64'))
  run('UPDATE assets SET ready=1, meta=? WHERE id=?', JSON.stringify({ w: +w || undefined, h: +h || undefined, dur: +dur || undefined, thumb: !!thumb }), a.id)
  return assetOut({ ...get('SELECT * FROM assets WHERE id=?', a.id), mine: 1 })
}))
api.patch('/assets/:id', auth, W((q) => { const a = myAsset(q); run('UPDATE assets SET name=?, folder=? WHERE id=?', String(q.body.name ?? a.name).slice(0, 200), String(q.body.folder ?? a.folder).slice(0, 200), a.id) }))
api.delete('/assets/:id', auth, W((q) => {
  const { id } = myAsset(q)
  if (inLibrary(id)) { if (q.query.unused === '1') return { kept: true }; throw new Fail(409, 'Das ist ein gemeinsames Regelwerk. Nimm es erst dort heraus|This is a shared rulebook. Take it out there first') }
  if (q.query.unused === '1') { if (mentioned(id)) return { kept: true } } // e.g. still shown by a copied scene
  delAsset(id)
}))
/* rulebooks: PDFs that only live on this server, with a text index for searching */
api.put('/assets/:id/text', auth, W((q) => {
  const lib = inLibrary(q.params.id), a = lib && q.user.admin ? get('SELECT * FROM assets WHERE id=?', q.params.id) : myAsset(q)
  if (lib && !q.user.admin) throw new Fail(403, 'Den Text gemeinsamer Regelwerke liest nur die Verwaltung ein|Only administrators read the text of shared rulebooks')
  if (a.kind !== 'pdf' || !Array.isArray(q.body.pages)) throw new Fail(400, 'Das ist kein PDF|This is not a PDF')
  const r = saveText(a.id, q.body.pages); if (lib) { setText(a.id, r); syncAll() } return r
}))
/* shared library: the admin fills it, every game gets the books of its system */
const libBook = (q) => { if (!inLibrary(q.params.id)) throw new Fail(404, 'Dieses Buch gehört nicht mehr zu den gemeinsamen Regelwerken|This book is no longer one of the shared rulebooks'); return q.params.id }
api.get('/library', auth, W((q) => { noGuest(q); if (!q.user.host && !get("SELECT 1 FROM members WHERE user_id=? AND role='gm'", q.user.id)) throw new Fail(403, 'Nur für die Spielleitung|GM only'); return listLibrary() }))
api.post('/library', admin, W(async (q) => { q.params.id = String(q.body.asset || ''); const a = myAsset(q); if (a.kind !== 'pdf' || !a.ready) throw new Fail(400, 'Das ist kein PDF|This is not a PDF'); const b = await addToLibrary(a, q.body.name); syncAll(); return b }))
api.patch('/library/:id', admin, W((q) => { const n = String(q.body.name || '').trim().slice(0, 200); const id = libBook(q); if (n) renameBook(id, n); if ('system' in q.body) setSystem(id, Object.hasOwn(SYSTEMS, q.body.system) || q.body.system === 'all' ? q.body.system : null); syncAll() }))
api.delete('/library/:id', admin, W((q) => { removeBook(libBook(q)) }))
api.get('/games/:id/books/search', auth, W((q) => {
  const rl = role(q.params.id, q.user.id), rm = rl && room(q.params.id); if (!rm) throw new Fail(404, 'Diese Runde gibt es nicht mehr|This game no longer exists')
  const c = { uid: q.user.id, gm: rl === 'gm' }, books = [...rm.docs.values()].filter(d => d.type === 'book' && (!q.query.book || d.id === q.query.book) && rm.canView(c, d))
  return searchBooks(books, String(q.query.q || ''))
}))
api.get('/bookfolder', admin, W(() => folderBooks()))
api.post('/bookfolder', admin, W(async (q) => {
  const f = (await folderBooks()).find(x => x.path === q.body.path); if (!f) throw new Fail(404, 'Datei nicht gefunden|File not found')
  const name = path.basename(f.path), have = get("SELECT * FROM assets WHERE user_id=? AND name=? AND size=? AND kind='pdf' AND ready=1", q.user.id, name, f.size)
  if (have) return assetOut({ ...have, mine: 1 })
  const id = newId('a'); await fs.promises.copyFile(bookPath(f.path), assetPath(id), fs.constants.COPYFILE_FICLONE)
  run('INSERT INTO assets VALUES(?,?,?,?,?,?,?,?,?,1,?)', id, q.user.id, q.body.game && role(q.body.game, q.user.id) ? q.body.game : null, name, 'pdf', 'application/pdf', f.size, 'Regelwerke', '{}', Date.now())
  return assetOut({ ...get('SELECT * FROM assets WHERE id=?', id), mine: 1 })
}))
/* AI helper, only for GMs whom the server admin allows */
const aiGm = (q) => {
  const g = mustGm(q); if (aiState(q.user) !== 'ready') throw new Fail(403, 'Die KI-Hilfe ist für dein Konto nicht eingeschaltet|The AI helper is not enabled for your account')
  const text = String(q.body.text || '').trim().slice(0, 1000); if (text.length < 3) throw new Fail(400, 'Schreib erst, was du wissen oder haben möchtest|First write what you want to know or have')
  throttle('ai' + q.user.id, 60); return { rm: room(g.id), text, lang: q.body.lang === 'en' ? 'en' : 'de' }
}
// the text file counts, not what the game remembers: a shared book may have been read again since
const booksOf = async (rm) => {
  const out = []
  // the AI only uses books of the game's own system; one that nobody has assigned is asked about, not used
  for (const d of rm.docs.values()) if (d.type === 'book') { const system = bookSystem(d); out.push({ d, id: d.id, system, use: !system ? 'ask' : system === 'all' || system === rm.data.system ? 'yes' : 'no', text: (await textInfo(d.file))?.chars > 0 }) }
  return out
}
/** PDFs this GM could add to the game: shared ones, own ones, and for admins the drop folder. */
api.get('/games/:id/ai/books', auth, W(async (q) => {
  const g = mustGm(q), rm = room(g.id), sys = rm.data.system, have = new Set([...rm.docs.values()].filter(d => d.type === 'book').map(d => d.file)), out = []
  const plain = (n) => n.replace(/\.pdf$/i, '').replace(/_/g, ' '), add = (b) => { if (!have.has(b.file) && !out.some(x => x.name === b.name && x.size === b.size)) out.push({ ...b, fits: [sys, 'all'].includes(b.fits ?? guessSystem(b.name)) }) }
  if (!q.user.guest) for (const b of listLibrary()) add({ from: 'library', file: b.id, name: b.name, size: b.size, pages: b.pages, chars: b.chars, fits: b.fits })
  for (const a of all("SELECT id,name,size,folder FROM assets WHERE user_id=? AND kind='pdf' AND ready=1 ORDER BY name", q.user.id)) if (a.folder === 'Regelwerke' || guessSystem(a.name) === sys) add({ from: 'files', file: a.id, name: plain(a.name), size: a.size, ...await textInfo(a.id) })
  if (q.user.admin) for (const f of await folderBooks()) { const n = path.basename(f.path); if (![...have].some(id => get('SELECT 1 FROM assets WHERE id=? AND name=? AND size=?', id, n, f.size))) add({ from: 'folder', path: f.path, name: plain(n), size: f.size }) }
  return { books: (await booksOf(rm)).map(({ d, ...b }) => b), more: out.sort((a, b) => b.fits - a.fits) }
}))
api.post('/games/:id/ai/rules', auth, W(async (q) => {
  const { rm, text, lang } = aiGm(q), books = (await booksOf(rm)).filter(b => b.use === 'yes' && b.text).map(b => b.d), sys = rm.data.system
  const r = await askRules({ question: text, system: systemOf(sys, rm.docs.get(sys)).name.split('|')[0], books, entries: (terms) => findEntries(sys, terms, lang), free: q.body.free === true, lang: lang === 'en' ? 'English' : 'German' })
  return { ...r, searched: r.free ? [] : books.map(b => b.id) }
}))
api.post('/games/:id/ai/npc', auth, W((q) => {
  const { rm, text, lang } = aiGm(q), system = String(q.body.system || rm.data.system), sheet = rm.docs.get(system)
  if (!Object.hasOwn(SYSTEMS, system) && sheet?.type !== 'sheet') throw new Fail(400, 'Dieses Regelwerk gibt es nicht|Unknown game system')
  return makeNpc({ text, system, def: systemOf(system, sheet), game: rm.name, lang })
}))
api.post('/games/:id/ai/sound', auth, W((q) => {
  const { rm, text, lang } = aiGm(q), seen = new Set()
  // sounds already on the table first, then the GM's other audio files
  const mine = [...[...rm.docs.values()].filter(d => d.type === 'track' && !/^\/sounds\//.test(d.src || '')).map(d => ({ name: d.name, src: d.src, dur: d.dur, credit: d.credit })),
    ...all("SELECT id,name,meta FROM assets WHERE user_id=? AND kind='audio' AND ready=1 ORDER BY created DESC", q.user.id).map(a => ({ name: a.name.replace(/\.\w+$/, ''), src: a.id, ...(({ dur, credit }) => ({ dur, credit }))(JSON.parse(a.meta)) }))].filter(x => x.src && !seen.has(x.src) && seen.add(x.src))
  return makeSoundscape({ text, lang, mine })
}))
/* sounds: Soundza, YouTube, bundled selection */
// never 502 to 504: a proxy in front, such as Cloudflare, replaces those answers with its own page and the reason is lost
const online = (f) => W(async (q) => { try { return await f(q) } catch (e) { throw e instanceof SourceError ? new Fail(424, e.message) : e } })
const soundKind = (k) => (['music', 'sfx'].includes(k) ? k : 'amb')
api.get('/sources', auth, W(() => { const s = sources(); return { youtube: !!s.youtube, soundza: !!s.soundza } }))
api.get('/sounds', auth, online((q) => searchSounds(String(q.query.q || '').slice(0, 100), soundKind(q.query.kind), { page: Math.max(1, Math.min(10, +q.query.page || 1)), own: q.query.own === '1' })))
api.post('/sounds/import', auth, online((q) => {
  noGuest(q); const { id, kind, game } = q.body
  return importSoon(String(id || ''), soundKind(kind), q.user.id, game && role(game, q.user.id) ? game : null, (size) => space(q, size))
}))
api.get('/youtube', auth, online((q) => { noGuest(q); return searchYoutube(String(q.query.q || '').trim().slice(0, 100)) }))
api.get('/youtube/:id', auth, online((q) => { if (!/^[\w-]{11}$/.test(q.params.id)) throw new Fail(404, 'Video nicht gefunden|Video not found'); return youtubeInfo(q.params.id) }))
api.put('/admin/keys/:who', admin, online(async (q) => { await setKey(q.params.who, q.body.key); return sources() }))

/* ----------------------------------------------------------------- admin */
api.get('/admin', admin, W(() => {
  const books = [...fixedBooks().values()], sum = (ls) => ls.reduce((n, x) => n + x.size, 0)
  return {
    registration: registration(), envRegistration: process.env.REGISTRATION || 'invite', games: get('SELECT count(*) c FROM games').c, bytes: get('SELECT sum(size) s FROM assets').s || 0, keys: sources(),
    bookBytes: sum(books),
    users: all('SELECT u.id,u.name,u.guest,u.admin,u.host,u.created,u.settings,(SELECT count(*) FROM games WHERE owner=u.id) games,(SELECT coalesce(sum(size),0) FROM assets WHERE user_id=u.id) bytes FROM users u ORDER BY u.created').map(({ settings, ...u }) => ({ ...u, img: JSON.parse(settings).img, color: JSON.parse(settings).color, bytes: u.bytes - sum(books.filter(b => b.user === u.id)) })), // without the fixed rulebooks
  }
}))
api.patch('/admin', admin, W((q) => { if (['open', 'invite', 'closed'].includes(q.body.registration)) kvSet('registration', q.body.registration) }))
api.get('/admin/files', admin, W(() => listFiles()))
api.post('/admin/files/delete', admin, W((q) => {
  const { ids = [], used = [], strays } = q.body; if (![ids, used].every(l => Array.isArray(l) && l.every(x => typeof x === 'string'))) throw new Fail(400, 'Ungültige Auswahl|Invalid selection')
  const r = cleanUp({ ids, used, strays: strays === true }); syncAll(); return r
}))
api.get('/admin/ai', admin, W(() => aiSettings()))
api.put('/admin/ai', admin, W(async (q) => { const test = await saveAi(q.body); return { ...aiSettings(), test } }))
api.post('/admin/ai/models', admin, W((q) => models(q.body)))
api.post('/admin/users', admin, W((q) => ({ id: addUser(cleanName(q.body.name), cleanPass(q.body.pass)) })))
api.patch('/admin/users/:id', admin, W((q) => {
  if (q.body.pass) { run('UPDATE users SET pass=?, guest=0 WHERE id=?', hashPass(cleanPass(q.body.pass)), q.params.id); run('DELETE FROM sessions WHERE user_id=?', q.params.id) }
  if ('host' in q.body) {
    if (get('SELECT guest FROM users WHERE id=?', q.params.id)?.guest) throw new Fail(400, 'Ein Gast braucht erst ein Passwort|A guest needs a password first')
    run('UPDATE users SET host=? WHERE id=?', q.body.host ? 1 : 0, q.params.id)
  }
  if (q.body.img === null && get('SELECT 1 FROM users WHERE id=?', q.params.id)) setPicture(q.params.id, null)
  if ('admin' in q.body && q.params.id !== q.user.id) run('UPDATE users SET admin=? WHERE id=?', q.body.admin ? 1 : 0, q.params.id)
}))
api.delete('/admin/users/:id', admin, W((q) => {
  if (q.params.id === q.user.id) throw new Fail(400, 'Dein eigenes Konto kannst du hier nicht löschen|You cannot delete your own account here')
  for (const g of all('SELECT id FROM games WHERE owner=?', q.params.id)) rooms.get(g.id)?.close()
  for (const rm of rooms.values()) for (const c of rm.clients) if (c.uid === q.params.id) c.ws.close()
  handOver(q.params.id, q.user.id)
  for (const a of all('SELECT id FROM assets WHERE user_id=?', q.params.id)) delAsset(a.id)
  run('DELETE FROM users WHERE id=?', q.params.id)
}))
api.use((q, r) => r.status(404).json({ error: 'not found' }))
api.use((e, q, r, n) => {
  if (!e.code || typeof e.code !== 'number') { if (e.type === 'entity.too.large') e.code = 413; else { console.error(e); return r.status(500).json({ error: 'Auf dem Server ist etwas schiefgegangen|Something went wrong on the server' }) } }
  r.status(e.code).json({ error: e.message })
})
app.use('/api', api)

/* ----------------------------------------------------------------- files */
app.get('/a/:id{/:t}', (q, r) => {
  if (!sessionUser(cookie(q))) return r.status(401).end()
  if (!/^a_[0-9a-f]{16}$/.test(q.params.id)) return r.status(404).end()
  const a = get('SELECT mime,name FROM assets WHERE id=? AND ready=1', q.params.id), thumb = q.params.t && fs.existsSync(assetPath(q.params.id) + '.t')
  if (!a) return r.status(404).end()
  // user content never runs scripts, even when opened directly
  r.set({ 'Content-Type': thumb ? 'image/webp' : a.mime, 'Cache-Control': 'private, max-age=31536000, immutable', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:; media-src 'self'; sandbox", 'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(a.name)}` })
  r.sendFile(assetPath(q.params.id) + (thumb ? '.t' : ''), { dotfiles: 'allow', cacheControl: false, headers: {} }, (e) => { if (e && !r.headersSent) r.status(404).end() })
})
app.use(express.static(DIST, { index: false, setHeaders: (r, p) => { if (p.includes('/sounds/')) r.set('Cache-Control', 'public, max-age=604800'); if (p.includes('/assets/')) r.set('Cache-Control', 'public, max-age=31536000, immutable') } }))
app.use((q, r) => { if (!/^(GET|HEAD)$/.test(q.method) || /\.\w+$/.test(q.path)) return r.status(404).end(); r.set('Cache-Control', 'no-cache').sendFile(path.join(DIST, 'index.html'), (e) => { if (e && !r.headersSent) r.status(503).send('Client not built: npm run build') }) })

/* ------------------------------------------------------------- websocket */
const server = http.createServer(app)
const wss = new WebSocketServer({ noServer: true, maxPayload: 12 * 1048576 })
server.on('upgrade', (q, sock, head) => {
  sock.on('error', () => sock.destroy())
  const deny = (c) => { sock.write(`HTTP/1.1 ${c}\r\nConnection: close\r\n\r\n`); sock.destroy() }
  const url = URL.canParse(q.url, 'http://x') ? new URL(q.url, 'http://x') : {}; if (url.pathname !== '/ws') return deny('404 Not Found')
  try { const o = q.headers.origin && new URL(q.headers.origin).host; if (o && o !== q.headers.host && o !== q.headers['x-forwarded-host']) return deny('403 Forbidden') } catch { return deny('403 Forbidden') }
  const user = sessionUser(cookie(q)), gid = url.searchParams.get('game'), rl = user && role(gid, user.id)
  if (!user) return deny('401 Unauthorized')
  if (!rl) return deny('403 Forbidden')
  wss.handleUpgrade(q, sock, head, (ws) => {
    const rm = room(gid); if (!rm) return ws.close()
    const c = { ws, uid: user.id, name: user.name, gm: rl === 'gm', want: url.searchParams.get('scene'), raw: (s) => ws.readyState === 1 && ws.send(s), send: (m) => ws.readyState === 1 && ws.send(JSON.stringify(m)) }
    let budget = 400, alive = true
    const tick = setInterval(() => { budget = 400 }, 1000)
    const ping = setInterval(() => { if (!alive) return ws.terminate(); alive = false; ws.ping() }, 25000)
    ws.on('pong', () => (alive = true))
    ws.on('message', (d) => { alive = true; if (--budget < 0) return; let m; try { m = JSON.parse(d) } catch { return } try { rm.receive(c, m); if (m?.t === 'game' && c.gm && !rm.closed) syncBooks(rm) } catch (e) { console.error('[ws]', e) } })
    ws.on('close', () => { clearInterval(tick); clearInterval(ping); rm.leave(c) })
    ws.on('error', () => {})
    if (c.gm) syncBooks(rm)
    rm.join(c)
  })
})
// unfinished uploads
for (const a of all('SELECT id FROM assets WHERE ready=0 AND created<?', Date.now() - 864e5)) delAsset(a.id)

listen(server, PORT, path.join(DATA, 'tls'), (on) => { httpsOn = on; console.log(`Tafelrunde läuft auf Port ${PORT} (${on ? 'http und https' : 'nur http'}), Daten in ${DATA}`) })
const bye = () => { flushAll(); db.close(); process.exit(0) }
process.on('SIGTERM', bye); process.on('SIGINT', bye)
process.on('unhandledRejection', (e) => console.error(e))
