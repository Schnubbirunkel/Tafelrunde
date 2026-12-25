// The built-in reference (shared/ref), as a source for rules questions.
import fs from 'node:fs'
import { rankPages } from './books.js'

const DIR = new URL('../shared/ref/', import.meta.url), cache = new Map()
export const REFS = fs.readdirSync(DIR).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5))
function entries(sys, lang) {
  const k = sys + lang; if (!REFS.includes(sys)) return []
  if (!cache.has(k)) {
    const pick = (en) => (s) => { const [a, b] = String(s ?? '').split('|'); return en ? b ?? a : a }
    const line = (e, t) => `${t(e.n)} (${[t(e.c), t(e.s)].filter(Boolean).join(', ')}). ${t(e.d)} ${(e.f || []).map(([l, v]) => `${t(l)}: ${t(v)}`).join('; ')}`.trim()
    const en = lang === 'en', t = pick(en)
    cache.set(k, JSON.parse(fs.readFileSync(new URL(sys + '.json', DIR), 'utf8')).map((e, i) => {
      const text = line(e, t) // found in both languages, shown in one
      return { book: 'ref', name: t(e.n), page: i, text, low: (text + ' ' + line(e, pick(!en))).toLowerCase() }
    }))
  }
  return cache.get(k)
}
/** Entries of one system that fit the search words best, in the same shape as book pages. */
export const findEntries = (sys, terms, lang, max = 6) => rankPages(entries(sys, lang), terms, { max, size: 1500 }).map(({ name, text }) => ({ ref: sys, name, text }))
