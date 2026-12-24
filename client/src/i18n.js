import { signal } from '@preact/signals'
// Every interface string is written as 'Deutsch|English' right where it is used.
// Further languages: add a dictionary keyed by the English text to EXTRA.
const EXTRA = {}
export const LANGS = [['de', 'Deutsch'], ['en', 'English'], ...Object.keys(EXTRA).map(k => [k, EXTRA[k]._name])]
const saved = (() => { try { return localStorage.getItem('lang') } catch { return null } })()
export const lang = signal(saved || (/^de/i.test(navigator.language) ? 'de' : 'en'))
export const setLang = (l) => { lang.value = l; document.documentElement.lang = l; try { localStorage.setItem('lang', l) } catch {} }
document.documentElement.lang = lang.value
export function t(s, v) {
  if (s == null) return ''
  s = String(s); const i = s.indexOf('|'); let o = s
  if (i >= 0) { const en = s.slice(i + 1); o = lang.value === 'de' ? s.slice(0, i) : EXTRA[lang.value]?.[en] || en }
  return v ? o.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? '') : o
}
