// 3D dice. The server has already rolled; here a real physics run is recorded
// first, then the numbers are placed so that the rolled value ends up on top.
import * as THREE from 'three'
import * as C from 'cannon-es'
import '@fontsource/cinzel/latin-700.css'
import '@fontsource/grenze-gotisch/latin-700.css'
import '@fontsource/saira-stencil-one/latin-400.css'
import '@fontsource/orbitron/latin-700.css'
import { SKINS, skinFor } from './skins.js'
import { paintSkin, loadFont, inset } from './skinpaint.js'

const P = (1 + Math.sqrt(5)) / 2, V = THREE.Vector3
const signs = (...a) => { const o = []; const f = (i, c) => (i === a.length ? o.push(c) : a[i] === 0 ? f(i + 1, [...c, 0]) : [1, -1].forEach(s => f(i + 1, [...c, s * a[i]]))); f(0, []); return o }
const cyc = (a) => [a, a.map(([x, y, z]) => [y, z, x]), a.map(([x, y, z]) => [z, x, y])].flat()
const VERTS = {
  4: [[1, 1, 1], [-1, -1, 1], [-1, 1, -1], [1, -1, -1]], 6: signs(1, 1, 1), 8: [...signs(1, 0, 0), ...signs(0, 1, 0), ...signs(0, 0, 1)],
  10: [...Array.from({ length: 10 }, (_, i) => [Math.cos(i * Math.PI / 5), Math.sin(i * Math.PI / 5), i % 2 ? 0.105 : -0.105]), [0, 0, 1], [0, 0, -1]],
  12: [...signs(1, 1, 1), ...cyc(signs(0, 1 / P, P))], 20: cyc(signs(0, 1, P)),
}
// size of the solids, width of the rounded edge, half height of the numbers (at most; they always stay inside their face), symmetry of a face
const SIZE = { 4: 1.22, 6: 1.14, 8: 1.16, 10: 1.16, 12: 1.2, 20: 1.32 }, EDGE = { 4: 0.07, 6: 0.085, 8: 0.06, 10: 0.05, 12: 0.05, 20: 0.045 }
const CAP = { 6: 0.34, 8: 0.25, 10: 0.23, 12: 0.23, 20: 0.17 }, TURNS = { 6: 4, 8: 3, 12: 5, 20: 3 }
const shapes = {}, A = new V(), Q = new THREE.Quaternion()
function shape(n) {
  if (shapes[n]) return shapes[n]
  const vs = VERTS[n].map(a => new V(...a).normalize().multiplyScalar(n === 10 ? 1 : 1)); if (n === 10) VERTS[10].forEach((a, i) => vs[i].set(...a))
  vs.forEach(v => v.multiplyScalar(SIZE[n]))
  const faces = [], seen = new Set()
  for (let a = 0; a < vs.length; a++) for (let b = a + 1; b < vs.length; b++) for (let c = b + 1; c < vs.length; c++) {
    const nn = vs[b].clone().sub(vs[a]).cross(vs[c].clone().sub(vs[a])); if (nn.lengthSq() < 1e-9) continue; nn.normalize(); let d = nn.dot(vs[a]); if (d < 0) { nn.negate(); d = -d }
    if (vs.some(v => nn.dot(v) > d + 1e-2)) continue
    const on = vs.map((v, i) => [v, i]).filter(([v]) => nn.dot(v) > d - 1e-2).map(x => x[1]), key = on.join(); if (seen.has(key)) continue; seen.add(key)
    const ctr = on.reduce((s, i) => s.add(vs[i]), new V()).divideScalar(on.length), far = on.reduce((m, i) => (vs[i].distanceTo(ctr) > vs[m].distanceTo(ctr) + 1e-4 ? i : m), on[0]), up = (n === 6 ? vs[on[0]].clone().add(vs[on[1]]).multiplyScalar(0.5) : vs[far].clone()).sub(ctr)
    if (n === 6) { const e = on.slice(1).find(i => Math.abs(vs[on[0]].distanceTo(vs[i]) - SIZE[6] * 2 / Math.sqrt(3)) < 0.01); up.copy(vs[on[0]]).add(vs[e]).multiplyScalar(0.5).sub(ctr) }
    up.normalize(); const right = up.clone().cross(nn).normalize()
    const ord = on.map(i => { const q = vs[i].clone().sub(ctr); return [i, Math.atan2(q.dot(up), q.dot(right))] }).sort((x, y) => x[1] - y[1]).map(x => x[0])
    faces.push({ v: ord, n: nn, c: ctr, up, right })
  }
  const shp = new C.ConvexPolyhedron({ vertices: vs.map(v => new C.Vec3(v.x, v.y, v.z)), faces: faces.map(f => f.v) })
  return (shapes[n] = { vs, faces, ...rounded(vs, faces, EDGE[n]), shp, inr: Math.min(...faces.map(f => f.n.dot(f.c))), out: SIZE[n] })
}
/**
 * The solid with rounded edges: every face shrinks a little, strips and corner pieces close the gaps.
 * They take their normals from the faces they join, so the light runs softly around the edge.
 * `at` says for each corner of a triangle where it lies on which face; -1 is the edge itself.
 */
