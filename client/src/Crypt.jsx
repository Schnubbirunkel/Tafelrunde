// The living picture on the start page: a party walks through the demo crypt and
// its torch lights the walls the same way the real table does (sightPoly).
import { useEffect, useRef, useState } from 'preact/hooks'
import map from '../../server/demo-map.json'
import { sightPoly } from './geo.js'
import { src, autoToken } from './art.js'
import { IBtn } from './ui.jsx'

// Way of the party in map pixels: [x, y, seconds to wait there]
const WAY = [[170, 1085], [500, 1085, 0.5], [850, 1085, 0.5], [1000, 1085], [1225, 1050, 1], [1480, 1015], [1620, 1015, 0.9], [1740, 1015], [1770, 1100, 1.4], [1850, 1060], [1850, 975], [1740, 1000], [1540, 1015], [1300, 1010], [1225, 960], [1225, 830, 0.7], [1225, 520], [1160, 455, 2], [1225, 390], [1470, 385, 1.2], [1680, 385], [1735, 480, 5]]
const SPEED = 92, GAP = 60, FADE = 1.8, LEAD = GAP * 3
// Lights that flare up once the party gets that far: x, y, radius, colour, index in WAY
const LAMPS = [[945, 875, 430, '255,170,86', 3], [1505, 1225, 430, '255,170,86', 3.6], [1995, 1155, 330, '92,235,196', 7], [1225, 413, 420, '255,84,64', 15.6], [1827, 330, 330, '255,214,150', 20]]
const EYES = [[1790, 1190], [1955, 960]]
const HEROES = ['icon:Swords:#d9573f', 'icon:WandSparkles:#7a63d6', 'icon:BowArrow:#3f9c6d', 'icon:Shield:#3c7fc4']

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), ease = (v) => { v = clamp(v); return v * v * (3 - 2 * v) }
const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) })

/* ---- the way: distance along it, and time to distance */
const cum = [0]; for (let i = 1; i < WAY.length; i++) cum.push(cum[i - 1] + Math.hypot(WAY[i][0] - WAY[i - 1][0], WAY[i][1] - WAY[i - 1][1]))
const LEN = cum.at(-1), wayDist = (i) => { const k = Math.min(Math.floor(i), WAY.length - 2); return cum[k] + (cum[k + 1] - cum[k]) * (i - k) }
const along = (d) => { d = clamp(d, 0, LEN); let i = 1; while (i < WAY.length - 1 && cum[i] < d) i++; const f = (d - cum[i - 1]) / (cum[i] - cum[i - 1]); return [WAY[i - 1][0] + (WAY[i][0] - WAY[i - 1][0]) * f, WAY[i - 1][1] + (WAY[i][1] - WAY[i - 1][1]) * f] }
const mean = (f, at, span, n) => { let x = 0, y = 0; for (let i = 0; i < n; i++) { const p = f(at + span * (i / (n - 1) - 0.5)); x += p[0]; y += p[1] } return [x / n, y / n] }
const place = (d) => mean(along, d, 56, 7), view = (d) => mean(along, d, 620, 13)
const LEGS = []; let T = 0; for (let i = 1; i < WAY.length; i++) { const from = Math.max(cum[i - 1], LEAD), to = cum[i]; if (to <= from) continue; const s = (to - from) / SPEED; LEGS.push([T, s, from, to]); T += s + (WAY[i][2] || 0) }
const rawDist = (t) => { let d = LEAD; for (const [t0, s, a, b] of LEGS) { if (t < t0) break; d = a + (b - a) * clamp((t - t0) / s) } return d }
const distAt = (t) => { let s = 0; for (let i = 0; i < 7; i++) s += rawDist(t + (i - 3) * 0.12); return s / 7 }

/* ---- walls and doors */
const WALLS = [], DOORS = []
for (const w of map.walls) {
  if (!w.door) { for (let i = 1; i < w.pts.length; i++) WALLS.push([...w.pts[i - 1], ...w.pts[i]]); continue }
  const [[x, y], [x2, y2]] = w.pts, mx = (x + x2) / 2, my = (y + y2) / 2
  let at = null; for (let d = 0; d < LEN && at === null; d += 5) { const p = along(d); if (Math.hypot(p[0] - mx, p[1] - my) < 8) at = d }
  DOORS.push({ x, y, a: Math.atan2(y2 - y, x2 - x), len: Math.hypot(x2 - x, y2 - y), at, secret: w.door === 'secret', swing: y === y2 ? -1 : 1 })
}
const openAt = (o, d) => (o.at === null ? 0 : ease((d - o.at + 105) / 70))
const doorEnd = (o, open) => { const a = o.a + o.swing * open * 1.5; return [o.x + Math.cos(a) * o.len, o.y + Math.sin(a) * o.len] }
const blockers = (d) => [...WALLS, ...DOORS.map(o => [o.x, o.y, ...doorEnd(o, openAt(o, d))])]

