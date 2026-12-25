// The table itself: camera, rendering, line of sight, fog and all pointer tools.
import { signal } from '@preact/signals'
import * as S from '../store.js'
import { t, lang } from '../i18n.js'
import { src, iconUri, statusOf } from '../art.js'
import { busy, frost, modals, tooSlow } from '../glass.js'
import { isWheel, wheelZoom, pinchZoom } from './wheel.js'
import { snap, snapPoint, pathCells, isHex, toAxial, fromAxial, R3, cross, inPoly, segDist, sightPoly, simplify, bbox } from '../geo.js'

export const opts = {
  draw: signal({ shape: 'free', color: '#ffbe3d', fill: '', width: 4, alpha: 1 }),
  text: signal({ color: '#ffffff', size: 36, bg: '' }),
  fog: signal({ mode: 'reveal', shape: 'rect', size: 80 }),
  wall: signal({ kind: 'wall', shape: 'line' }),
  mon: signal(''),
  tpl: signal({ shape: 'circle', color: '#ff7a59', angle: 53, width: 1, keep: true }),
  light: signal({ bright: 4, dim: 8, color: '#ffd9a0', angle: 360, flicker: false }),
}
export const editing = signal(null) // text being typed on the map
export const noEyes = signal(false)
export const measured = signal(null)
export let board = null