function rounded(vs, faces, w) {
  const pos = [], nor = [], at = [], polys = []
  const inner = faces.map(f => { const flat = f.v.map(i => { const o = vs[i].clone().sub(f.c); return [o.dot(f.right), o.dot(f.up)] }), poly = inset(flat, w); polys.push(poly); return new Map(f.v.map((i, k) => [i, f.c.clone().addScaledVector(f.right, poly[k][0]).addScaledVector(f.up, poly[k][1])])) })
  const put = (p, n, ...u) => { pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); at.push(u) }
  // a triangle between faces, turned to look outwards; pts: [face, corner]
  const edge = (...pts) => { const [a, b, c] = pts.map(([f, v]) => inner[f].get(v)), out = b.clone().sub(a).cross(c.clone().sub(a)).dot(a) > 0; (out ? pts : [pts[0], pts[2], pts[1]]).forEach(([f, v]) => put(inner[f].get(v), faces[f].n, -1, 0, 0)) }
  faces.forEach((f, n) => { for (let t = 1; t < f.v.length - 1; t++) for (const k of [0, t, t + 1]) put(inner[n].get(f.v[k]), f.n, n, ...polys[n][k]) })
  for (let a = 0; a < faces.length; a++) for (let b = a + 1; b < faces.length; b++) { const both = faces[a].v.filter(v => faces[b].v.includes(v)); if (both.length === 2) { const [p, q] = both; edge([a, p], [b, p], [b, q]); edge([a, p], [b, q], [a, q]) } }
  vs.forEach((v, i) => { const x = A.set(0.3, 0.5, 0.8).cross(v).normalize().clone(), y = v.clone().cross(x).normalize(), ring = faces.map((f, n) => n).filter(n => faces[n].v.includes(i)).sort((a, b) => Math.atan2(faces[a].n.dot(y), faces[a].n.dot(x)) - Math.atan2(faces[b].n.dot(y), faces[b].n.dot(x))); for (let t = 1; t < ring.length - 1; t++) edge([ring[0], i], [ring[t], i], [ring[t + 1], i]) })
  return { pos: new Float32Array(pos), nor: new Float32Array(nor), at, polys, reach: Math.max(...polys.flat().map(q => Math.hypot(...q))) }
}
/* Painted dice, kept for the next rolls. Letting go of one still on the table is fine, it is just sent to the graphics card again. */
const painted = new Map(), KEEP = 20
const texture = (cv, colour) => { const tx = new THREE.CanvasTexture(cv); if (colour) tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4; return tx }
let black
const drop = (l) => { l.map.dispose(); l.data.dispose(); if (l.light !== black) l.light.dispose() }
function look(kind, labels, skin, color, keep = true) {
  const k = [kind, labels.join('\u0001'), skin, color].join('\u0002'), old = painted.get(k); if (old) { painted.delete(k); painted.set(k, old); return old }
  const s = shape(kind), C = kind > 8 ? 160 : 192, unit = C * 0.47 / s.reach
  const faces = kind !== 4 ? labels.map(l => ({ l, poly: s.polys[0], cap: CAP[kind] }))
    : s.faces.map((f, n) => ({ l: '', poly: s.polys[n], marks: f.v.map((v, i) => { const [a, b] = s.polys[n][i], r = Math.hypot(a, b); return { l: labels[v], x: a * 0.5, y: b * 0.5, turn: Math.atan2(a, b), room: r * 0.21 } }) })) // each corner shows its own number; the top corner counts
  const p = paintSkin(skin, color, faces, C, unit)
  if (!black) { const c = document.createElement('canvas'); c.width = c.height = 1; c.getContext('2d').fillRect(0, 0, 1, 1); black = texture(c) }
  const r = { n: p.n, C, unit, opacity: p.opacity, glow: p.glow, map: texture(p.color, true), data: texture(p.data), light: p.light ? texture(p.light, true) : black }
  if (keep) painted.set(k, r); if (painted.size > KEEP) { const [o, x] = painted.entries().next().value; painted.delete(o); drop(x) }
  return r
}
/** All looks share one shader, whatever they show; a second one would have to be compiled in the middle of a throw. */
const material = (l) => new THREE.MeshStandardMaterial({ map: l.map, bumpMap: l.data, bumpScale: 1.1, roughnessMap: l.data, metalnessMap: l.data, roughness: 1, metalness: 1, emissiveMap: l.light, emissive: 0xffffff, emissiveIntensity: l.glow, transparent: true, opacity: l.opacity })
/** One die. cells: which label each face shows, turn: [face, angle] turns the label of one face. */
function dieMesh(kind, l, cells, turn) {
  const s = shape(kind), g = new THREE.BufferGeometry(), uv = new Float32Array(s.at.length * 2), cell = (c, x, y) => [(c % l.n + 0.5 + x) / l.n, 1 - (Math.floor(c / l.n) + 0.5 - y) / l.n], k = l.unit / l.C
  s.at.forEach(([f, x, y], i) => { if (f < 0) return uv.set(cell(l.n * l.n - 1, 0, 0), i * 2); if (turn?.[0] === f) { const c = Math.cos(turn[1]), d = Math.sin(turn[1]); [x, y] = [x * c - y * d, x * d + y * c] } uv.set(cell(cells[f], x * k, y * k), i * 2) })
  g.setAttribute('position', new THREE.BufferAttribute(s.pos.slice(), 3)); g.setAttribute('normal', new THREE.BufferAttribute(s.nor.slice(), 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  return new THREE.Mesh(g, material(l))
}
/**
 * Light and reflections, the same at the table and in the previews. The lamps that the dice mirror hang low around
 * the table: straight above it stays dim, otherwise the face on top, the one to read, would mirror a lamp and turn white.
 */
function lights(sc, r) {
  const pm = new THREE.PMREMGenerator(r), room = new THREE.Scene(), box = new THREE.BoxGeometry(), add = (c, k, side, size, at) => { const m = new THREE.Mesh(box, new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side })); m.scale.set(...size); m.position.set(...at); m.lookAt(0, 0, 0); room.add(m) }
  add(0x9aabb3, 0.56, THREE.BackSide, [20, 20, 20], [0, 0, 0.01])
  for (const [c, k, turn, up] of [[0xffe6c0, 9, 2.4, 4.2], [0xcfe4ff, 6, 0.4, 3.4], [0xffffff, 5, 4.2, 2.6], [0xffd9a8, 5, 5.4, 4.4]]) add(c, k, THREE.FrontSide, [3.4, 2.2, 0.1], [Math.cos(turn) * 7.5, Math.sin(turn) * 7.5, up])
  sc.environment = pm.fromScene(room, 0.03).texture; pm.dispose(); room.children.forEach(m => m.material.dispose()); box.dispose(); sc.environmentIntensity = 0.9
  const l = new THREE.DirectionalLight(0xfff1d8, 1.45); l.position.set(-9, 8, 16); sc.add(new THREE.HemisphereLight(0xffffff, 0x6a7f88, 0.3), l)
}
const upright = (kind, f, q) => { const m = TURNS[kind]; if (!m) return 0; const u = f.up.clone().applyQuaternion(q).y, r = f.right.clone().applyQuaternion(q).y; let a = 0, best = -9; for (let i = 0; i < m; i++) { const w = i * 2 * Math.PI / m, y = u * Math.cos(w) + r * Math.sin(w); if (y > best + 1e-6) { best = y; a = w } } return a }