class Scene {
  constructor(cv, tokens, side) {
    this.cv = cv; this.x = cv.getContext('2d', { alpha: false }); this.side = side; this.q = 1.5; this.t = 13; this.slow = 0
    this.low = canvas(1, 1); this.lx = this.low.getContext('2d'); this.seen = canvas(map.w / 5, map.h / 5); this.sx = this.seen.getContext('2d'); this.sx.scale(0.2, 0.2)
    this.sparks = Array.from({ length: 26 }, () => ({ life: Math.random() * 3 })); this.ptr = { on: 0, want: 0, x: 0, y: 0 }
    this.setTokens(tokens); this.lookBack()
  }
  load() { const i = new Image(); i.src = '/demo/gruft.webp'; return i.decode().then(() => { this.img = i }) }
  setTokens(refs) { this.tokens = refs.map(sprite); this.ghoul ||= sprite({ ref: 'icon:Skull:#5d6b3f' }) }
  resize(w, h) { this.w = w; this.h = h; const r = Math.min(devicePixelRatio || 1, this.q); this.cv.width = Math.round(w * r); this.cv.height = Math.round(h * r); this.low.width = Math.ceil(w / 4); this.low.height = Math.ceil(h / 4); this.r = r }
  /** Fill in what the party has already seen when the picture does not start at the stairs. */
  lookBack() { this.sx.clearRect(0, 0, map.w, map.h); const end = distAt(this.t); for (let d = LEAD; d < end; d += 45) this.remember(place(d), sightPoly(...place(d), blockers(d), 460), 0.4) }
  remember([x, y], poly, a) { const c = this.sx, g = c.createRadialGradient(x, y, 60, x, y, 440); g.addColorStop(0, `rgba(62,96,112,${a})`); g.addColorStop(1, 'rgba(62,96,112,0)'); c.fillStyle = g; trace(c, poly); c.fill() }
  point(x, y) { this.ptr.want = x === null ? 0 : 1; if (x !== null) { this.ptr.x = x; this.ptr.y = y } }

