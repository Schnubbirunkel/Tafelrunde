import { signal, batch } from '@preact/signals'
import { t } from './i18n.js'

export const TYPES = ['scene', 'item', 'character', 'handout', 'macro', 'table', 'deck', 'track', 'combat', 'sheet', 'book', 'mood', 'map', 'monster']
export const docs = new Map()
export const rev = Object.fromEntries(TYPES.map(k => [k, signal(0)]))
export const user = signal(undefined), game = signal(null), me = signal(null), members = signal([]), sceneId = signal(null), chat = signal([]), chatEnd = signal(false)
export const dicing = signal(false) // 3D dice are on screen: everything decorative waits
export const online = signal(true), sel = signal([]), tool = signal('select'), toasts = signal([]), windows = signal([]), menu = signal(null), tab = signal('chat'), sideOpen = signal(innerWidth > 900)
export const speakAs = signal(''), typing = signal({}), cam = signal(0), gmLayer = signal('token'), preview = signal(false), unread = signal(0), offset = signal(0)
export const bus = new EventTarget()
export const emit = (n, d) => bus.dispatchEvent(new CustomEvent(n, { detail: d }))
export const on = (n, f) => { const h = (e) => f(e.detail); bus.addEventListener(n, h); return () => bus.removeEventListener(n, h) }

export const get = (id) => docs.get(id)
export const list = (type) => { rev[type].value; const o = []; for (const d of docs.values()) if (d.type === type) o.push(d); return o }
export const useDoc = (id) => { const d = docs.get(id); for (const k of d ? [d.type] : TYPES) rev[k].value; return docs.get(id) }
export const scene = () => { rev.scene.value; return docs.get(sceneId.value) }
export const combat = () => list('combat')[0]
export const isGm = () => !!me.value?.gm
export const now = () => Date.now() + offset.value
export const newId = () => 'd_' + [...crypto.getRandomValues(new Uint8Array(8))].map(b => b.toString(16).padStart(2, '0')).join('')
export const canEditDoc = (d) => isGm() || d?.owner === me.value.id || !!d?.edit?.some(x => x === 'all' || x === me.value.id)
export const mine = (it) => isGm() || !!it?.mine || it?.owner === me.value.id
export const cmp = (a, b) => (a.sort || 0) - (b.sort || 0) || (a.name || '').localeCompare(b.name || '')

let toastN = 0
export function toast(msg, tone = 'info') { const id = ++toastN; toasts.value = [...toasts.value.slice(-3), { id, msg: t(msg), tone }]; setTimeout(() => (toasts.value = toasts.value.filter(x => x.id !== id)), tone === 'bad' ? 7000 : 4000) }
export const fail = (e) => toast(e.message || String(e), 'bad')

/* --------------------------------------------------------- documents */
const bump = (type) => { if (rev[type]) rev[type].value++ }
function put(d) { docs.set(d.id, d); bump(d.type) }
function remove(id) { const d = docs.get(id); if (!d) return; docs.delete(id); bump(d.type); if (sel.value.includes(id)) sel.value = sel.value.filter(x => x !== id) }
export function patched(doc, p) {
  const d = structuredClone(doc)
  for (const [k, v] of Object.entries(p)) {
    const path = k.split('.'); let o = d
    for (const x of path.slice(0, -1)) o = o[x] = o[x] && typeof o[x] === 'object' ? o[x] : {}
    if (v === null) delete o[path.at(-1)]; else o[path.at(-1)] = v
  }
  return d
}
const getPath = (d, k) => k.split('.').reduce((o, x) => o?.[x], d)

/* ----------------------------------------------- operations and undo */
const undoS = [], redoS = []
const inverse = (o) => {
  const d = docs.get(o.id || o.d?.id)
  if (o.t === 'new') return { t: 'del', id: o.d.id }
  if (o.t === 'del') return { t: 'new', d: structuredClone(d) }
  return { t: 'up', id: o.id, p: Object.fromEntries(Object.keys(o.p).map(k => { const v = getPath(d, k); return [k, v === undefined ? null : structuredClone(v)] })) }
}
/* Changes show at once, but the server has the last word. While a change is on its way, `base` keeps what the server last said about
   the document. So the echo of an older change cannot push back a newer one, and a change the server refuses disappears again. */
