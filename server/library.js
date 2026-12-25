// The shared rulebook library: PDFs the admin offers to every GM on this server.
// Games refer to the same file, nothing is copied. Every game gets the books of its system by itself (syncBooks).
import { all, get, run, tx, db, newId } from './db.js'
import { textInfo } from './books.js'
import { flushAll, rooms } from './room.js'
import { bookSystem } from '../shared/rulebooks.js'

db.exec('CREATE TABLE IF NOT EXISTS library(id TEXT PRIMARY KEY REFERENCES assets(id) ON DELETE CASCADE, name TEXT, pages INT, chars INT, added INT)')
// a system, 'all' or NULL (judged by the name, see bookSystem)
if (!all('PRAGMA table_info(library)').some(c => c.name === 'system')) db.exec('ALTER TABLE library ADD COLUMN system TEXT')

export const inLibrary = (id) => !!get('SELECT 1 FROM library WHERE id=?', id)
export const listLibrary = () => all('SELECT l.id,l.name,l.pages,l.chars,l.system,a.size FROM library l JOIN assets a ON a.id=l.id ORDER BY l.name COLLATE NOCASE').map(b => ({ ...b, fits: bookSystem(b) }))

const short = (id) => id.slice(2) // not a whole asset id, or a book somebody removed would count as in use
/** Bring the shared books of a game up to date: those of its system, those for all and those nobody has assigned yet. */
export function syncBooks(rm) {
  const lib = listLibrary(), docs = [...rm.docs.values()].filter(d => d.type === 'book'), off = rm.data.libOff || []
  const wanted = lib.filter(b => (!b.fits || b.fits === 'all' || b.fits === rm.data.system) && !off.includes(short(b.id)))
  for (const d of docs) {
    const b = d.lib && lib.find(x => x.id === d.file)
    // came by itself, was never shared and no longer belongs here
    if (d.auto && !d.view?.length && !wanted.some(x => x.id === d.file)) { rm.drop(d.id); continue }
    if (!b) continue
    const n = { ...d, pages: b.pages, chars: b.chars, system: b.system || d.system || '', ...(d.auto && d.name === d.libName ? { name: b.name, libName: b.name } : {}) }
    if (n.pages !== d.pages || n.chars !== d.chars || n.name !== d.name || n.system !== (d.system || '')) rm.put(n)
  }
  for (const b of wanted) if (!docs.some(d => d.file === b.id)) rm.put({ id: newId('d'), type: 'book', name: b.name, libName: b.name, file: b.id, pages: b.pages, chars: b.chars, system: b.system || '', lib: true, auto: true, view: [], owner: rm.owner })
}
/** After a change to the library; games nobody has open follow when they are opened. */
export const syncAll = () => { for (const rm of rooms.values()) syncBooks(rm) }
/** Offer a PDF. A text that was read out before is taken along. */
export async function addToLibrary(a, name) {
  const x = await textInfo(a.id)
  run('INSERT INTO library(id,name,pages,chars,added) VALUES(?,?,?,?,?) ON CONFLICT(id) DO NOTHING', a.id, String(name || a.name.replace(/\.pdf$/i, '').replace(/_/g, ' ')).trim().slice(0, 200), x?.pages ?? null, x?.chars ?? null, Date.now())
  return get('SELECT id,name,pages,chars FROM library WHERE id=?', a.id)
}
export const setText = (id, { pages, chars }) => run('UPDATE library SET pages=?, chars=? WHERE id=?', pages, chars, id)
export const renameBook = (id, name) => run('UPDATE library SET name=? WHERE id=?', name, id)
export const setSystem = (id, system) => run('UPDATE library SET system=? WHERE id=?', system, id)
/** Stop offering a book. Only games that added or shared it themselves keep it. */
export function removeBook(id) {
  run('DELETE FROM library WHERE id=?', id); syncAll(); flushAll()
  for (const { id: d, game_id, data } of all("SELECT id,game_id,data FROM docs WHERE type='book' AND json_extract(data,'$.file')=? AND json_extract(data,'$.auto')", id)) if (!rooms.has(game_id) && !JSON.parse(data).view?.length) run('DELETE FROM docs WHERE id=?', d)
}
/** Library books outlive the account that uploaded them. */
export const handOver = (from, to) => tx(() => run('UPDATE assets SET user_id=? WHERE user_id=? AND id IN (SELECT id FROM library)', to, from))
