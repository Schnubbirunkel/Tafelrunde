// The built-in reference (shared/ref), as a source for rules questions.
import fs from 'node:fs'
import { rankPages } from './books.js'

const DIR = new URL('../shared/ref/', import.meta.url), cache = new Map()
export const REFS = fs.readdirSync(DIR).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5))
function entries(sys, lang) {
  const k = sys + lang; if (!REFS.includes(sys)) return []
  if (!cache.has(k)) {
    const t = (s) => { const [de, en] = String(s ?? '').split('|'); return lang === 'en' ? en ?? de : de }
    cache.set(k, JSON.parse(fs.readFileSync(new URL(sys + '.json', DIR), 'utf8')).map((e, i) => {
      const text = `${t(e.n)} (${[t(e.c), t(e.s)].filter(Boolean).join(', ')}). ${t(e.d)} ${(e.f || []).map(([l, v]) => `${t(l)}: ${t(v)}`).join('; ')}`.trim()
      return { book: 'ref', name: t(e.n), page: i, text, low: (text + ' ' + e.n).toLowerCase() }
    }))
  }
  return cache.get(k)
}
/** Entries of one system that fit the search words best, in the same shape as book pages. */
export const findEntries = (sys, terms, lang, max = 6) => rankPages(entries(sys, lang), terms, { max, size: 1500 }).map(({ name, text }) => ({ ref: sys, name, text }))
