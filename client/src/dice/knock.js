// The sound of a throw: whole, uncut recordings, one per throw, starting when the first die hits the table.
// Do not cut them up or build throws from single hits, that sounded artificial. `gain` makes them equally loud.
export const THROWS = {
  wurf: { n: 'Würfelwurf|Dice throw', gain: 5, by: 'AbdrTar', lic: 'CC0', url: 'https://freesound.org/s/519419/' },
  schuetteln: { n: 'Schütteln und Rollen|Shake and roll', gain: 1.2, by: 'Mike Koenig', lic: 'CC BY 3.0', url: 'https://soundbible.com/182-Shake-And-Roll-Dice.html' },
}
const KEYS = Object.keys(THROWS), files = new Map(); let turn = 0
/** Which recording a throw plays: the chosen one, or all in turn. */
export const pickThrow = (choice) => (Object.hasOwn(THROWS, choice || '') ? choice : KEYS[turn++ % KEYS.length])
/** Loads a recording once; a failed try does not block the next one. */
export function loadThrow(c, key) {
  if (!files.has(key)) files.set(key, fetch(`/dice/${key}.mp3`).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer() }).then(b => c.decodeAudioData(b)).catch(e => { files.delete(key); throw e }))
  return files.get(key)
}
export const loadThrows = (c) => Promise.all(KEYS.map(k => loadThrow(c, k)))
