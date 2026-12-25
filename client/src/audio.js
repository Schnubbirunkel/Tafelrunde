// Playback. The server only stores "playing since T at position P", so every
// client computes the same position and stays in sync.
import { THROWS, pickThrow, loadThrow, loadThrows } from './dice/knock.js'
import { signal, effect } from '@preact/signals'
import * as S from './store.js'
import { src } from './art.js'
import { kindOf, loops, ytId } from '../../shared/audio.js'
export { ytId }

const load = (k, d) => { try { return { ...d, ...JSON.parse(localStorage.getItem(k)) } } catch { return d } }
export const vol = signal(load('vol', { master: 0.7, music: 1, amb: 1, sfx: 1, dice: 0.6, mute: false }))
effect(() => { try { localStorage.setItem('vol', JSON.stringify(vol.value)) } catch {} })
export const needClick = signal(false)
export const errors = signal({})
export const halted = signal({}) // YouTube videos that stand still although they should play
// Players the browser keeps silent until the next click. One flag is not enough: a player that starts must not hide another one that is still blocked.
const blocked = new Set()
const block = (x, on = true) => { if (on) blocked.add(x); else blocked.delete(x); needClick.value = blocked.size > 0 }

// Safari only lets an audio element play that was started inside a click, and here
// playback starts when the server answers, after the click. So every click starts a few
// silent spare elements; from then on they may play anything at any time.
const SPARES = 8, spare = []
let quiet
const silence = () => { if (quiet) return quiet; const n = 800, v = new DataView(new ArrayBuffer(44 + n)), w = (o, x) => [...x].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0))); w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); w(36, 'data'); v.setUint32(40, n, true); for (let i = 0; i < n; i++) v.setUint8(44 + i, 128); return (quiet = URL.createObjectURL(new Blob([v], { type: 'audio/wav' }))) }
const stock = () => { while (spare.length < SPARES) { const a = new Audio(silence()); spare.push(a); a.play().catch(() => { const i = spare.indexOf(a); if (i >= 0) spare.splice(i, 1) }) } }
const take = () => spare.pop() || new Audio()
const giveBack = (a) => { const ok = a.played.length > 0; a.onended = a.onerror = a.onloadedmetadata = null; a.pause(); a.loop = false; a.removeAttribute('src'); a.load(); if (ok && spare.length < SPARES) spare.push(a) }
const live = new Map()
export const position = (d) => { if (!d.play) return 0; const p = (d.play.pos || 0) + (d.play.on ? (S.now() - d.play.at) / 1000 : 0); return d.dur ? (loops(d) ? p % d.dur : Math.min(p, d.dur)) : p }

