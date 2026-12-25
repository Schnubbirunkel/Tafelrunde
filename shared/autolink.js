// Names of handouts and characters inside notes become links by themselves.
const ART = /^(?:der|die|das|den|dem|des|ein|eine|einen|einem|einer|the|an?)\s+(?=\S)/i, FRESH = /^(neues handout|new handout|notiz|note|neue figur|new character)$/i
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/['’]/g, "['’]").replace(/\s+/g, '\\s+')

/**
 * Returns a function that splits a text into plain strings and { id, text } for every name in it.
 * Single words must match in upper and lower case ("Licht" is not "licht"), longer names need not.
 * On equal names the first document wins; `self` is never linked.
 */
export function linker(docs, self) {
  const names = [], seen = new Set()
  for (const d of docs) {
    let n = String(d.name || '').trim().replace(/\s+/g, ' '); if (d.id === self || FRESH.test(n)) continue
    const bare = n.replace(ART, ''); if (/\s/.test(bare) || /^\p{Lu}/u.test(bare)) n = bare // "Das Tagebuch" is also found in "im Tagebuch"
    const key = n.toLowerCase(); if (n.length < 3 || !/\p{L}/u.test(n) || seen.has(key)) continue
    seen.add(key); names.push({ n, id: d.id, re: new RegExp(`^${esc(n)}(?:e?s|['’]s?)?$`, /\s/.test(n) ? 'iu' : 'u') })
  }
  if (!names.length) return (s) => [s]
  names.sort((a, b) => b.n.length - a.n.length)
  const any = new RegExp(`(?<![\\p{L}\\p{N}])(?:${names.map(x => esc(x.n)).join('|')})(?:e?s)?(?![\\p{L}\\p{N}])`, 'giu')
  return (s) => {
    const out = []; let at = 0
    for (const m of s.matchAll(any)) { const hit = names.find(x => x.re.test(m[0])); if (!hit) continue; if (m.index > at) out.push(s.slice(at, m.index)); out.push({ id: hit.id, text: m[0] }); at = m.index + m[0].length }
    if (at < s.length) out.push(s.slice(at))
    return out
  }
}
