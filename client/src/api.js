export class ApiError extends Error { constructor(m, code) { super(m); this.code = code } }
export async function api(path, method = 'GET', body) {
  let r
  try { r = await fetch('/api' + path, { method, headers: { 'x-tr': '1', ...(body && !(body instanceof Blob) ? { 'content-type': 'application/json' } : {}) }, body: body instanceof Blob ? body : body && JSON.stringify(body) }) }
  catch { throw new ApiError('Der Server ist gerade nicht erreichbar|The server cannot be reached right now', 0) }
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new ApiError(j.error || (r.status > 501 && `Der Server hat nicht rechtzeitig geantwortet (Fehler ${r.status}). Versuch es noch einmal|The server did not answer in time (error ${r.status}). Try again`) || `Fehler ${r.status}|Error ${r.status}`, r.status)
  return j
}

const CHUNK = 8 * 1048576 // stays well below Cloudflare's 100 MB request limit
async function probe(file) {
  const url = URL.createObjectURL(file), type = file.type, name = file.name.toLowerCase()
  const thumb = (src, w, h) => { const s = Math.min(1, 320 / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.max(1, w * s); c.height = Math.max(1, h * s); c.getContext('2d').drawImage(src, 0, 0, c.width, c.height); return c.toDataURL('image/webp', 0.8) }
  try {
    if (type.startsWith('image/')) { const i = new Image(); i.src = url; await i.decode(); const w = i.naturalWidth || 512, h = i.naturalHeight || 512; return { w, h, thumb: thumb(i, w, h) } }
    if (type.startsWith('video/')) {
      const v = document.createElement('video'); v.muted = true; v.preload = 'auto'; v.src = url
      await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = no; setTimeout(no, 15000) })
      return { w: v.videoWidth, h: v.videoHeight, dur: v.duration, thumb: v.videoWidth ? thumb(v, v.videoWidth, v.videoHeight) : null }
    }
    if (type.startsWith('audio/') || /\.(mp3|ogg|opus|wav|flac|m4a)$/.test(name)) { const a = new Audio(); a.preload = 'metadata'; a.src = url; await new Promise((ok, no) => { a.onloadedmetadata = ok; a.onerror = no; setTimeout(no, 15000) }); return { dur: a.duration } }
  } catch {} finally { URL.revokeObjectURL(url) }
  return {}
}
export async function upload(file, { folder = '', game, onProgress } = {}) {
  const meta = await probe(file)
  const { id } = await api('/assets', 'POST', { name: file.name, size: file.size, folder, game })
  let off = 0
  while (off < file.size) {
    let n = 0
    for (;;) { try { off = (await api(`/assets/${id}/chunk?o=${off}`, 'PUT', file.slice(off, off + CHUNK))).have; break } catch (e) { if (e.code && e.code < 500 || ++n > 4) throw e; await new Promise(r => setTimeout(r, 800 * n)) } }
    onProgress?.(off / file.size)
  }
  return api(`/assets/${id}/finish`, 'POST', { ...meta, dur: Number.isFinite(meta.dur) ? meta.dur : undefined })
}