let ytReady
const ytApi = () => (ytReady ||= new Promise((ok, no) => { window.onYouTubeIframeAPIReady = () => ok(window.YT); const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; s.onerror = no; document.head.append(s) }))
class Yt {
  constructor(d) { this.d = d; const box = document.getElementById('yt'); const el = document.createElement('div'); this.wrap = document.createElement('div'); this.wrap.append(el); box?.append(this.wrap); ytApi().then(YT => { if (this.dead) return; this.p = new YT.Player(el, { width: 200, height: 200, videoId: ytId(d.src), host: 'https://www.youtube-nocookie.com', playerVars: { autoplay: 1, controls: 0, start: Math.floor(position(d)), playsinline: 1 }, events: { onReady: () => { this.ok = true; this.dur = this.p.getDuration(); this.p.playVideo(); this.sync(); this.check(); if (this.dur && !this.d.dur) S.send({ t: 'dur', id: d.id, dur: this.dur }) }, onStateChange: e => { if (e.data === 1) { block(this, false); halt(d.id, false) } else if (e.data === 2) this.check(); if (e.data === 0 && loops(this.d)) { this.p.seekTo(0); this.p.playVideo() } }, onError: () => err(d.id) } }) }).catch(() => err(d.id)) }
  // YouTube or the browser may hold a video back. Say so instead of starting it over and over.
  check() { clearTimeout(this.tm); this.tm = setTimeout(() => { if (this.dead || this.out) return; const s = this.p.getPlayerState(); if (s === -1 || s === 5) block(this); halt(this.d.id, s === 2) }, 3000) }
  volume(v) { this.v = v; if (this.ok) this.p.setVolume(v * 100) }
  sync() { if (!this.ok) return; if (this.v != null) this.p.setVolume(this.v * 100); const w = position(this.d); if (Math.abs(this.p.getCurrentTime() - w) > 2.5) this.p.seekTo(w, true) }
  again() { if (this.ok) { this.p.playVideo(); this.check() } }
  stop() { this.dead = true; clearTimeout(this.tm); block(this, false); halt(this.d.id, false); try { this.p?.destroy() } catch {} this.wrap.remove() }
}
class El {
  constructor(d) {
    this.d = d; const a = (this.a = take()); a.preload = 'auto'; a.loop = loops(d); a.src = src(d.src) || d.src
    a.onloadedmetadata = () => { if (Number.isFinite(a.duration) && !this.d.dur) S.send({ t: 'dur', id: d.id, dur: a.duration }); this.sync(true) }
    a.onerror = () => { block(this, false); err(d.id) }; a.volume = 0; this.start()
  }
  start() { this.a.play().then(() => { block(this, false); if (!this.dead) this.sync(true) }).catch(e => { if (e.name === 'NotAllowedError' && !this.dead) block(this) }) }
  again() { this.start() }
  volume(v) { this.a.volume = Math.max(0, Math.min(1, v)) }
  sync(hard) { const a = this.a; a.loop = loops(this.d); if (!a.duration || !Number.isFinite(a.duration)) return; let w = position({ ...this.d, dur: a.duration }); if (!loops(this.d) && w >= a.duration - 0.2) return; const off = Math.abs(a.currentTime - w); if ((loops(this.d) ? Math.min(off, a.duration - off) : off) > (hard ? 0.35 : 1.5)) a.currentTime = w; if (a.paused && !blocked.has(this)) this.start() }
  stop() { this.dead = true; block(this, false); giveBack(this.a) }
}
let ac
const ctx = () => { try { return (ac ||= new AudioContext()) } catch { return null } }
/** Short ambience from this server loops without a gap; an audio element would pause briefly at the seam. */
class Loop {
  constructor(d) {
    this.d = d; const c = ctx(), g = (this.gain = c.createGain()); g.gain.value = 0; g.connect(c.destination)
    this.again()
    fetch(src(d.src)).then(r => { if (!r.ok) throw r.status; return r.arrayBuffer() }).then(b => c.decodeAudioData(b)).then(b => {
      if (this.dead) return
      const n = (this.n = c.createBufferSource()); n.buffer = b; n.loop = true; n.connect(g)
      // Files from the library repeat their beginning at the end (server/soundfile.js): looping inside skips the silence MP3 adds at both ends
      const skip = this.d.seam ? 0.1 : 0, len = skip ? this.d.dur : b.duration; if (skip) { n.loopStart = skip; n.loopEnd = Math.min(b.duration, skip + len) }
      n.start(0, skip + (position(this.d) % len))
    }).catch(() => !this.dead && err(d.id))
  }
  again() { const c = ctx(); if (c.state === 'running') return; c.resume().then(() => block(this, false), () => {}); setTimeout(() => { if (!this.dead && c.state !== 'running') block(this) }, 400) }
  volume(v) { this.gain.gain.value = v }
  sync() {}
  stop() { this.dead = true; block(this, false); try { this.n?.stop() } catch {} this.gain.disconnect() }
}
const gapless = (d) => (kindOf(d) === 'amb' || d.seam) && loops(d) && d.dur > 0 && d.dur <= 150 && /^(a_|\/sounds\/)/.test(d.src) && ctx()
const make = (d) => (ytId(d.src) ? new Yt(d) : gapless(d) ? new Loop(d) : new El(d))
const err = (id) => (errors.value = { ...errors.value, [id]: true })
const halt = (id, on) => { if (!!halted.value[id] !== on) { const h = { ...halted.value }; if (on) h[id] = true; else delete h[id]; halted.value = h } }
const target = (d) => (vol.value.mute ? 0 : vol.value.master * (d.vol ?? 0.7) * (vol.value[kindOf(d)] ?? 1))

