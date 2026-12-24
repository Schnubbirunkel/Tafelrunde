// The drawing table: camera, tools, selection and undo. The picture itself comes from paint.js.
import { signal } from '@preact/signals'
import * as S from '../store.js'
import { src } from '../art.js'
import { ask } from '../ui.jsx'
import { isWheel, wheelZoom, pinchZoom } from '../board/wheel.js'
import { simplify, bbox } from '../geo.js'
import { compute, layersOf, shapePaths, F, curve, snapAt, snapObj, snapDoor, doorEnds, boxOf, moveEl, rotateEl, scaleEl, hits, cellAt, cellPoly, gridOf, textSize, turn, extent } from './geom.js'
import { paint, picture, styleOf, drawSymbol } from './paint.js'
import { SYM } from './symbols.js'

const TAU = Math.PI * 2, uid = () => 'e' + Math.random().toString(36).slice(2, 10), r2 = (v) => Math.round(v * 1000) / 1000
export const opts = {
  shape: signal({ op: 'add', mat: '', clip: true, r: 0, w: 1, round: false, smooth: false, rough: 0, free: false, color: '' }),
  wall: signal({ smooth: false }),
  door: signal({ t: 'door', w: 1, lock: false }),
  obj: signal({ t: 'table', rot: 0, k: 1, flip: false, gm: false, color: '', scatter: false, gap: 1.4, vary: 0.3, turn: true, img: null }),
  text: signal({ size: 0.8, font: 'text', color: '', plate: false, gm: false, num: false }),
  light: signal({ bright: 4, dim: 8, color: '#ffd9a0', flicker: false }),
  div: signal(1),
}
export const SHAPES = ['rect', 'ellipse', 'poly', 'free', 'path', 'cells']
const imgs = new Map()
/** Library pictures placed on a map. */
export function picOf(ref, done) { const u = src(ref); if (!u) return null; let m = imgs.get(u); if (!m) { m = { el: new Image(), ok: false, wait: [] }; imgs.set(u, m); m.el.onload = () => { m.ok = true; m.wait.splice(0).forEach(f => f()) }; m.el.onerror = () => { m.wait.splice(0).forEach(f => f()) }; m.el.src = u } if (!m.ok && done && !m.el.complete) m.wait.push(done); return m.ok ? m.el : null }
/** Wait until every picture on the map has loaded, so none is missing in the finished image. */
export const picsReady = (map) => Promise.all(map.els.filter(e => e.k === 'img').map(e => new Promise(ok => { if (picOf(e.ref, ok) || imgs.get(src(e.ref))?.el.complete || !src(e.ref)) ok(); setTimeout(ok, 15000) })))
export const FIELDS = ['name', 'w', 'h', 'grid', 'style', 'layers', 'els']

export class Editor {
  constructor(id) {
    const d = S.get(id); this.id = id; this.map = signal(this.load(d)); this.sel = signal([]); this.tool = signal('rect'); this.layer = signal(layersOf(d).at(-1).id); this.side = signal('style'); this.asPlayer = signal(false); this.hist = signal([0, 0]); this.state = signal('')
    this.cam = { x: d.w / 2, y: d.h / 2, z: 30 }; this.undoS = []; this.redoS = []; this.cache = {}; this.ptrs = new Map(); this.off = []; this.mine = new Set([d.rev])
    this.off.push(S.rev.map.subscribe(() => { const n = S.get(id); if (!n) return void setTimeout(() => this.onGone?.()); if (n.rev && !this.mine.has(n.rev) && !this.unsaved) { this.mine.add(n.rev); this.map.value = this.load(n); this.dirty() } })) // another GM drew
  }
  load(d) { const m = Object.fromEntries(FIELDS.map(k => [k, d[k]])); m.layers = layersOf(d); m.els ||= []; return m }