const D2R = Math.PI / 180, TAU = Math.PI * 2, LAYERS = ['map', 'token', 'gm', 'fg']
const media = new Map()
function image(ref) {
  const u = src(ref); if (!u) return null
  let m = media.get(u)
  if (!m) {
    m = { el: new Image(), ok: false }; media.set(u, m)
    const tryVideo = () => { const v = document.createElement('video'); v.muted = v.loop = v.playsInline = true; v.oncanplay = () => { m.el = v; m.ok = true; m.video = true; m.w = v.videoWidth; m.h = v.videoHeight; v.play().catch(() => {}); board?.dirty() }; v.src = u }
    m.el.onload = () => { m.w = m.el.naturalWidth || 256; m.h = m.el.naturalHeight || 256; m.ok = true; prepare(m); board?.dirty() }
    m.el.onerror = () => { if (/^a_|\.(webm|mp4)$/.test(ref)) tryVideo(); else m.bad = true }
    m.el.src = u
  }
  return m
}
/** Decode once and keep halved copies: scaling the original (or an SVG) anew for every zoom step is what makes zooming stutter. */
async function prepare(m) {
  const { el, w, h } = m
  try {
    let top = el
    if (el.src.startsWith('data:image/svg')) { const k = 512 / Math.max(w, h); top = scaled(el, w * k, h * k) } else if (w * h <= 4e7) top = await createImageBitmap(el)
    const lv = [top]; for (let W = (top.width || w) / 2, H = (top.height || h) / 2; Math.max(W, H) >= 48; W /= 2, H /= 2) if (W * H <= 16e6) lv.push(scaled(lv.at(-1), W, H))
    m.lv = lv; board?.dirty()
  } catch {} // the element itself still draws
}
function scaled(img, w, h) { const [c, x] = mk(); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, c.width, c.height); return c }
/** The smallest copy that still has a pixel for every device pixel. */
function level(m, px) { if (!m.lv) return m.el; let b = m.lv[0]; for (const l of m.lv) if (l.width >= px * 0.95) b = l; return b }
const mk = () => { const c = document.createElement('canvas'); return [c, c.getContext('2d')] }
const pathOf = (ctx, p, close = true) => { ctx.beginPath(); p.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); if (close) ctx.closePath() }
const hexA = (h, a) => { const n = parseInt((h || '#ffffff').slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})` }
const throttle = (ms, f) => { let last = 0, tm; return (...a) => { const d = performance.now() - last; clearTimeout(tm); if (d > ms) { last = performance.now(); f(...a) } else tm = setTimeout(() => { last = performance.now(); f(...a) }, ms - d) } }

let shade
/** Soft round shadow, blurred once instead of for every token and frame. */
function shadow() { if (!shade) { const [c, x] = mk(); c.width = c.height = 160; const g = x.createRadialGradient(80, 80, 44, 80, 80, 80); for (const [o, a] of [[0, 0.55], [0.3, 0.42], [0.55, 0.2], [0.8, 0.05], [1, 0]]) g.addColorStop(o, `rgba(0,0,0,${a})`); x.fillStyle = g; x.fillRect(0, 0, 160, 160); shade = c } return shade }
const MOVING = 160 // ms after the last camera change until the view counts as resting

export class Board {
  constructor(cv) {
    board = this
    this.cv = cv; this.ctx = cv.getContext('2d'); this.cam = { x: 0, y: 0, z: 1 }
    this.live = new Map(); this.tween = new Map(); this.pings = []; this.lasers = new Map(); this.cursors = new Map(); this.rulers = new Map(); this.remote = new Map(); this.particles = []
    for (const k of ['T', 'Lb', 'Ls', 'Vb', 'Vs', 'Dk', 'Fg', 'Co']) this[k] = mk()
    this.E = mk(); this.expRev = 0; this.sprites = new Map(); this.tplCells = new Map(); this.movedAt = -1e9; this.q = 1; this.slow = 0; this.flGap = 80; this.polyCache = new Map(); this.ptrs = new Map(); this.need = true; this.run = 0; this.busyAt = -1e9; this.heavy = 0
    const on = (el, n, f, o) => { el.addEventListener(n, f, o); this.off.push(() => el.removeEventListener(n, f, o)) }
    this.off = []
    on(cv, 'pointerdown', e => this.down(e)); on(cv, 'pointermove', e => this.move(e)); on(cv, 'pointerup', e => this.up(e)); on(cv, 'pointercancel', e => this.up(e, true))
    on(cv.parentElement, 'wheel', e => this.wheel(e), { passive: false })
    // Safari reports a trackpad pinch as gesture events; on touch screens the pointers already do the job
    for (const n of ['gesturestart', 'gesturechange', 'gestureend']) on(cv.parentElement, n, e => { e.preventDefault(); if (this.ptrs.size) return; if (n === 'gesturechange') { const b = cv.getBoundingClientRect(); this.camAnim = null; this.zoomAt(e.clientX - b.left, e.clientY - b.top, e.scale / (this.gs || 1)) } this.gs = e.scale })
    on(cv, 'dblclick', e => this.dbl(e)); on(cv, 'contextmenu', e => e.preventDefault())
    on(window, 'keydown', e => this.key(e)); on(window, 'keyup', e => { if (e.code === 'Space') { this.space = false; this.cursor() } })
    const ro = new ResizeObserver(() => this.resize()); ro.observe(cv.parentElement); ro.observe(cv.parentElement.parentElement); this.off.push(() => ro.disconnect())
    for (const [n, f] of Object.entries({
      scene: d => this.enter(d.explored), move: d => this.onMove(d), ping: d => this.onPing(d), cur: d => { this.cursors.set(d.u, { x: d.x, y: d.y, at: performance.now() }); this.dirty() }, ruler: d => { d.r ? this.rulers.set(d.u, d.r) : this.rulers.delete(d.u); this.dirty() },
      laser: d => { const l = this.lasers.get(d.u) || []; const n = performance.now(); d.p.forEach(p => l.push([...p, n])); this.lasers.set(d.u, l); this.dirty() }, drag: d => { for (const [id, x, y] of d.i) this.remote.set(id, { x, y, at: performance.now() }); this.dirty() },
      gone: d => { this.cursors.delete(d.u); this.rulers.delete(d.u); this.dirty() }, exploreReset: d => { if (d.id === S.sceneId.value) { this.E[1].setTransform(1, 0, 0, 1, 0, 0); this.E[1].clearRect(0, 0, this.E[0].width, this.E[0].height); this.expKey = ''; this.expRev++; this.dirty() } }, turn: d => { const it = d.ref && S.get(d.ref); if (it?.x != null && it.mine && !S.isGm()) this.focus(it.x, it.y) },
    })) this.off.push(S.on(n, f))
    for (const s of [S.rev.item, S.rev.scene, S.rev.combat, S.sel, S.tool, S.gmLayer, S.preview, S.members, S.game]) this.off.push(s.subscribe(() => this.dirty()))
    this.off.push(S.tool.subscribe(() => { this.cancel(); this.cursor() }))
    this.sendDrag = throttle(50, i => S.send({ t: 'drag', i })); this.sendCur = throttle(80, (x, y) => S.send({ t: 'cur', x: Math.round(x), y: Math.round(y) })); this.sendRuler = throttle(60, r => S.send({ t: 'ruler', r }))
    this.saveExp = (() => { let tm; return () => { clearTimeout(tm); const id = S.sceneId.value; tm = setTimeout(() => { if (id === S.sceneId.value) S.send({ t: 'explore', id, data: this.E[0].toDataURL('image/webp', 0.6) }) }, 2500) } })()
    this.resize(); this.enter(null)
    const loop = (ts) => {
      this.raf = requestAnimationFrame(loop); const moving = this.moving, dt = ts - this.lastTs; this.lastTs = ts
      if (moving && this.wasMoving && dt < 400) this.pace(dt)
      if (this.flickered) { this.flickered = 0; this.flGap = Math.max(80, Math.min(1500, (this.flGap + dt * 6) / 2)) } // flickering light may use a share of the time, never all of it
      if (this.wasMoving && !moving) this.need = true // one last frame in full quality
      this.wasMoving = moving
      if (this.run > 3 && dt < 400) { this.heavy = dt > 45 ? this.heavy + 1 : Math.max(0, this.heavy - 1); if (this.heavy > 30) tooSlow() }
      if (moving || this.run > 3) { this.busyAt = ts; busy('board', true) } else if (ts - this.busyAt > 300) busy('board', false)
      if (this.need) this.frostAt ||= ts
      else if (this.frostAt && !moving && ts - this.movedAt > 180 && ts - (this.frosted || -1e9) > 900 && !S.dicing.peek()) { this.frosted = ts; this.frostAt = 0; this.frost() }
      if (this.animating(ts) || this.need) { this.need = false; if (this.camDirty) { this.camDirty = false; S.cam.value++ } this.render(ts); this.run++ } else this.run = 0
    }
    this.raf = requestAnimationFrame(loop)
  }
  destroy() { cancelAnimationFrame(this.raf); this.off.forEach(f => f()); busy('board', false); frost(null); board = null }
  dirty(cam) { this.need = true; if (cam) { this.camDirty = true; this.movedAt = performance.now(); this.clamp(); this.saveCam() } }
  /** A small blurred copy of the resting map for the glass panes. Shrinking, then enlarging again, is the blur. */
  frost() {
    if (this.noFrost || !this.w || document.documentElement.classList.contains('noglass')) return
    const step = (src, k) => { const c = document.createElement('canvas'); c.width = Math.max(2, Math.round(this.w / k)); c.height = Math.max(2, Math.round(this.h / k)); const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; if (src === this.cv) { x.fillStyle = '#0f2027'; x.fillRect(0, 0, c.width, c.height) } x.drawImage(src, 0, 0, c.width, c.height); return c }
    let c = this.cv; for (const k of [4, 12, 36, 20, 9]) c = step(c, k)
    const o = document.createElement('canvas'); o.width = c.width; o.height = c.height; const x = o.getContext('2d')
    if ('filter' in x) { x.filter = 'saturate(1.7) brightness(.56)'; x.drawImage(c, 0, 0) } else { x.drawImage(c, 0, 0); x.fillStyle = 'rgba(0,0,0,.44)'; x.fillRect(0, 0, o.width, o.height) }
    try { frost(o.toDataURL('image/jpeg', 0.9)) } catch { this.noFrost = true; frost(null) } // a picture from another website locks the canvas: then the filter does it
  }
  get moving() { return performance.now() - this.movedAt < MOVING }
  /** Slow graphics: draw fewer pixels while the map moves. The resting picture is always full quality. */
  pace(dt) { const min = this.dpr > 1 ? 1 / this.dpr : 0.75; this.slow = dt > 24 ? this.slow + Math.min(3, dt / 24) : Math.max(0, this.slow - 0.25); if (this.slow >= 6 && this.q > min) { this.q = Math.max(min, this.q * 0.75); this.slow = 0 } else if (this.slow >= 6) { this.slow = 0; tooSlow() } }
  /** The middle of the view stays on the map, so a swipe cannot lose it. */
  clamp() { const s = this.scene; if (s) { this.cam.x = Math.max(0, Math.min(s.w, this.cam.x)); this.cam.y = Math.max(0, Math.min(s.h, this.cam.y)) } }
  wheel(e) {
    if (e.target !== this.cv && !e.target.closest?.('.hud,.zoom')) return
    e.preventDefault(); if (!this.scene) return
    const b = this.cv.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top, u = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? this.h : 1, pinch = e.ctrlKey || e.metaKey
    const mode = S.user.peek()?.settings?.wheel, wheel = this.wheelKind = isWheel(e, this.wheelKind, e.timeStamp - (this.wheelAt || -1e9)); this.wheelAt = e.timeStamp
    if (pinch) { if (wheel) return this.zoomTo(x, y, wheelZoom(e.deltaY * u)); this.camAnim = null; return this.zoomAt(x, y, pinchZoom(e.deltaY * u)) }
    if (!e.shiftKey && (mode === 'zoom' || (mode !== 'pan' && wheel))) return wheel ? this.zoomTo(x, y, wheelZoom(e.deltaY * u)) : this.zoomAt(x, y, wheelZoom(e.deltaY * u))
    const flip = e.shiftKey && !e.deltaX; this.camAnim = null
    this.cam.x += (flip ? e.deltaY : e.deltaX) * u / this.cam.z; this.cam.y += (flip ? 0 : e.deltaY) * u / this.cam.z; this.dirty(true)
  }
  saveCam() { clearTimeout(this.camT); this.camT = setTimeout(() => { try { sessionStorage.setItem('cam' + S.sceneId.value, JSON.stringify(this.cam)) } catch {} }, 300) }
  resize() {
    const p = this.cv.parentElement, d = Math.min(2, devicePixelRatio || 1); const w = p.clientWidth, cx = p.parentElement.clientWidth / 2
    // the map runs on behind the sidebar; its middle is the middle of what stays free, and opening the sidebar moves nothing
    if (w === this.w && cx !== this.cx) this.cam.x += (cx - this.cx) / this.cam.z
    const same = w === this.w && p.clientHeight === this.h && d === this.dpr; this.w = w; this.h = p.clientHeight; this.cx = cx; this.dpr = d; p.style.setProperty('--side', w - cx * 2 + 'px'); if (same) return this.dirty(true)
    this.cv.style.width = this.w + 'px'; this.cv.style.height = this.h + 'px'; this.scale = 0
    this.dirty(true)
  }
  enter(explored) {
    this.live.clear(); this.tween.clear(); this.remote.clear(); this.rulers.clear(); this.cursors.clear(); this.polyCache.clear(); this.pings = []; this.expKey = ''; this.expRev++; this.sprites.clear(); this.tplCells.clear(); this.hexGrid = null; this.camAnim = null; this.act = null
    const s = this.scene; if (!s) return this.dirty(true)
    const k = Math.min(1, 1100 / Math.max(s.w, s.h)); this.ek = k; this.E[0].width = Math.ceil(s.w * k); this.E[0].height = Math.ceil(s.h * k)
    if (explored) { const i = new Image(); i.onload = () => { this.E[1].setTransform(1, 0, 0, 1, 0, 0); this.E[1].drawImage(i, 0, 0, this.E[0].width, this.E[0].height); this.expRev++; this.dirty() }; i.src = explored }
    let c; try { c = JSON.parse(sessionStorage.getItem('cam' + s.id)) } catch {}
    if (c) { this.cam = c; this.dirty(true) } else { this.fit(); const own = !S.isGm() && this.items().find(i => i.kind === 'token' && i.mine); if (own) { this.cam.z = Math.max(this.cam.z, 0.8); this.cam.x = own.x; this.cam.y = own.y; this.dirty(true) } }
  }
  get scene() { return S.get(S.sceneId.peek()) }
  get grid() { return { type: 'square', size: 70, ox: 0, oy: 0, color: '#000000', alpha: 0.35, ...(this.scene?.grid || {}) } }
  items() { if (this.itRev !== S.rev.item.peek() || this.itScene !== S.sceneId.peek()) { this.itRev = S.rev.item.peek(); this.itScene = S.sceneId.peek(); this.its = [...S.docs.values()].filter(d => d.type === 'item' && d.sceneId === this.itScene).sort((a, b) => (a.z || 0) - (b.z || 0)); this.wallRev = (this.wallRev || 0) + 1; this.segs = null } return this.its }
  fit() { const s = this.scene; if (!s) return; this.cam = { x: s.w / 2, y: s.h / 2, z: Math.max(0.05, Math.min(1.5, Math.min(this.cx * 2 / s.w, this.h / s.h) * 0.94)) }; this.dirty(true) }
  focus(x, y) { this.zt = null; const a = { ...this.cam }, t0 = performance.now(); if (matchMedia('(prefers-reduced-motion:reduce)').matches) { this.cam.x = x; this.cam.y = y; return this.dirty(true) } this.camAnim = (ts) => { const k = Math.min(1, (ts - t0) / 350), e = 1 - (1 - k) ** 3; this.cam.x = a.x + (x - a.x) * e; this.cam.y = a.y + (y - a.y) * e; this.dirty(true); if (k >= 1) this.camAnim = null }; this.dirty() }
  toWorld(x, y) { return [(x - this.cx) / this.cam.z + this.cam.x, (y - this.h / 2) / this.cam.z + this.cam.y] }
  toScreen(x, y) { return [(x - this.cam.x) * this.cam.z + this.cx, (y - this.cam.y) * this.cam.z + this.h / 2] }
  zoomAt(sx, sy, f) { const [wx, wy] = this.toWorld(sx, sy); this.cam.z = Math.max(0.05, Math.min(6, this.cam.z * f)); this.cam.x = wx - (sx - this.cx) / this.cam.z; this.cam.y = wy - (sy - this.h / 2) / this.cam.z; this.dirty(true) }
  /** Glide to a zoom step. Further steps add up while it runs. */
  zoomTo(x, y, f) {
    const from = this.camAnim && this.zt ? this.zt : this.cam.z, to = this.zt = Math.max(0.05, Math.min(6, from * f)); if (matchMedia('(prefers-reduced-motion:reduce)').matches) return this.zoomAt(x, y, to / this.cam.z)
    let last = performance.now(); const go = this.camAnim = () => { const n = performance.now(), r = to / this.cam.z, k = 1 - Math.exp(-(n - last) / 55), end = Math.abs(Math.log(r)) < 0.004; last = n; this.zoomAt(x, y, end ? r : r ** k); if (end && this.camAnim === go) this.camAnim = this.zt = null }
    this.dirty()
  }
  zoom(f) { this.zoomTo(this.cx, this.h / 2, f) }
  unit(cells) { const u = this.scene?.unit || { n: 1.5, l: 'm' }, v = cells * u.n; return `${(Math.round(v * 10) / 10).toLocaleString(lang.peek())} ${u.l}` }
  dist(p) { return pathCells(this.grid, p, this.scene?.diag) }

  /* --------------------------------------------------------- positions */
  pos(it) {
    const l = this.live.get(it.id); if (l) return l
    const r = this.remote.get(it.id); if (r && performance.now() - r.at < 1500) return { ...it, x: r.x, y: r.y }
    const tw = this.tween.get(it.id); if (tw) { const k = Math.min(1, (performance.now() - tw.at) / 260); if (k >= 1) this.tween.delete(it.id); else { const e = 1 - (1 - k) ** 2; return { ...it, x: tw.x + (it.x - tw.x) * e, y: tw.y + (it.y - tw.y) * e } } }
    return it
  }
  onMove({ id, p, old }) { if (old.type !== 'item' || !('x' in p || 'y' in p) || old.x == null) return; const r = this.remote.get(id); this.remote.delete(id); if (this.live.has(id)) return; if (p.x === old.x && p.y === old.y) return; this.tween.set(id, { x: r ? r.x : old.x, y: r ? r.y : old.y, at: performance.now() }) }
  onPing(d) { const c = S.members.value.find(m => m.id === d.u)?.color || '#ffbe3d'; this.pings.push({ x: d.x, y: d.y, c, at: performance.now() }); if (d.pull) this.focus(d.x, d.y); this.dirty() }
  animating(ts) {
    const s = this.scene; if (this.camAnim) this.camAnim(ts)
    return !!(this.camAnim || this.pings.length || this.tween.size || this.lasers.size || this.remote.size || (s?.weather && s.weather !== 'none') || this.hasVideo || (this.hasFlicker && !modals.peek() && !S.dicing.peek() && !this.moving && !document.hidden && ts - (this.lastFl || 0) > this.flGap && (this.flickered = this.lastFl = ts)) || (this.cursors.size && ts - (this.lastCur || 0) > 100 && (this.lastCur = ts)) || (!modals.peek() && !S.dicing.peek() && S.combat()?.on && ts - (this.lastTurn || 0) > 50 && (this.lastTurn = ts)))
  }

  /* ----------------------------------------------------- walls & sight */
  wallSegs() {
    this.items()
    if (!this.segs) { const see = [], mv = []; for (const w of this.its) if (w.kind === 'wall') { if (w.door && w.open) continue; for (let i = 1; i < w.pts.length; i++) { const s = [...w.pts[i - 1], ...w.pts[i]]; if (!w.noSight) see.push(s); if (!w.noMove) mv.push(s) } } this.segs = { see, mv }; this.segKey = JSON.stringify(see).length + ':' + see.reduce((a, s, i) => (a * 31 + s[0] * 7 + s[1] * 13 + s[2] * 17 + s[3] * 19 + i) % 1e9, 7) }
    return this.segs
  }
  poly(x, y, R) { this.wallSegs(); const k = `${Math.round(x * 2)},${Math.round(y * 2)},${Math.round(R)},${this.segKey}`; let p = this.polyCache.get(k); if (!p) { if (this.polyCache.size > 400) this.polyCache.clear(); p = sightPoly(x + 0.013, y + 0.017, this.segs.see, R); this.polyCache.set(k, p) } return p }
  blocked(pts) { const m = this.wallSegs().mv; for (let i = 1; i < pts.length; i++) { const [a, b] = pts[i - 1], [c, d] = pts[i]; if (m.some(s => cross(a, b, c, d, ...s))) return true } return false }
  /** True when the view is limited to what tokens can see. */
  get limited() { return !!this.scene?.light?.on && (!S.isGm() || S.preview.peek()) }
  viewers() {
    const own = this.items().filter(i => i.kind === 'token' && i.sight?.on && i.layer !== 'gm')
    if (!S.isGm()) return own.filter(i => i.mine)
    const s = own.filter(i => S.sel.peek().includes(i.id)); if (s.length) return s
    const pcs = own.filter(i => i.ctrl?.length || S.get(i.charId)?.edit?.length); return pcs.length ? pcs : own
  }
  lights() {
    const g = this.grid.size, out = []
    for (const i of this.items()) { const l = i.light; if (!l || !(l.bright > 0 || l.dim > 0) || l.off || (i.kind !== 'light' && i.kind !== 'token') || (i.layer === 'gm' && !S.isGm())) continue; out.push({ id: i.id, x: i.x, y: i.y, b: (l.bright || 0) * g, d: Math.max(l.bright || 0, l.dim || 0) * g, c: l.color, ang: l.angle || 360, rot: i.rot || 0, f: l.flicker }) }
    return out
  }
  nightOf(v) { return v.sight.dark > 0 ? v.sight.dark * this.grid.size : 0 }
  canSee(x, y) {
    if (S.isGm() && !S.preview.peek()) return true
    if (this.scene?.fog?.on && this.fogged(x, y)) return false
    if (!this.limited) return true
    const L = this.scene.light, far = this.far()
    return this.viewers().some(v => { if (!inPoly(x, y, this.poly(v.x, v.y, v.sight.range > 0 ? v.sight.range * this.grid.size : far))) return false; if (v.sight.range > 0 && Math.hypot(x - v.x, y - v.y) > v.sight.range * this.grid.size) return false; if (L.day) return true; if (Math.hypot(x - v.x, y - v.y) <= Math.max(this.nightOf(v), this.grid.size * 0.4)) return true; return this.lights().some(l => Math.hypot(x - l.x, y - l.y) <= l.d && inPoly(x, y, this.poly(l.x, l.y, l.d))) })
  }
  far() { const s = this.scene; return Math.hypot(s.w, s.h) * 1.1 }
  fogged(x, y) { const f = this.scene.fog; let h = f.base !== 'open'; for (const s of f.shapes || []) if (this.inFog(s, x, y)) h = s.m === 'hide'; return h }
  inFog(s, x, y) { if (s.s === 'rect') return x >= s.p[0][0] && x <= s.p[1][0] && y >= s.p[0][1] && y <= s.p[1][1]; if (s.s === 'ellipse') { const [a, b] = s.p, rx = (b[0] - a[0]) / 2 || 1, ry = (b[1] - a[1]) / 2 || 1; return ((x - a[0] - rx) / rx) ** 2 + ((y - a[1] - ry) / ry) ** 2 <= 1 } if (s.s === 'poly') return inPoly(x, y, s.p); return s.p.some((p, i) => segDist(x, y, ...p, ...(s.p[i + 1] || p)) <= s.w / 2) }

  world(ctx, k = 1) { ctx.setTransform(k * this.cam.z, 0, 0, k * this.cam.z, k * (this.cx - this.cam.x * this.cam.z), k * (this.h / 2 - this.cam.y * this.cam.z)) }
  lightPath(ctx, l, r) { ctx.beginPath(); if (l.ang < 360) { const a = (l.rot - 90) * D2R, h = l.ang * D2R / 2; ctx.moveTo(l.x, l.y); ctx.arc(l.x, l.y, r, a - h, a + h); ctx.closePath() } else ctx.arc(l.x, l.y, r, 0, TAU) }
  /** Paint everything lit into ctx, hard-edged. */
  paintLights(ctx) { for (const l of this.lights()) if (l.d > 0) { ctx.save(); pathOf(ctx, this.poly(l.x, l.y, l.d)); ctx.clip(); ctx.fillStyle = '#fff'; this.lightPath(ctx, l, l.d); ctx.fill(); ctx.restore() } }
  /** One light with its shadows as a picture in map space: white for brightness, or its own colour. */
  sprite(l, tint) {
    const key = `${l.x},${l.y},${l.b},${l.d},${l.ang},${l.ang < 360 ? l.rot : 0},${tint ? l.c : ''},${this.mk},${this.segKey}`; let e = this.sprites.get(key)
    if (!e) {
      const s = this.scene, k = this.mk, x0 = Math.max(0, l.x - l.d), y0 = Math.max(0, l.y - l.d), w = Math.min(s.w, l.x + l.d) - x0, h = Math.min(s.h, l.y + l.d) - y0; if (w <= 0 || h <= 0) return null
      const [c, x] = mk(); c.width = Math.ceil(w * k); c.height = Math.ceil(h * k); x.setTransform(k, 0, 0, k, -x0 * k, -y0 * k); pathOf(x, this.poly(l.x, l.y, l.d)); x.clip()
      const g = x.createRadialGradient(l.x, l.y, 0, l.x, l.y, l.d), bk = Math.min(1, l.b / l.d)
      if (tint) { g.addColorStop(0, hexA(l.c, 0.34)); g.addColorStop(0.55, hexA(l.c, 0.17)); g.addColorStop(1, hexA(l.c, 0)) }
      else { g.addColorStop(0, '#fff'); g.addColorStop(Math.max(0, bk * 0.92), 'rgba(255,255,255,1)'); if (bk < 1) g.addColorStop(Math.min(0.999, bk + 0.08), 'rgba(255,255,255,.55)'); if (bk < 0.85) g.addColorStop(0.9, 'rgba(255,255,255,.4)'); g.addColorStop(1, 'rgba(255,255,255,0)') }
      x.fillStyle = g; this.lightPath(x, l, l.d); x.fill()
      if (this.sprites.size > 60) this.sprites.clear(); e = { c, x0, y0, w: c.width / k, h: c.height / k }; this.sprites.set(key, e)
    }
    return e
  }
  /** Size a layer to the map (not the window) and clear it. */
  layer(k, m) { const [c, x] = this[k], s = this.scene, w = Math.ceil(s.w * m), h = Math.ceil(s.h * m); if (c.width !== w || c.height !== h) { c.width = w; c.height = h } x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1; x.clearRect(0, 0, w, h); x.setTransform(m, 0, 0, m, 0, 0); return x }
  /** Light, sight and darkness are painted in map space, so moving the camera only has to place finished pictures. */
  vision(ts) {
    const s = this.scene, L = s.light, far = this.far(), gm = S.isGm(), lim = this.limited, full = (x, k) => x.drawImage(this[k][0], 0, 0, s.w, s.h)
    if (!this.moving) this.flick = this.hasFlicker ? Math.floor(ts / 80) : 0
    this.wallSegs(); const quick = [S.rev.item.peek(), S.rev.scene.peek(), S.rev.character.peek(), s.id, gm, lim, this.expRev, lim && gm && S.sel.peek().join()].join('|'), same = quick === this.visQuick
    if (same && this.flick === this.visFlick) return
    this.visQuick = quick; this.mk = Math.min(1, Math.sqrt(3e6 / (s.w * s.h)))
    const ls = this.lights(), vw = lim ? this.viewers() : [], key = same ? this.visKey : JSON.stringify([s.id, s.w, s.h, this.segKey, L, lim, gm, ls, this.grid.size, vw.map(v => [v.x, v.y, v.sight]), this.expRev]), fresh = key !== this.visKey
    if (!fresh && this.flick === this.visFlick) return
    this.visKey = key; this.visFlick = this.flick; const day = L.day, m = this.mk
    if (!day) {
      const x = this.layer('Ls', m); for (const l of ls) { const e = l.d > 0 && this.sprite(l); if (!e) continue; x.globalAlpha = l.f && this.flick ? 0.95 + Math.sin(ts / 90 + l.x) * 0.03 + Math.sin(ts / 37 + l.y) * 0.02 : 1; x.drawImage(e.c, e.x0, e.y0, e.w, e.h) } x.globalAlpha = 1
      if (fresh) { const c = this.layer('Co', m); this.tinted = false; for (const l of ls) if (l.c && l.c !== '#ffffff' && l.d > 0) { const e = this.sprite(l, true); if (e) { c.drawImage(e.c, e.x0, e.y0, e.w, e.h); this.tinted = true } } if (lim) this.paintLights(this.layer('Lb', m)) }
    }
    if (!lim) { if (!day) { const k = this.layer('Dk', m); k.fillStyle = 'rgba(5,11,13,.42)'; k.fillRect(0, 0, s.w, s.h); k.globalCompositeOperation = 'destination-out'; full(k, 'Ls') } return }
    if (fresh) noEyes.value = !gm && !vw.length
    for (const [k, img, soft] of [['Vb', 'Lb', false], ['Vs', 'Ls', true]]) {
      if (!soft && !fresh) continue
      const x = this.layer(k, m)
      for (const v of vw) {
        const R = v.sight.range > 0 ? v.sight.range * this.grid.size : far, n = Math.max(this.nightOf(v), this.grid.size * 0.4)
        x.save(); pathOf(x, this.poly(v.x, v.y, R)); x.clip(); if (v.sight.range > 0) { x.beginPath(); x.arc(v.x, v.y, R, 0, TAU); x.clip() }
        if (day) { x.fillStyle = '#fff'; x.fillRect(0, 0, s.w, s.h) } else { full(x, img); x.beginPath(); x.arc(v.x, v.y, n, 0, TAU); if (soft) { const g = x.createRadialGradient(v.x, v.y, 0, v.x, v.y, n); g.addColorStop(0, 'rgba(255,255,255,.75)'); g.addColorStop(0.85, 'rgba(255,255,255,.6)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g } else x.fillStyle = '#fff'; x.fill() }
        x.restore()
      }
    }
    if (L.explore !== false && !gm) {
      const key = this.segKey + vw.map(v => `${v.x},${v.y},${JSON.stringify(v.sight)}`).join() + JSON.stringify(L) + ls.map(l => `${l.x},${l.y},${l.d}`).join()
      if (key !== this.expKey) {
        this.expKey = key; const x = this.E[1], k = this.ek; x.setTransform(k, 0, 0, k, 0, 0); x.fillStyle = '#fff'
        for (const v of vw) { x.save(); pathOf(x, this.poly(v.x, v.y, v.sight.range > 0 ? v.sight.range * this.grid.size : far)); x.clip(); if (day) x.fillRect(0, 0, s.w, s.h); else { x.beginPath(); x.arc(v.x, v.y, Math.max(this.nightOf(v), this.grid.size * 0.4), 0, TAU); x.fill(); this.paintLights(x) } x.restore() }
        if (vw.length) this.saveExp()
      }
    }
    const k = this.layer('Dk', m); k.fillStyle = '#050b0d'; k.fillRect(0, 0, s.w, s.h); k.globalCompositeOperation = 'destination-out'
    if (L.explore !== false && !gm) { k.globalAlpha = 0.32; full(k, 'E'); k.globalAlpha = 1 }
    full(k, 'Vs')
  }

  /* ------------------------------------------------------------ render */
  render(ts) {
    const c = this.ctx, d = this.dpr * (this.moving ? this.q : 1), s = this.scene; this.px = d
    if (d !== this.scale) { this.scale = d; for (const x of [this.cv, this.T[0]]) { x.width = Math.round(this.w * d); x.height = Math.round(this.h * d) } }
    this.smooth = this.moving ? 'low' : 'high'
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1; c.fillStyle = this.back(); c.fillRect(0, 0, this.cv.width, this.cv.height)
    if (!s) return
    const gm = S.isGm(), its = this.items(), lim = this.limited, lit = !!s.light?.on, wx = s.weather && s.weather !== 'none'; this.hasVideo = false; this.hasFlicker = lit && !s.light.day && its.some(i => i.light?.flicker)
    if (lit) this.vision(ts); else if (noEyes.value) noEyes.value = false
    this.world(c, d); c.fillStyle = s.bg || '#24383f'; c.fillRect(0, 0, s.w, s.h)
    const L = (l) => its.filter(i => (i.layer || 'token') === l && i.kind !== 'wall' && i.kind !== 'light')
    c.save(); c.beginPath(); c.rect(0, 0, s.w, s.h); c.clip(); for (const i of L('map')) this.draw(c, i, ts); this.drawGrid(c); c.restore()
    const place = (k) => { c.imageSmoothingQuality = 'low'; c.drawImage(this[k][0], 0, 0, s.w, s.h) }
    const toks = L('token'), under = toks.filter(i => i.kind !== 'token'), tk = toks.filter(i => i.kind === 'token'), all = [...under, ...tk]
    if (lim) {
      const own = gm ? this.viewers() : tk.filter(i => i.mine), others = all.filter(i => !own.includes(i))
      if (others.length) {
        const T = this.T[1]; T.setTransform(1, 0, 0, 1, 0, 0); T.globalCompositeOperation = 'source-over'; T.clearRect(0, 0, this.cv.width, this.cv.height); this.world(T, d)
        for (const i of others) this.draw(T, i, ts)
        T.globalCompositeOperation = 'destination-in'; T.drawImage(this.Vb[0], 0, 0, s.w, s.h)
        c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(this.T[0], 0, 0); c.restore()
      }
      for (const i of L('fg')) this.draw(c, i, ts)
      if (!s.light.day) this.drawColor(c)
      if (wx) this.drawWeather(c, s.weather, ts)
      place('Dk'); c.save(); c.setTransform(d, 0, 0, d, 0, 0); c.fillStyle = '#050b0d'; const [ax, ay] = this.toScreen(0, 0), [bx, by] = this.toScreen(s.w, s.h); c.beginPath(); c.rect(0, 0, this.w, this.h); c.rect(ax, ay, bx - ax, by - ay); c.fill('evenodd'); c.restore()
      for (const i of own) this.draw(c, i, ts)
    } else {
      for (const i of all) this.draw(c, i, ts)
      for (const i of L('fg')) { c.globalAlpha = gm && S.gmLayer.peek() !== 'fg' ? 0.55 : 1; this.draw(c, i, ts); c.globalAlpha = 1 }
      if (lit && !s.light.day) { this.drawColor(c); place('Dk') }
    }
    if (wx && !lim) this.drawWeather(c, s.weather, ts)
    if (s.fog?.on) this.drawFog(c, gm && !S.preview.peek())
    if (gm && !S.preview.peek()) for (const i of L('gm')) { c.globalAlpha = 0.6; this.draw(c, i, ts); c.globalAlpha = 1 }
    this.drawWalls(c, gm); this.overlay(c, ts)
  }
  /** What lies around the map: a faint glow instead of one flat colour. */
  back() { const { width: w, height: h } = this.cv, k = w + 'x' + h; if (this.backKey !== k) { this.backKey = k; const g = this.backG = this.ctx.createRadialGradient(w * 0.42, h * 0.45, 0, w * 0.42, h * 0.45, Math.hypot(w, h) * 0.62); g.addColorStop(0, '#1b3d47'); g.addColorStop(0.55, '#10242b'); g.addColorStop(1, '#0a161b') } return this.backG }
  drawColor(c) { if (!this.tinted) return; const s = this.scene; c.save(); c.imageSmoothingQuality = 'low'; c.globalCompositeOperation = 'overlay'; c.drawImage(this.Co[0], 0, 0, s.w, s.h); c.globalCompositeOperation = 'screen'; c.globalAlpha = 0.4; c.drawImage(this.Co[0], 0, 0, s.w, s.h); c.restore() }
  fogPath(x, s) { x.beginPath(); if (s.s === 'rect') x.rect(s.p[0][0], s.p[0][1], s.p[1][0] - s.p[0][0], s.p[1][1] - s.p[0][1]); else if (s.s === 'ellipse') { const [a, b] = s.p; x.ellipse((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.abs(b[0] - a[0]) / 2, Math.abs(b[1] - a[1]) / 2, 0, 0, TAU) } else { s.p.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); if (s.s === 'poly') x.closePath(); else if (s.p.length === 1) x.lineTo(s.p[0][0] + 0.1, s.p[0][1]) } }
  drawFog(c, dim) {
    const s = this.scene, f = s.fog, act = this.act?.fog, key = `${s.id}|${S.rev.scene.peek()}|${act ? act.p.length + ':' + act.p.at(-1) + act.p[0] : ''}`
    if (key !== this.fogKey) {
      this.fogKey = key; const x = this.layer('Fg', Math.min(2, Math.sqrt(6e6 / (s.w * s.h)))); x.lineCap = x.lineJoin = 'round'; x.fillStyle = x.strokeStyle = f.color || '#0a1519'
      if (f.base !== 'open') x.fillRect(0, 0, s.w, s.h)
      for (const h of act ? [...(f.shapes || []), act] : f.shapes || []) { x.globalCompositeOperation = h.m === 'hide' ? 'source-over' : 'destination-out'; this.fogPath(x, h); if (h.s === 'brush') { x.lineWidth = h.w; x.stroke() } else x.fill() }
    }
    c.save(); c.imageSmoothingQuality = 'low'; c.globalAlpha = dim ? 0.5 : 1; c.drawImage(this.Fg[0], 0, 0, s.w, s.h); c.restore()
  }
  drawGrid(c) {
    const g = this.grid, s = this.scene; if (g.type === 'none' || g.hide || g.size * this.cam.z < 7) return
    c.strokeStyle = hexA(g.color, g.alpha); c.lineWidth = Math.max(1 / this.cam.z, (g.w || 1)); c.beginPath()
    const [x0, y0] = this.toWorld(0, 0), [x1, y1] = this.toWorld(this.w, this.h)
    if (!isHex(g)) {
      const a = Math.max(0, x0), b = Math.min(s.w, x1), e = Math.max(0, y0), f = Math.min(s.h, y1)
      for (let x = Math.ceil((a - g.ox) / g.size) * g.size + g.ox; x <= b; x += g.size) { c.moveTo(x, e); c.lineTo(x, f) }
      for (let y = Math.ceil((e - g.oy) / g.size) * g.size + g.oy; y <= f; y += g.size) { c.moveTo(a, y); c.lineTo(b, y) }
    } else {
      const H = this.hexGrid, vis = [Math.max(0, x0), Math.max(0, y0), Math.min(s.w, x1), Math.min(s.h, y1)], sig = [g.type, g.size, g.ox, g.oy, s.w, s.h].join()
      if (H?.sig === sig && vis[0] >= H.a[0] && vis[1] >= H.a[1] && vis[2] <= H.a[2] && vis[3] <= H.a[3] && this.cam.z < H.z * 3) return c.stroke(H.path)
      // a bit more than the view, so moving the map reuses the lines
      const mx = (x1 - x0) / 2, my = (y1 - y0) / 2, A = [Math.max(0, x0 - mx), Math.max(0, y0 - my), Math.min(s.w, x1 + mx), Math.min(s.h, y1 + my)], path = new Path2D()
      const R = g.size / R3, a0 = g.type === 'hexr' ? 30 : 0, m = g.size, dx = g.type === 'hexr' ? g.size : R * 1.5, dy = g.type === 'hexr' ? R * 1.5 : g.size, seen = new Set()
      for (let y = A[1] - m; y < A[3] + m; y += dy / 2) for (let x = A[0] - m; x < A[2] + m; x += dx / 2) { const [q, r] = toAxial(g, x, y), k = q * 10007 + r; if (seen.has(k)) continue; seen.add(k); const [cx, cy] = fromAxial(g, q, r); for (let i = 0; i < 4; i++) { const t = (a0 + i * 60) * D2R; i ? path.lineTo(cx + R * Math.cos(t), cy + R * Math.sin(t)) : path.moveTo(cx + R * Math.cos(t), cy + R * Math.sin(t)) } }
      this.hexGrid = { sig, a: A, z: this.cam.z, path }; return c.stroke(path)
    }
    c.stroke()
  }
  drawWalls(c, gm) {
    const tl = S.tool.peek(), show = gm && !S.preview.peek() && (tl === 'wall' || tl === 'light'), z = this.cam.z
    for (const i of this.items()) {
      if (i.kind === 'wall') {
        const w = this.pos(i), on = S.sel.peek().includes(i.id)
        if (show) { c.strokeStyle = on ? '#fff' : w.door === 'secret' ? '#c58bff' : w.door ? '#ffbe3d' : w.noMove ? '#ff7a59' : w.noSight ? '#5aa9ff' : '#ff4f6d'; c.lineWidth = (on ? 5 : 3.5) / z; c.setLineDash(w.open ? [8 / z, 8 / z] : []); pathOf(c, w.pts, false); c.stroke(); c.setLineDash([]); c.fillStyle = c.strokeStyle; for (const [x, y] of w.pts) { c.beginPath(); c.arc(x, y, (on ? 5 : 3.5) / z, 0, TAU); c.fill() } }
        if (w.door && (gm || w.door !== 'secret')) { const [x, y] = this.doorAt(w); if (gm && !S.preview.peek() || this.doorSeen(w)) this.badge(c, x, y, w.lock && gm ? 'Lock' : w.open ? 'DoorOpen' : 'DoorClosed', w.door === 'secret' ? '#b79bff' : w.open ? '#93aeb0' : '#ffbe3d', 13) }
      } else if (i.kind === 'light' && gm && !S.preview.peek() && (show || S.sel.peek().includes(i.id))) { const p = this.pos(i), on = S.sel.peek().includes(i.id), g = this.grid.size; this.badge(c, p.x, p.y, i.light.off ? 'LightbulbOff' : 'Lightbulb', on ? '#fff' : i.light.color || '#ffd9a0', 14); if (on || tl === 'light') { c.lineWidth = 1.5 / z; for (const [r, a] of [[i.light.bright, 0.9], [i.light.dim, 0.45]]) if (r > 0) { c.strokeStyle = hexA(i.light.color || '#ffd9a0', a); c.beginPath(); c.arc(p.x, p.y, r * g, 0, TAU); c.stroke() } } }
    }
  }
  doorAt(w) { const a = w.pts[0], b = w.pts[1]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] }
  /** Remembered until something on the map changes; the camera does not matter. */
  doorSeen(w) { const k = [S.rev.item.peek(), S.rev.scene.peek(), S.rev.character.peek(), S.sel.peek().join(), S.preview.peek(), S.sceneId.peek()].join('|'); if (k !== this.doorKey) { this.doorKey = k; this.doors = new Map() } let v = this.doors.get(w.id); if (v === undefined) this.doors.set(w.id, v = this.canSeeNear(w)); return v }
  canSeeNear(w) { const [x, y] = this.doorAt(w), [a, b] = w.pts, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l * 6, ny = (b[0] - a[0]) / l * 6; return this.canSee(x + nx, y + ny) || this.canSee(x - nx, y - ny) }
  badge(c, x, y, icon, color, r) { const z = this.cam.z, k = r / z; c.fillStyle = 'rgba(12,26,31,.88)'; c.beginPath(); c.arc(x, y, k, 0, TAU); c.fill(); c.strokeStyle = color; c.lineWidth = 1.5 / z; c.stroke(); const m = image2(icon, color); if (m.ok) c.drawImage(m.c, x - k * 0.62, y - k * 0.62, k * 1.24, k * 1.24) }

  draw(c, it, ts) {
    const p = this.pos(it), z = this.cam.z, ga = c.globalAlpha
    // off-screen items cost nothing
    const rad = Math.hypot(p.w || 100, p.h || 100) + (p.r || 0) * 2 + 200, [sx, sy] = this.toScreen(p.x, p.y); if (sx < -rad * z || sy < -rad * z || sx > this.w + rad * z || sy > this.h + rad * z) return
    c.save()
    if (it.hidden) c.globalAlpha = ga * 0.45
    if (it.kind === 'template') { this.drawTemplate(c, p); c.restore(); return }
    c.translate(p.x, p.y)
    if (it.kind === 'token') this.drawToken(c, it, p, ts)
    else if (it.kind === 'pin') { const seen = S.isGm() || it.ref; c.globalAlpha *= seen ? 1 : 0.75; const k = Math.max(0.5, 0.9 / z); c.scale(k, k); c.fillStyle = it.color || '#ffbe3d'; c.beginPath(); c.arc(0, -26, 17, Math.PI * 0.83, Math.PI * 0.17); c.lineTo(0, 0); c.closePath(); c.fill(); c.strokeStyle = 'rgba(12,26,31,.8)'; c.lineWidth = 2; c.stroke(); const m = image2(it.icon || 'BookOpen', '#14252b'); if (m.ok) c.drawImage(m.c, -10, -36, 20, 20); if (it.name) { c.font = '600 14px "Instrument Sans Variable",sans-serif'; c.textAlign = 'center'; this.label(c, it.name, 0, 14) } }
    else {
      c.rotate((p.rot || 0) * D2R); c.scale(it.flipX ? -1 : 1, it.flipY ? -1 : 1); c.globalAlpha *= it.alpha ?? 1
      if (it.kind === 'image') { const m = image(it.img); if (m?.ok) { if (m.video) this.hasVideo = true; c.imageSmoothingQuality = this.smooth; c.drawImage(level(m, p.w * z * this.px), -p.w / 2, -p.h / 2, p.w, p.h) } else { c.fillStyle = 'rgba(147,174,176,.18)'; c.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); if (m?.bad) { c.fillStyle = '#93aeb0'; c.font = '16px sans-serif'; c.textAlign = 'center'; c.fillText(t('Bild fehlt|Image missing'), 0, 0) } } }
      else if (it.kind === 'shape') this.drawShape(c, it, p.w / (it.bw || p.w || 1), p.h / (it.bh || p.h || 1))
      else if (it.kind === 'text') { const lh = it.size * 1.25, ls = String(it.text).split('\n'); if (it.bg) { c.fillStyle = it.bg; c.beginPath(); c.roundRect(-p.w / 2 - 8, -p.h / 2 - 4, p.w + 16, p.h + 8, 6); c.fill() } c.font = `600 ${it.size}px "Bricolage Grotesque Variable",sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round'; ls.forEach((l, i) => { const y = (i - (ls.length - 1) / 2) * lh; if (!it.bg) { c.strokeStyle = 'rgba(8,18,22,.75)'; c.lineWidth = it.size / 7; c.strokeText(l, 0, y) } c.fillStyle = it.color; c.fillText(l, 0, y) }) }
    }
    c.restore()
  }
  drawShape(c, it, kx = 1, ky = 1) {
    const q = it.pts.map(([x, y]) => [x * kx, y * ky]); c.lineCap = c.lineJoin = 'round'; c.strokeStyle = it.color; c.lineWidth = it.width; if (it.dash) c.setLineDash([it.width * 3, it.width * 2.5]); c.beginPath()
    const [a, b] = [q[0], q.at(-1)]
    if (it.shape === 'rect') c.rect(a[0], a[1], b[0] - a[0], b[1] - a[1])
    else if (it.shape === 'ellipse') c.ellipse((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.abs(b[0] - a[0]) / 2, Math.abs(b[1] - a[1]) / 2, 0, 0, TAU)
    else if (it.shape === 'free' && q.length > 2) { c.moveTo(...q[0]); for (let i = 1; i < q.length - 1; i++) c.quadraticCurveTo(...q[i], (q[i][0] + q[i + 1][0]) / 2, (q[i][1] + q[i + 1][1]) / 2); c.lineTo(...b) }
    else { q.forEach((p, i) => (i ? c.lineTo(...p) : c.moveTo(...p))); if (it.shape === 'poly') c.closePath() }
    if (it.fill && !['free', 'line', 'arrow'].includes(it.shape)) { c.fillStyle = it.fill; c.fill() }
    if (it.width > 0) c.stroke()
    if (it.shape === 'arrow') { const p = q.at(-2), an = Math.atan2(b[1] - p[1], b[0] - p[0]), l = 10 + it.width * 3; c.setLineDash([]); c.beginPath(); c.moveTo(...b); c.lineTo(b[0] - l * Math.cos(an - 0.45), b[1] - l * Math.sin(an - 0.45)); c.moveTo(...b); c.lineTo(b[0] - l * Math.cos(an + 0.45), b[1] - l * Math.sin(an + 0.45)); c.stroke() }
  }
  tplPath(c, p) {
    const a = (p.ang || 0) * D2R, r = p.r, w = (p.width || 1) * this.grid.size; c.beginPath()
    if (p.shape === 'circle') c.arc(p.x, p.y, r, 0, TAU)
    else if (p.shape === 'cone') { const h = (p.angle || 53) * D2R / 2; c.moveTo(p.x, p.y); c.arc(p.x, p.y, r, a - h, a + h); c.closePath() }
    else if (p.shape === 'square') c.rect(p.x - r, p.y - r, r * 2, r * 2)
    else { const nx = -Math.sin(a) * w / 2, ny = Math.cos(a) * w / 2, ex = Math.cos(a) * r, ey = Math.sin(a) * r; c.moveTo(p.x + nx, p.y + ny); c.lineTo(p.x + ex + nx, p.y + ey + ny); c.lineTo(p.x + ex - nx, p.y + ey - ny); c.lineTo(p.x - nx, p.y - ny); c.closePath() }
  }
  /** Cells whose centre a template covers, as one path. */
  cellsOf(p) {
    const g = this.grid, key = [p.shape, p.x, p.y, p.r, p.ang, p.angle, p.width, g.type, g.size, g.ox, g.oy].join(); let path = this.tplCells.get(key); if (path) return path
    if (this.tplCells.size > 80) this.tplCells.clear(); this.tplCells.set(key, path = new Path2D())
    const x = this.probe ||= mk()[1]; this.tplPath(x, p); const x0 = p.x - p.r * 1.5 - g.size, y0 = p.y - p.r * 1.5 - g.size, n = Math.ceil((p.r * 3 + g.size * 2) / g.size), seen = new Set()
    if (n < 90) for (let i = 0; i <= n * 1.2; i++) for (let j = 0; j <= n * 1.2; j++) { const [a, b] = snap(g, x0 + i * g.size * 0.95, y0 + j * g.size * 0.85), k = Math.round(a) + ',' + Math.round(b); if (seen.has(k)) continue; seen.add(k); if (!x.isPointInPath(a, b)) continue; if (isHex(g)) { const R = g.size / R3, a0 = g.type === 'hexr' ? 30 : 0; for (let h = 0; h < 6; h++) { const t = (a0 + h * 60) * D2R; h ? path.lineTo(a + R * Math.cos(t), b + R * Math.sin(t)) : path.moveTo(a + R * Math.cos(t), b + R * Math.sin(t)) } path.closePath() } else path.rect(a - g.size / 2, b - g.size / 2, g.size, g.size) }
    return path
  }
  drawTemplate(c, p) {
    const g = this.grid
    if (g.type !== 'none') { c.fillStyle = hexA(p.color, 0.22); c.fill(this.cellsOf(p)) }
    this.tplPath(c, p); c.fillStyle = hexA(p.color, 0.16); c.fill(); c.strokeStyle = p.color; c.lineWidth = 2.5 / this.cam.z; c.stroke()
    const cells = p.r / g.size; c.font = `600 ${13 / this.cam.z}px "Instrument Sans Variable",sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'
    this.label(c, this.unit(p.shape === 'square' ? cells * 2 : cells) + (p.shape === 'circle' ? t(' Radius| radius') : ''), p.x + (p.shape === 'circle' || p.shape === 'square' ? 0 : Math.cos((p.ang || 0) * D2R) * p.r / 2), p.y + (p.shape === 'circle' || p.shape === 'square' ? 0 : Math.sin((p.ang || 0) * D2R) * p.r / 2), 1 / this.cam.z)
  }
  label(c, s, x, y, k = 1) { c.textBaseline = 'middle'; const w = c.measureText(s).width, h = parseFloat(/([\d.]+)px/.exec(c.font)[1]) * 1.45; const al = c.textAlign, x0 = al === 'center' ? x - w / 2 : x; c.fillStyle = 'rgba(12,26,31,.82)'; c.beginPath(); c.roundRect(x0 - 5 * k, y - h / 2, w + 10 * k, h, 4 * k); c.fill(); c.fillStyle = '#eaf0ea'; c.fillText(s, x, y + 0.5 * k) }
  drawToken(c, it, p, ts) {
    const w = p.w, h = p.h, r = Math.max(w, h) / 2, g = this.grid.size, z = this.cam.z
    for (const a of it.auras || []) if (a?.r > 0 && (a.vis !== false || S.mine(it))) { c.fillStyle = hexA(a.color, 0.16); c.strokeStyle = hexA(a.color, 0.7); c.lineWidth = 2 / z; c.beginPath(); const R = a.r * g + (a.sq ? 0 : r); if (a.sq) c.rect(-w / 2 - R, -h / 2 - R, w + 2 * R, h + 2 * R); else c.arc(0, 0, R, 0, TAU); c.fill(); c.stroke() }
    const cb = S.combat(); if (cb?.on && cb.entries[cb.turn]?.ref === it.id) { c.strokeStyle = '#ffbe3d'; c.lineWidth = 4; c.setLineDash([r * 0.5, r * 0.28]); c.lineDashOffset = -ts / 40; c.beginPath(); c.arc(0, 0, r + 6, 0, TAU); c.stroke(); c.setLineDash([]) }
    c.save(); c.rotate((p.rot || 0) * D2R); c.scale(it.flipX ? -1 : 1, it.flipY ? -1 : 1)
    const m = image(it.img), round = it.frame !== 'none'
    if (round) { const sw = w / 2 + 8, sh = h / 2 + 8; c.drawImage(shadow(), -sw, -sh + 3, sw * 2, sh * 2); c.fillStyle = '#24404a'; c.beginPath(); c.ellipse(0, 0, w / 2, h / 2, 0, 0, TAU); c.fill(); c.save(); c.beginPath(); c.ellipse(0, 0, w / 2 - 1, h / 2 - 1, 0, 0, TAU); c.clip() }
    if (m?.ok) { if (m.video) this.hasVideo = true; c.imageSmoothingQuality = this.smooth; if (round) { const k = Math.max(w / m.w, h / m.h), iw = m.w * k, ih = m.h * k; c.drawImage(level(m, iw * z * this.px), -iw / 2, m.h > m.w * 1.15 ? -h / 2 : -ih / 2, iw, ih) } else { const k = Math.min(w / m.w, h / m.h); c.drawImage(level(m, m.w * k * z * this.px), -m.w * k / 2, -m.h * k / 2, m.w * k, m.h * k) } }
    if (it.tint) { c.fillStyle = hexA(it.tint, 0.4); c.beginPath(); c.ellipse(0, 0, w / 2, h / 2, 0, 0, TAU); c.fill() }
    if (round) { c.restore(); c.strokeStyle = it.ring || '#eaf0ea'; c.lineWidth = Math.max(2, r * 0.07); c.beginPath(); c.ellipse(0, 0, w / 2 - c.lineWidth / 2, h / 2 - c.lineWidth / 2, 0, 0, TAU); c.stroke() }
    if (it.nose) { c.fillStyle = it.ring || '#eaf0ea'; c.beginPath(); c.moveTo(-r * 0.2, -h / 2 + 1); c.lineTo(0, -h / 2 - r * 0.24); c.lineTo(r * 0.2, -h / 2 + 1); c.fill() }
    c.restore()
    const st = it.status || {}; const ks = Object.keys(st)
    if (st.dead) { c.strokeStyle = 'rgba(229,96,77,.92)'; c.lineWidth = r * 0.16; c.lineCap = 'round'; c.beginPath(); const q = r * 0.62; c.moveTo(-q, -q); c.lineTo(q, q); c.moveTo(q, -q); c.lineTo(-q, q); c.stroke() }
    const sz = Math.max(16, Math.min(26, r * 0.62)); ks.filter(k => k !== 'dead').forEach((k, i) => { const s = statusOf(k); if (!s) return; const per = Math.max(1, Math.floor(h / sz)), x = w / 2 - sz * 0.35 - Math.floor(i / per) * sz, y = -h / 2 + sz * 0.5 + (i % per) * sz; c.fillStyle = 'rgba(12,26,31,.9)'; c.beginPath(); c.arc(x, y, sz / 2, 0, TAU); c.fill(); const m2 = image2(s[1], s[3]); if (m2.ok) c.drawImage(m2.c, x - sz * 0.33, y - sz * 0.33, sz * 0.66, sz * 0.66); if (st[k] > 0 && st[k] !== true) { c.fillStyle = '#fff'; c.font = `700 ${sz * 0.55}px "Instrument Sans Variable",sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(st[k], x + sz * 0.42, y + sz * 0.36) } })
    // the GM looks through the players' eyes: only what the server would send them
    const pv = S.isGm() && S.preview.peek() && !it.ctrl?.length && !S.get(it.charId)?.edit?.length, mine = S.mine(it) && !pv
    const BC = ['#58c777', '#5aa9ff', '#ffbe3d'], bars = (it.bars || []).map((b, i) => [b, i]).filter(([b]) => b && (b.p != null || b.m > 0) && (!pv || b.vis))
    let y = -h / 2 - 5
    for (const [b, i] of [...bars].reverse()) {
      const k = b.p ?? Math.max(0, Math.min(1, b.v / b.m)), base = Math.max(9, Math.min(20, r * 0.3)), fb = i ? base : Math.max(base, 9.5 / z) /* the first bar stays readable from afar */, num = b.p == null && (mine || b.vis === 'all') && fb * z >= 7.5 && fb * 0.58 * `${b.v}/${b.m}`.length <= w, bh = num ? fb * 1.25 : Math.max(5, r * 0.15), secret = S.isGm() && !pv && !b.vis; y -= bh + 2
      c.fillStyle = 'rgba(12,26,31,.85)'; c.beginPath(); c.roundRect(-w / 2, y, w, bh, bh / 2); c.fill()
      if (k > 0) { c.fillStyle = i === 0 ? (k > 0.5 ? BC[0] : k > 0.25 ? '#ffbe3d' : '#e5604d') : BC[i]; c.beginPath(); c.roundRect(-w / 2 + 1, y + 1, Math.max(bh - 2, (w - 2) * k), bh - 2, bh / 2); c.fill() }
      if (secret) { c.strokeStyle = '#b79bff'; c.lineWidth = 1.5; c.beginPath(); c.roundRect(-w / 2, y, w, bh, bh / 2); c.stroke() }
      if (num) { c.font = `700 ${fb}px "Instrument Sans Variable",sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = fb * 0.28; c.lineJoin = 'round'; c.strokeStyle = 'rgba(12,26,31,.9)'; c.strokeText(`${b.v}/${b.m}`, 0, y + bh / 2 + 0.5); c.fillStyle = '#fff'; c.fillText(`${b.v}/${b.m}`, 0, y + bh / 2 + 0.5); c.textBaseline = 'alphabetic' }
    }
    if (it.name && (it.showName || mine)) { const fs = Math.max(11 / Math.min(1, z * 1.2), Math.min(16, g * 0.2)); c.globalAlpha *= it.showName ? 1 : 0.7; c.font = `600 ${fs}px "Instrument Sans Variable",sans-serif`; c.textAlign = 'center'; this.label(c, it.name, 0, h / 2 + fs * 0.95) }
    if (it.elev) { c.font = `700 ${Math.max(12, r * 0.36)}px "Instrument Sans Variable",sans-serif`; c.textAlign = 'center'; this.label(c, (it.elev > 0 ? '▲' : '▼') + Math.abs(it.elev), -w / 2, -h / 2 + 8) }
  }
  drawWeather(c, w, ts) {
    const W = this.w, H = this.h, n = { rain: 260, snow: 170, embers: 70, fog: 14, leaves: 45 }[w] || 0, P = this.particles
    if (this.wKind !== w || P.length !== n) { P.length = 0; for (let i = 0; i < n; i++) P.push([Math.random(), Math.random(), 0.5 + Math.random(), Math.random() * TAU]); this.wKind = w }
    c.save(); c.setTransform(this.px, 0, 0, this.px, 0, 0); const px = this.cam.x * this.cam.z, py = this.cam.y * this.cam.z, m = (a, b) => ((a % b) + b) % b, T = ts / 1000
    const [sx, sy] = this.toScreen(0, 0), s = this.scene; c.beginPath(); c.rect(sx, sy, s.w * this.cam.z, s.h * this.cam.z); c.clip()
    if (w === 'rain') { c.strokeStyle = 'rgba(190,220,235,.38)'; c.lineWidth = 1.2; c.beginPath(); for (const p of P) { const x = m(p[0] * W + T * 90 * p[2] - px, W), y = m(p[1] * H + T * 950 * p[2] - py, H); c.moveTo(x, y); c.lineTo(x + 2.5, y + 20 * p[2]) } c.stroke() }
    else if (w === 'fog') for (const p of P) { const x = m(p[0] * (W + 700) + T * 14 * p[2] - px, W + 700) - 350, y = m(p[1] * (H + 500) - py, H + 500) - 250, r = 260 * p[2], g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, 'rgba(205,218,222,.2)'); g.addColorStop(1, 'rgba(205,218,222,0)'); c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2) }
    else for (const p of P) { const up = w === 'embers', x = m(p[0] * W + Math.sin(T * p[2] + p[3]) * 34 - px, W), y = m(p[1] * H + (up ? -1 : 1) * T * (w === 'snow' ? 55 : up ? 60 : 45) * p[2] - py, H); if (w === 'leaves') { c.save(); c.translate(x, y); c.rotate(T * p[2] + p[3]); c.fillStyle = ['#c9803a', '#b0532e', '#a98a35'][Math.floor(p[3]) % 3]; c.beginPath(); c.ellipse(0, 0, 6 * p[2], 3 * p[2], 0, 0, TAU); c.fill(); c.restore() } else { c.fillStyle = up ? `rgba(255,${130 + 70 * p[2]},60,${0.45 + 0.4 * Math.sin(T * 3 + p[3])})` : 'rgba(255,255,255,.8)'; c.beginPath(); c.arc(x, y, (up ? 1.6 : 2.2) * p[2], 0, TAU); c.fill() } }
    c.restore()
  }
  corners(p) { const w = p.w / 2, h = p.h / 2, a = (p.rot || 0) * D2R, C = Math.cos(a), N = Math.sin(a); return [[-w, -h], [w, -h], [w, h], [-w, h]].map(([x, y]) => [p.x + x * C - y * N, p.y + x * N + y * C]) }
  handles(it) { const p = this.pos(it), z = this.cam.z, c = this.corners(p), a = ((p.rot || 0) - 90) * D2R, o = p.h / 2 + 24 / z; return { size: c[2], rot: [p.x + Math.cos(a) * o, p.y + Math.sin(a) * o] } }
  overlay(c, ts) {
    const z = this.cam.z, g = this.grid.size, sel = S.sel.peek().map(S.get).filter(i => i && i.sceneId === S.sceneId.peek())
    c.lineJoin = 'round'
    for (const i of sel) { if (i.w && i.kind !== 'wall') { const p = this.pos(i); pathOf(c, this.corners(p)); c.strokeStyle = '#ffbe3d'; c.lineWidth = 2 / z; c.stroke() } if (i.kind === 'template' || i.kind === 'pin') { const p = this.pos(i); c.strokeStyle = '#fff'; c.lineWidth = 2 / z; c.beginPath(); c.arc(p.x, p.y, 7 / z, 0, TAU); c.stroke() } }
    if (sel.length === 1 && sel[0].w && !['wall', 'light'].includes(sel[0].kind) && S.mine(sel[0]) && !sel[0].locked && S.tool.peek() === 'select') { const h = this.handles(sel[0]); c.fillStyle = '#12252c'; c.strokeStyle = '#ffbe3d'; c.lineWidth = 2 / z; c.beginPath(); c.rect(h.size[0] - 5 / z, h.size[1] - 5 / z, 10 / z, 10 / z); c.fill(); c.stroke(); c.beginPath(); c.arc(...h.rot, 6 / z, 0, TAU); c.fill(); c.stroke() }
    const a = this.act
    if (a) {
      c.save(); c.lineWidth = 2 / z; c.strokeStyle = '#ffbe3d'; c.fillStyle = 'rgba(255,190,61,.12)'
      if (a.t === 'box') { c.beginPath(); c.rect(a.x0, a.y0, a.x - a.x0, a.y - a.y0); c.fill(); c.setLineDash([6 / z, 5 / z]); c.stroke() }
      if (a.t === 'align') { c.beginPath(); c.rect(a.x0, a.y0, a.x - a.x0, a.y - a.y0); c.fill(); c.stroke(); c.font = `600 ${13 / z}px "Instrument Sans Variable",sans-serif`; c.textAlign = 'center'; this.label(c, `${Math.round(Math.abs(a.x - a.x0))} × ${Math.round(Math.abs(a.y - a.y0))} px`, (a.x + a.x0) / 2, a.y + 16 / z, 1 / z) }
      if (a.t === 'draw' && a.pts.length) this.drawShape(c, { ...opts.draw.value, pts: a.cur ? [...a.pts, a.cur] : a.pts, shape: opts.draw.value.shape === 'poly' ? 'line' : opts.draw.value.shape })
      if (a.t === 'wall') { const p = a.cur ? [...a.pts, a.cur] : a.pts; if (opts.wall.value.shape === 'rect' && p.length > 1) { c.beginPath(); c.rect(...p[0], p[1][0] - p[0][0], p[1][1] - p[0][1]) } else pathOf(c, p, false); c.lineWidth = 3.5 / z; c.strokeStyle = '#ff4f6d'; c.stroke() }
      if (a.t === 'fogpoly') { pathOf(c, a.cur ? [...a.pts, a.cur] : a.pts); c.fill(); c.stroke() }
      if (a.t === 'tpl' && a.p.r > 2) this.drawTemplate(c, a.p)
      c.restore()
    }
    if (a?.t === 'move' && a.lead?.kind === 'token' && a.moved) this.drawPath(c, [...a.path, [this.pos(a.lead).x, this.pos(a.lead).y]], a.bad ? '#e5604d' : '#ffbe3d')
    if (a?.t === 'ruler') this.drawPath(c, [...a.pts, a.cur], S.members.value.find(m => m.id === S.me.value?.id)?.color || '#ffbe3d')
    for (const [u, r] of this.rulers) { const m = S.members.value.find(x => x.id === u); this.drawPath(c, r, m?.color || '#fff', m?.name) }
    const n = performance.now(); this.pings = this.pings.filter(p => n - p.at < 2200)
    for (const p of this.pings) { const k = (n - p.at) / 2200; for (const o of [0, 0.33, 0.66]) { const q = (k * 2 + o) % 1; c.strokeStyle = hexA(p.c, (1 - q) * (1 - k * k)); c.lineWidth = 4 / z; c.beginPath(); c.arc(p.x, p.y, (8 + q * 60) / z, 0, TAU); c.stroke() } c.fillStyle = hexA(p.c, 1 - k * k); c.beginPath(); c.arc(p.x, p.y, 7 / z, 0, TAU); c.fill() }
    for (const [u, l] of this.lasers) { const keep = l.filter(p => n - p[2] < 900); keep.length ? this.lasers.set(u, keep) : this.lasers.delete(u); const col = S.members.value.find(m => m.id === u)?.color || '#ff4f6d'; for (let i = 1; i < keep.length; i++) { if (keep[i][3]) continue; c.strokeStyle = hexA(col, 1 - (n - keep[i][2]) / 900); c.lineWidth = 5 / z; c.lineCap = 'round'; c.beginPath(); c.moveTo(keep[i - 1][0], keep[i - 1][1]); c.lineTo(keep[i][0], keep[i][1]); c.stroke() } }
    for (const [u, k] of this.cursors) { if (n - k.at > 6000) { this.cursors.delete(u); continue } const m = S.members.value.find(x => x.id === u); if (!m) continue; c.save(); c.translate(k.x, k.y); c.scale(1 / z, 1 / z); c.fillStyle = m.color; c.strokeStyle = '#0c1a1f'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(0, 0); c.lineTo(4, 15); c.lineTo(8, 9); c.lineTo(15, 8); c.closePath(); c.fill(); c.stroke(); c.font = '600 11px "Instrument Sans Variable",sans-serif'; c.textAlign = 'left'; this.label(c, m.name, 16, 18); c.restore() }
    for (const [id, r] of this.remote) if (n - r.at > 1500) this.remote.delete(id)
    if (S.tool.peek() === 'fog' && opts.fog.value.shape === 'brush' && this.mouse) { c.strokeStyle = '#fff'; c.lineWidth = 1.5 / z; c.beginPath(); c.arc(...this.mouse, opts.fog.value.size / 2, 0, TAU); c.stroke() }
  }
  drawPath(c, p, col, who) {
    if (p.length < 2) return; const z = this.cam.z; c.save(); c.lineCap = c.lineJoin = 'round'; for (const [w, s] of [[6, 'rgba(12,26,31,.7)'], [3, col]]) { c.lineWidth = w / z; c.strokeStyle = s; pathOf(c, p, false); c.stroke() }
    for (const [x, y] of p) { c.fillStyle = col; c.beginPath(); c.arc(x, y, 5 / z, 0, TAU); c.fill() }
    const cells = this.dist(p); c.font = `600 ${14 / z}px "Instrument Sans Variable",sans-serif`; c.textAlign = 'left'; this.label(c, `${who ? who + ': ' : ''}${this.unit(cells)}${this.grid.type === 'none' ? '' : ` (${(Math.round(cells * 10) / 10).toLocaleString(lang.peek())})`}`, p.at(-1)[0] + 14 / z, p.at(-1)[1] - 16 / z, 1 / z); c.restore()
  }

  /* --------------------------------------------------------------- hit */
  hitTest(x, y, all) {
    const z = this.cam.z, gm = S.isGm(), tl = S.tool.peek(), its = [...this.items()].reverse()
    const inside = (i) => { const p = this.pos(i), a = -(p.rot || 0) * D2R, dx = x - p.x, dy = y - p.y, lx = dx * Math.cos(a) - dy * Math.sin(a), ly = dx * Math.sin(a) + dy * Math.cos(a); const pad = i.kind === 'shape' ? 6 / z : 0
      if (i.kind === 'template') { this.ctx.save(); this.world(this.ctx, 1); this.tplPath(this.ctx, p); const [sx, sy] = this.toScreen(x, y); const r = this.ctx.isPointInPath(sx, sy); this.ctx.restore(); return r }
      if (i.kind === 'pin') return Math.abs(dx) < 18 * Math.max(0.5, 0.9 / z) && dy < 4 / z && dy > -46 * Math.max(0.5, 0.9 / z)
      if (Math.abs(lx) > p.w / 2 + pad || Math.abs(ly) > p.h / 2 + pad) return false
      if (i.kind === 'shape' && !i.fill) { const kx = p.w / (i.bw || 1), ky = p.h / (i.bh || 1), tol = (i.width || 1) / 2 + 7 / z; let q = i.pts.map(([a, b]) => [a * kx, b * ky]); if (i.shape === 'rect') { const [A, B] = [q[0], q.at(-1)]; q = [A, [B[0], A[1]], B, [A[0], B[1]], A] } else if (i.shape === 'ellipse') return true; else if (i.shape === 'poly') q = [...q, q[0]]; return q.some((a, n) => n && segDist(lx, ly, ...q[n - 1], ...a) < tol) }
      if (i.kind === 'token' && i.frame !== 'none') return (lx / (p.w / 2)) ** 2 + (ly / (p.h / 2)) ** 2 <= 1.05
      return true }
    if (tl === 'wall' && gm) return its.find(i => i.kind === 'wall' && i.pts.some((a, n) => n && segDist(x, y, ...i.pts[n - 1], ...a) < 8 / z))
    if (tl === 'light' && gm) return its.find(i => i.kind === 'light' && Math.hypot(x - i.x, y - i.y) < 16 / z)
    const rank = (i) => (i.kind === 'pin' ? 0 : i.kind === 'token' ? 1 : 2)
    return its.filter(i => i.kind !== 'wall' && i.kind !== 'light' && (gm ? (all || (i.layer || 'token') === S.gmLayer.peek() || i.kind === 'pin') : i.layer !== 'map' && i.layer !== 'fg') && inside(i) && (gm || i.mine || this.canSee(i.x, i.y))).sort((a, b) => rank(a) - rank(b))[0]
  }
  doorHit(x, y) { const z = this.cam.z; return this.items().find(i => { if (i.kind !== 'wall' || !i.door) return false; const [a, b] = this.doorAt(i); return Math.hypot(x - a, y - b) < 15 / z && (S.isGm() || i.door !== 'secret' && this.doorSeen(i)) }) }

  /* ---------------------------------------------------------- pointers */
  cursor() { const t = S.tool.peek(); this.cv.style.cursor = this.space || t === 'pan' ? 'grab' : t === 'select' ? 'default' : t === 'text' ? 'text' : 'crosshair' }
  cancel() { this.act = null; this.live.clear(); measured.value = null; if (this.ruling) { this.ruling = false; S.send({ t: 'ruler', r: null }) } this.dirty() }
  sn(e, x, y, div) { return e.altKey || this.grid.snap === false ? [x, y] : snapPoint(this.grid, x, y, div) }
  down(e) {
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur()
    try { this.cv.setPointerCapture(e.pointerId) } catch {}
    this.ptrs.set(e.pointerId, [e.offsetX, e.offsetY]); this.camAnim = null; S.menu.value = null; if (!this.scene) return
    const [x, y] = this.toWorld(e.offsetX, e.offsetY), tl = S.tool.peek(), touch = e.pointerType === 'touch'
    if (this.ptrs.size === 2) { this.cancel(); clearTimeout(this.hold); const [a, b] = [...this.ptrs.values()]; this.pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] }; return }
    this.start = [e.offsetX, e.offsetY]
    if (e.button === 2 && this.act?.t === 'ruler') { this.act.pts.push(this.act.cur); return }
    if (e.button === 2 && this.act?.t === 'move') { const p = this.pos(this.act.lead); this.act.path.push([p.x, p.y]); return }
    if (e.button === 1 || e.button === 2 || this.space || tl === 'pan') { this.act = { t: 'pan', b: e.button, sx: e.offsetX, sy: e.offsetY, cx: this.cam.x, cy: this.cam.y }; this.cv.style.cursor = 'grabbing'; return }
    // long press: ping (mouse) or menu (touch)
    clearTimeout(this.hold); if (tl === 'select') this.hold = setTimeout(() => { if (this.act?.moved || !this.act) return; const hit = this.hitTest(x, y); if (touch && hit) this.menuAt(this.start[0], this.start[1]); else { this.ping(x, y, e.shiftKey) } this.act = null; this.live.clear() }, 550)
    if (tl === 'select' || ((tl === 'wall' || tl === 'light') && !this.act)) {
      const dr = this.doorHit(x, y); if (dr && tl === 'select') { clearTimeout(this.hold); S.send({ t: 'door', id: dr.id }); return }
      const one = S.sel.peek().length === 1 && S.get(S.sel.peek()[0])
      if (one && one.w && tl === 'select' && S.mine(one) && !one.locked) { const h = this.handles(one), k = (touch ? 20 : 11) / this.cam.z; for (const n of ['rot', 'size']) if (Math.hypot(x - h[n][0], y - h[n][1]) < k) { this.act = { t: n, it: one, x0: x, y0: y, moved: true }; return } }
      if (tl === 'wall' && opts.wall.peek().shape === 'pick' && one?.kind === 'wall') { const n = one.pts.findIndex(p => Math.hypot(p[0] - x, p[1] - y) < 9 / this.cam.z); if (n >= 0) { this.act = { t: 'node', it: one, n }; return } }
      const picking = tl !== 'wall' || opts.wall.peek().shape === 'pick'
      const hit = picking && this.hitTest(x, y)
      if (hit) {
        const cur = S.sel.peek()
        if (e.shiftKey) { S.sel.value = cur.includes(hit.id) ? cur.filter(i => i !== hit.id) : [...cur, hit.id]; return }
        if (!cur.includes(hit.id)) S.sel.value = hit.group ? this.items().filter(i => i.group === hit.group).map(i => i.id) : [hit.id]
        const mv = S.sel.peek().map(S.get).filter(i => i && S.mine(i) && !i.locked)
        this.act = { t: mv.includes(hit) ? 'move' : 'none', lead: hit, its: mv, x0: x, y0: y, path: [[hit.x, hit.y]] }; return
      }
      if (tl === 'select' || (tl === 'wall' && picking)) { if (!e.shiftKey) S.sel.value = []; this.act = touch ? { t: 'pan', b: 0, sx: e.offsetX, sy: e.offsetY, cx: this.cam.x, cy: this.cam.y } : { t: 'box', x0: x, y0: y, x, y }; return }
      S.sel.value = []
    }
    const O = opts
    switch (tl) {
      case 'draw': { const sh = O.draw.value.shape, p = sh === 'free' ? [x, y] : this.sn(e, x, y); if (sh === 'poly') { if (this.act?.t === 'draw') this.act.pts.push(p); else this.act = { t: 'draw', pts: [p] } } else this.act = { t: 'draw', pts: [p], drag: true }; break }
      case 'text': e.preventDefault(); editing.value = { x, y, text: '', ...O.text.value }; break
      case 'measure': { const p = this.sn(e, ...snap(this.grid, x, y)); this.act = { t: 'ruler', pts: [e.altKey ? [x, y] : snap(this.grid, x, y)], cur: p }; this.ruling = true; break }
      case 'template': { const p = this.sn(e, x, y); this.act = { t: 'tpl', p: { ...O.tpl.value, x: p[0], y: p[1], r: 0, ang: 0 } }; break }
      case 'fog': { const f = O.fog.value; if (f.shape === 'poly') { const p = this.sn(e, x, y); if (this.act?.t === 'fogpoly') this.act.pts.push(p); else this.act = { t: 'fogpoly', pts: [p] } } else { const p = f.shape === 'brush' ? [x, y] : this.sn(e, x, y); this.act = { t: 'fog', p0: p, fog: { m: f.mode, s: f.shape, w: f.size, p: f.shape === 'brush' ? [p] : [p, p] } } } break }
      case 'wall': { const p = this.sn(e, x, y); if (O.wall.value.shape === 'rect') this.act = { t: 'wall', pts: [p], cur: p, drag: true }; else if (this.act?.t === 'wall') { this.act.pts.push(p); if (O.wall.value.kind !== 'wall' && this.act.pts.length === 2) this.finish() } else this.act = { t: 'wall', pts: [p] }; break }
      case 'light': { const p = this.sn(e, x, y); const { bright, dim, color, angle, flicker } = O.light.value; S.sel.value = [S.add({ type: 'item', kind: 'light', sceneId: S.sceneId.value, layer: 'light', x: p[0], y: p[1], light: { bright, dim, color, angle, flicker } })]; break }
      case 'ping': this.act = { t: 'laser', b: [], moved: false }; this.lz = [x, y]; break
      case 'pin': S.sel.value = [S.add({ type: 'item', kind: 'pin', sceneId: S.sceneId.value, layer: 'gm', x, y, name: '', z: this.top() })]; S.tool.value = 'select'; S.emit('pinNew', S.sel.value[0]); break
      case 'monster': S.emit('monsterAt', { x, y }); break
      case 'align': this.act = { t: 'align', x0: x, y0: y, x, y }; break
    }
    this.dirty()
  }
  move(e) {
    const [x, y] = this.toWorld(e.offsetX, e.offsetY); this.mouse = [x, y]
    if (this.ptrs.has(e.pointerId)) this.ptrs.set(e.pointerId, [e.offsetX, e.offsetY])
    if (this.pinch && this.ptrs.size === 2) { const [a, b] = [...this.ptrs.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; this.cam.x -= (m[0] - this.pinch.m[0]) / this.cam.z; this.cam.y -= (m[1] - this.pinch.m[1]) / this.cam.z; this.zoomAt(...m, d / this.pinch.d); this.pinch = { d, m }; return }
    if (e.pointerType === 'mouse' && S.game.peek()?.showCursors !== false && this.scene) this.sendCur(x, y)
    const a = this.act
    if (!a) { if (S.tool.peek() === 'fog') this.dirty(); if (S.tool.peek() === 'select' && e.pointerType === 'mouse' && !this.space) this.cv.style.cursor = this.doorHit(x, y) || this.hitTest(x, y) ? 'pointer' : 'default'; return }
    if (!a.moved && this.start && Math.hypot(e.offsetX - this.start[0], e.offsetY - this.start[1]) > (e.pointerType === 'touch' ? 9 : 4)) { a.moved = true; clearTimeout(this.hold) }
    switch (a.t) {
      case 'pan': if (a.moved) { this.cam.x = a.cx - (e.offsetX - a.sx) / this.cam.z; this.cam.y = a.cy - (e.offsetY - a.sy) / this.cam.z; this.dirty(true) } return
      case 'box': case 'align': a.x = x; a.y = y; break
      case 'move': {
        if (!a.moved) return
        const L = a.lead; let dx = x - a.x0, dy = y - a.y0
        if (L.kind === 'wall') { const p = this.sn(e, L.pts[0][0] + dx, L.pts[0][1] + dy); dx = p[0] - L.pts[0][0]; dy = p[1] - L.pts[0][1] }
        else { let nx = L.x + dx, ny = L.y + dy; if (!e.altKey && this.grid.snap !== false && (L.kind === 'token' || (L.kind === 'image' && L.layer !== 'map'))) [nx, ny] = snap(this.grid, nx, ny, L.w, L.h); else if (!e.altKey && (L.kind === 'template' || L.kind === 'light')) [nx, ny] = this.sn(e, nx, ny); dx = nx - L.x; dy = ny - L.y }
        for (const i of a.its) this.live.set(i.id, i.kind === 'wall' ? { ...i, pts: i.pts.map(([p, q]) => [p + dx, q + dy]) } : { ...i, x: i.x + dx, y: i.y + dy })
        a.bad = L.kind === 'token' && !S.isGm() && S.game.peek().wallsBlock && this.blocked([...a.path, [L.x + dx, L.y + dy]])
        this.sendDrag(a.its.filter(i => i.x != null).map(i => [i.id, Math.round(i.x + dx), Math.round(i.y + dy)])); S.cam.value++; break
      }
      case 'size': { const i = a.it, p = i, r = -(p.rot || 0) * D2R, cx = p.x, cy = p.y, lx = (x - cx) * Math.cos(r) - (y - cy) * Math.sin(r), ly = (x - cx) * Math.sin(r) + (y - cy) * Math.cos(r)
        // the opposite corner stays where it is
        let w = Math.max(8, lx + p.w / 2), h = Math.max(8, ly + p.h / 2); const s = this.grid.size
        if (!e.altKey && this.grid.snap !== false && i.kind !== 'shape' && i.kind !== 'text') { const q = i.kind === 'token' && w < s * 0.75 ? s / 2 : s; w = Math.max(q, Math.round(w / q) * q); h = Math.max(q, Math.round(h / q) * q) }
        if (i.kind === 'token') h = w; else if (e.shiftKey || i.kind === 'text' || (i.kind === 'image' && !e.ctrlKey && e.altKey)) h = w * p.h / p.w
        const ddx = (w - p.w) / 2, ddy = (h - p.h) / 2, R = (p.rot || 0) * D2R
        this.live.set(i.id, { ...i, w, h, x: cx + ddx * Math.cos(R) - ddy * Math.sin(R), y: cy + ddx * Math.sin(R) + ddy * Math.cos(R), ...(i.kind === 'text' ? { size: i.size * w / p.w } : {}) }); break }
      case 'rot': { let d = Math.atan2(y - a.it.y, x - a.it.x) / D2R + 90; if (!e.altKey) d = Math.round(d / 15) * 15; this.live.set(a.it.id, { ...a.it, rot: ((d % 360) + 360) % 360 }); break }
      case 'node': { const p = this.sn(e, x, y); this.live.set(a.it.id, { ...a.it, pts: a.it.pts.map((q, n) => (n === a.n ? p : q)) }); break }
      case 'draw': { const sh = opts.draw.value.shape; if (sh === 'free') { const l = a.pts.at(-1); if (Math.hypot(l[0] - x, l[1] - y) > 2 / this.cam.z) a.pts.push([x, y]) } else { const p = this.sn(e, x, y); if (sh === 'poly') a.cur = p; else if (e.shiftKey && (sh === 'rect' || sh === 'ellipse')) { const m = Math.max(Math.abs(p[0] - a.pts[0][0]), Math.abs(p[1] - a.pts[0][1])); a.pts[1] = [a.pts[0][0] + m * Math.sign(p[0] - a.pts[0][0]), a.pts[0][1] + m * Math.sign(p[1] - a.pts[0][1])] } else a.pts[1] = p } break }
      case 'ruler': a.cur = e.altKey ? [x, y] : snap(this.grid, x, y); this.sendRuler([...a.pts, a.cur].map(p => p.map(Math.round))); break
      case 'tpl': { const p = a.p, g = this.grid.size; let r = Math.hypot(x - p.x, y - p.y); if (!e.altKey) r = Math.round(r / (g / 2)) * (g / 2); p.r = r; p.ang = Math.atan2(y - p.y, x - p.x) / D2R; if (!e.altKey) p.ang = Math.round(p.ang / 5) * 5; break }
      case 'fog': { const f = a.fog; if (f.s === 'brush') { const l = f.p.at(-1); if (Math.hypot(l[0] - x, l[1] - y) > f.w / 8) f.p.push([x, y]) } else { const p = this.sn(e, x, y), o = a.p0; f.p = [[Math.min(o[0], p[0]), Math.min(o[1], p[1])], [Math.max(o[0], p[0]), Math.max(o[1], p[1])]] } break }
      case 'fogpoly': case 'wall': a.cur = this.sn(e, x, y); break
      case 'laser': { a.b.push([Math.round(x), Math.round(y)]); const l = this.lasers.get(S.me.value.id) || []; l.push([x, y, performance.now(), !a.moved && l.length]); this.lasers.set(S.me.value.id, l); if (a.b.length > 3) { S.send({ t: 'laser', p: a.b }); a.b = [a.b.at(-1)] } break }
    }
    this.dirty()
  }
  up(e, cancelled) {
    this.ptrs.delete(e.pointerId); clearTimeout(this.hold); if (this.pinch) { if (!this.ptrs.size) this.pinch = null; return }
    const a = this.act; if (!a) return
    if (cancelled) return this.cancel()
    const [x, y] = this.toWorld(e.offsetX, e.offsetY), sid = S.sceneId.value
    switch (a.t) {
      case 'pan': this.act = null; this.cursor(); if (a.b === 2 && !a.moved) this.menuAt(e.offsetX, e.offsetY); break
      case 'box': { this.act = null; const [x0, x1] = [Math.min(a.x0, x), Math.max(a.x0, x)], [y0, y1] = [Math.min(a.y0, y), Math.max(a.y0, y)]; if (a.moved) { const inB = (px, py) => px >= x0 && px <= x1 && py >= y0 && py <= y1, hit = this.items().filter(i => S.tool.peek() === 'wall' ? i.kind === 'wall' && i.pts.every(q => inB(...q)) : i.kind !== 'wall' && i.kind !== 'light' && (S.isGm() ? (i.layer || 'token') === S.gmLayer.peek() : i.mine || i.owner === S.me.value.id) && !i.locked && inB(i.x, i.y)).map(i => i.id); S.sel.value = e.shiftKey ? [...new Set([...S.sel.value, ...hit])] : hit } break }
      case 'align': this.act = null; if (a.moved) S.emit('aligned', { x: Math.min(a.x0, x), y: Math.min(a.y0, y), w: Math.abs(x - a.x0), h: Math.abs(y - a.y0) }); break
      case 'move': case 'size': case 'rot': case 'node': {
        if (e.button === 2) return
        const ops = []; const its = a.its || [a.it]
        if (a.bad) S.toast('Da ist eine Wand im Weg|A wall is in the way', 'bad')
        else for (const i of its) { const l = this.live.get(i.id); if (!l) continue; const p = {}; for (const k of ['x', 'y', 'w', 'h', 'rot', 'pts', 'size']) if (l[k] !== undefined && l[k] !== i[k]) p[k] = Array.isArray(l[k]) ? l[k] : Math.round(l[k] * 10) / 10; if (Object.keys(p).length) ops.push({ t: 'up', id: i.id, p }) }
        this.act = null; this.live.clear(); if (ops.length) S.commit(ops); S.cam.value++; break
      }
      case 'none': this.act = null; break
      case 'draw': if (a.drag) this.finish(); return
      case 'wall': if (a.drag) this.finish(); return
      case 'fogpoly': return
      case 'ruler': if (e.button === 2) return; this.act = null; this.ruling = false; setTimeout(() => S.send({ t: 'ruler', r: null }), 900); break
      case 'tpl': { this.act = null; const p = a.p; if (p.r > 4) S.sel.value = [S.add({ type: 'item', kind: 'template', sceneId: sid, layer: 'token', shape: p.shape, x: p.x, y: p.y, r: p.r, ang: p.ang, angle: p.angle, width: p.width, color: p.color, owner: S.me.value.id, z: -1 })]; S.tool.value = 'select'; break }
      case 'fog': this.act = null; this.addFog(a.fog); break
      case 'laser': this.act = null; if (!a.moved) this.ping(...this.lz, e.shiftKey); else if (a.b.length) S.send({ t: 'laser', p: a.b }); break
    }
    this.dirty()
  }
  addFog(f) { const r = p => p.map(q => q.map(v => Math.round(v))); if (f.s === 'brush') f.p = simplify(f.p, f.w / 30); else if (f.s !== 'poly' && (f.p[1][0] - f.p[0][0] < 3 || f.p[1][1] - f.p[0][1] < 3)) return; const cur = this.scene.fog || {}; S.up(this.scene.id, { fog: { base: 'closed', ...cur, on: true, shapes: [...(cur.shapes || []), { ...f, p: r(f.p) }] } }) }
  /** Close the polygon, wall or drawing in progress. */
  finish() {
    const a = this.act; if (!a) return; this.act = null; const sid = S.sceneId.value, rd = v => Math.round(v * 10) / 10
    if (a.t === 'draw') {
      const o = opts.draw.value; let p = o.shape === 'free' ? simplify(a.pts, 1.2 / this.cam.z) : a.pts; if (p.length < 2 || (o.shape === 'poly' && p.length < 3)) return this.dirty()
      const b = bbox(p); if (b.w + b.h < 3) return this.dirty(); const cx = b.x + b.w / 2, cy = b.y + b.h / 2, w = Math.max(1, b.w), h = Math.max(1, b.h)
      S.add({ type: 'item', kind: 'shape', sceneId: sid, layer: S.isGm() ? S.gmLayer.value : 'token', x: rd(cx), y: rd(cy), w, h, bw: w, bh: h, pts: p.map(([x, y]) => [rd(x - cx), rd(y - cy)]), ...o, rot: 0, owner: S.me.value.id, z: this.top() })
    } else if (a.t === 'fogpoly') { if (a.pts.length > 2) this.addFog({ m: opts.fog.value.mode, s: 'poly', p: a.pts }) }
    else if (a.t === 'wall') {
      const o = opts.wall.value, base = { type: 'item', kind: 'wall', sceneId: sid, layer: 'light', ...(o.kind === 'door' ? { door: 'door' } : o.kind === 'secret' ? { door: 'secret' } : o.kind === 'window' ? { noSight: true } : o.kind === 'curtain' ? { noMove: true } : {}) }
      let p = a.pts; if (o.shape === 'rect') { const [A, B] = [a.pts[0], a.cur]; if (Math.abs(A[0] - B[0]) < 4 || Math.abs(A[1] - B[1]) < 4) return this.dirty(); p = [A, [B[0], A[1]], B, [A[0], B[1]], A] }
      p = p.filter((q, i) => !i || Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) > 1); if (p.length < 2) return this.dirty(); S.add({ ...base, pts: p.map(q => q.map(rd)) })
    }
    this.dirty()
  }
  dbl(e) {
    const [x, y] = this.toWorld(e.offsetX, e.offsetY); if (this.act && ['draw', 'wall', 'fogpoly'].includes(this.act.t)) { this.act.pts.pop(); return this.finish() }
    if (S.tool.peek() !== 'select') return
    const i = this.hitTest(x, y); if (!i) return
    if (i.kind === 'token' && S.mine(i)) S.emit('open', i.charId && S.get(i.charId) ? { type: 'char', id: i.charId } : { type: 'token', id: i.id })
    else if (i.kind === 'pin') i.ref ? S.emit('openRef', i.ref) : S.isGm() && S.emit('pinNew', i.id)
    else if (i.kind === 'text' && S.mine(i)) editing.value = { ...i }
  }
  ping(x, y, pull) { this.onPing({ u: S.me.value.id, x, y }); S.send({ t: 'ping', x, y, pull: pull && S.isGm() }) }
  menuAt(sx, sy) { const [x, y] = this.toWorld(sx, sy), h = this.hitTest(x, y) || (S.isGm() && this.hitTest(x, y, true)); if (h && !S.sel.value.includes(h.id)) S.sel.value = [h.id]; const r = this.cv.getBoundingClientRect(); S.menu.value = { x: r.left + sx, y: r.top + sy, wx: x, wy: y, item: h?.id } }
  top() { return Math.max(0, ...this.items().map(i => i.z || 0)) + 1 }
  bottom() { return Math.min(0, ...this.items().map(i => i.z || 0)) - 1 }

  /* ---------------------------------------------------------- keyboard */
  key(e) {
    if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.target.isContentEditable || !this.scene) return
    const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey, sel = S.sel.value.map(S.get).filter(Boolean)
    if (e.code === 'Space') { this.space = true; this.cursor(); e.preventDefault(); return }
    if (k === 'escape') { if (this.act) this.cancel(); else if (S.menu.value) S.menu.value = null; else { S.sel.value = []; S.tool.value = 'select' } return }
    if (k === 'enter' && this.act) return this.finish()
    if (k === 'backspace' && this.act?.pts?.length > 1 && ['draw', 'wall', 'fogpoly'].includes(this.act.t)) { this.act.pts.pop(); return this.dirty() }
    if (mod) { if (k === 'z') { e.preventDefault(); e.shiftKey ? S.redo() : S.undo() } else if (k === 'y') { e.preventDefault(); S.redo() } else if (k === 'c' && !String(getSelection())) this.copy(); else if (k === 'x' && sel.length) { this.copy(); this.remove() } else if (k === 'v') this.paste(); else if (k === 'd') { e.preventDefault(); this.copy(); this.paste(true) } else if (k === 'a') { e.preventDefault(); S.sel.value = this.items().filter(i => i.kind !== 'wall' && i.kind !== 'light' && (S.isGm() ? (i.layer || 'token') === S.gmLayer.value : i.mine) && !i.locked).map(i => i.id) } return }
    if (k === 'delete' || k === 'backspace') return this.remove()
    if (k.startsWith('arrow')) { e.preventDefault(); const s = e.shiftKey ? 1 : this.grid.size, dx = k === 'arrowleft' ? -s : k === 'arrowright' ? s : 0, dy = k === 'arrowup' ? -s : k === 'arrowdown' ? s : 0; const mv = sel.filter(i => i.x != null && S.mine(i) && !i.locked); if (!mv.length) { this.cam.x += dx; this.cam.y += dy; return this.dirty(true) } const ops = []; for (const i of mv) { let nx = i.x + dx, ny = i.y + dy; if (isHex(this.grid) && !e.shiftKey) { const vx = Math.sign(dx), vy = Math.sign(dy); [nx, ny] = snap(this.grid, i.x + vx * this.grid.size * (this.grid.type === 'hexc' ? 0.87 : 1) + (vy && this.grid.type === 'hexr' ? 0.1 * this.grid.size : 0), i.y + vy * this.grid.size * (this.grid.type === 'hexr' ? 0.87 : 1) + (vx && this.grid.type === 'hexc' ? 0.1 * this.grid.size : 0)) } if (i.kind === 'token' && !S.isGm() && S.game.value.wallsBlock && this.blocked([[i.x, i.y], [nx, ny]])) continue; ops.push({ t: 'up', id: i.id, p: { x: nx, y: ny } }) } S.commit(ops); return }
    if (k === '+' || k === '=') return this.zoom(1.2); if (k === '-') return this.zoom(1 / 1.2); if (k === '0') return this.fit()
    if (k === 'q' && this.act?.t === 'ruler') return void this.act.pts.push(this.act.cur)
    if (k === 'q' && this.act?.t === 'move') { const p = this.pos(this.act.lead); return void this.act.path.push([p.x, p.y]) }
    if ((k === '[' || k === ']') && sel.length) { const mv = sel.filter(i => S.mine(i) && i.rot !== undefined || i.kind === 'token'); S.commit(mv.map(i => ({ t: 'up', id: i.id, p: { rot: (((i.rot || 0) + (k === ']' ? 15 : -15)) % 360 + 360) % 360 } }))); return }
    const map = { v: 'select', h: 'pan', d: 'draw', t: 'text', m: 'measure', a: 'template', p: 'ping', ...(S.isGm() ? { f: 'fog', w: 'wall', l: 'light', n: 'pin', g: 'monster' } : {}) }
    if (map[k]) S.tool.value = map[k]
    else if (k === 'c') { const own = this.items().find(i => i.kind === 'token' && (S.isGm() ? S.sel.value.includes(i.id) : i.mine)); own ? this.focus(own.x, own.y) : this.fit() }
  }
  remove() { const ok = S.sel.value.map(S.get).filter(i => i && S.mine(i) && !i.locked); if (ok.length) S.commit(ok.map(i => ({ t: 'del', id: i.id }))) }
  copy() { const c = S.sel.value.map(S.get).filter(i => i && S.mine(i)); if (c.length) this.clip = structuredClone(c) }
  paste(near) {
    if (!this.clip?.length) return; const g = this.grid.size, c = this.clip, at = near || !this.mouse ? null : this.mouse, f = c.find(i => i.x != null) || { x: c[0].pts[0][0], y: c[0].pts[0][1] }
    let dx = g, dy = 0; if (at) { const [x, y] = f.kind === 'token' ? snap(this.grid, ...at, f.w, f.h) : at; dx = x - f.x; dy = y - f.y } const ids = [], z = this.top()
    S.commit(c.map((i, n) => { const id = S.newId(); ids.push(id); const { mine, ...r } = i; const m = /^(.*?)(?: (\d+))?$/.exec(i.name || ''); return { t: 'new', d: { ...r, id, sceneId: S.sceneId.value, z: z + n, ...(i.pts && i.kind === 'wall' ? { pts: i.pts.map(([x, y]) => [x + dx, y + dy]) } : { x: i.x + dx, y: i.y + dy }), ...(i.kind === 'token' && !i.charId && i.name ? { name: this.nextName(m[1]) } : {}) } } })); S.sel.value = ids
  }
  nextName(b) { const ns = this.items().map(i => i.name).filter(n => n && (n === b || new RegExp('^' + b.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ' \\d+$').test(n))); return ns.length ? `${b} ${Math.max(1, ...ns.map(n => +/(\d+)$/.exec(n)?.[1] || 1)) + 1}` : b }
}
const icons = new Map()
function image2(n, c) { const k = n + c; let m = icons.get(k); if (!m) { m = { ok: false }; icons.set(k, m); const i = new Image(); i.onload = () => { m.c = scaled(i, 96, 96); m.ok = true; board?.dirty() }; i.src = iconUri(n, c, 2.2) } return m }

/* ----------------------------------------------- putting things on the map */
export function placeToken(ch, x, y, extra = {}) {
  const b = board, g = b.grid.size, tk = ch.token || {}, s = (tk.size || 1) * g, [px, py] = snap(b.grid, x, y, s, s)
  const linked = !tk.mook, sys = ch._bars || []
  return S.add({ type: 'item', kind: 'token', sceneId: S.sceneId.value, layer: S.isGm() ? (S.gmLayer.value === 'map' ? 'token' : S.gmLayer.value) : 'token', x: px, y: py, w: s, h: s, rot: 0, z: b.top(), img: tk.img || ch.img, name: linked ? ch.name : b.nextName(ch.name), showName: tk.showName ?? true, ring: tk.ring, frame: tk.frame, bars: sys.map(q => ({ v: q.v, m: q.m, vis: tk.barVis ?? 'pct', ...(linked ? { link: q.k, linkMax: q.mk } : {}) })), charId: ch.id, sight: tk.sight || { on: true, dark: 0 }, light: tk.light, status: {}, ...extra })
}
/** Put a saved monster on the map. Every one has its own hit points; the second of a kind gets a number. */
export function placeMonster(d, x, y) {
  const b = board, s = (d.size || 1) * b.grid.size, [px, py] = snap(b.grid, x, y, s, s); S.gmLayer.value = 'token'
  return S.add({ type: 'item', kind: 'token', sceneId: S.sceneId.value, layer: 'token', x: px, y: py, w: s, h: s, rot: 0, z: b.top(), img: d.img, name: b.nextName(d.name), showName: !!d.showName, desc: d.desc || '', showDesc: !!d.showDesc, frame: d.frame || 'circle', bars: d.hp > 0 ? [{ v: d.hp, m: d.hp, vis: d.vis || '' }] : [], hidden: !!d.hidden, sight: { on: false }, status: {} })
}
export async function placeImage(ref, x, y, meta = {}, layer) {
  const b = board, g = b.grid.size; layer ||= S.gmLayer.value
  let { w, h } = meta; if (!w) { const m = image(ref); for (let i = 0; i < 60 && !m?.ok; i++) await new Promise(r => setTimeout(r, 50)); w = m?.w || 280; h = m?.h || 280 }
  if (layer === 'map') { const k = meta.scale || 1; return S.add({ type: 'item', kind: 'image', sceneId: S.sceneId.value, layer, x, y, w: w * k, h: h * k, rot: 0, img: ref, z: b.top() }) }
  const [px, py] = snap(b.grid, x, y); return S.add({ type: 'item', kind: 'token', sceneId: S.sceneId.value, layer, x: px, y: py, w: g, h: g, rot: 0, img: ref, name: meta.name || '', showName: false, z: b.top(), bars: [], status: {}, frame: meta.frame })
}