function update() {
  if (!S.me.value) { for (const [k, x] of live) { x.stop(); live.delete(k) } return }
  for (const d of S.docs.values()) {
    if (d.type !== 'track' || kindOf(d) === 'sfx') continue
    let x = live.get(d.id); const key = [d.src, d.play?.at, d.play?.pos, loops(d)].join('|')
    if (d.play?.on) {
      if (x && x.key !== key) { const same = x.d.src === d.src && !(x instanceof Loop) && !gapless(d); x.key = key; x.d = d; if (same) x.sync(true); else { x.stop(); x = null } }
      if (!x) { if (errors.value[d.id]) { const e = { ...errors.value }; delete e[d.id]; errors.value = e } x = make(d); x.key = key; x.v = 0; x.g = 0; live.set(d.id, x) }
      x.d = d; x.out = false
    } else if (x) x.out = true
  }
  for (const [k, x] of live) if (!S.docs.has(k)) x.out = true
}
// fades: 1.5 s in and out
setInterval(() => { for (const [k, x] of live) { x.g = Math.max(0, Math.min(1, (x.g || 0) + (x.out ? -0.07 : 0.07))); x.volume(target(x.d) * x.g * x.g); if (x.out && x.g <= 0) { x.stop(); live.delete(k) } } }, 100)
setInterval(() => live.forEach(x => !x.out && x.sync()), 8000)
effect(() => { S.rev.track.value; S.me.value; update() })

export function unlock() { const w = [...blocked]; blocked.clear(); needClick.value = false; ctx()?.resume(); w.forEach(x => x.again?.()) }
const shots = new Set(), NEXT = {} // NEXT: a missed effect, nothing to restart
/** Effects run beside everything else and may overlap. */
export function playSfx(s, v = 0.8) {
  if (vol.value.mute) return
  const a = take(), done = () => { if (shots.delete(a)) giveBack(a) }; a.src = src(s) || s; shots.add(a); a.onended = a.onerror = done
  a.volume = Math.min(1, vol.value.master * (vol.value.sfx ?? 1) * v); a.play().catch(e => { done(); if (e.name === 'NotAllowedError') block(NEXT) })
}
export const stopSfx = () => { const l = [...shots]; shots.clear(); l.forEach(giveBack) }
S.on('sfx', m => playSfx(m.src, m.vol)); S.on('sfxStop', stopSfx)
/** Dice: fetch the recordings before the first throw; knock() plays one, `wait` seconds from now. */
export const readyKnock = () => { const c = ctx(); if (c) loadThrows(c).catch(e => console.warn('No dice sound', e)) }
export async function knock(wait = 0) {
  const c = ctx(); if (!c || c.state !== 'running' || vol.value.mute || !vol.value.dice) return
  const at = c.currentTime + wait, key = pickThrow(vol.value.throw), buf = await loadThrow(c, key).catch(() => null); if (!buf || c.currentTime > at + 0.25) return
  const s = c.createBufferSource(), g = c.createGain(); s.buffer = buf; g.gain.value = vol.value.dice * vol.value.master * THROWS[key].gain; s.connect(g).connect(c.destination); s.start(Math.max(at, c.currentTime))
}
export function chime() { const c = ctx(); if (!c || c.state !== 'running' || vol.value.mute) return; [660, 880].forEach((f, i) => { const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + i * 0.12; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.13 * vol.value.master, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5); o.connect(g).connect(c.destination); o.start(t); o.stop(t + 0.5) }) }
// "click" and not "pointerdown": on touch screens only the finished tap counts as a click for the browser.
const gesture = () => { stock(); if (needClick.value) unlock(); else if (ac && ac.state !== 'running') ac.resume() }
addEventListener('click', gesture, true); addEventListener('keydown', e => { if (e.key !== 'Escape') gesture() }, true)
export const fmt = (s) => (s > 0 && Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '–')