  step(dt) {
    this.t += dt; if (this.t > T + FADE) { this.t = 0; this.sx.clearRect(0, 0, map.w, map.h) }
    this.ptr.on += (this.ptr.want - this.ptr.on) * Math.min(1, dt * 5); this.draw(dt)
  }
  draw(dt = 0) {
    if (!this.img || !this.w) return
    const { x: c, lx: l, w, h, t, r } = this, d = distAt(t), lead = place(d), fade = Math.min(ease(t / 1.4), 1 - ease((t - T) / FADE)), segs = blockers(d)
    const narrow = w < 760, z = clamp(Math.max(h / 640, w / 1560), 0.62, 1.7), [vx, vy] = view(d), ax = narrow || !this.side ? 0.5 : this.side, ay = narrow ? 0.4 : 0.5
    const ox = w * ax - vx * z, oy = h * ay - vy * z, world = (k, s) => k.setTransform(z * s, 0, 0, z * s, ox * s, oy * s)
    const flick = 1 + 0.035 * Math.sin(t * 11) + 0.03 * Math.sin(t * 17.3 + 1) + 0.02 * Math.sin(t * 29)

    // 1. map, opened doors and ghouls, all fully lit
    c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1; c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#192124'; c.fillRect(0, 0, c.canvas.width, c.canvas.height)
    world(c, r); c.drawImage(this.img, 0, 0, map.w, map.h)
    for (const o of DOORS) {
      const open = openAt(o, d); if (!open) continue
      const k = this.img.naturalWidth / map.w, flat = Math.abs(Math.sin(o.a)) < 0.5, bx = flat ? o.x + 6 : o.x - 9, by = flat ? o.y - 9 : o.y + 6, bw = flat ? o.len - 12 : 18, bh = flat ? 18 : o.len - 12
      c.drawImage(this.img, (bx + (flat ? 0 : -24)) * k, (by + (flat ? -24 : 0)) * k, bw * k, bh * k, bx, by, bw, bh)
      c.save(); c.translate(o.x, o.y); c.rotate(o.a + o.swing * open * 1.5); c.fillStyle = '#1b1410'; c.fillRect(0, -7, o.len, 14); c.fillStyle = o.secret ? '#6d736d' : '#a5682d'; c.fillRect(2, -5, o.len - 4, 10); c.restore()
    }
    for (const [gx, gy] of EYES) c.drawImage(this.ghoul, gx - 30, gy - 30, 60, 60)

    // 2. light map at a quarter of the size: scaling it up again softens every shadow
    l.setTransform(1, 0, 0, 1, 0, 0); l.globalCompositeOperation = 'source-over'; l.globalAlpha = 1; l.fillStyle = '#1d2b31'; l.fillRect(0, 0, l.canvas.width, l.canvas.height); l.globalCompositeOperation = 'lighter'; world(l, 0.25)
    const torch = sightPoly(...lead, segs, 620)
    if (dt) this.remember(lead, torch, Math.min(1, dt * 1.6))
    l.globalAlpha = fade; l.drawImage(this.seen, 0, 0, map.w, map.h)
    const glow = (x, y, R, rgb, a, poly) => { const g = l.createRadialGradient(x, y, 0, x, y, R); g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(0.35, `rgba(${rgb},${a * 0.7})`); g.addColorStop(1, `rgba(${rgb},0)`); l.fillStyle = g; trace(l, poly); l.fill() }
    glow(...lead, 560 * flick, '255,196,120', 1, torch)
    const lit = []
    LAMPS.forEach(([x, y, R, rgb, i], n) => { const on = ease((d - wayDist(i)) / 130); if (!on) return; const f = 1 + 0.05 * Math.sin(t * (7 + n) + n * 2) + 0.04 * Math.sin(t * (13 + n)); lit.push([x, y, rgb, on]); glow(x, y, R * f, rgb, 0.85 * on, sightPoly(x, y, segs, R)) })
    if (this.ptr.on > 0.02) { const px = (this.ptr.x - ox) / z, py = (this.ptr.y - oy) / z; glow(px, py, 300, '190,222,232', 0.75 * this.ptr.on, sightPoly(px, py, segs, 300)) }
    c.setTransform(1, 0, 0, 1, 0, 0); c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; c.globalCompositeOperation = 'multiply'; c.drawImage(this.low, 0, 0, c.canvas.width, c.canvas.height)

    // 3. what glows by itself, and the party
    world(c, r); c.globalCompositeOperation = 'lighter'
    for (const [x, y, rgb, on] of [[...lead, '255,176,92', 0.55], ...lit]) this.halo(c, x, y, 95 * flick, rgb, 0.26 * on * fade)
    for (const [x, y, rgb, on] of lit) this.halo(c, x, y, 15 * flick, rgb, on * fade)
    const near = ease((d - wayDist(4)) / 260) * (1 - ease((d - wayDist(6)) / 90)) * fade
    if (near) EYES.forEach(([x, y], i) => { const wink = (t * 0.6 + i * 0.37) % 1.7 < 0.06 ? 0 : 1; for (const s of [-8, 8]) this.halo(c, x + s, y - 6, 9, '190,255,120', near * wink) })
    c.globalCompositeOperation = 'source-over'; c.globalAlpha = fade
    for (let i = this.tokens.length - 1; i >= 0; i--) { const at = d - i * GAP, [x, y] = place(at), hop = Math.abs(Math.sin(at / 23)) * 2.5; c.drawImage(this.tokens[i], x - 34, y - 34 - hop, 68, 68) }
    c.globalCompositeOperation = 'lighter'
    const from = [[...lead, '255,176,92', 1], ...lit]
    for (const s of this.sparks) {
      s.life -= dt; if (s.life <= 0) { const o = from[Math.floor(Math.random() * from.length)]; Object.assign(s, { life: 1.4 + Math.random() * 2, x: o[0] + Math.random() * 60 - 30, y: o[1] + Math.random() * 40 - 20, rgb: o[2], vx: Math.random() * 16 - 8, vy: -14 - Math.random() * 26, r: 2.5 + Math.random() * 3.5 }) }
      if (!s.rgb) continue
      s.x += (s.vx + Math.sin(s.life * 5) * 9) * dt; s.y += s.vy * dt; this.halo(c, s.x, s.y, s.r, s.rgb, Math.min(1, s.life) * 0.9 * fade)
    }
    c.globalAlpha = 1
  }
  halo(c, x, y, R, rgb, a) { this.dots ||= {}; const s = (this.dots[rgb] ||= dot(rgb)); c.globalAlpha = a; c.drawImage(s, x - R, y - R, R * 2, R * 2) }
}
const trace = (c, p) => { c.beginPath(); p.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath() }
const dot = (rgb) => { const s = canvas(64, 64), c = s.getContext('2d'), g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, `rgba(${rgb},1)`); g.addColorStop(0.3, `rgba(${rgb},.5)`); g.addColorStop(1, `rgba(${rgb},0)`); c.fillStyle = g; c.fillRect(0, 0, 64, 64); return s }
/** Token picture with its shadow, drawn once. */
function sprite({ ref, img, color }) {
  const s = canvas(160, 160), c = s.getContext('2d'), i = new Image()
  s.ready = new Promise(res => { i.onload = () => {
    c.shadowColor = 'rgba(0,0,0,.65)'; c.shadowBlur = 12; c.shadowOffsetY = 5
    if (i.own) { // profile picture: round, in a ring of the player's colour
      c.fillStyle = color || '#5b7f8a'; c.beginPath(); c.arc(80, 80, 62, 0, 7); c.fill(); c.shadowColor = 'transparent'
      c.beginPath(); c.arc(80, 80, 56, 0, 7); c.clip(); c.drawImage(i, 24, 24, 112, 112)
    } else c.drawImage(i, 18, 18, 124, 124)
    res()
  }; i.onerror = () => { if (i.own) { i.own = false; i.src = src(ref) } else res() } }); i.own = !!img; i.src = img ? src(img, true) : src(ref); return s
}

