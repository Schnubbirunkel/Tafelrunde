// Playback. The server only stores "playing since T at position P", so every
// client computes the same position and stays in sync.
import { signal, effect } from '@preact/signals'
import * as S from './store.js'
import { src } from './art.js'

const load = (k, d) => { try { return { ...d, ...JSON.parse(localStorage.getItem(k)) } } catch { return d } }
export const vol = signal(load('vol', { master: 0.7, dice: 0.6, mute: false }))
effect(() => { try { localStorage.setItem('vol', JSON.stringify(vol.value)) } catch {} })
export const needClick = signal(false)
export const errors = signal({})
const live = new Map()
export const ytId = (s) => /(?:youtu\.be\/|v=|embed\/|shorts\/|live\/)([\w-]{11})/.exec(s || '')?.[1] || (/^yt:([\w-]{11})$/.exec(s || '')?.[1])
export const position = (d) => { if (!d.play) return 0; const p = (d.play.pos || 0) + (d.play.on ? (S.now() - d.play.at) / 1000 : 0); return d.dur ? (d.loop ? p % d.dur : Math.min(p, d.dur)) : p }

let ytReady
const ytApi = () => (ytReady ||= new Promise((ok, no) => { window.onYouTubeIframeAPIReady = () => ok(window.YT); const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; s.onerror = no; document.head.append(s) }))
class Yt {
  constructor(d) { this.d = d; const box = document.getElementById('yt'); const el = document.createElement('div'); this.wrap = document.createElement('div'); this.wrap.append(el); box?.append(this.wrap); ytApi().then(YT => { if (this.dead) return; this.p = new YT.Player(el, { width: 208, height: 200, videoId: ytId(d.src), host: 'https://www.youtube-nocookie.com', playerVars: { autoplay: 1, controls: 0, start: Math.floor(position(d)), playsinline: 1 }, events: { onReady: () => { this.ok = true; this.dur = this.p.getDuration(); this.p.playVideo(); this.sync(); if (this.dur && !this.d.dur) S.send({ t: 'dur', id: d.id, dur: this.dur }) }, onStateChange: e => { if (e.data === 0 && this.d.loop) { this.p.seekTo(0); this.p.playVideo() } }, onError: () => err(d.id) } }) }).catch(() => err(d.id)) }
  volume(v) { this.v = v; if (this.ok) this.p.setVolume(v * 100) }
  sync() { if (!this.ok) return; if (this.v != null) this.p.setVolume(this.v * 100); const w = position(this.d); if (Math.abs(this.p.getCurrentTime() - w) > 2.5) this.p.seekTo(w, true) }
  stop() { this.dead = true; try { this.p?.destroy() } catch {} this.wrap.remove() }
}
class El {
  constructor(d) {
    this.d = d; const a = (this.a = new Audio()); a.preload = 'auto'; a.loop = !!d.loop; a.src = src(d.src) || d.src
    a.onloadedmetadata = () => { if (Number.isFinite(a.duration) && !this.d.dur) S.send({ t: 'dur', id: d.id, dur: a.duration }); this.sync(true) }
    a.onerror = () => err(d.id); a.volume = 0; this.start()
  }
  start() { this.a.play().then(() => { needClick.value = false; this.sync(true) }).catch(e => { if (e.name === 'NotAllowedError') needClick.value = true }) }
  volume(v) { this.a.volume = Math.max(0, Math.min(1, v)) }
  sync(hard) { const a = this.a; a.loop = !!this.d.loop; if (!a.duration || !Number.isFinite(a.duration)) return; let w = position({ ...this.d, dur: a.duration }); if (!this.d.loop && w >= a.duration - 0.2) return; if (Math.abs(a.currentTime - w) > (hard ? 0.35 : 1.5)) a.currentTime = w; if (a.paused && !needClick.value) this.start() }
  stop() { this.a.pause(); this.a.removeAttribute('src'); this.a.load() }
}
const err = (id) => (errors.value = { ...errors.value, [id]: true })
const target = (d) => (vol.value.mute ? 0 : vol.value.master * (d.vol ?? 0.7) * (S.game.value?.listVol ?? 1))

function update() {
  if (!S.me.value) { for (const [k, x] of live) { x.stop(); live.delete(k) } return }
  for (const d of S.docs.values()) {
    if (d.type !== 'track' || d.sfx) continue
    let x = live.get(d.id); const key = d.src + '|' + d.play?.at + '|' + d.play?.pos
    if (d.play?.on) {
      if (x && x.key !== key) { const same = x.d.src === d.src; x.key = key; x.d = d; if (same) x.sync(true); else { x.stop(); x = null } }
      if (!x) { if (errors.value[d.id]) { const e = { ...errors.value }; delete e[d.id]; errors.value = e } x = ytId(d.src) ? new Yt(d) : new El(d); x.key = key; x.v = 0; x.g = 0; live.set(d.id, x) }
      x.d = d; x.out = false
    } else if (x) x.out = true
  }
  for (const [k, x] of live) if (!S.docs.has(k)) x.out = true
}
// fades: 1.5 s in and out
setInterval(() => { for (const [k, x] of live) { x.g = Math.max(0, Math.min(1, (x.g || 0) + (x.out ? -0.07 : 0.07))); x.volume(target(x.d) * x.g * x.g); if (x.out && x.g <= 0) { x.stop(); live.delete(k) } } }, 100)
setInterval(() => live.forEach(x => !x.out && x.sync()), 8000)
effect(() => { S.rev.track.value; S.me.value; update() })

export function unlock() { needClick.value = false; ctx()?.resume(); live.forEach(x => (x.a ? x.start() : x.p?.playVideo?.())) }
let ac
const ctx = () => { try { return (ac ||= new AudioContext()) } catch { return null } }
export function playSfx(s, v = 0.8) { if (vol.value.mute) return; const a = new Audio(src(s) || s); a.volume = Math.min(1, vol.value.master * v); a.play().catch(e => { if (e.name === 'NotAllowedError') needClick.value = true }) }
S.on('sfx', m => playSfx(m.src, m.vol))
/** Short synthetic knock for a die hitting the table. */
export function knock(f) { const c = ctx(); if (!c || c.state !== 'running' || vol.value.mute || !vol.value.dice) return; const n = c.sampleRate * 0.05, b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 6; const s = c.createBufferSource(); s.buffer = b; const q = c.createBiquadFilter(); q.type = 'bandpass'; q.frequency.value = 900 + Math.random() * 1500; q.Q.value = 1.4; const g = c.createGain(); g.gain.value = f * vol.value.dice * vol.value.master * 1.6; s.connect(q).connect(g).connect(c.destination); s.start() }
export function chime() { const c = ctx(); if (!c || c.state !== 'running' || vol.value.mute) return; [660, 880].forEach((f, i) => { const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + i * 0.12; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.13 * vol.value.master, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5); o.connect(g).connect(c.destination); o.start(t); o.stop(t + 0.5) }) }
addEventListener('pointerdown', () => { if (needClick.value) unlock(); else if (ctx()?.state === 'suspended') ac.resume() })
export const fmt = (s) => (s > 0 && Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '–')