/** what each die shows: [solid, labels, index of the rolled label] */
function spec(d) {
  const num = (n) => Array.from({ length: n }, (_, i) => String(i + 1))
  if (d.s === 'F') return [6, ['+', '+', ' ', ' ', '−', '−'], d.v === 1 ? 0 : d.v === 0 ? 2 : 4]
  if (d.s === 'T') return [10, ['00', '10', '20', '30', '40', '50', '60', '70', '80', '90'], d.v]
  if (d.u) return [10, ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'], d.v % 10]
  if (d.s === 2) return [6, ['1', '2', '1', '2', '1', '2'], d.v - 1]
  if (d.s === 3) return [6, ['1', '2', '3', '1', '2', '3'], d.v - 1]
  if (d.s === 'X') { // own faces, repeated on the next larger solid (a d4 has no readable top face)
    const n = [6, 8, 10, 12, 20].find(k => k >= d.f.length && !(k % d.f.length)) || [6, 8, 10, 12, 20].find(k => k >= d.f.length)
    return n ? [n, Array.from({ length: n }, (_, i) => d.f[i % d.f.length].slice(0, 9) || ' '), d.v] : null
  }
  if (VERTS[d.s]) return [d.s, num(d.s), d.v - 1]
  return null
}
export const canShow = (d) => d.s === 100 || !!spec(d)

/** Soft round shadow on the table. Much cheaper than a real shadow map across the whole screen. */
function blob() { const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); for (const [o, a] of [[0, 1], [0.45, 0.85], [0.7, 0.4], [0.88, 0.1], [1, 0]]) g.addColorStop(o, `rgba(0,0,0,${a})`); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(cv) }
const STEPS = 66 // recorded physics steps shown per second
/**
 * Every sudden change of a die's movement is an impact you should hear, also the small ones while it rocks to a stop.
 * Gravity alone changes the speed by 0.75 per step, and a die at rest is held by just that much.
 */
