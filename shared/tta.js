// Tabletop Audio serves its files as "299_Necropolis.mp3". Files saved there
// keep that name, so an upload can be matched to its catalogue entry.
export function ttaKey(s) {
  let n = String(s || '').split(/[?#]/)[0].split('/').pop()
  try { n = decodeURIComponent(n) } catch {}
  n = n.toLowerCase().replace(/\.(mp3|m4a|ogg|opus|wav|flac)$/, '').replace(/[\s_]*\(\d+\)$/, '').replace(/\s+/g, '_')
  return /^\d+_./.test(n) ? n : ''
}
/** The entry whose `src` is the file `name`, if there is one. */
export const ttaMatch = (name, list) => { const k = ttaKey(name); return k ? list.find(x => ttaKey(x.src) === k) : undefined }