  /* ------------------------------------------------------------- canvas */
  mount(cv, ov) {
    this.cv = cv; this.ov = ov; this.c = cv.getContext('2d'); this.o = ov.getContext('2d'); this.buf = document.createElement('canvas')
    const on = (el, n, f, o) => { el.addEventListener(n, f, o); this.off.push(() => el.removeEventListener(n, f, o)) }
    on(ov, 'pointerdown', e => this.down(e)); on(ov, 'pointermove', e => this.move(e)); on(ov, 'pointerup', e => this.up(e)); on(ov, 'pointercancel', e => this.up(e, true)); on(ov, 'pointerleave', () => { if (!this.act) { this.at = null; this.over() } })
    on(ov, 'dblclick', e => this.dbl(e)); on(ov, 'contextmenu', e => e.preventDefault()); on(ov, 'wheel', e => this.wheel(e), { passive: false })
    for (const n of ['gesturestart', 'gesturechange', 'gestureend']) on(ov, n, e => { e.preventDefault(); if (this.ptrs.size) return; if (n === 'gesturechange') { const b = ov.getBoundingClientRect(); this.zoomAt(e.clientX - b.left, e.clientY - b.top, e.scale / (this.gs || 1)) } this.gs = e.scale })
    on(window, 'keydown', e => this.key(e), true); on(window, 'keyup', e => { if (e.code === 'Space') { this.space = false; this.cursor() } }, true); on(window, 'pagehide', () => this.save(true))
    const ro = new ResizeObserver(() => { const f = !this.w; this.resize(); if (f) this.fit() }); ro.observe(ov.parentElement); this.off.push(() => ro.disconnect())
    for (const s of [this.map, this.asPlayer]) this.off.push(s.subscribe(() => this.dirty())); for (const s of [this.sel, opts.obj, opts.door, opts.shape]) this.off.push(s.subscribe(() => this.over()))
    this.off.push(this.tool.subscribe(() => { this.cancel(); this.cursor() }))
    const loop = () => { this.raf = requestAnimationFrame(loop); if (this.need) this.render(); if (this.needO) this.overlay() }; this.raf = requestAnimationFrame(loop)
  }
  destroy() { cancelAnimationFrame(this.raf); this.off.forEach(f => f()); this.save(true) }
  resize() { const p = this.ov.parentElement; this.w = p.clientWidth; this.h = p.clientHeight; this.dpr = Math.min(2, devicePixelRatio || 1); for (const x of [this.cv, this.ov, this.buf]) { x.width = Math.round(this.w * this.dpr); x.height = Math.round(this.h * this.dpr) } for (const x of [this.cv, this.ov]) { x.style.width = this.w + 'px'; x.style.height = this.h + 'px' } this.dirty() }
  dirty() { this.need = this.needO = true; this.fresh = false }
  over() { this.needO = true }
  moved() { this.need = this.needO = true; this.camAt = performance.now() }
  tf(c, cam = this.cam) { c.setTransform(this.dpr * cam.z, 0, 0, this.dpr * cam.z, this.dpr * (this.w / 2 - cam.x * cam.z), this.dpr * (this.h / 2 - cam.y * cam.z)) }
  world(e) { const b = this.ov.getBoundingClientRect(); return [(e.clientX - b.left - this.w / 2) / this.cam.z + this.cam.x, (e.clientY - b.top - this.h / 2) / this.cam.z + this.cam.y] }
  comp() { const m = this.map.peek(); if (this.compOf !== m) { this.compOf = m; this.cmp = compute(m, this.cache) } return this.cmp }
  render() {
    this.need = false; if (!this.w) return
    const m = this.map.peek(), c = this.c, b = this.buf.getContext('2d'), resting = performance.now() - (this.camAt || -1e9) > 110, same = this.fresh && this.bufCam
    if (same && !resting && this.took > 9) { // while the view moves, slide the last picture along and redraw it once at rest
      const p = this.bufCam, k = this.cam.z / p.z, d = this.dpr; c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#0c1a1f'; c.fillRect(0, 0, this.cv.width, this.cv.height)
      c.setTransform(k, 0, 0, k, d * (this.w / 2 - this.cam.x * this.cam.z - k * (this.w / 2 - p.x * p.z)), d * (this.h / 2 - this.cam.y * this.cam.z - k * (this.h / 2 - p.y * p.z))); c.drawImage(this.buf, 0, 0); this.need = true; return
    }
    const t0 = performance.now(); b.setTransform(1, 0, 0, 1, 0, 0); b.fillStyle = '#0c1a1f'; b.fillRect(0, 0, this.buf.width, this.buf.height); this.tf(b)
    paint(b, m, this.comp(), { mode: this.asPlayer.peek() ? 'player' : 'edit', scale: this.cam.z * this.dpr, img: r => picOf(r, () => this.dirty()) })
    c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(this.buf, 0, 0); this.bufCam = { ...this.cam }; this.fresh = true; this.took = performance.now() - t0
  }
  fit() { const m = this.map.peek(); this.cam = { x: m.w / 2, y: m.h / 2, z: Math.max(3, Math.min(90, Math.min((this.w - 90) / m.w, (this.h - 110) / m.h))) }; this.moved() }
  zoomAt(x, y, f) { const z = Math.max(3, Math.min(260, this.cam.z * f)), wx = (x - this.w / 2) / this.cam.z + this.cam.x, wy = (y - this.h / 2) / this.cam.z + this.cam.y; this.cam = { z, x: wx - (x - this.w / 2) / z, y: wy - (y - this.h / 2) / z }; this.clamp() }
  clamp() { const m = this.map.peek(); this.cam.x = Math.max(-2, Math.min(m.w + 2, this.cam.x)); this.cam.y = Math.max(-2, Math.min(m.h + 2, this.cam.y)); this.moved() }
  zoom(f) { this.zoomAt(this.w / 2, this.h / 2, f) }
  wheel(e) {
    e.preventDefault(); const b = this.ov.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top, u = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? this.h : 1, mode = S.user.peek()?.settings?.wheel, wh = this.wk = isWheel(e, this.wk, e.timeStamp - (this.wa || -1e9)); this.wa = e.timeStamp
    if (e.ctrlKey || e.metaKey) return this.zoomAt(x, y, (wh ? wheelZoom : pinchZoom)(e.deltaY * u)); if (!e.shiftKey && (mode === 'zoom' || (mode !== 'pan' && wh))) return this.zoomAt(x, y, wheelZoom(e.deltaY * u))
    const f = e.shiftKey && !e.deltaX; this.cam.x += (f ? e.deltaY : e.deltaX) * u / this.cam.z; this.cam.y += (f ? 0 : e.deltaY) * u / this.cam.z; this.clamp()
  }