function impact(b, step, hits, hx) {
  const [v, a] = b.was, k = Math.hypot(b.velocity.x - v.x, b.velocity.y - v.y, b.velocity.z - v.z + 0.75) + b.angularVelocity.vsub(a).length() * b.r * 0.35; v.copy(b.velocity); a.copy(b.angularVelocity)
  if (k > 2.2 && step - b.last > 2 && hits.length < 160) { b.last = step; hits.push([step, { f: Math.min(1, k / 32), pan: b.position.x / hx, size: b.r, die: step - (b.met ?? -9) < 2 && b.position.z > 0 }]) }
}

export class DiceBox {
  constructor(host) {
    this.host = host; this.r = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance' }); this.full = Math.min(2, devicePixelRatio); this.pr = Math.min(1.5, this.full); this.slow = 0; this.r.setPixelRatio(this.pr); host.appendChild(this.r.domElement)
    this.sc = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(28, 1, 1, 100); lights(this.sc, this.r)
    this.blob = blob(); this.quad = new THREE.PlaneGeometry(1, 1)
    this.groups = []; this.ro = new ResizeObserver(() => this.size()); this.ro.observe(host); this.size(); this.warm()
  }
  /** Compile the shaders before the first roll. Keeping one of each material alive also keeps them compiled between rolls. */
  warm() {
    const sc = new THREE.Scene(), l = look(6, ['1', '2', '3', '4', '5', '6'], 'plain'), m = new THREE.Mesh(this.quad, material(l)); this.sc.children.forEach(o => o.isLight && sc.add(o.clone())); sc.environment = this.sc.environment
    sc.add(m, new THREE.Mesh(this.quad, this.shadeMat())); this.kept = sc; this.ready(l); this.r.initTexture(this.blob); this.r.compileAsync(sc, this.cam).catch(() => {})
  }
  ready(l) { for (const x of [l.map, l.data, l.light]) this.r.initTexture(x) }
  shadeMat() { return new THREE.MeshBasicMaterial({ map: this.blob, transparent: true, depthWrite: false, opacity: 0.4 }) }
  size() { this.rested = false; const w = this.host.clientWidth || 800, h = this.host.clientHeight || 600; this.r.setSize(w, h); this.cam.aspect = w / h; const vis = w < 600 ? 24 : 21; this.cam.position.set(0, -2.2, vis / 2 / Math.tan(14 * Math.PI / 180)); this.cam.up.set(0, 1, 0); this.cam.lookAt(0, 0, 0); this.cam.updateProjectionMatrix(); this.hy = vis / 2 - 1.2; this.hx = vis / 2 * w / h - 1.2 }
  destroy() { cancelAnimationFrame(this.raf); this.ro.disconnect(); this.onBusy?.(false); this.sc.environment.dispose(); this.r.dispose(); this.r.domElement.remove(); this.dead = true }

