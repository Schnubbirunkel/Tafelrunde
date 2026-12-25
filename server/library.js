// The shared rulebook library: PDFs the admin offers to every GM on this server.
// Games refer to the same file, nothing is copied.
import { all, get, run, tx, db } from './db.js'
import { textInfo } from './books.js'
import { flushAll } from './room.js'

db.exec('CREATE TABLE IF NOT EXISTS library(id TEXT PRIMARY KEY REFERENCES assets(id) ON DELETE CASCADE, name TEXT, pages INT, chars INT, added INT)')

export const inLibrary = (id) => !!get('SELECT 1 FROM library WHERE id=?', id)
export function listLibrary(withGames) {
  if (withGames) flushAll()
  return all('SELECT l.id,l.name,l.pages,l.chars,a.size FROM library l JOIN assets a ON a.id=l.id ORDER BY l.name COLLATE NOCASE').map(b => ({ ...b, ...(withGames ? { games: get("SELECT count(DISTINCT game_id) c FROM docs WHERE type='book' AND json_extract(data,'$.file')=?", b.id).c } : {}) }))
}
/** Offer a PDF. A text that was read out before is taken along. */
export async function addToLibrary(a, name) {
  const x = await textInfo(a.id)
  run('INSERT INTO library VALUES(?,?,?,?,?) ON CONFLICT(id) DO NOTHING', a.id, String(name || a.name.replace(/\.pdf$/i, '').replace(/_/g, ' ')).trim().slice(0, 200), x?.pages ?? null, x?.chars ?? null, Date.now())
  return get('SELECT id,name,pages,chars FROM library WHERE id=?', a.id)
}
export const setText = (id, { pages, chars }) => run('UPDATE library SET pages=?, chars=? WHERE id=?', pages, chars, id)
export const renameBook = (id, name) => run('UPDATE library SET name=? WHERE id=?', name, id)
/** Stop offering a book. Games that have it keep it. */
export const removeBook = (id) => run('DELETE FROM library WHERE id=?', id)
/** Library books outlive the account that uploaded them. */
export const handOver = (from, to) => tx(() => run('UPDATE assets SET user_id=? WHERE user_id=? AND id IN (SELECT id FROM library)', to, from))