  /* --------------------------------------------------- changes and undo */
  /** Take over a new state. With undo it becomes a step of its own; a drag passes its starting point as `from`. */
  set(p, { undo = true, from } = {}) {
    const old = this.map.peek(), next = { ...old, ...p }; if (undo) { this.undoS.push(from || old); if (this.undoS.length > 200) this.undoS.shift(); this.redoS = []; this.steps() }
    this.map.value = next; this.touch()
  }
  touch() { this.unsaved = true; this.state.value = 'wait'; clearTimeout(this.saveT); this.saveT = setTimeout(() => this.save(), 900) }
  steps() { this.hist.value = [this.undoS.length, this.redoS.length] }
  undo() { this.cancel(); this.flip(this.undoS, this.redoS) } redo() { this.flip(this.redoS, this.undoS) }
  flip(a, b) { const m = a.pop(); if (!m) return; b.push(this.map.peek()); this.map.value = m; const ids = new Set(m.els.map(e => e.id)); this.sel.value = this.sel.peek().filter(i => ids.has(i)); if (!m.layers.some(l => l.id === this.layer.peek())) this.layer.value = m.layers.at(-1).id; this.steps(); this.touch() }
  save(last) {
    clearTimeout(this.saveT); if (!this.unsaved || !S.get(this.id)) return
    const m = this.map.peek(), rev = uid(), p = { rev, edited: Date.now() }; this.mine.add(rev); for (const k of FIELDS) p[k] = m[k]
    if (last || performance.now() - (this.thumbAt || -1e9) > 15000) { this.thumbAt = performance.now(); try { p.thumb = picture(m, { mode: 'edit', scale: Math.min(16, 340 / Math.max(m.w, m.h)), img: r => picOf(r) }).toDataURL('image/webp', 0.75) } catch {} }
    this.unsaved = false; S.up(this.id, p); this.state.value = 'ok'
  }
  add(...es) { es = es.map(e => ({ id: uid(), l: this.layer.peek(), ...e })); this.set({ els: [...this.map.peek().els, ...es] }); return es.map(e => e.id) }
  /** Change selected (or given) elements. */
  edit(f, ids = this.sel.peek(), o) { const s = new Set(ids); this.set({ els: this.map.peek().els.map(e => (s.has(e.id) ? (typeof f === 'function' ? f(e) : { ...e, ...f }) : e)) }, o) }
  picked() { const s = new Set(this.sel.value); return this.map.value.els.filter(e => s.has(e.id)) }
  remove() { const s = new Set(this.sel.peek()); if (s.size) { this.set({ els: this.map.peek().els.filter(e => !s.has(e.id)) }); this.sel.value = [] } }
  copy() { const p = this.picked(); if (p.length) this.clip = p }
  paste() { if (!this.clip) return; const g = this.map.peek().grid, b = bbox(this.clip.map(e => boxOf(e, g)).flatMap(q => [[q.x, q.y], [q.x + q.w, q.y + q.h]])), a = this.at, dx = a ? Math.round(a[0] - b.x - b.w / 2) : 1, dy = a ? Math.round(a[1] - b.y - b.h / 2) : 1, ids = new Set(this.map.peek().layers.map(l => l.id)); this.sel.value = this.add(...this.clip.map(e => ({ ...moveEl(e, dx, dy, g), id: uid(), l: ids.has(e.l) ? e.l : this.layer.peek() }))); this.tool.value = 'select' }
  double() { const at = this.at; this.copy(); this.at = null; this.paste(); this.at = at }
  turn(deg) { const p = this.picked(); if (!p.length) return; const b = this.box(p), one = p.length === 1 && p[0].x != null, cx = one ? p[0].x : b.x + b.w / 2, cy = one ? p[0].y : b.y + b.h / 2, sn = (v) => (p.length > 1 || p[0].pts ? Math.round(v * 2) / 2 : v); this.edit(e => rotateEl(e, deg, sn(cx), sn(cy))) }
  mirror() { const p = this.picked(); if (!p.length) return; const b = this.box(p), cx = b.x + b.w / 2; this.edit(e => (e.s === 'cells' ? e : e.pts ? { ...e, pts: e.pts.map(([x, y]) => [2 * cx - x, y]), ...(e.rot ? { rot: 360 - e.rot } : {}) } : { ...e, x: 2 * cx - e.x, rot: (360 - (e.rot || 0)) % 360, ...(e.k === 'obj' || e.k === 'img' ? { flip: !e.flip } : {}) })) }
  order(front) { const s = new Set(this.sel.peek()), els = this.map.peek().els, a = els.filter(e => s.has(e.id)), b = els.filter(e => !s.has(e.id)); this.set({ els: front ? [...b, ...a] : [...a, ...b] }) }
  box(es) { const g = this.map.peek().grid; return bbox(es.map(e => boxOf(e, g)).flatMap(q => [[q.x, q.y], [q.x + q.w, q.y + q.h]])) }
  crop(margin = 2) { const m = this.map.peek(), b = extent(m); if (!b) return; const dx = margin - Math.floor(b.x), dy = margin - Math.floor(b.y); this.set({ els: m.els.map(e => moveEl(e, dx, dy, m.grid)), w: Math.max(5, Math.min(200, Math.ceil(b.x + b.w) + dx + margin)), h: Math.max(5, Math.min(200, Math.ceil(b.y + b.h) + dy + margin)) }); this.fit() }