const base = new Map(), sent = new Map() // document id -> { d, ops: [[number, change]] }; number -> message without an answer yet
let opN = 0
const apply = (d, o) => (o.t === 'new' ? structuredClone(o.d) : o.t === 'del' ? null : d && patched(d, o.p))
const withMine = (b) => b.ops.reduce((d, [, o]) => apply(d, o), b.d), show = (id, d) => (d ? put(d) : remove(id))
function local(n, ops) { batch(() => ops.forEach(o => { const id = o.id || o.d.id; let b = base.get(id); if (!b) base.set(id, (b = { d: docs.get(id) || null, ops: [] })); b.ops.push([n, o]); show(id, apply(docs.get(id), o)) })) }
function change(ops) { const n = ++opN, m = ops.length === 1 ? { ...ops[0], n } : { t: 'batch', ops, n }; local(n, ops); sent.set(n, m); if (ws?.readyState === 1) ws.send(JSON.stringify(m)) }
/** News from the server about a document: f turns its last known state into the new one. */
function news(id, f) { const b = base.get(id); if (!b) return show(id, f(docs.get(id))); b.d = f(b.d) || null; show(id, withMine(b)) }
/** The server is through with everything up to change number n. */
function settled(n) {
  for (const k of sent.keys()) if (k <= n) sent.delete(k)
  batch(() => { for (const [id, b] of base) { const c = b.ops.length; b.ops = b.ops.filter(([k]) => k > n); if (b.ops.length === c) continue; if (!b.ops.length) base.delete(id); const d = withMine(b); if (JSON.stringify(d) !== JSON.stringify(docs.get(id) || null)) show(id, d) } })
}
/** Send changes. */
export function commit(ops, { undo = true } = {}) {
  ops = ops.filter(o => o.t === 'new' || docs.has(o.id)); if (!ops.length) return
  if (undo) { undoS.push({ ops, inv: ops.map(inverse).reverse() }); if (undoS.length > 100) undoS.shift(); redoS.length = 0 }
  change(ops)
}
export const up = (id, p, o) => commit([{ t: 'up', id, p }], { undo: docs.get(id)?.type === 'item', ...o })
export const add = (d, o) => { d = { id: newId(), ...d }; commit([{ t: 'new', d }], { undo: d.type === 'item', ...o }); return d.id }
export const del = (id, o) => commit([{ t: 'del', id }], { undo: docs.get(id)?.type === 'item', ...o })
const replay = (from, to, k) => { const e = from.pop(); if (!e) return false; to.push(e); change(e[k]); return true }
export const undo = () => replay(undoS, redoS, 'inv') || toast('Nichts rückgängig zu machen|Nothing to undo')
export const redo = () => replay(redoS, undoS, 'ops') || toast('Nichts zu wiederholen|Nothing to redo')

