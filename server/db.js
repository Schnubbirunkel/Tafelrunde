import { DatabaseSync } from 'node:sqlite'
import { randomBytes, scryptSync, timingSafeEqual, createHash, randomInt } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

export const DATA = path.resolve(process.env.DATA_DIR || './data')
export const ASSETS = path.join(DATA, 'assets')
fs.mkdirSync(ASSETS, { recursive: true })

export const db = new DatabaseSync(path.join(DATA, 'tafelrunde.db'))
db.exec(`
PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, pass TEXT, guest INT DEFAULT 0, admin INT DEFAULT 0, settings TEXT DEFAULT '{}', created INT);
CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id) ON DELETE CASCADE, expires INT);
CREATE TABLE IF NOT EXISTS games(id TEXT PRIMARY KEY, name TEXT, owner TEXT REFERENCES users(id) ON DELETE CASCADE, invite TEXT UNIQUE, data TEXT, created INT, updated INT);
CREATE TABLE IF NOT EXISTS members(game_id TEXT REFERENCES games(id) ON DELETE CASCADE, user_id TEXT REFERENCES users(id) ON DELETE CASCADE, role TEXT, joined INT, PRIMARY KEY(game_id,user_id));
CREATE TABLE IF NOT EXISTS docs(id TEXT PRIMARY KEY, game_id TEXT REFERENCES games(id) ON DELETE CASCADE, type TEXT, data TEXT);
CREATE INDEX IF NOT EXISTS docs_game ON docs(game_id);
CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY AUTOINCREMENT, game_id TEXT REFERENCES games(id) ON DELETE CASCADE, data TEXT);
CREATE INDEX IF NOT EXISTS messages_game ON messages(game_id,id);
CREATE TABLE IF NOT EXISTS assets(id TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id) ON DELETE CASCADE, game_id TEXT, name TEXT, kind TEXT, mime TEXT, size INT, folder TEXT DEFAULT '', meta TEXT DEFAULT '{}', ready INT DEFAULT 0, created INT);
CREATE TABLE IF NOT EXISTS explored(game_id TEXT REFERENCES games(id) ON DELETE CASCADE, scene_id TEXT, user_id TEXT, data TEXT, PRIMARY KEY(scene_id,user_id));
CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY, v TEXT);
`)
// since 1.23 only accounts with `host` may open games; whoever already runs one, or manages the server, keeps that right
if (!db.prepare('PRAGMA table_info(users)').all().some(c => c.name === 'host')) db.exec(`BEGIN; ALTER TABLE users ADD COLUMN host INT DEFAULT 0;
UPDATE users SET host=1 WHERE guest=0 AND (admin=1 OR id IN (SELECT owner FROM games) OR id IN (SELECT user_id FROM members WHERE role='gm')); COMMIT`)

const cache = new Map()
export const q = (sql) => { let s = cache.get(sql); if (!s) cache.set(sql, (s = db.prepare(sql))); return s }
export const get = (sql, ...a) => q(sql).get(...a)
export const all = (sql, ...a) => q(sql).all(...a)
export const run = (sql, ...a) => q(sql).run(...a)
export function tx(fn) { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r } catch (e) { db.exec('ROLLBACK'); throw e } }
export const kvGet = (k, d) => { const r = get('SELECT v FROM kv WHERE k=?', k); return r ? JSON.parse(r.v) : d }
export const kvSet = (k, v) => run('INSERT INTO kv VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v', k, JSON.stringify(v))

/** Ids carry a prefix so that exports can remap them reliably. */
export const newId = (p) => `${p}_${randomBytes(8).toString('hex')}`
export const ID_RE = /\b[dag]_[0-9a-f]{16}\b/g
export const rng = (n) => randomInt(1, n + 1)
const ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
export const inviteCode = () => Array.from({ length: 10 }, () => ALPHA[randomInt(ALPHA.length)]).join('')

export function hashPass(p) { const s = randomBytes(16); return s.toString('hex') + ':' + scryptSync(p, s, 32).toString('hex') }
export function checkPass(p, h) {
  if (!h) return false
  const [s, k] = h.split(':')
  return timingSafeEqual(scryptSync(String(p), Buffer.from(s, 'hex'), 32), Buffer.from(k, 'hex'))
}
const sha = (t) => createHash('sha256').update(t).digest('hex')
const DAY = 864e5
export function newSession(uid) { const t = randomBytes(24).toString('base64url'); run('INSERT INTO sessions VALUES(?,?,?)', sha(t), uid, Date.now() + 90 * DAY); return t }
export function sessionUser(t) {
  if (!t) return null
  const r = get('SELECT u.*, s.expires FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.hash=? AND s.expires>?', sha(t), Date.now())
  if (!r) return null
  if (r.expires < Date.now() + 60 * DAY) run('UPDATE sessions SET expires=? WHERE hash=?', Date.now() + 90 * DAY, sha(t))
  return { id: r.id, name: r.name, guest: !!r.guest, admin: !!r.admin, host: !r.guest && !!(r.host || r.admin), settings: JSON.parse(r.settings) }
}
export const dropSession = (t) => t && run('DELETE FROM sessions WHERE hash=?', sha(t))
export const role = (gid, uid) => get('SELECT role FROM members WHERE game_id=? AND user_id=?', gid, uid)?.role

export const GAME_DEFAULTS = {
  system: 'free', desc: '', img: '', activeScene: null, assign: {}, playersDraw: true, playersTokens: true, playersChars: true, playersAudio: false,
  playersDoors: true, playersInit: true, allowGuests: true, wallsBlock: true, showCursors: true, secretRollNote: true, locked: false,
}
export function createGame(owner, name, data = {}) {
  const id = newId('g'), now = Date.now()
  run('INSERT INTO games VALUES(?,?,?,?,?,?,?)', id, name, owner, inviteCode(), JSON.stringify({ ...GAME_DEFAULTS, ...data }), now, now)
  run('INSERT INTO members VALUES(?,?,?,?)', id, owner, 'gm', now)
  return id
}
export const putDoc = (gid, d) => run('INSERT INTO docs VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data', d.id, gid, d.type, JSON.stringify(d))
export const assetPath = (id) => path.join(ASSETS, id)
run('DELETE FROM sessions WHERE expires<?', Date.now())