  /** Rolls dice [{s,v}]; resolves when they lie still. */
  async roll(dice, { color, style, dye, system, onHit } = {}) {
    const skin = skinFor(style, system), tint = SKINS[skin].own || dye ? color : ''
    dice = dice.flatMap(d => (d.s === 100 ? [{ s: 'T', v: Math.floor((d.v % 100) / 10), c: d.c }, { s: 10, v: d.v % 10 || 10, u: 1, c: d.c }] : [d])).filter(d => spec(d)).slice(0, 24)
    if (!dice.length || this.dead) return
    await loadFont(skin); if (this.dead) return
    const w = new C.World({ gravity: new C.Vec3(0, 0, -45) }); w.allowSleep = false; w.solver.iterations = 8; w.defaultContactMaterial.friction = 0.18; w.defaultContactMaterial.restitution = 0.42
    // dice meet walls with their real shape and each other as spheres, which is many times faster
    const wall = (pos, axis, ang) => { const b = new C.Body({ mass: 0 }), p = new C.Plane(); p.collisionFilterGroup = 4; p.collisionFilterMask = 1; b.addShape(p); b.position.set(...pos); if (axis) b.quaternion.setFromAxisAngle(new C.Vec3(...axis), ang); w.addBody(b) }
    const { hx, hy } = this, H = Math.PI / 2; wall([0, 0, 0]); wall([0, -hy, 0], [1, 0, 0], -H); wall([0, hy, 0], [1, 0, 0], H); wall([-hx, 0, 0], [0, 1, 0], H); wall([hx, 0, 0], [0, 1, 0], -H)
    const R = (a, b) => a + Math.random() * (b - a), side = Math.random() < 0.5 ? -1 : 1, hits = []; let step = 0
    const bodies = dice.map((d, i) => {
      const s = shape(spec(d)[0]), b = new C.Body({ mass: 1, linearDamping: 0.12, angularDamping: 0.12 }); s.shp.collisionFilterGroup = 1; s.shp.collisionFilterMask = 4; b.addShape(s.shp)
      const sp = new C.Sphere((s.inr + s.out) / 2); sp.collisionFilterGroup = 2; sp.collisionFilterMask = 2; b.addShape(sp)
      const row = Math.floor(i / 6); b.position.set(side * (hx - 1.5 - row * 2.2), ((i % 6) - Math.min(5, dice.length - 1) / 2) * 2.3 * Math.min(1, hy / 7) + R(-0.3, 0.3), 3 + row + R(0, 1.5)); b.quaternion.setFromEuler(R(0, 6), R(0, 6), R(0, 6)); b.velocity.set(-side * R(0.9, 1.5) * Math.min(22, hx * 1.7), R(-6, 6), R(-4, 2)); b.angularVelocity.set(R(-18, 18), R(-18, 18), R(-18, 18))
      b.addEventListener('collide', e => { if (e.body.mass) b.met = step }); b.r = s.out; b.last = -9; b.was = [b.velocity.clone(), b.angularVelocity.clone()]; w.addBody(b); return b
    })
    const frames = []; let still = 0
    for (; step < 330 && still < 8; step++) { w.step(1 / 60); bodies.forEach(b => impact(b, step, hits, hx)); frames.push(bodies.map(b => [b.position.x, b.position.y, b.position.z, b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w])); still = step > 30 && bodies.every(b => b.velocity.lengthSquared() < 0.05 && b.angularVelocity.lengthSquared() < 0.08) ? still + 1 : 0; if (step > 200) bodies.forEach(b => { b.linearDamping = b.angularDamping = 0.5 }) }
    const meshes = dice.map((d, i) => {
      const [kind, labels, idx] = spec(d), s = shape(kind), q = new THREE.Quaternion(...frames.at(-1)[i].slice(3)), top = (ls, v) => ls.reduce((m, x, n) => { const z = v(x).clone().applyQuaternion(q).z; return z > m[0] ? [z, n] : m }, [-9, 0])[1]
      // a colour set on the die itself has a meaning (tens and ones), so it dyes every look
      let l, cells, turn; const c = d.c || tint
      if (kind === 4) { const lab = [...labels], t = top(s.vs, v => v); [lab[t], lab[idx]] = [lab[idx], lab[t]]; l = look(4, lab, skin, c); cells = [0, 1, 2, 3] }
      else { const t = top(s.faces, f => f.n); cells = labels.map((_, n) => n); [cells[t], cells[idx]] = [cells[idx], cells[t]]; l = look(kind, labels, skin, c); turn = [t, upright(kind, s.faces[t], q)] }
      this.ready(l); const m = dieMesh(kind, l, cells, turn), sh = new THREE.Mesh(this.quad, this.shadeMat()); m.userData = { r: s.out, sh, own: l.opacity }; sh.renderOrder = -1; this.sc.add(sh, m); return m
    })
    return new Promise(res => { this.groups.push({ frames, meshes, hits, onHit, res, at: 0 }); if (!this.on) { this.on = true; this.last = 0; this.host.style.visibility = 'visible'; this.onBusy?.(true); this.loop() } })
  }
  loop() {
    this.raf = requestAnimationFrame(() => this.loop()); const n = performance.now(), gap = this.last ? n - this.last : 0; this.last = n
    // slow graphics get fewer pixels, for this roll and the next ones
    this.slow = gap > 22 ? this.slow + Math.min(3, gap / 22) : Math.max(0, this.slow - 0.25); if (this.slow >= 6 && this.pr > 0.6) { this.pr = Math.max(0.6, this.pr * 0.7); this.slow = 0 }
    for (const g of [...this.groups]) {
      g.at += g.seen ? Math.min(gap, 120) : 0; g.seen = true // a hitch must not swallow part of the throw
      const f = g.at / 1000 * STEPS, i = Math.min(g.frames.length - 1, Math.floor(f)), j = Math.min(g.frames.length - 1, i + 1), mix = Math.min(1, f - i); while (g.hits.length && g.hits[0][0] <= f + 1.5) { const [at, hit] = g.hits.shift(); g.onHit?.(hit, Math.max(0, (at - f) / STEPS)) } // a bit ahead, so that sound does not depend on the frame rate
      g.meshes.forEach((m, k) => { const p = g.frames[i][k], q = g.frames[j][k]; m.position.set(p[0], p[1], p[2]).lerp(A.set(q[0], q[1], q[2]), mix); m.quaternion.set(p[3], p[4], p[5], p[6]).slerp(Q.set(q[3], q[4], q[5], q[6]), mix)
        const { sh, r } = m.userData, z = Math.max(0, m.position.z), w = r * (2.5 + z * 0.16); sh.position.set(m.position.x + z * 0.4, m.position.y + z * 0.3, 0.02); sh.scale.set(w, w, 1); sh.material.opacity = 0.5 / (1 + z * 0.16) * (g.a ?? 1) })
      if (i === g.frames.length - 1) { g.end ||= n; if (g.res && n - g.end > 80) { g.res(); g.res = null } const a = g.a = Math.min(1, 1 - (n - g.end - 1900) / 450); g.meshes.forEach(m => { m.material.opacity = m.userData.own * Math.max(0, a) }); if (a <= 0) { g.meshes.forEach(m => { const { sh } = m.userData; this.sc.remove(m, sh); sh.material.dispose(); m.geometry.dispose(); m.material.dispose() }); this.groups.splice(this.groups.indexOf(g), 1) } }
    }
    // lying still: one sharp picture, then nothing to do until the dice fade
    const rest = this.groups.length > 0 && this.groups.every(g => g.end && n - g.end < 1850 && g.at / 1000 * STEPS >= g.frames.length)
    if (!rest || !this.rested) { const pr = rest ? this.full : this.pr; if (this.r.getPixelRatio() !== pr) this.r.setPixelRatio(pr); this.r.render(this.sc, this.cam); if (rest || this.rested) this.last = 0 }
    this.rested = rest; if (!this.groups.length) { cancelAnimationFrame(this.raf); this.on = false; this.host.style.visibility = 'hidden'; this.onBusy?.(false) }
  }
}

