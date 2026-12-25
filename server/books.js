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
  return info(clean)
}
/** Scans have next to no text; they count as not searchable (chars 0). */
const info = (pages) => { const chars = pages.reduce((a, p) => a + p.length, 0); return { pages: pages.length, chars: chars < pages.length * 20 ? 0 : chars } }
/** Pages and characters of a text that was read out before, else null. */
export const textInfo = async (id) => { const x = await text(id); return x && info(x.pages) }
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

const letter = /[\p{L}\p{N}]/u
/** The pages that fit a list of search words best, cut down to the relevant part. */
export function rankPages(pages, terms, { max = 8, size = 3000 } = {}) {
  const ts = [...new Set(terms.map(x => tidy(String(x)).toLowerCase()).filter(x => x.length > 2 && x.length < 60))].slice(0, 24)
  const df = ts.map(() => 0), avg = pages.reduce((a, p) => a + p.low.length, 0) / (pages.length || 1) || 1
  const hits = pages.map(p => {
    const at = ts.map((w, i) => {
      const pos = []; let n = 0
      // "ring" at the start of a word counts fully, inside "bringen" hardly
      for (let k = p.low.indexOf(w); k >= 0; k = p.low.indexOf(w, k + w.length)) { const start = !k || !letter.test(p.low[k - 1]); n += start ? 1 : 0.15; if (start || pos.length < 3) pos.push(k) }
      if (n >= 1) df[i]++
      return { n, pos }
    })
    return { p, at }
  })
  for (const h of hits) {
    h.score = h.at.reduce((a, { n }, i) => a + (n ? Math.log(1 + pages.length / (df[i] + 0.5)) * n / (n + 0.6 + 0.6 * h.p.low.length / avg) : 0), 0)
    // tables of contents and indexes name everything but explain nothing
    if ((h.p.low.match(/(\.\s?){4,}|[\s,]\d{1,3}(?=[\s,]|$)/g) || []).length > h.p.low.length / 45) h.score *= 0.3
  }
  return hits.filter(h => h.score > 0).sort((a, b) => b.score - a.score).slice(0, max).map(({ p, at }) => {
    let from = 0
    if (p.text.length > size) {
      const all = at.flatMap(({ pos }) => pos); let best = -1
      for (const s of all) { const a = Math.max(0, Math.min(s - 300, p.text.length - size)), k = at.filter(({ pos }) => pos.some(x => x >= a && x < a + size)).length + all.filter(x => x >= a && x < a + size).length / 100; if (k > best) { best = k; from = a } }
    }
    return { book: p.book, name: p.name, page: p.page, text: (from ? '…' : '') + p.text.slice(from, from + size) + (from + size < p.text.length ? '…' : '') }
  })
}
export async function findPages(books, terms) {
  const pages = []
  for (const b of books) { const x = await text(b.file); if (x) x.pages.forEach((t, i) => { if (t.length > 80) pages.push({ book: b.id, name: b.name, page: i + 1, text: t, low: x.low[i] }) }) }
  return rankPages(pages, terms)
}
