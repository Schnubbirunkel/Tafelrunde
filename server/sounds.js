// Where sounds come from: the bundled CC0 selection, Freesound and YouTube.
// The keys belong to the server; browsers only learn whether there is one.
import fs from 'node:fs'
import { kvGet, kvSet } from './db.js'

export const bundled = JSON.parse(fs.readFileSync(new URL('./sounds.json', import.meta.url))).map(s => ({ ...s, src: `/sounds/${s.id}.mp3`, credit: { text: `${s.by}, CC0`, url: `https://freesound.org/s/${s.fs}/` } }))
const ENV = { youtube: 'YOUTUBE_API_KEY', freesound: 'FREESOUND_API_KEY' }
const key = (k) => process.env[ENV[k]] || kvGet('keys', {})[k] || ''
export class SourceError extends Error {}
const NAMES = { youtube: 'YouTube', freesound: 'Freesound' }

const cache = new Map()
async function ask(who, url, headers) {
  const hit = cache.get(url); if (hit && Date.now() - hit.at < 864e5) return hit.v
  let r
  try { r = await fetch(url, { headers: { accept: 'application/json', ...headers }, signal: AbortSignal.timeout(10000) }) }
  catch { throw new SourceError(`${NAMES[who]} ist vom Server aus nicht erreichbar|The server cannot reach ${NAMES[who]}`) }
  const v = await r.json().catch(() => null)
  if (!r.ok) {
    const why = String(v?.error?.message || v?.detail || '').replace(/<[^>]+>/g, '')
    if (r.status === 429 || /quota|rate|throttl/i.test(why)) throw new SourceError(`Das Kontingent bei ${NAMES[who]} ist für heute aufgebraucht|The ${NAMES[who]} quota is used up for today`)
    if ([400, 401, 403].includes(r.status)) throw new SourceError(`${NAMES[who]} lehnt den API-Schlüssel ab: ${why || r.status}|${NAMES[who]} rejects the API key: ${why || r.status}`)
    throw new SourceError(`${NAMES[who]} antwortet mit Fehler ${r.status}|${NAMES[who]} answers with error ${r.status}`)
  }
  if (cache.size > 500) cache.delete(cache.keys().next().value)
  cache.set(url, { at: Date.now(), v }); return v
}
const YT = 'https://www.googleapis.com/youtube/v3/', FS = 'https://freesound.org/apiv2/search/?'
const ytAsk = (path, p, k = key('youtube')) => ask('youtube', YT + path + '?' + new URLSearchParams(p), { 'x-goog-api-key': k })
const fsAsk = (p, k = key('freesound')) => ask('freesound', FS + new URLSearchParams(p), { authorization: 'Token ' + k })

/** Which online sources have a key, and whether it can be changed in the interface. */
export const sources = () => Object.fromEntries(Object.keys(ENV).map(k => [k, process.env[ENV[k]] ? 'env' : key(k) ? 'set' : '']))
/** Checks a key with one cheap request before saving it. An empty key removes it. */
export async function setKey(who, v) {
  if (!ENV[who]) return
  v = String(v || '').trim(); cache.clear()
  if (v) await (who === 'youtube' ? ytAsk('videos', { part: 'id', id: 'jNQXAC9IVRw' }, v) : fsAsk({ query: 'rain', page_size: 1, fields: 'id' }, v))
  cache.clear(); kvSet('keys', { ...kvGet('keys', {}), [who]: v })
}

const LIC = (u) => { const m = /creativecommons\.org\/(licenses|publicdomain)\/([\w-]+)\/([\d.]+)/.exec(u || ''); return !m ? 'Freesound' : m[1] === 'publicdomain' ? 'CC0' : `CC ${m[2].toUpperCase()} ${m[3]}` }
export const fromFreesound = (s, kind) => ({ id: 'fs' + s.id, kind, name: s.name.replace(/\.(wav|mp3|aiff?|flac|ogg|m4a)$/i, ''), dur: s.duration, src: s.previews?.['preview-hq-mp3'], credit: { text: `${s.username}, ${LIC(s.license)}`, url: `https://freesound.org/s/${s.id}/` } })

/** Search sounds of one kind (amb or sfx). Bundled ones match in German and English, Freesound expects English. */
export async function searchSounds(q, kind) {
  const ws = q.toLowerCase().split(/\s+/).filter(Boolean)
  const own = bundled.filter(s => s.kind === kind && ws.every(w => [s.name, s.group, s.tags].join(' ').toLowerCase().includes(w)))
  if (!ws.length || !key('freesound')) return { own, online: [] }
  try {
    const r = await fsAsk({ query: q, filter: kind === 'sfx' ? 'duration:[0.1 TO 20]' : 'duration:[15 TO 900]', fields: 'id,name,username,license,duration,previews', page_size: 40 })
    return { own, online: (r.results || []).map(s => fromFreesound(s, kind)).filter(s => /^https:\/\/cdn\.freesound\.org\//.test(s.src || '')) }
  } catch (e) { if (!(e instanceof SourceError)) throw e; return { own, online: [], error: e.message } }
}

const UN = { quot: '"', amp: '&', lt: '<', gt: '>', '#39': "'" }
const plain = (s) => String(s || '').replace(/&(quot|amp|lt|gt|#39);/g, (_, x) => UN[x])
export const isoDur = (s) => { const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(s || ''); return m ? (+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0) : 0 }
/** Search YouTube. Only videos that may be embedded; live streams have dur 0. */
export async function searchYoutube(q) {
  if (!key('youtube')) throw new SourceError('Für die Suche braucht der Server einen YouTube-API-Schlüssel|The server needs a YouTube API key for searching')
  const r = await ytAsk('search', { part: 'snippet', type: 'video', videoEmbeddable: 'true', maxResults: 20, q })
  const ids = (r.items || []).map(x => x.id?.videoId).filter(Boolean); if (!ids.length) return []
  const d = new Map(((await ytAsk('videos', { part: 'contentDetails', id: ids.join(',') })).items || []).map(x => [x.id, isoDur(x.contentDetails?.duration)]))
  return r.items.filter(x => x.id?.videoId).map(x => ({ id: x.id.videoId, src: 'yt:' + x.id.videoId, name: plain(x.snippet.title).replace(/\s*\|\s*/g, ' · '), dur: d.get(x.id.videoId) || 0, credit: { text: plain(x.snippet.channelTitle), url: 'https://youtu.be/' + x.id.videoId } }))
}
/** Title of a single video; needs no key. */
export async function youtubeInfo(id) {
  const r = await ask('youtube', 'https://www.youtube.com/oembed?' + new URLSearchParams({ format: 'json', url: 'https://www.youtube.com/watch?v=' + id }))
  return { name: String(r?.title || ''), credit: { text: String(r?.author_name || 'YouTube'), url: 'https://youtu.be/' + id } }
}
