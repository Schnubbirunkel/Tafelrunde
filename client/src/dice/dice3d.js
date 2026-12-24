// 3D dice. The server has already rolled; here a real physics run is recorded
// first, then the numbers are placed so that the rolled value ends up on top.
import * as THREE from 'three'
import * as C from 'cannon-es'

const P = (1 + Math.sqrt(5)) / 2, V = THREE.Vector3
const signs = (...a) => { const o = []; const f = (i, c) => (i === a.length ? o.push(c) : a[i] === 0 ? f(i + 1, [...c, 0]) : [1, -1].forEach(s => f(i + 1, [...c, s * a[i]]))); f(0, []); return o }
const cyc = (a) => [a, a.map(([x, y, z]) => [y, z, x]), a.map(([x, y, z]) => [z, x, y])].flat()
const VERTS = {
  4: [[1, 1, 1], [-1, -1, 1], [-1, 1, -1], [1, -1, -1]], 6: signs(1, 1, 1), 8: [...signs(1, 0, 0), ...signs(0, 1, 0), ...signs(0, 0, 1)],
  10: [...Array.from({ length: 10 }, (_, i) => [Math.cos(i * Math.PI / 5), Math.sin(i * Math.PI / 5), i % 2 ? 0.105 : -0.105]), [0, 0, 1], [0, 0, -1]],
  12: [...signs(1, 1, 1), ...cyc(signs(0, 1 / P, P))], 20: cyc(signs(0, 1, P)),
}
const SIZE = { 4: 1.15, 6: 1.12, 8: 1.08, 10: 1.1, 12: 1.16, 20: 1.24 }, TXT = { 4: 0.36, 6: 0.6, 8: 0.42, 10: 0.34, 12: 0.38, 20: 0.28 }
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
  return (shapes[n] = { vs, faces, shp, inr: Math.min(...faces.map(f => f.n.dot(f.c))), out: SIZE[n] })
}
const lum = (h) => { const n = parseInt(h.slice(1), 16); return ((n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11) / 255 }
const CELL = 128, atlases = new Map()
function paint(x, color, style) { x.fillStyle = color; x.fillRect(0, 0, x.canvas.width, x.canvas.height); if (style === 'marble') { for (let i = 0; i < x.canvas.width * x.canvas.height / 2600; i++) { x.strokeStyle = `rgba(${i % 2 ? '255,255,255' : '0,0,0'},${0.05 + Math.random() * 0.13})`; x.lineWidth = 1 + Math.random() * 6; x.beginPath(); const a = Math.random() * x.canvas.width, b = Math.random() * x.canvas.height; x.moveTo(a, b); x.bezierCurveTo(a + 40 * Math.random(), b - 40, a - 60 * Math.random(), b + 60, a + 90 * Math.random() - 45, b + 90 * Math.random() - 45); x.stroke() } } }
function atlas(labels, color, style) {
  const k = labels.join() + color + style; if (atlases.has(k)) return atlases.get(k)
  const n = Math.ceil(Math.sqrt(labels.length)), cv = document.createElement('canvas'); cv.width = cv.height = n * CELL; const x = cv.getContext('2d'); paint(x, color, style)
  x.fillStyle = lum(color) > 0.55 ? '#14252b' : '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'
  labels.forEach((l, i) => { const s = l.length > 3 ? 150 / l.length : l.length > 2 ? 52 : l.length > 1 ? 74 : 92; x.font = `700 ${s}px "Bricolage Grotesque Variable",Arial,sans-serif`; const cx = (i % n + 0.5) * CELL, cy = (Math.floor(i / n) + 0.5) * CELL; x.fillText(l, cx, cy + 5); if (l === '6' || l === '9') x.fillRect(cx - 20, cy + 42, 40, 7) })
  const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4; const r = { tx, n }; atlases.set(k, r); return r
}
function d4tex(vlab, color, style) { // each corner shows its own number; the top corner counts
  const cv = document.createElement('canvas'); cv.width = cv.height = 256; const x = cv.getContext('2d'); paint(x, color, style); const f = shape(4).faces; x.fillStyle = lum(color) > 0.55 ? '#14252b' : '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '700 32px "Bricolage Grotesque Variable",Arial'
  f.forEach((fc, i) => { const cx = (i % 2 + 0.5) * 128, cy = (Math.floor(i / 2) + 0.5) * 128; fc.v.forEach(vi => { const q = shape(4).vs[vi].clone().sub(fc.c), u = q.dot(fc.right), w = q.dot(fc.up), a = Math.atan2(u, w), k = 55 * 0.5; x.save(); x.translate(cx + u * k, cy - w * k); x.rotate(a); x.fillText(vlab[vi], 0, 0); x.restore() }) })
  const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4; return { tx, n: 2 }
}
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

export class DiceBox {
  constructor(host) {
    this.host = host; this.r = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance' }); this.full = Math.min(2, devicePixelRatio); this.pr = Math.min(1.5, this.full); this.slow = 0; this.r.setPixelRatio(this.pr); host.appendChild(this.r.domElement)
    this.sc = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(28, 1, 1, 100); this.sc.add(new THREE.HemisphereLight(0xffffff, 0x6a7f88, 1.7))
    const l = new THREE.DirectionalLight(0xfff1d8, 2.6); l.position.set(-8, -6, 20); this.sc.add(l)
    this.blob = blob(); this.quad = new THREE.PlaneGeometry(1, 1)
    this.groups = []; this.ro = new ResizeObserver(() => this.size()); this.ro.observe(host); this.size(); this.warm()
  }
  /** Compile the shaders before the first roll. Keeping one of each material alive also keeps them compiled between rolls. */
  warm() {
    const sc = new THREE.Scene(); this.sc.children.forEach(o => o.isLight && sc.add(o.clone())); const m = new THREE.Mesh(this.quad, this.dieMat(atlas(['1', '2', '3', '4', '5', '6'], '#ffbe3d', 'plain').tx))
    sc.add(m, new THREE.LineSegments(new THREE.EdgesGeometry(this.quad), this.edgeMat()), new THREE.Mesh(this.quad, this.shadeMat())); this.kept = sc; this.r.initTexture(m.material.map); this.r.initTexture(this.blob); this.r.compileAsync(sc, this.cam).catch(() => {})
  }
  dieMat(map, metal, glass) { return new THREE.MeshStandardMaterial({ map, roughness: metal ? 0.3 : 0.42, metalness: metal ? 0.55 : 0.02, transparent: true, opacity: glass ? 0.8 : 1 }) }
  edgeMat() { return new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.38 }) }
  shadeMat() { return new THREE.MeshBasicMaterial({ map: this.blob, transparent: true, depthWrite: false, opacity: 0.4 }) }
  size() { this.rested = false; const w = this.host.clientWidth || 800, h = this.host.clientHeight || 600; this.r.setSize(w, h); this.cam.aspect = w / h; const vis = w < 600 ? 24 : 21; this.cam.position.set(0, -2.2, vis / 2 / Math.tan(14 * Math.PI / 180)); this.cam.up.set(0, 1, 0); this.cam.lookAt(0, 0, 0); this.cam.updateProjectionMatrix(); this.hy = vis / 2 - 1.2; this.hx = vis / 2 * w / h - 1.2 }
  destroy() { cancelAnimationFrame(this.raf); this.ro.disconnect(); this.onBusy?.(false); this.r.dispose(); this.r.domElement.remove(); this.dead = true }

  /** Rolls dice [{s,v}]; resolves when they lie still. */
  roll(dice, { color = '#ffbe3d', style = 'plain', onHit } = {}) {
    dice = dice.flatMap(d => (d.s === 100 ? [{ s: 'T', v: Math.floor((d.v % 100) / 10), c: d.c }, { s: 10, v: d.v % 10 || 10, u: 1, c: d.c }] : [d])).filter(d => spec(d)).slice(0, 24)
    if (!dice.length || this.dead) return Promise.resolve()
    const w = new C.World({ gravity: new C.Vec3(0, 0, -45) }); w.allowSleep = false; w.solver.iterations = 8; w.defaultContactMaterial.friction = 0.18; w.defaultContactMaterial.restitution = 0.42
    // dice meet walls with their real shape and each other as spheres, which is many times faster
    const wall = (pos, axis, ang) => { const b = new C.Body({ mass: 0 }), p = new C.Plane(); p.collisionFilterGroup = 4; p.collisionFilterMask = 1; b.addShape(p); b.position.set(...pos); if (axis) b.quaternion.setFromAxisAngle(new C.Vec3(...axis), ang); w.addBody(b) }
    const { hx, hy } = this, H = Math.PI / 2; wall([0, 0, 0]); wall([0, -hy, 0], [1, 0, 0], -H); wall([0, hy, 0], [1, 0, 0], H); wall([-hx, 0, 0], [0, 1, 0], H); wall([hx, 0, 0], [0, 1, 0], -H)
    const R = (a, b) => a + Math.random() * (b - a), side = Math.random() < 0.5 ? -1 : 1, hits = []; let step = 0
    const bodies = dice.map((d, i) => {
      const s = shape(spec(d)[0]), b = new C.Body({ mass: 1, linearDamping: 0.12, angularDamping: 0.12 }); s.shp.collisionFilterGroup = 1; s.shp.collisionFilterMask = 4; b.addShape(s.shp)
      const sp = new C.Sphere((s.inr + s.out) / 2); sp.collisionFilterGroup = 2; sp.collisionFilterMask = 2; b.addShape(sp)
      const row = Math.floor(i / 6); b.position.set(side * (hx - 1.5 - row * 2.2), ((i % 6) - Math.min(5, dice.length - 1) / 2) * 2.3 * Math.min(1, hy / 7) + R(-0.3, 0.3), 3 + row + R(0, 1.5)); b.quaternion.setFromEuler(R(0, 6), R(0, 6), R(0, 6)); b.velocity.set(-side * R(0.9, 1.5) * Math.min(22, hx * 1.7), R(-6, 6), R(-4, 2)); b.angularVelocity.set(R(-18, 18), R(-18, 18), R(-18, 18))
      b.addEventListener('collide', e => { const v = Math.abs(e.contact.getImpactVelocityAlongNormal()); if (v > 3 && hits.length < 60) hits.push([step, Math.min(1, v / 25)]) }); w.addBody(b); return b
    })
    const frames = []; let still = 0
    for (; step < 330 && still < 8; step++) { w.step(1 / 60); frames.push(bodies.map(b => [b.position.x, b.position.y, b.position.z, b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w])); still = step > 30 && bodies.every(b => b.velocity.lengthSquared() < 0.05 && b.angularVelocity.lengthSquared() < 0.08) ? still + 1 : 0; if (step > 200) bodies.forEach(b => { b.linearDamping = b.angularDamping = 0.5 }) }
    const metal = style === 'metal', glass = style === 'glass'
    const meshes = dice.map((d, i) => {
      const [kind, labels, idx] = spec(d), s = shape(kind), q = new THREE.Quaternion(...frames.at(-1)[i].slice(3)), up = new V(0, 0, 1); let at, ln
      if (kind === 4) { const lab = ['1', '2', '3', '4']; let top = 0, best = -9; s.vs.forEach((v, n) => { const z = v.clone().applyQuaternion(q).z; if (z > best) { best = z; top = n } }); [lab[top], lab[idx]] = [lab[idx], lab[top]]; at = d4tex(lab, d.c || color, style); ln = [0, 1, 2, 3] }
      else { let top = 0, best = -9; s.faces.forEach((f, n) => { const z = f.n.clone().applyQuaternion(q).dot(up); if (z > best) { best = z; top = n } }); ln = labels.map((_, n) => n); [ln[top], ln[idx]] = [ln[idx], ln[top]]; at = atlas(labels, d.c || color, style) }
      const pos = [], uv = [], nor = []
      s.faces.forEach((f, n) => { const c = ln[n], cu = (c % at.n + 0.5) / at.n, cv = 1 - (Math.floor(c / at.n) + 0.5) / at.n, k = (kind === 4 ? 55 / 128 : 0.5 / TXT[kind] * 0.55) / at.n; for (let t = 1; t < f.v.length - 1; t++) for (const vi of [f.v[0], f.v[t], f.v[t + 1]]) { const p = s.vs[vi], o = p.clone().sub(f.c); pos.push(p.x, p.y, p.z); nor.push(f.n.x, f.n.y, f.n.z); const lim = 0.49 / at.n; uv.push(cu + Math.max(-lim, Math.min(lim, o.dot(f.right) * k)), cv + Math.max(-lim, Math.min(lim, o.dot(f.up) * k))) } })
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
      const m = new THREE.Mesh(g, this.dieMat(at.tx, metal, glass)); m.userData = { own: kind === 4, r: s.out }; this.r.initTexture(at.tx)
      const ed = new THREE.LineSegments(new THREE.EdgesGeometry(g, 10), this.edgeMat()); ed.scale.setScalar(1.002); m.add(ed); const sh = m.userData.sh = new THREE.Mesh(this.quad, this.shadeMat()); sh.renderOrder = -1; this.sc.add(sh, m); return m
    })
    return new Promise(res => { this.groups.push({ frames, meshes, hits, onHit, res, at: 0, own: glass ? 0.8 : 1 }); if (!this.on) { this.on = true; this.last = 0; this.host.style.visibility = 'visible'; this.onBusy?.(true); this.loop() } })
  }
  loop() {
    this.raf = requestAnimationFrame(() => this.loop()); const n = performance.now(), gap = this.last ? n - this.last : 0; this.last = n
    // slow graphics get fewer pixels, for this roll and the next ones
    this.slow = gap > 22 ? this.slow + Math.min(3, gap / 22) : Math.max(0, this.slow - 0.25); if (this.slow >= 6 && this.pr > 0.6) { this.pr = Math.max(0.6, this.pr * 0.7); this.slow = 0 }
    for (const g of [...this.groups]) {
      g.at += g.seen ? Math.min(gap, 120) : 0; g.seen = true // a hitch must not swallow part of the throw
      const f = g.at / 1000 * STEPS, i = Math.min(g.frames.length - 1, Math.floor(f)), j = Math.min(g.frames.length - 1, i + 1), mix = Math.min(1, f - i); while (g.hits.length && g.hits[0][0] <= f) g.onHit?.(g.hits.shift()[1])
      g.meshes.forEach((m, k) => { const p = g.frames[i][k], q = g.frames[j][k]; m.position.set(p[0], p[1], p[2]).lerp(A.set(q[0], q[1], q[2]), mix); m.quaternion.set(p[3], p[4], p[5], p[6]).slerp(Q.set(q[3], q[4], q[5], q[6]), mix)
        const { sh, r } = m.userData, z = Math.max(0, m.position.z), w = r * (2.5 + z * 0.16); sh.position.set(m.position.x + z * 0.4, m.position.y + z * 0.3, 0.02); sh.scale.set(w, w, 1); sh.material.opacity = 0.5 / (1 + z * 0.16) * (g.a ?? 1) })
      if (i === g.frames.length - 1) { g.end ||= n; if (g.res && n - g.end > 80) { g.res(); g.res = null } const a = g.a = Math.min(1, 1 - (n - g.end - 1900) / 450); g.meshes.forEach(m => { m.material.opacity = g.own * Math.max(0, a); m.children[0].material.opacity = 0.38 * Math.max(0, a) }); if (a <= 0) { g.meshes.forEach(m => { const { sh, own } = m.userData; this.sc.remove(m, sh); sh.material.dispose(); if (own) m.material.map.dispose(); m.geometry.dispose(); m.material.dispose(); m.children[0].geometry.dispose(); m.children[0].material.dispose() }); this.groups.splice(this.groups.indexOf(g), 1) } }
    }
    // lying still: one sharp picture, then nothing to do until the dice fade
    const rest = this.groups.length > 0 && this.groups.every(g => g.end && n - g.end < 1850 && g.at / 1000 * STEPS >= g.frames.length)
    if (!rest || !this.rested) { const pr = rest ? this.full : this.pr; if (this.r.getPixelRatio() !== pr) this.r.setPixelRatio(pr); this.r.render(this.sc, this.cam); if (rest || this.rested) this.last = 0 }
    this.rested = rest; if (!this.groups.length) { cancelAnimationFrame(this.raf); this.on = false; this.host.style.visibility = 'hidden'; this.onBusy?.(false) }
  }
}
