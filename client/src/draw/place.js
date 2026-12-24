// From drawing to table: pictures for everyone and for the GM, plus walls, doors and lights.
import * as S from '../store.js'
import { api } from '../api.js'
import { t } from '../i18n.js'
import { uploadFiles } from '../ui.jsx'
import { board } from '../board/board.js'
import { newScene, goScene } from '../board/BoardUi.jsx'
import { compute, tableWalls, layersOf } from './geom.js'
import { picture, hasSecrets, styleOf } from './paint.js'
import { blocks } from './symbols.js'
import { picOf, picsReady } from './editor.js'

const CELL = 70 // scene units per cell; the picture itself has more pixels
const small = /iPad|iPhone|Android/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent))
/** Pixels per cell: sharp when zoomed in, but within what browsers can handle. */
export const pixels = (m) => Math.max(8, Math.floor(Math.min(140, Math.sqrt((small ? 15e6 : 36e6) / (m.w * m.h)), 8192 / Math.max(m.w, m.h))))
const blobOf = (c, type) => new Promise((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error('Das Bild konnte nicht erzeugt werden|The picture could not be created'))), type, 0.92))
const clean = (n) => (n || 'Karte').replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'Karte'
export async function imageFile(map, mode = 'player', type = 'image/webp') { await document.fonts?.load?.('650 40px "Bricolage Grotesque Variable"').catch(() => {}); await picsReady(map); const b = await blobOf(picture(map, { mode, scale: pixels(map), img: r => picOf(r) }), type); return new File([b], `${clean(map.name)}${mode === 'gm' ? t(' (SL)| (GM)') : ''}.${b.type === 'image/webp' ? 'webp' : 'png'}`, { type: b.type }) } // Safari answers with PNG

/** Walls and lights in cells. */
export function extras(map) {
  const comp = compute(map, {}), on = new Map(layersOf(map).map(l => [l.id, l.on !== false && !l.gm])), first = layersOf(map)[0].id
  const lights = map.els.filter(e => (e.k === 'light' || (e.k === 'obj' && e.light)) && !e.gm && on.get(on.has(e.l) ? e.l : first)).map(e => { const l = e.k === 'light' ? e : e.light; return { x: e.x, y: e.y, light: { bright: l.bright, dim: l.dim, color: l.color, flicker: !!l.flicker, angle: 360 } } })
  return { walls: tableWalls(map, comp, blocks), lights }
}
const shown = (id) => new Promise(ok => { if (S.sceneId.peek() === id) return ok(true); const off = S.on('scene', () => { if (S.sceneId.peek() === id) { off(); clearTimeout(tm); ok(true) } }), tm = setTimeout(() => { off(); ok(false) }, 8000); goScene(id) })

/**
 * target: 'new', 'here' (into the open scene) or the id of a scene made from this drawing, which is then renewed:
 * tokens, notes, fog and hand-drawn walls stay, open doors stay open.
 */
export async function place(map, { target = 'new', walls = true, lights = true, dyn = true, gm = true, live = false }) {
  const files = [await imageFile(map)]; if (gm && hasSecrets(map)) files.push(await imageFile(map, 'gm'))
  const up = await uploadFiles(files, t('Gezeichnete Karten|Drawn maps')); if (up.length < files.length) throw new Error('Die Karte wurde nicht hochgeladen|The map was not uploaded')
  const X = extras(map), g = { type: map.grid || 'square', size: CELL, ox: 0, oy: 0, color: styleOf(map).gridColor, alpha: 0.3, hide: true }
  let id = target, size = CELL, ox = 0, oy = 0, old = []
  if (target === 'new') { id = newScene({ name: map.name, w: map.w * CELL, h: map.h * CELL, bg: styleOf(map).bg, grid: g, mapId: map.id, light: { on: dyn && walls, day: !X.lights.length || !lights, explore: true } }); if (!await shown(id)) throw new Error('Die neue Szene öffnet sich nicht|The new scene does not open') }
  else if (target === 'here') { id = S.sceneId.peek(); const sc = S.get(id), sg = sc.grid || {}; size = sg.size || CELL; const f = (v, o, n) => Math.round((v - n * size / 2 - (o || 0)) / size) * size + (o || 0); ox = f(board?.cam.x ?? sc.w / 2, sg.ox, map.w); oy = f(board?.cam.y ?? sc.h / 2, sg.oy, map.h) }
  else { if (!await shown(id)) throw new Error('Die Szene öffnet sich nicht|The scene does not open'); old = [...S.docs.values()].filter(d => d.type === 'item' && d.sceneId === id && d.mapId === map.id); size = S.get(id).grid?.size || CELL }
  const item = (d) => ({ t: 'new', d: { id: S.newId(), type: 'item', sceneId: id, mapId: map.id, ...d } }), at = ([x, y]) => [Math.round((x * size + ox) * 10) / 10, Math.round((y * size + oy) * 10) / 10], was = new Map(old.filter(d => d.src).map(d => [d.src, d]))
  const z = target === 'here' ? board.top() : target === 'new' ? 0 : Math.min(0, ...old.filter(d => d.kind === 'image').map(d => d.z || 0)), pic = (a, layer) => item({ kind: 'image', layer, x: ox + map.w * size / 2, y: oy + map.h * size / 2, w: map.w * size, h: map.h * size, rot: 0, img: a.id, locked: true, z, name: map.name })
  const ops = [...old.filter(d => d.kind === 'image' || (d.kind === 'wall' && walls) || (d.kind === 'light' && lights)).map(d => ({ t: 'del', id: d.id })), pic(up[0], 'map')]
  if (up[1]) ops.push(pic(up[1], 'gm'))
  if (walls) for (const w of X.walls) { const o = w.src && was.get(w.src); ops.push(item({ kind: 'wall', layer: 'light', ...w, pts: w.pts.map(at), ...(o?.open ? { open: true } : {}), ...(o && w.door ? { lock: o.lock ?? w.lock } : {}) })) }
  if (lights) for (const l of X.lights) { const [x, y] = at([l.x, l.y]); ops.push(item({ kind: 'light', layer: 'light', x, y, light: l.light })) }
  if (target !== 'new' && target !== 'here') ops.push({ t: 'up', id, p: { w: map.w * size, h: map.h * size, bg: styleOf(map).bg, 'grid.type': g.type } })
  // the server takes 5000 changes at once
  for (let i = 0; i < ops.length; i += 4000) S.commit(ops.slice(i, i + 4000), { undo: target === 'here' && ops.length <= 4000 })
  if (live) S.send({ t: 'activate', id })
  // earlier pictures of this drawing are no longer needed, unless a copy of the scene still shows them
  const gone = [...new Set(old.filter(d => d.kind === 'image').map(d => d.img))].filter(a => /^a_/.test(a)); if (gone.length) setTimeout(() => gone.forEach(a => api(`/assets/${a}?unused=1`, 'DELETE').catch(() => {})), 4000)
  return id
}
export const scenesOf = (id) => S.list('scene').filter(s => s.mapId === id).sort(S.cmp)
export function download(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 20000) }
