// Sound documents. A "track" is one sound of a kind: music (one at a time, with
// playlists), amb (layers that loop side by side) or sfx (fired by a button).
// A "mood" is a prepared scene: { name, items: [{ id: trackId, vol }] }.
export const KINDS = ['music', 'amb', 'sfx']
export const kindOf = (d) => (KINDS.includes(d?.kind) ? d.kind : d?.sfx ? 'sfx' : 'music')
/** Tracks started in a queue run once, then the next one starts. */
export const loops = (d) => !!d.loop && !d.play?.q
export const ytId = (s) => /(?:youtu\.be\/|[?&]v=|embed\/|shorts\/|live\/)([\w-]{11})(?![\w-])/.exec(s || '')?.[1] || /^yt:([\w-]{11})$/.exec(s || '')?.[1]
/** Bring a stored track up to date; null if it can no longer be played. */
export function upgradeTrack(d) {
  if (/^https?:\/\/([\w-]+\.)*tabletopaudio\.com\//i.test(d.src || '')) return null
  const { sfx, by, ref, ...r } = d
  r.kind = kindOf(d)
  if (by === 'tta') r.credit = { text: 'Tabletop Audio, CC BY-NC-ND 4.0', url: 'https://tabletopaudio.com' }
  return r
}
