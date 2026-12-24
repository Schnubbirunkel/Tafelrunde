// Tabletop Audio catalogue. The audio itself is always streamed from
// tabletopaudio.com by the players' browsers; nothing is copied to this server.
import fs from 'node:fs'
import { kvGet, kvSet } from './db.js'

const FEED = process.env.TTA_FEED || 'https://tabletopaudio.com/tta_data'
const bundled = JSON.parse(fs.readFileSync(new URL('./tta-index.json', import.meta.url)))
const DAY = 864e5
let pending = null

function clean(json) {
  const list = (json.tracks || []).filter(t => t.link && t.track_title).map(t => ({
    id: t.key, title: String(t.track_title), type: t.track_type || '', genre: [].concat(t.track_genre || []).map(String),
    tags: [].concat(t.tags || []).map(x => String(x).toLowerCase()), text: t.flavor_text || '', src: String(t.link).replace(/^http:/, 'https:'), img: t.small_image ? String(t.small_image).replace(/^http:/, 'https:') : '',
  })).filter(t => { try { return /(^|\.)tabletopaudio\.com$/.test(new URL(t.src).hostname) } catch { return false } })
  if (list.length < 20) throw new Error('unexpected feed')
  return list
}

export async function ttaTracks(force) {
  const c = kvGet('tta')
  if (c && !force && Date.now() - c.at < DAY) return { ...c, live: true }
  pending ||= (async () => {
    try {
      const r = await fetch(FEED, { signal: AbortSignal.timeout(8000), headers: { 'user-agent': 'Tafelrunde VTT', accept: 'application/json' } })
      if (!r.ok) throw new Error('HTTP ' + r.status)
      const v = { at: Date.now(), tracks: clean(JSON.parse(await r.text())) }
      kvSet('tta', v)
      return { ...v, live: true }
    } catch (e) {
      console.warn('[tabletop audio] live list unavailable:', e.message)
      return c ? { ...c, live: false } : { at: 0, tracks: bundled, live: false }
    } finally { setTimeout(() => (pending = null), 60000).unref() }
  })()
  return pending
}
