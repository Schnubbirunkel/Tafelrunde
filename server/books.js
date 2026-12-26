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

/** Lower case without umlauts, same length as before, so that "Würfe" also finds "Wurf". */
const fold = (s) => s.toLowerCase().replace(/[äöü]/g, c => ({ ä: 'a', ö: 'o', ü: 'u' })[c])
const stem = (w) => (w.length < 5 ? w : w.replace(/(?<=.{4})(innen|en|er|es|em|e|n|s)$/, ''))
/** A search term as a pattern: any ending counts, but abbreviations like "STA" must stand alone and not find "Stadt". */
function pattern(term) {
  const ws = fold(tidy(term)).match(/[\p{L}\p{N}&]+/gu); if (!ws) return null
  const esc = (w) => w.replace(/&/g, '\\&')
  if (ws.length === 1 && (ws[0].length < 4 || (/^\p{Lu}+$/u.test(term.trim()) && ws[0].length < 6))) return new RegExp(`(?<![\\p{L}\\p{N}])${esc(ws[0])}(?![\\p{L}\\p{N}])`, 'gu')
  return new RegExp(ws.map((w, i) => (w.length < 4 ? esc(w) + '(?![\\p{L}])' : esc(stem(w)) + (i < ws.length - 1 ? '\\p{L}*' : ''))).join('[^\\p{L}\\p{N}]+'), 'gu')
}
/** Tables of contents and indexes name everything but explain nothing. */
const isList = (low) => (low.match(/(\.\s?){4,}|[\s,]\d{1,3}(?=[\s,]|$)/g) || []).length > low.length / 45
const letter = /[\p{L}\p{N}]/u
/** The pages that fit a list of search words best, the most important word first, cut down to the relevant part. */
export function rankPages(pages, terms, { max = 8, size = 3000 } = {}) {
  const seen = new Set(), ts = terms.map(x => String(x)).filter(x => x.trim().length > 1 && x.length < 60).map(pattern).filter(r => r && !seen.has(r.source) && seen.add(r.source)).slice(0, 24)
  const df = ts.map(() => 0), avg = pages.reduce((a, p) => a + p.low.length, 0) / (pages.length || 1) || 1
  const hits = pages.map(p => {
    const text = p.fold || fold(p.low), at = ts.map((re, i) => {
      const pos = []; let n = 0
      // "ring" at the start of a word counts fully, inside "bringen" hardly
      for (const m of text.matchAll(re)) { const k = m.index, start = !k || !letter.test(text[k - 1]); n += start ? 1 : 0.15; if (start || pos.length < 3) pos.push(k) }
      if (n >= 1) df[i]++
      return { n, pos }
    })
    return { p, at }
  })
  for (const h of hits) {
    h.score = h.at.reduce((a, { n }, i) => a + (n ? (1 - 0.5 * i / ts.length) * Math.log(1 + pages.length / (df[i] + 0.5)) * n / (n + 0.6 + 0.6 * h.p.low.length / avg) : 0), 0)
    if (isList(h.p.low)) h.score *= 0.3
  }
  const best = hits.filter(h => h.score > 0).sort((a, b) => b.score - a.score)
  // a rule may be explained on the one page that has its name, while many pages mention everything around it: every rare term brings its best page
  const single = ts.map((_, i) => df[i] && df[i] <= Math.max(3, pages.length / 12) && best.filter(h => h.at[i].n >= 1 && !isList(h.p.low)).sort((a, b) => b.at[i].n - a.at[i].n || b.score - a.score)[0]).filter(Boolean)
  const pick = new Set(); for (let i = 0; i < best.length && pick.size < max; i++) for (const h of [best[i], single[i]]) if (h && pick.size < max) pick.add(h)
  return [...pick].map(({ p, at }) => {
    let from = 0
    if (p.text.length > size) {
      const all = at.flatMap(({ pos }) => pos); let best = -1
      for (const s of all) { const a = Math.max(0, Math.min(s - 300, p.text.length - size)), k = at.reduce((n, { pos }, i) => n + (pos.some(x => x >= a && x < a + size) ? Math.log(1 + pages.length / (df[i] + 0.5)) : 0), 0) + all.filter(x => x >= a && x < a + size).length / 100; if (k > best) { best = k; from = a } }
    }
    return { book: p.book, name: p.name, page: p.page, text: (from ? '…' : '') + p.text.slice(from, from + size) + (from + size < p.text.length ? '…' : '') }
  })
}
const count = (s, re) => (s.match(re) || []).length
/** The languages a book is written in, usually one. */
const langOf = (pages) => {
  const s = pages.filter((_, i) => !(i % Math.ceil(pages.length / 40))).join(' '), en = count(s, /\b(the|and|of|is|to|with)\b/g), de = count(s, /\b(der|die|das|und|ist|ein|mit|nicht)\b/g)
  return [de * 4 >= en && 'de', en * 4 > de && 'en'].filter(Boolean)
}
/** The best pages of several searches, taken in turns; a page found twice counts once. */
export function inTurns(lists, max) {
  const out = new Map()
  for (let i = 0; i < max; i++) for (const l of lists) if (l[i] && out.size < max) { const k = l[i].book + ':' + l[i].page; if (!out.has(k)) out.set(k, l[i]) }
  return [...out.values()]
}
/** Pages for a question. `terms` are `{ de, en }`; every book is searched with the words of its own language only, or the others would fill the list with chance hits. */
export async function findPages(books, terms, { max = 10, skip = [] } = {}) {
  const by = { de: [], en: [] }, get = new Map(), no = new Set(skip.map(p => p.book + ':' + p.page))
  for (const b of books) {
    const x = await text(b.file); if (!x) continue
    x.lang ||= langOf(x.low); x.fold ||= x.low.map(fold)
    x.pages.forEach((t, i) => { const p = { book: b.id, name: b.name, page: i + 1, text: t, low: x.low[i], fold: x.fold[i] }; if (t.length > 80) { get.set(b.id + ':' + (i + 1), p); if (!no.has(b.id + ':' + (i + 1))) for (const l of x.lang) by[l].push(p) } })
  }
  const found = inTurns(['de', 'en'].map(l => rankPages(by[l], terms[l]?.length ? terms[l] : terms[l === 'de' ? 'en' : 'de'] || [], { max })), max)
  // rules run on over the page break: the page after each of the two best hits comes along
  const next = found.slice(0, 2).map(p => get.get(p.book + ':' + (p.page + 1))).filter(p => p && !no.has(p.book + ':' + p.page) && !found.some(f => f.book === p.book && f.page === p.page))
  return [...found.slice(0, max - next.length), ...next.map(({ book, name, page, text: t }) => ({ book, name, page, text: t.slice(0, 3000) + (t.length > 3000 ? '…' : '') }))]
}
/** What the tables of contents say, so that the AI can name the headings that are really in the books. */
export async function contents(books, max = 6000) {
  const out = []
  for (const b of books.slice(0, 6)) { const x = await text(b.file), t = x && x.pages.slice(0, 20).filter((p, i) => p.length > 200 && isList(x.low[i])).join(' ').replace(/(\.\s?){3,}/g, ' '); if (t) out.push(`${b.name}: ${t.slice(0, Math.floor(max / Math.min(6, books.length)))}`) }
  return out.join('\n')
}
/** Words of the books that are related to the search words, most frequent first: "Stabilität" brings "Stabilitätswurf". */
export async function vocabulary(books, terms, max = 80) {
  const roots = [...new Set(terms.flatMap(t => fold(tidy(String(t))).match(/\p{L}{5,}/gu) || []).map(w => stem(w).slice(0, 9)))], n = new Map()
  if (!roots.length) return []
  for (const b of books) for (const p of (await text(b.file))?.pages || []) for (const w of p.match(/\p{L}{5,}/gu) || []) { const c = n.get(w); if (c) c.n++; else n.set(w, { n: 1, ok: null }) }
  for (const [w, c] of n) { const f = fold(w); c.ok = roots.some(r => f.includes(r)) }
  return [...n].filter(([, c]) => c.ok).sort((a, b) => b[1].n - a[1].n).slice(0, max).map(([w]) => w)
}
