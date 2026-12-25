// Where sounds come from: Soundza, YouTube and, without any key, the bundled CC0 selection.
// The keys belong to the server; browsers only learn whether there is one.
import fs from 'node:fs'
import { all, assetPath, get, kvGet, kvSet, newId, run } from './db.js'
import { convertAside, wavRate } from './soundfile.js'
import { toEnglish } from './soundwords.js'

export const bundled = JSON.parse(fs.readFileSync(new URL('./sounds.json', import.meta.url))).map(s => ({ ...s, src: `/sounds/${s.id}.mp3`, credit: { text: `${s.by}, CC0`, url: `https://freesound.org/s/${s.fs}/` } }))
const ENV = { youtube: 'YOUTUBE_API_KEY', soundza: 'SOUNDZA_API_KEY' }
const key = (k) => process.env[ENV[k]] || kvGet('keys', {})[k] || ''
export class SourceError extends Error {}
const NAMES = { youtube: 'YouTube', soundza: 'Soundza' }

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
    if (r.status === 404) throw new SourceError(`Das gibt es bei ${NAMES[who]} nicht mehr|This is no longer available at ${NAMES[who]}`)
    if (r.status >= 500) throw new SourceError(`${NAMES[who]} hat gerade eine Störung (Fehler ${r.status}). Versuch es später noch einmal|${NAMES[who]} has a problem right now (error ${r.status}). Try again later`)
    throw new SourceError(`${NAMES[who]} antwortet mit Fehler ${r.status}|${NAMES[who]} answers with error ${r.status}`)
  }
  if (cache.size > 500) cache.delete(cache.keys().next().value)
  cache.set(url, { at: Date.now(), v }); return v
}
const YT = 'https://www.googleapis.com/youtube/v3/', SZ = 'https://api.soundza.com/v1/sounds/'
const ytAsk = (path, p, k = key('youtube')) => ask('youtube', YT + path + '?' + new URLSearchParams(p), { 'x-goog-api-key': k })
const szAsk = (path, k = key('soundza')) => ask('soundza', SZ + path, { authorization: 'Bearer ' + k })

/** Which online sources have a key, and whether it can be changed in the interface. */
export const sources = () => Object.fromEntries(Object.keys(ENV).map(k => [k, process.env[ENV[k]] ? 'env' : key(k) ? 'set' : '']))
/** Checks a key with one cheap request before saving it. An empty key removes it. */
export async function setKey(who, v) {
  if (!ENV[who]) return
  v = String(v || '').trim(); cache.clear()
  if (v) await (who === 'youtube' ? ytAsk('videos', { part: 'id', id: 'jNQXAC9IVRw' }, v) : szAsk('search?q=rain&per_page=1', v))
  cache.clear(); const { freesound, ...k } = kvGet('keys', {}); kvSet('keys', { ...k, [who]: v }) // Freesound was dropped in 1.19.0
}