/* -------------------------------------------------------- connection */
let ws, retry = 0, gid = null, timer, queue = [], hbT, deadT, heard = 0
export let explored = null // what the player had seen of the open scene before, for a table that is only just being set up
export function send(m) { if (ws?.readyState === 1) ws.send(JSON.stringify(m)); else if (m.t === 'chat') queue.push(m) }
export function connect(id) {
  gid = id; clearTimeout(timer)
  const s = ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?game=${id}${isGm() && sceneId.value ? '&scene=' + sceneId.value : ''}`)
  s.onmessage = (e) => { heard++; try { receive(JSON.parse(e.data)) } catch (x) { console.error(x) } }
  s.onopen = () => { retry = 0; clearInterval(hbT); beat(); hbT = setInterval(beat, 20000) }
  s.onclose = () => { if (s !== ws || !gid) return; online.value = false; timer = setTimeout(() => connect(gid), Math.min(10000, 600 * 1.7 ** retry++)) }
}
/** Ask for a sign of life. After standby or a change of network a connection can be dead without the browser noticing. */
function beat() {
  const s = ws, h = heard; if (s?.readyState !== 1) return
  send({ t: 'hb', c: Date.now() }); clearTimeout(deadT); deadT = setTimeout(() => { if (s !== ws || h !== heard) return; const end = s.onclose; s.onclose = s.onmessage = null; s.close(); end() }, 12000)
}
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') beat() })
export function disconnect() { gid = null; clearTimeout(timer); clearTimeout(deadT); clearInterval(hbT); ws?.close(); ws = null; queue = []; explored = null; docs.clear(); base.clear(); sent.clear(); undoS.length = redoS.length = 0; batch(() => { game.value = null; me.value = null; sceneId.value = null; chat.value = []; windows.value = []; sel.value = []; TYPES.forEach(bump) }) }

let bestRtt = 1e9
function receive(m) {
  switch (m.t) {
    case 'init': explored = m.explored; batch(() => {
      docs.clear(); base.clear(); m.docs.forEach(d => docs.set(d.id, d))
      if (bestRtt === 1e9) offset.value = m.now - Date.now()
      game.value = m.game; me.value = m.me; members.value = m.members; sceneId.value = m.scene; chat.value = m.chat; chatEnd.value = m.chat.length < 20; online.value = true
      sel.value = sel.value.filter(x => docs.has(x)); TYPES.forEach(bump)
      // changes made while the connection was down, or lost with it; the server skips what it already has
      for (const [n, x] of sent) local(n, x.t === 'batch' ? x.ops : [x])
    }); emit('scene', { explored }); { const qd = queue; queue = []; for (const x of sent.values()) send(x); qd.forEach(send) } break
    case 'scene': explored = m.explored; batch(() => { for (const d of [...docs.values()]) if (d.type === 'item' || (d.type === 'scene' && !isGm())) docs.delete(d.id); m.docs.forEach(d => docs.set(d.id, d))
      for (const [id, b] of base) if ((b.d || b.ops[0][1].d)?.type === 'item') { b.d = docs.get(id) || null; if (!b.d) { base.delete(id); continue } const d = withMine(b); d ? docs.set(id, d) : docs.delete(id) }
      sceneId.value = m.id; sel.value = []; bump('item'); bump('scene') }); undoS.length = redoS.length = 0; emit('scene', { explored }); break
    case 'ok': settled(m.n); break
    case 'doc': news(m.d.id, () => m.d); break
    case 'up': { const d = docs.get(m.id); if (d && !base.has(m.id)) emit('move', { id: m.id, p: m.p, old: d }); news(m.id, x => x && patched(x, m.p)); break }
    case 'del': news(m.id, () => null); break
    case 'game': game.value = m.g; break
    case 'members': members.value = m.m; break
    case 'chat': if (chat.value.some(x => x.id === m.m.id)) break; if (chat.value.length > 600) chatEnd.value = false; chat.value = [...chat.value.slice(-600), m.m]; if (tab.value !== 'chat' || !sideOpen.value) unread.value++; emit('chat', m.m); break
    case 'chatMore': chat.value = [...m.m, ...chat.value]; chatEnd.value = m.end; break
    case 'chatDel': chat.value = chat.value.filter(x => x.id !== m.id); break
    case 'chatClear': chat.value = []; break
    case 'typing': typing.value = { ...typing.value, [m.u]: Date.now() }; break
    case 'err': toast(m.m, 'bad'); break
    case 'hb': { const rtt = Date.now() - m.c; if (rtt < bestRtt) { bestRtt = rtt; offset.value = m.now + rtt / 2 - Date.now() } break }
    case 'reload': location.reload(); break
    case 'kicked': gid = null; toast('Du bist nicht mehr Teil dieser Runde|You are no longer part of this game', 'bad'); emit('leave'); break
    default: emit(m.t, m)
  }
}
