// The frosted glass over the map. After every picture the board draws, a tiny blurred copy of it is made
// and each pane gets the part that lies under it, so the glass moves with the map. A live backdrop-filter
// looks the same but blurs everything again for each row the mouse lights up in a menu.
// Nothing is ever read back from the canvas: that would be slow, and pictures from other websites forbid it.
const PANES = ':is(.scbar,.tb,.opt,.tray,.zoom,.hud,.side,.win,.dlg-in,.top>.ib):not(.draw *)'
const SIZE = 512, STEPS = [4, 12, 36, 18, 9] // shrinking and enlarging again is the blur
const root = document.documentElement
const sheet = () => { const c = document.createElement('canvas'); c.width = c.height = SIZE; const x = c.getContext('2d', { alpha: false }); x.imageSmoothingQuality = 'high'; return x }

export class Frost {
  constructor(cv) {
    this.cv = cv; this.a = sheet(); this.b = sheet(); this.panes = new Map(); this.stale = true
    this.mo = new MutationObserver(() => { this.stale = true }); this.mo.observe(document.body, { childList: true, subtree: true })
  }
  get off() { return root.classList.contains('noglass') }
  /** The board has drawn: blur a small copy. w, h: size of the board on the page. */
  blur(w, h) {
    if (this.off) return
    let from = this.cv, fw = from.width, fh = from.height, to = this.a, other = this.b; if (!fw || !fh) return
    const min = Math.max(w, h) / SIZE
    for (const s of STEPS) {
      const k = Math.max(s, min), tw = Math.max(2, Math.round(w / k)), th = Math.max(2, Math.round(h / k))
      if (from === this.cv) { to.fillStyle = '#0f2027'; to.fillRect(0, 0, tw, th) }
      to.drawImage(from, 0, 0, fw, fh, 0, 0, tw, th); from = to.canvas; fw = tw; fh = th; [to, other] = [other, to]
    }
    if ('filter' in to) { to.filter = 'saturate(1.7) brightness(.56)'; to.drawImage(from, 0, 0, fw, fh, 0, 0, fw, fh); to.filter = 'none' } else { to.drawImage(from, 0, 0, fw, fh, 0, 0, fw, fh); to.fillStyle = 'rgba(0,0,0,.44)'; to.fillRect(0, 0, fw, fh) }
    this.pic = to.canvas; this.w = fw; this.h = fh; this.fresh = true
    root.classList.add('frost')
  }
  /** Every frame: panes that opened, moved or changed size, and all of them after a new picture. True: a picture is missing, please draw. */
  paint() {
    if (this.off) { if (this.panes.size) this.clear(); return } if (!this.pic) return true
    if (this.stale) this.find()
    const all = this.fresh, B = this.cv.getBoundingClientRect(); this.fresh = false; if (!B.width) return
    for (const p of this.panes.values()) {
      const r = p.box.getBoundingClientRect(); if (r.width < 1 || r.height < 1) continue
      const key = `${r.left | 0},${r.top | 0},${r.width | 0},${r.height | 0}`; if (!all && key === p.key) continue
      p.key = key
      // at least 256 x 257 pixels: smaller canvases may live outside the graphics card, and every copy into them would wait for it
      const k = Math.max(1 / 6, Math.sqrt(70000 / (r.width * r.height))), cw = Math.ceil(r.width * k), ch = Math.ceil(r.height * k), c = p.x.canvas
      if (Math.abs(c.width - cw) > 1 || Math.abs(c.height - ch) > 1) { c.width = cw; c.height = ch }
      const sx = this.w / B.width, sy = this.h / B.height
      p.x.fillStyle = '#0c1a1f'; p.x.fillRect(0, 0, c.width, c.height)
      // the whole picture, shifted: the canvas cuts off what lies outside this pane
      p.x.drawImage(this.pic, 0, 0, this.w, this.h, (B.left - r.left) / r.width * c.width, (B.top - r.top) / r.height * c.height, this.w / sx / r.width * c.width, this.h / sy / r.height * c.height)
    }
  }
  find() {
    this.stale = false; const now = new Set(document.querySelectorAll(PANES))
    for (const [el, p] of this.panes) if (!now.has(el) || p.box.parentNode !== el) { p.box.remove(); this.panes.delete(el) }
    for (const el of now) if (!this.panes.has(el)) { const box = document.createElement('i'), c = document.createElement('canvas'); box.className = 'frosty'; box.setAttribute('aria-hidden', 'true'); box.append(c); el.append(box); this.panes.set(el, { box, x: c.getContext('2d', { alpha: false }) }) }
    this.mo.takeRecords() // our own additions
  }
  clear() { for (const p of this.panes.values()) p.box.remove(); this.panes.clear(); this.pic = null; this.stale = true; root.classList.remove('frost') }
  destroy() { this.mo.disconnect(); this.clear() }
}