const http = (u) => (/^https:\/\//.test(u || '') ? u : undefined)
/** A hit is only a pointer: `src` is `sz:<id>` until it is put on a table (importSound), `hear` is the preview. */
export const fromSoundza = (s, kind) => ({ id: 'sz' + s.id, kind, name: String(s.title || '').replace(/\s*\|\s*/g, ' · '), dur: +s.duration || 0, src: 'sz:' + s.id, hear: http(s.preview_files?.[0]?.link), info: String(s.description || '').slice(0, 300), credit: { text: 'Soundza', url: http(s.url) } })

const FIND = { music: { type: 'music', min_duration: 20 }, amb: { type: 'ambience', min_duration: 8 }, sfx: { type: 'sound_effect', max_duration: 30 } }
/** Search sounds of one kind (music, amb or sfx), in German or English. With a key only Soundza answers; the bundled ones are for servers without one and for `own`. */
export async function searchSounds(q, kind, { page = 1, own: only = false } = {}) {
  const ws = q.toLowerCase().split(/\s+/).filter(Boolean), has = !!key('soundza')
  const own = has && !only ? [] : bundled.filter(s => s.kind === kind && ws.every(w => [s.name, s.group, s.tags].join(' ').toLowerCase().includes(w)))
  if (!ws.length || !has || only) return { own, online: [] }
  const en = toEnglish(q)
  try {
    const r = await szAsk('search?' + new URLSearchParams({ q: en, ...FIND[kind], per_page: 30, page }))
    return { own, online: (r.sounds || []).filter(s => /^\w{8,40}$/.test(s.id)).map(s => fromSoundza(s, kind)), en, more: !!r.next_page }
  } catch (e) { if (!(e instanceof SourceError)) throw e; return { own, online: [], en, error: e.message } }
}

const LIMIT = 150 * 1048576, AMB = 300, busy = new Map()
/** Download a Soundza sound once per user and keep it as a file of theirs. Their rules want exactly this: download when it is added, play it from here. */
export function importSound(id, kind, user, game, room = () => {}) {
  const k = [id, kind, user].join(); if (!busy.has(k)) busy.set(k, fetchSound(id, kind, user, game, room).finally(() => busy.delete(k))); return busy.get(k)
}
const late = new Map()
/** The same for the browser, in short requests: proxies give up on long ones. { pending: true } means ask again; the outcome is kept until then. */
export async function importSoon(id, kind, user, game, room, ms = 25000) {
  const k = [id, kind, user].join(), p = late.get(k) || importSound(id, kind, user, game, room); let tm
  const r = await Promise.race([p, new Promise(ok => { tm = setTimeout(() => ok({ pending: true }), ms) })]).finally(() => { clearTimeout(tm); late.delete(k) })
  if (r.pending) { late.set(k, p); setTimeout(() => late.get(k) === p && late.delete(k), 6e5).unref() }
  return r
}
/** Load a file up to a limit. Very long recordings are not needed whole: ambience loops after five minutes, everything else ends at LIMIT. */
async function download(id, kind) {
  const bad = (de, en) => new SourceError(`${de}|${en}`), ac = new AbortController(); let tm
  const alive = () => { clearTimeout(tm); tm = setTimeout(() => ac.abort(), 30000) }
  try {
    alive(); const r = await fetch(SZ + id + '/file', { headers: { authorization: 'Bearer ' + key('soundza') }, signal: ac.signal })
    if (r.status === 429) throw bad('Das Download-Limit bei Soundza ist erreicht (250 pro Stunde, 500 pro Woche)', 'The Soundza download limit is reached (250 an hour, 500 a week)')
    if (!r.ok) throw Object.assign(bad(`Soundza gibt diese Datei nicht heraus (Fehler ${r.status}). Nimm einen anderen Klang oder versuch es später`, `Soundza does not deliver this file (error ${r.status}). Pick another sound or try again later`), { again: r.status >= 500 })
    const parts = []; let n = 0, max = LIMIT
    for await (const c of r.body) { alive(); parts.push(c); n += c.length; if (parts.length === 1 && kind === 'amb') { const w = wavRate(Buffer.from(c)); if (w) max = Math.min(LIMIT, w * AMB) } if (n > max) { ac.abort(); return { buf: Buffer.concat(parts).subarray(0, max), cut: true } } }
    return { buf: Buffer.concat(parts) }
  } catch (e) {
    if (e instanceof SourceError) throw e
    console.warn('[soundza]', id, e.message)
    throw Object.assign(bad('Die Übertragung von Soundza ist abgebrochen. Versuch es noch einmal', 'The transfer from Soundza broke off. Try again'), { again: true })
  } finally { clearTimeout(tm) }
}
async function fetchSound(id, kind, user, game, room) {
  if (!/^\w{8,40}$/.test(id)) throw new SourceError('Diesen Klang gibt es nicht|This sound does not exist')
  const out = (a) => { const m = JSON.parse(a.meta); return { src: a.id, name: m.name, dur: m.dur, credit: m.credit, seam: m.seam } }
  const tag = `${kind}:${id}`, have = all("SELECT * FROM assets WHERE user_id=? AND kind='audio' AND ready=1 AND instr(meta,?)", user, `"sz":"${tag}"`)[0]; if (have) return out(have)
  if (!key('soundza')) throw new SourceError('Dafür braucht der Server einen Soundza-Schlüssel|The server needs a Soundza key for this')
  const s = await szAsk(id), { buf, cut } = await download(id, kind).catch(e => { if (e.again) return download(id, kind); throw e })
  // even loudness: effects by their loudest moment, ambience over its whole length, but never into clipping
  const l = s.delivered || {}, now = kind === 'sfx' ? l.momentary_max_lufs : l.basis === 'integrated' ? l.lufs : l.momentary_max_lufs, peak = Number.isFinite(l.true_peak_db) ? l.true_peak_db : 0
  const gain = Number.isFinite(now) ? Math.max(-20, Math.min({ sfx: -14, amb: -24, music: -20 }[kind] - now, -1.5 - peak, 24)) : Math.min(0, -1.5 - peak)
  const c = await convertAside(buf, { gain, cut, loop: s.loop_seamless && kind !== 'sfx' ? 'ready' : kind === 'amb' ? 'make' : undefined }).catch(e => { console.warn('[soundza]', e.message); return null })
  const ext = c?.ext || String(s.file_extension || '').toLowerCase(), mime = { mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', flac: 'audio/flac', m4a: 'audio/mp4' }[ext]; if (!mime || (cut && !c)) throw new SourceError('Diese Datei lässt sich nicht umwandeln. Nimm einen anderen Klang|This file cannot be converted. Pick another sound')
  const data = c?.data || buf, h = fromSoundza(s, kind), a = newId('a'); room(data.length)
  await fs.promises.writeFile(assetPath(a), data)
  run('INSERT INTO assets VALUES(?,?,?,?,?,?,?,?,?,1,?)', a, user, game, `${h.name}.${ext}`.slice(0, 200), 'audio', mime, data.length, 'Soundza', JSON.stringify({ dur: c?.dur || h.dur || undefined, sz: tag, name: h.name, credit: h.credit, seam: c?.tail || undefined }), Date.now())
  return out(get('SELECT * FROM assets WHERE id=?', a))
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
