// Rulebooks: full text search over PDFs and a drop folder on the server. The
// text is read out by the browser (pdf.js) and stored next to the PDF.
import fs from 'node:fs'
import path from 'node:path'
import { DATA, assetPath } from './db.js'

export const FOLDER = path.join(DATA, 'regelwerke')
try { fs.mkdirSync(FOLDER, { recursive: true }) } catch (e) { console.warn('[books]', e.message) }

/** Every PDF in the drop folder, including sub folders. */
export async function folderBooks() {
  const all = await fs.promises.readdir(FOLDER, { recursive: true, withFileTypes: true }).catch(() => [])
  const out = []
  for (const f of all) if (f.isFile() && /\.pdf$/i.test(f.name) && !f.name.startsWith('.')) {
    const full = path.join(f.parentPath, f.name)
    out.push({ path: path.relative(FOLDER, full), size: (await fs.promises.stat(full)).size })
  }
  return out.sort((a, b) => a.path.localeCompare(b.path))
}
export const bookPath = (rel) => path.join(FOLDER, rel)

const cache = new Map() // the most recently searched books stay in memory
export function saveText(id, pages) {
  const clean = pages.slice(0, 5000).map(p => tidy(String(p ?? '')).slice(0, 30000))
  fs.writeFileSync(assetPath(id) + '.x', JSON.stringify(clean)); cache.delete(id)
  return { pages: clean.length, chars: clean.reduce((a, p) => a + p.length, 0) }
}
/** Join words split at line ends, drop soft hyphens and line breaks. */
export const tidy = (s) => s.normalize('NFKC').replace(/\u00ad\s*/g, '').replace(/(\p{L})-\s*\n\s*(\p{Ll})/gu, '$1$2').replace(/\s+/g, ' ').trim()

async function text(id) {
  let e = cache.get(id)
  if (!e) { try { const pages = JSON.parse(await fs.promises.readFile(assetPath(id) + '.x', 'utf8')); e = { pages, low: pages.map(p => p.toLowerCase()) } } catch { return null } }
  cache.delete(id); cache.set(id, e); if (cache.size > 12) cache.delete(cache.keys().next().value)
  return e
}

/** Hits of one page text, or null. All words must occur; the whole phrase ranks first. */
export function match(page, low, words, phrase) {
  if (!words.every(w => low.includes(w))) return null
  const whole = low.indexOf(phrase), at = whole >= 0 ? whole : low.indexOf(words[0])
  const from = Math.max(0, at - 60), cut = page.slice(from, at + 110)
  return { score: (whole >= 0 ? 100 : 0) + words.reduce((a, w) => a + Math.min(9, low.split(w).length - 1), 0), text: (from ? '…' : '') + cut + (at + 110 < page.length ? '…' : '') }
}
export async function searchBooks(books, q) {
  const phrase = tidy(q).toLowerCase().slice(0, 100), words = phrase.split(' ').filter(Boolean)
  if (phrase.length < 2) return []
  const hits = []
  for (const b of books) {
    const x = await text(b.file); if (!x) continue
    x.low.forEach((low, i) => { const m = match(x.pages[i], low, words, phrase); if (m) hits.push({ book: b.id, page: i + 1, ...m }) })
  }
  return hits.sort((a, b) => b.score - a.score || a.page - b.page).slice(0, 60)
}