/* Pictures of the looks for the selection. One drawing surface for all, gone again after a while. */
let studio, closing
function openStudio() {
  clearTimeout(closing); closing = setTimeout(() => { studio?.sc.environment.dispose(); studio?.r.dispose(); studio?.r.forceContextLoss(); studio = null }, 20000)
  if (studio) return studio
  const r = new THREE.WebGLRenderer({ alpha: true, antialias: true }), sc = new THREE.Scene(), cam = new THREE.PerspectiveCamera(20, 1, 1, 60); cam.position.set(0, -4, 16); cam.lookAt(0, 0, 0); lights(sc, r); return (studio = { r, sc, cam })
}
/** Shows the kinds of dice side by side, highest number up. Gives a picture address. */
export async function portrait(skin, color, kinds, w, h, scale = 2) {
  await loadFont(skin); const { r, sc, cam } = openStudio(), GAP = 2.75
  const ms = kinds.map((kind, i) => {
    const [, labels] = spec({ s: kind, v: 1 }), s = shape(kind), l = look(kind, labels, skin, color, false), q = new THREE.Quaternion()
    // the chosen face looks at the camera, a bit turned so that the edges show
    const f = s.faces[kind === 4 ? 0 : labels.length - 1], M = new THREE.Matrix4().makeBasis(f.right, f.up, f.n).transpose(); q.setFromRotationMatrix(M).premultiply(Q.setFromEuler(new THREE.Euler(-0.12, i % 2 ? 0.3 : -0.3, i % 2 ? -0.12 : 0.1)))
    const m = dieMesh(kind, l, labels.map((_, n) => n)); m.quaternion.copy(q); m.userData = { l }; m.position.x = (i - (kinds.length - 1) / 2) * GAP; sc.add(m); return m
  })
  r.setPixelRatio(scale); r.setSize(w, h, false); cam.aspect = w / h; cam.fov = 2 * Math.atan(Math.max(1.45, (kinds.length * GAP) / 2 / cam.aspect) / 16.5) * 180 / Math.PI; cam.updateProjectionMatrix(); r.render(sc, cam)
  const url = r.domElement.toDataURL(); ms.forEach(m => { sc.remove(m); drop(m.userData.l); m.geometry.dispose(); m.material.dispose() }); return url
}