const still = matchMedia('(prefers-reduced-motion:reduce)')
const saved = () => { try { return localStorage.getItem('stillStart') === '1' } catch { return false } }
/** members: [{name, color, img}] walk in front; the rest of the party are stock heroes. side: where the party stands, 0..1 */
export function Crypt({ members = [], side = 0.5 }) {
  const cv = useRef(), sc = useRef(), [off, so] = useState(saved() || still.matches), refs = [...members.slice(0, 4).map(m => { const color = /^#[0-9a-f]{6}$/i.test(m.color) ? m.color : undefined; return { ref: autoToken(m.name, color), img: m.img, color } }), ...HEROES.map(ref => ({ ref }))].slice(0, 4), key = JSON.stringify(refs)
  useEffect(() => { const s = sc.current; if (!s) return; s.setTokens(refs); Promise.all(s.tokens.map(x => x.ready)).then(() => s.draw()) }, [key])
  useEffect(() => {
    const el = cv.current, host = el.parentElement, s = (sc.current = new Scene(el, refs, side)); let raf = 0, last = 0, seen = true, dead = false
    const loop = (n) => {
      raf = requestAnimationFrame(loop); const ms = n - last; last = n; if (ms > 250) return
      // Slow graphics: first fewer pixels, never a stuttering page
      s.slow = ms > 24 ? s.slow + 1 : Math.max(0, s.slow - 0.25); if (s.slow > 40 && s.q > 0.5) { s.q -= 0.5; s.slow = 0; s.resize(s.w, s.h) }
      s.step(Math.min(0.05, ms / 1000))
    }
    const play = () => { cancelAnimationFrame(raf); raf = 0; if (!dead && !off && seen && !document.hidden && s.img) { last = performance.now(); raf = requestAnimationFrame(loop) } }
    const ro = new ResizeObserver(() => { s.resize(host.clientWidth, host.clientHeight); s.draw() }); ro.observe(host)
    const io = new IntersectionObserver(e => { seen = e.at(-1).isIntersecting; play() }); io.observe(host)
    const mv = (e) => { if (e.pointerType !== 'mouse') return; const b = el.getBoundingClientRect(); s.point(e.clientX - b.left, e.clientY - b.top) }, out = () => s.point(null)
    host.addEventListener('pointermove', mv); host.addEventListener('pointerleave', out); document.addEventListener('visibilitychange', play)
    Promise.all([s.load(), ...s.tokens.map(x => x.ready), s.ghoul.ready]).then(() => { if (dead) return; el.classList.add('in'); s.draw(); play() }).catch(() => {})
    return () => { dead = true; cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); host.removeEventListener('pointermove', mv); host.removeEventListener('pointerleave', out); document.removeEventListener('visibilitychange', play) }
  }, [off])
  const flip = () => { try { localStorage.setItem('stillStart', off ? '0' : '1') } catch {} so(!off) }
  return <><canvas ref={cv} class="crypt" aria-hidden="true" /><IBtn class="crypt-b" i={off ? 'Play' : 'Pause'} title={off ? 'Animation abspielen|Play animation' : 'Animation anhalten|Pause animation'} onClick={flip} /></>
}
