// What lies in the upload folder, what is still in use, and clearing out the rest.
import fs from 'node:fs'
import path from 'node:path'
import { ASSETS, all, get, q, run, assetPath } from './db.js'
import { flushAll } from './room.js'
import { inLibrary } from './library.js'

const DAY = 864e5, SIDE = ['', '.t', '.x'], ASSET_RE = /\ba_[0-9a-f]{16}\b/g // file, preview, text of a PDF
const sizeOf = (p) => { try { return fs.statSync(p).size } catch { return 0 } }
const onDisk = (id) => SIDE.reduce((n, s) => n + sizeOf(assetPath(id) + s), 0)
export const delAsset = (id) => { run('DELETE FROM assets WHERE id=?', id); for (const s of SIDE) fs.rmSync(assetPath(id) + s, { force: true }) }

/** Map of asset id to where it is mentioned: { games, chats } as sets of game ids, `user` for account settings, `library` for the shared rulebooks. */
export function usage() {
  flushAll()
  const map = new Map(), at = (id) => { if (!map.has(id)) map.set(id, { games: new Set(), chats: new Set(), user: false, library: inLibrary(id) }); return map.get(id) }
  const scan = (sql, f) => { for (const r of q(sql).iterate()) for (const id of r.data.match(ASSET_RE) || []) f(at(id), r.g) }
  scan("SELECT id g, data FROM games WHERE instr(data,'a_')", (u, g) => u.games.add(g))
  scan("SELECT game_id g, data FROM docs WHERE instr(data,'a_')", (u, g) => u.games.add(g))
  scan("SELECT game_id g, data FROM messages WHERE instr(data,'a_')", (u, g) => u.chats.add(g))
  scan("SELECT id g, settings data FROM users WHERE instr(settings,'a_')", (u) => { u.user = true })
  for (const r of q('SELECT id FROM library').iterate()) at(r.id)
  return map
}
const isUsed = (u) => !!u && (u.games.size > 0 || u.chats.size > 0 || u.user || u.library)

/** Files on the disk that no entry knows any more. A day of grace for uploads and copies in progress. */
function strays() {
  const out = []
  for (const name of fs.readdirSync(ASSETS)) {
    const id = /^(a_[0-9a-f]{16})(\.[tx])?$/.exec(name)?.[1]; if (!id || get('SELECT 1 FROM assets WHERE id=?', id)) continue
    const p = path.join(ASSETS, name); try { const s = fs.statSync(p); if (s.isFile() && s.mtimeMs < Date.now() - DAY) out.push({ p, size: s.size }) } catch {}
  }
  return out
}

/** Every upload on the server for the admin page. Uploads still running are left out. */
export function listFiles() {
  const use = usage(), games = new Map(all('SELECT id,name,updated FROM games').map(g => [g.id, { name: g.name, updated: g.updated }])), lost = strays()
  const names = (ids) => [...ids].map(id => games.get(id)).filter(Boolean)
  return {
    strays: { n: lost.length, size: lost.reduce((n, x) => n + x.size, 0) },
    files: all('SELECT id,user_id,name,kind,ready,meta,created FROM assets WHERE ready=1 OR created<?', Date.now() - DAY).map(a => {
      const u = use.get(a.id)
      return { id: a.id, user: a.user_id, name: a.name, kind: a.kind, broken: !a.ready, thumb: !!JSON.parse(a.meta).thumb, created: a.created, size: onDisk(a.id), games: names(u?.games || []), chats: names([...(u?.chats || [])].filter(g => !u.games.has(g))), library: !!u?.library, used: isUsed(u) }
    }).sort((a, b) => b.size - a.size),
  }
}

/** Delete files. Those in use stay unless `used` lists them, which means the admin has seen and accepted it. */
export function cleanUp({ ids = [], used = [], strays: rest }) {
  const use = usage(), out = { n: 0, size: 0, kept: 0 }
  for (const id of new Set(ids)) {
    const a = get('SELECT ready,created FROM assets WHERE id=?', id); if (!a) continue
    if ((!a.ready && a.created > Date.now() - DAY) || (!used.includes(id) && isUsed(use.get(id)))) { out.kept++; continue }
    out.size += onDisk(id); delAsset(id); out.n++
  }
  if (rest) for (const x of strays()) { fs.rmSync(x.p, { force: true }); out.n++; out.size += x.size }
  return out
}