  /* ------------------------------------------------------------- pointer */
  get div() { return opts.div.peek() }
  grid() { return this.map.peek().grid || 'square' }
  sn(e, p, mid) { return e?.altKey ? p : snapAt(this.grid(), ...p, this.div, mid) }
  locked(e) { const l = this.map.peek().layers.find(x => x.id === e.l) || this.map.peek().layers[0]; return l.lock || l.on === false }
  hit(p) {
    const m = this.map.peek(), tol = Math.max(0.08, 7 / this.cam.z), ord = m.layers.map(l => l.id), rank = (e) => ({ text: 9, light: 8, door: 7, wall: 5, img: e.under ? 0 : 4 })[e.k] ?? (e.k === 'obj' ? (SYM[e.t]?.flat ? 4 : 6) : e.mat ? 2 : 1)
    let best = null, bk = -1; m.els.forEach((e, i) => { if (this.locked(e)) return; const k = Math.max(0, ord.indexOf(e.l)) * 100 + rank(e) + i / m.els.length * 0.9; if (k > bk && hits(e, ...p, m.grid, tol)) { best = e; bk = k } }); return best
  }
  /** Handles of the current selection: corner points of a line, otherwise a frame. */
  handles() {
    const p = this.picked(); if (!p.length || this.tool.peek() !== 'select') return []
    if (p.length === 1 && (p[0].k === 'wall' || p[0].s === 'poly' || p[0].s === 'path') && p[0].pts.length <= 80) { const e = p[0], ring = e.s === 'poly' || e.closed, o = e.pts.map((q, i) => ({ t: 'pt', i, x: q[0], y: q[1] })); e.pts.forEach((q, i) => { const n = e.pts[i + 1] || (ring && e.pts[0]); if (n) o.push({ t: 'mid', i, x: (q[0] + n[0]) / 2, y: (q[1] + n[1]) / 2 }) }); return o }
    if (p.every(e => e.s === 'cells' || e.k === 'light')) return []
    if (p.length === 1 && p[0].k === 'door') { const [a, b] = doorEnds(p[0]); return [{ t: 'door', s: -1, x: a[0], y: a[1] }, { t: 'door', s: 1, x: b[0], y: b[1] }] }
    const b = this.box(p), r = 22 / this.cam.z, free = p.length === 1 && (p[0].rot || 0) % 90 !== 0, o = []
    for (const [i, j] of [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2], [1, 2], [0, 2], [0, 1]]) if (!(free && (i === 1 || j === 1))) o.push({ t: 'box', i, j, free, x: b.x + b.w * i / 2, y: b.y + b.h * j / 2 })
    o.push({ t: 'rot', x: b.x + b.w / 2, y: b.y - r }); return o
  }
  cursor() { if (this.ov) this.ov.style.cursor = this.pan ? 'grabbing' : this.space || this.tool.peek() === 'pan' ? 'grab' : this.tool.peek() === 'select' ? 'default' : 'crosshair' }
  down(e) {
    this.ov.setPointerCapture(e.pointerId); this.ptrs.set(e.pointerId, [e.clientX, e.clientY]); document.activeElement?.blur?.()
    if (this.ptrs.size === 2) { if (this.act && !this.act.click) this.cancel(); this.pinch = this.span(); return }
    if (this.ptrs.size > 2) return
    if (e.button === 1 || e.button === 2 || this.space || this.tool.peek() === 'pan') { this.pan = [e.clientX, e.clientY]; this.cursor(); return }
    if (e.button) return
    const p = this.world(e), tl = this.tool.peek(), O = opts, m = this.map.peek(), lay = m.layers.find(l => l.id === this.layer.peek()); this.at = p
    if (tl === 'select') {
      const tol = (e.pointerType === 'touch' ? 16 : 8) / this.cam.z, h = this.handles().sort((a, b) => (a.t === 'mid') - (b.t === 'mid')).find(q => Math.hypot(q.x - p[0], q.y - p[1]) < tol); if (h) { this.act = { t: 'handle', h, from: m, p, es: this.picked(), b: this.box(this.picked()) }; return }
      const el = this.hit(p), s = this.sel.peek(); if (e.shiftKey) { this.act = { t: 'box', a: p, b: p, el, add: true }; return }
      if (el) { if (!s.includes(el.id)) this.sel.value = [el.id]; this.act = { t: 'move', p, from: m, es: this.picked(), lead: el } } else { this.sel.value = []; this.act = { t: 'box', a: p, b: p } } return
    }
    if (lay?.lock || lay?.on === false) return S.toast(lay.lock ? 'Diese Ebene ist gesperrt|This layer is locked' : 'Diese Ebene ist ausgeblendet|This layer is hidden')
    if (tl === 'rect' || tl === 'ellipse') { const q = this.sn(e, p); this.act = { t: 'drag', a: q, b: q, p } }
    else if (tl === 'free') this.act = { t: 'free', pts: [p] }
    else if (tl === 'cells') { const c = cellAt(gridOf(this.grid()), ...p); this.act = { t: 'cells', pts: [c], has: new Set([c.join()]) } }
    else if (tl === 'path' && O.shape.peek().free) this.act = { t: 'free', pts: [p], line: true }
    else if (tl === 'poly' || tl === 'path' || tl === 'wall') {
      const q = this.sn(e, p, tl === 'path' && Math.round(O.shape.peek().w) % 2 === 1)
      if (!this.act) this.act = { t: 'line', tl, pts: [q], cur: q, click: true, p, first: true }
      else { const a = this.act.pts; if (tl !== 'path' && a.length > 2 && Math.hypot(q[0] - a[0][0], q[1] - a[0][1]) < Math.max(0.05, 10 / this.cam.z)) return this.finish(true); if (Math.hypot(q[0] - a.at(-1)[0], q[1] - a.at(-1)[1]) > 0.01) a.push(q); this.act.p = p; this.act.first = false }
      this.over()
    }
    else if (tl === 'door') { const d = this.doorAt(p, e.altKey); this.sel.value = this.add({ k: 'door', t: O.door.peek().t, w: O.door.peek().w, ...(O.door.peek().lock ? { lock: true } : {}), x: r2(d.x), y: r2(d.y), rot: r2(d.rot) }) }
    else if (tl === 'obj') { const o = O.obj.peek(); if (o.scatter) { this.act = { t: 'scatter', from: m, last: null, ids: [] }; this.strew(p) } else this.sel.value = this.add(this.ghost(p, e.altKey)) }
    else if (tl === 'text') this.write(this.sn({ altKey: e.altKey || this.div > 1 }, p, true))
    else if (tl === 'light') { const { bright, dim, color, flicker } = O.light.peek(), q = e.altKey ? p : snapObj(this.grid(), ...p, 1, 1); this.sel.value = this.add({ k: 'light', x: r2(q[0]), y: r2(q[1]), bright, dim, color, flicker }) }
  }
  span() { const [a, b] = [...this.ptrs.values()]; return { d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 } }
  move(e) {
    if (this.ptrs.has(e.pointerId)) this.ptrs.set(e.pointerId, [e.clientX, e.clientY])
    if (this.pinch) { if (this.ptrs.size < 2) return; const n = this.span(), b = this.ov.getBoundingClientRect(); this.cam.x -= (n.x - this.pinch.x) / this.cam.z; this.cam.y -= (n.y - this.pinch.y) / this.cam.z; this.zoomAt(n.x - b.left, n.y - b.top, n.d / this.pinch.d); this.pinch = n; return }
    if (this.pan) { this.cam.x -= (e.clientX - this.pan[0]) / this.cam.z; this.cam.y -= (e.clientY - this.pan[1]) / this.cam.z; this.pan = [e.clientX, e.clientY]; return this.clamp() }
    const p = this.at = this.world(e), a = this.act; this.alt = e.altKey; this.over(); if (!a) return
    const g = this.grid(), dx = p[0] - (a.p?.[0] ?? 0), dy = p[1] - (a.p?.[1] ?? 0)
    switch (a.t) {
      case 'drag': { let q = this.sn(e, p); if (e.shiftKey) { const s = Math.max(Math.abs(q[0] - a.a[0]), Math.abs(q[1] - a.a[1])); q = [a.a[0] + Math.sign(q[0] - a.a[0] || 1) * s, a.a[1] + Math.sign(q[1] - a.a[1] || 1) * s] } a.b = q; break }
      case 'free': if (Math.hypot(p[0] - a.pts.at(-1)[0], p[1] - a.pts.at(-1)[1]) > 3 / this.cam.z) a.pts.push(p); break
      case 'cells': { const l = this.lastCell || p, n = Math.ceil(Math.hypot(p[0] - l[0], p[1] - l[1]) * 3) || 1; for (let i = 1; i <= n; i++) { const c = cellAt(gridOf(g), l[0] + (p[0] - l[0]) * i / n, l[1] + (p[1] - l[1]) * i / n); if (!a.has.has(c.join())) { a.has.add(c.join()); a.pts.push(c) } } this.lastCell = p; break }
      case 'line': a.cur = this.sn(e, p, a.tl === 'path' && Math.round(opts.shape.peek().w) % 2 === 1); if (e.shiftKey) { const l = a.pts.at(-1), d = [a.cur[0] - l[0], a.cur[1] - l[1]]; a.cur = Math.abs(d[0]) > Math.abs(d[1]) * 2 ? [a.cur[0], l[1]] : Math.abs(d[1]) > Math.abs(d[0]) * 2 ? [l[0], a.cur[1]] : [l[0] + Math.sign(d[0]) * Math.max(...d.map(Math.abs)), l[1] + Math.sign(d[1]) * Math.max(...d.map(Math.abs))] } if (e.buttons & 1 && a.first && Math.hypot(dx, dy) > 0.6) a.pulled = true; break
      case 'scatter': this.strew(p); break
      case 'box': a.b = p; if (Math.hypot(p[0] - a.a[0], p[1] - a.a[1]) * this.cam.z > 4) a.moved = true; break
      case 'move': {
        if (!a.moved && Math.hypot(dx, dy) * this.cam.z < 4) return; a.moved = true; let X = dx, Y = dy, f = null
        if (!e.altKey) { const l = a.lead; if (a.es.length === 1 && l.k === 'door') { const d = this.doorAt([l.x + dx, l.y + dy], false, l.w); f = () => ({ ...l, x: r2(d.x), y: r2(d.y), rot: r2(d.rot) }) } else if (l.k === 'obj' || l.k === 'light' || l.k === 'img') { const q = snapObj(g, l.x + dx, l.y + dy, l.w || 1, l.h || 1, l.rot); X = q[0] - l.x; Y = q[1] - l.y } else if (this.div && g !== 'none') { X = Math.round(dx * this.div) / this.div; Y = Math.round(dy * this.div) / this.div } }
        const k = X + ',' + Y; if (!f && k === a.k) return; a.k = k; this.live(a, f || (x => moveEl(x, r2(X), r2(Y), g))); break
      }
      case 'handle': this.pull(a, p, e); break
    }
  }
  live(a, f) { const s = new Map(a.es.map(e => [e.id, f(e)])); this.map.value = { ...a.from, els: a.from.els.map(e => s.get(e.id) || e) } }
  pull(a, p, e) {
    const { h, b } = a, q = this.sn(e, p, a.es[0].s === 'path' && Math.round(a.es[0].w) % 2 === 1); a.moved = true
    if (h.t === 'pt') this.live(a, x => ({ ...x, pts: x.pts.map((v, i) => (i === h.i ? q : v)) }))
    else if (h.t === 'mid') this.live(a, x => ({ ...x, pts: [...x.pts.slice(0, h.i + 1), q, ...x.pts.slice(h.i + 1)] }))
    else if (h.t === 'door') { const d = a.es[0], r = (d.rot || 0) * Math.PI / 180, o = doorEnds(d)[h.s > 0 ? 0 : 1], l = Math.max(0.5, ((p[0] - o[0]) * Math.cos(r) + (p[1] - o[1]) * Math.sin(r)) * h.s), w = e.altKey ? l : Math.max(0.5, Math.round(l * 2) / 2); this.live(a, x => ({ ...x, w, x: r2(o[0] + Math.cos(r) * w / 2 * h.s), y: r2(o[1] + Math.sin(r) * w / 2 * h.s) })) }
    else if (h.t === 'rot') { const one = a.es.length === 1 && a.es[0].x != null, cx = one ? a.es[0].x : b.x + b.w / 2, cy = one ? a.es[0].y : b.y + b.h / 2; let d = (Math.atan2(p[1] - cy, p[0] - cx) * 180 / Math.PI + 450) % 360; if (!e.altKey) d = Math.round(d / 15) * 15; if (one) d -= a.es[0].rot || 0; this.live(a, x => rotateEl(x, d, cx, cy)) }
    else if (h.free) { const x0 = a.es[0], cx = b.x + b.w / 2, cy = b.y + b.h / 2, f = Math.max(0.1, Math.hypot(p[0] - cx, p[1] - cy) / Math.hypot(h.x - cx, h.y - cy)); this.live(a, x => (x.pts ? { ...x, pts: x.pts.map(([u, v]) => [cx + (u - cx) * f, cy + (v - cy) * f]) } : x.k === 'text' ? { ...x, size: x0.size * f } : { ...x, w: x.w * f, h: x.h * f })) }
    else {
      const small = a.es.every(x => x.x != null), v = small ? (e.altKey || !this.div ? p : [Math.round(p[0] * 4) / 4, Math.round(p[1] * 4) / 4]) : q, n = { x: b.x, y: b.y, w: b.w, h: b.h }
      if (h.i === 0) { n.x = Math.min(v[0], b.x + b.w - 0.1); n.w = b.x + b.w - n.x } if (h.i === 2) n.w = Math.max(0.1, v[0] - b.x); if (h.j === 0) { n.y = Math.min(v[1], b.y + b.h - 0.1); n.h = b.y + b.h - n.y } if (h.j === 2) n.h = Math.max(0.1, v[1] - b.y)
      if (e.shiftKey || a.es.some(x => x.k === 'text')) { const f = h.i === 1 ? n.h / b.h : h.j === 1 ? n.w / b.w : Math.max(n.w / b.w, n.h / b.h); n.w = b.w * f; n.h = b.h * f; if (h.i === 0) n.x = b.x + b.w - n.w; if (h.j === 0) n.y = b.y + b.h - n.h }
      this.live(a, x => scaleEl(x, b, n))
    }
  }
  up(e, stop) {
    this.ptrs.delete(e.pointerId); if (this.pinch) { if (!this.ptrs.size) this.pinch = null; return } if (this.pan) { this.pan = null; return this.cursor() }
    const a = this.act; this.lastCell = null; if (!a) return; if (stop) return this.cancel()
    if (a.t === 'line') { if (a.pulled) { if (Math.hypot(a.cur[0] - a.pts[0][0], a.cur[1] - a.pts[0][1]) > 0.05) a.pts.push(a.cur); if (a.tl === 'poly') a.pulled = false; else this.finish() } return this.over() }
    this.act = null; this.over()
    if (a.t === 'drag') { let { a: q, b: r } = a; if (Math.abs(q[0] - r[0]) < 0.05 || Math.abs(q[1] - r[1]) < 0.05) { if (Math.hypot(this.at[0] - a.p[0], this.at[1] - a.p[1]) > 0.5) return; q = [Math.floor(a.p[0]), Math.floor(a.p[1])]; r = [q[0] + 1, q[1] + 1] } this.shape({ s: this.tool.peek(), pts: [q, r] }) }
    else if (a.t === 'cells') this.shape({ s: 'cells', pts: a.pts })
    else if (a.t === 'free') { const pts = simplify(a.pts, 0.06).map(q => q.map(r2)); if (a.line) this.shape({ s: 'path', pts, w: opts.shape.peek().w, round: true, smooth: true }); else if (pts.length > 2) this.shape({ s: 'poly', pts, smooth: true }) }
    else if (a.t === 'scatter') { if (a.ids.length) { this.undoS.push(a.from); this.redoS = []; this.steps(); this.touch() } }
    else if (a.t === 'box') { if (!a.moved) { if (a.el) { const s = this.sel.peek(); this.sel.value = s.includes(a.el.id) ? s.filter(i => i !== a.el.id) : [...s, a.el.id] } return } const [x0, x1] = [a.a[0], a.b[0]].sort((x, y) => x - y), [y0, y1] = [a.a[1], a.b[1]].sort((x, y) => x - y), g = this.grid(), ids = this.map.peek().els.filter(x => { if (this.locked(x)) return false; const b = boxOf(x, g); return b.x >= x0 - 0.02 && b.y >= y0 - 0.02 && b.x + b.w <= x1 + 0.02 && b.y + b.h <= y1 + 0.02 }).map(x => x.id); this.sel.value = a.add ? [...new Set([...this.sel.peek(), ...ids])] : ids }
    else if ((a.t === 'move' || a.t === 'handle') && a.moved) this.set({}, { from: a.from })
  }
  cancel() { const a = this.act; this.act = null; this.lastCell = null; if (a?.from && (a.moved || a.t === 'scatter')) this.map.value = a.from; this.over() }
  dbl(e) { if (this.act?.t === 'line') return this.finish(); if (this.tool.peek() !== 'select') return; const el = this.hit(this.world(e)); if (el?.k === 'text') this.rewrite(el) }
  finish(ring) { const a = this.act; if (a?.t !== 'line') return; this.act = null; this.over(); const pts = a.pts.map(q => q.map(r2)); if (a.tl === 'poly') { if (pts.length > 2) this.shape({ s: 'poly', pts }) } else if (a.tl === 'path') this.shape({ s: 'path', pts, w: opts.shape.peek().w }); else if (pts.length > 1) this.sel.value = this.add({ k: 'wall', pts, ...(opts.wall.peek().smooth ? { smooth: true } : {}), ...(ring && pts.length > 2 ? { closed: true } : {}) }) }
  /** Turn a drawn outline into an element with the current settings. */
  shape(d) { const o = opts.shape.peek(), e = { k: 'shape', op: o.op, ...(o.mat ? { mat: o.mat, clip: o.clip, ...(o.color ? { color: o.color } : {}) } : {}), ...d, pts: d.pts.map(q => q.map(r2)) }; if (d.s === 'rect' && o.r > 0) e.r = o.r; if (o.rough > 0) e.rough = o.rough; if (o.smooth && (d.s === 'poly' || d.s === 'path')) e.smooth = true; if (o.round && d.s === 'path') e.round = true; this.sel.value = this.add(e) }
  doorAt(p, free, w = opts.door.peek().w) { return (!free && snapDoor(this.map.peek(), this.comp(), ...p, w)) || { x: p[0], y: p[1], rot: this.doorRot || 0 } }
  ghost(p, free) {
    const o = opts.obj.peek(), s = o.img || SYM[o.t], w = r2(s.w * o.k), h = r2(s.h * o.k), q = free || !this.div ? p : snapObj(this.grid(), ...p, w, h, o.rot)
    return { k: o.img ? 'img' : 'obj', ...(o.img ? { ref: o.img.ref } : { t: o.t }), x: r2(q[0]), y: r2(q[1]), w, h, rot: o.rot, ...(o.flip ? { flip: true } : {}), ...(o.color && !o.img ? { color: o.color } : {}), ...(o.gm || s.gm ? { gm: true } : {}), ...(s.light ? { light: { ...s.light } } : {}) }
  }
  strew(p) { const a = this.act, o = opts.obj.peek(), s = o.img || SYM[o.t], gap = Math.max(0.15, Math.max(s.w, s.h) * o.k * o.gap); if (a.last && Math.hypot(p[0] - a.last[0], p[1] - a.last[1]) < gap) return; a.last = p; const k = 1 + (Math.random() * 2 - 1) * o.vary, j = () => (Math.random() - 0.5) * gap * o.vary, g = { ...this.ghost([p[0] + j(), p[1] + j()], true), id: uid(), l: this.layer.peek() }; g.w = r2(g.w * k); g.h = r2(g.h * k); if (o.turn) g.rot = Math.floor(Math.random() * 24) * 15; a.ids.push(g.id); this.map.value = { ...this.map.peek(), els: [...this.map.peek().els, g] } }
  async write(p) {
    const o = opts.text.peek(), base = { k: 'text', x: r2(p[0]), y: r2(p[1]), size: o.size, font: o.font, ...(o.color ? { color: o.color } : {}), ...(o.plate ? { plate: true } : {}), ...(o.gm ? { gm: true } : {}) }
    if (o.num) { const n = 1 + Math.max(0, ...this.map.peek().els.filter(e => e.k === 'text' && /^\d+$/.test(e.text)).map(e => +e.text)); this.add({ ...base, text: String(n) }); return }
    const text = await ask({ title: 'Beschriftung|Label', input: true, value: '', ph: 'z. B. Thronsaal|e.g. Throne room' }); if (text?.trim()) this.sel.value = this.add({ ...base, text: text.trim() })
  }
  async rewrite(el) { const text = await ask({ title: 'Beschriftung ändern|Edit label', input: true, value: el.text }); if (text?.trim()) this.edit({ text: text.trim() }, [el.id]) }

  /* ------------------------------------------------------------ keyboard */
  key(e) {
    if (e.target.closest?.('dialog,.menu') || document.querySelector('dialog[open]')) return
    const typing = /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) && !['range', 'checkbox', 'color'].includes(e.target.type); if (typing) return
    e.stopImmediatePropagation() // the game table behind must not react
    const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey, tl = this.tool.peek(), sel = this.sel.peek(), go = () => e.preventDefault()
    if (mod) { if (k === 'z') { go(); e.shiftKey ? this.redo() : this.undo() } else if (k === 'y') { go(); this.redo() } else if (k === 'c') this.copy(); else if (k === 'x') { this.copy(); this.remove() } else if (k === 'v') { go(); this.paste() } else if (k === 'd') { go(); this.double() } else if (k === 'a') { go(); this.tool.value = 'select'; this.sel.value = this.map.peek().els.filter(x => !this.locked(x)).map(x => x.id) } else if (k === 's') { go(); this.save(true) } return }
    if ((k === 'enter' || k === ' ' || k === 'tab') && e.target.closest?.('button,a,summary') && !this.act) return
    if (e.code === 'Space') { go(); this.space = true; return this.cursor() }
    if (k === 'escape') { if (this.act) return this.cancel(); if (sel.length) return void (this.sel.value = []); this.tool.value = 'select'; return }
    if (k === 'enter') return this.finish()
    if (k === 'backspace' && this.act?.t === 'line') { go(); this.act.pts.length > 1 ? this.act.pts.pop() : this.cancel(); return this.over() }
    if (k === 'delete' || k === 'backspace') { go(); return this.remove() }
    if (k.startsWith('arrow')) { if (/range/.test(e.target.type)) return; go(); const s = e.shiftKey ? 0.1 : 1, dx = k === 'arrowleft' ? -s : k === 'arrowright' ? s : 0, dy = k === 'arrowup' ? -s : k === 'arrowdown' ? s : 0; if (sel.length) return this.edit(x => moveEl(x, dx, dy, this.grid())); this.cam.x += dx * 2; this.cam.y += dy * 2; return this.clamp() }
    if (k === '+' || k === '=') return this.zoom(1.25); if (k === '-') return this.zoom(0.8); if (k === '0') return this.fit()
    if (k === '[' || k === ']' || (k === 'r' && (tl === 'obj' || (tl === 'select' && sel.length)))) { const d = k === '[' ? -15 : k === ']' ? 15 : e.shiftKey ? -90 : 90; if (tl === 'obj') opts.obj.value = { ...opts.obj.peek(), rot: (opts.obj.peek().rot + d + 360) % 360 }; else if (tl === 'door') { this.doorRot = ((this.doorRot || 0) + d + 360) % 360; this.over() } else this.turn(d); return }
    if (k === 'x') { const o = opts.shape.peek(); opts.shape.value = { ...o, op: o.op === 'add' ? 'sub' : 'add' }; return }
    const t = { v: 'select', h: 'pan', r: 'rect', o: 'ellipse', p: 'poly', f: 'free', c: 'path', b: 'cells', w: 'wall', d: 'door', g: 'obj', t: 'text', l: 'light' }[k]; if (t) { this.tool.value = t; if (t === 'obj') this.side.value = 'obj' }
  }

  /* ------------------------------------------------------------- overlay */
  overlay() {
    this.needO = false; if (!this.w) return
    const c = this.o, z = this.cam.z, m = this.map.peek(), g = this.grid(), a = this.act, tl = this.tool.peek(), px = 1 / z, st = styleOf(m), line = (pts, close) => { c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); if (close) c.closePath() }
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, this.ov.width, this.ov.height); this.tf(c)
    const both = () => { c.setLineDash([]); c.strokeStyle = 'rgba(0,0,0,.65)'; c.lineWidth = 4 * px; c.stroke(); c.strokeStyle = '#ffbe3d'; c.lineWidth = 2 * px; c.stroke() }
    c.strokeStyle = 'rgba(255,255,255,.25)'; c.lineWidth = px; c.strokeRect(0, 0, m.w, m.h)
    if (!this.asPlayer.peek()) for (const e of m.els) { // lights are not part of the picture, so they show here
      const l = e.k === 'light' ? e : e.light, on = l && this.sel.peek().includes(e.id); if (!l || this.map.peek().layers.find(x => x.id === e.l)?.on === false) continue
      if (e.k === 'light') { const r = 9 * px; c.fillStyle = 'rgba(12,26,31,.9)'; c.beginPath(); c.arc(e.x, e.y, r, 0, TAU); c.fill(); c.fillStyle = l.color; c.beginPath(); c.arc(e.x, e.y, r * 0.55, 0, TAU); c.fill(); c.strokeStyle = l.color; c.lineWidth = 1.5 * px; c.beginPath(); for (let i = 0; i < 8; i++) { const t = i / 8 * TAU; c.moveTo(e.x + Math.cos(t) * r * 1.2, e.y + Math.sin(t) * r * 1.2); c.lineTo(e.x + Math.cos(t) * r * 1.6, e.y + Math.sin(t) * r * 1.6) } c.stroke() }
      if (on || tl === 'light') for (const [r, al] of [[l.bright, 0.95], [l.dim, 0.5]]) if (r > 0) { c.globalAlpha = al; c.strokeStyle = l.color; c.lineWidth = 1.5 * px; c.beginPath(); c.arc(e.x, e.y, r, 0, TAU); c.stroke(); c.globalAlpha = 1 }
    }
    for (const e of this.sel.peek().length ? this.picked() : []) {
      if (e.k === 'shape') { c.beginPath(); for (const p of F(shapePaths(e, g))) { p.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath() } both() }
      else if (e.k === 'wall') { line(e.smooth ? curve(e.pts, e.closed) : e.pts, e.closed); both() }
      else if (e.k !== 'light') { const [w, h] = e.k === 'text' ? textSize(e) : e.k === 'door' ? [e.w, 0.5] : [e.w, e.h]; line(turn([[e.x - w / 2, e.y - h / 2], [e.x + w / 2, e.y - h / 2], [e.x + w / 2, e.y + h / 2], [e.x - w / 2, e.y + h / 2]], e.rot, e.x, e.y), true); both() }
    }
    if (!a || a.t === 'handle') for (const h of this.handles()) { const r = (h.t === 'mid' ? 3.5 : 5.5) * px; c.beginPath(); h.t === 'box' ? c.rect(h.x - r, h.y - r, 2 * r, 2 * r) : c.arc(h.x, h.y, r, 0, TAU); c.fillStyle = h.t === 'mid' ? 'rgba(255,190,61,.75)' : h.t === 'rot' ? '#ffbe3d' : '#fff'; c.fill(); c.strokeStyle = '#12252c'; c.lineWidth = 1.5 * px; c.stroke() }
    const o = opts.shape.peek(), sub = o.op === 'sub', fill = sub ? 'rgba(255,110,90,.35)' : 'rgba(255,190,61,.3)', show = (e) => { c.beginPath(); for (const p of F(shapePaths({ k: 'shape', op: 'add', ...e }, g))) { p.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath() } c.fillStyle = fill; c.fill('evenodd'); both() }
    if (a?.t === 'drag') { show({ s: tl, pts: [a.a, a.b], r: tl === 'rect' ? o.r : 0, rough: o.rough }); this.tag(c, a.b, `${r2(Math.abs(a.a[0] - a.b[0]))} × ${r2(Math.abs(a.a[1] - a.b[1]))}`) }
    else if (a?.t === 'cells') { c.fillStyle = fill; for (const q of a.pts) { line(cellPoly(gridOf(g), ...q), true); c.fill() } }
    else if (a?.t === 'free') { if (a.line) show({ s: 'path', pts: simplify(a.pts, 0.06), w: o.w, round: true, smooth: true }); else { line(a.pts, true); c.fillStyle = fill; c.fill(); both() } }
    else if (a?.t === 'line') { const pts = [...a.pts, a.cur]; if (a.tl === 'path') show({ s: 'path', pts: Math.hypot(a.cur[0] - a.pts.at(-1)[0], a.cur[1] - a.pts.at(-1)[1]) < 0.02 ? a.pts : pts, w: o.w, round: o.round, smooth: o.smooth }); else { const sm = a.tl === 'poly' ? o.smooth : opts.wall.peek().smooth; line(sm ? curve(pts, a.tl === 'poly') : pts, a.tl === 'poly'); if (a.tl === 'poly') { c.fillStyle = fill; c.fill() } both() } for (const [x, y] of a.pts) { c.fillStyle = '#fff'; c.beginPath(); c.arc(x, y, 4 * px, 0, TAU); c.fill() } const l = a.pts.at(-1); this.tag(c, a.cur, String(Math.round(Math.hypot(a.cur[0] - l[0], a.cur[1] - l[1]) * 10) / 10)) }
    else if (a?.t === 'box' && a.moved) { c.setLineDash([5 * px, 4 * px]); c.strokeStyle = '#ffbe3d'; c.lineWidth = 1.5 * px; c.strokeRect(a.a[0], a.a[1], a.b[0] - a.a[0], a.b[1] - a.a[1]); c.setLineDash([]) }
    else if (this.at && !a && !this.pan) {
      if (tl === 'obj' && !opts.obj.peek().scatter) { const q = this.ghost(this.at, this.alt); c.globalAlpha = 0.65; if (q.k === 'img') { const i = picOf(q.ref, () => this.over()); if (i) { c.save(); c.translate(q.x, q.y); c.rotate(q.rot * Math.PI / 180); if (q.flip) c.scale(-1, 1); c.drawImage(i, -q.w / 2, -q.h / 2, q.w, q.h); c.restore() } } else drawSymbol(c, q, st); c.globalAlpha = 1 }
      else if (tl === 'door') { const d = { ...this.doorAt(this.at, this.alt), w: opts.door.peek().w }, [p, q] = doorEnds(d); c.lineCap = 'round'; line([p, q]); c.strokeStyle = 'rgba(0,0,0,.6)'; c.lineWidth = 0.36; c.stroke(); c.strokeStyle = '#ffbe3d'; c.lineWidth = 0.24; c.stroke(); c.lineCap = 'butt' }
      else if (['rect', 'ellipse', 'poly', 'path', 'wall'].includes(tl) && !(tl === 'path' && o.free)) { const [x, y] = this.sn({ altKey: this.alt }, this.at, tl === 'path' && Math.round(o.w) % 2 === 1); c.beginPath(); c.arc(x, y, 4.5 * px, 0, TAU); c.fillStyle = tl !== 'wall' && sub ? '#ff7d68' : '#ffbe3d'; c.fill(); c.strokeStyle = '#12252c'; c.lineWidth = 1.5 * px; c.stroke() }
      else if (tl === 'cells') { line(cellPoly(gridOf(g), ...cellAt(gridOf(g), ...this.at)), true); c.fillStyle = fill; c.fill() }
    }
  }
  tag(c, [x, y], s) { const k = 1 / this.cam.z; c.save(); c.translate(x + 14 * k, y - 16 * k); c.scale(k, k); c.font = '600 13px "Instrument Sans Variable",sans-serif'; const w = c.measureText(s).width; c.fillStyle = 'rgba(12,26,31,.9)'; c.beginPath(); c.roundRect(-6, -14, w + 12, 20, 5); c.fill(); c.fillStyle = '#eaf0ea'; c.fillText(s, 0, 1); c.restore() }
}
