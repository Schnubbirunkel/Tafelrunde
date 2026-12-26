import { db, get, all, run, tx, newId, rng, putDoc, GAME_DEFAULTS, role as roleOf } from './db.js'
import { processChat } from './chat.js'
import { roll, DiceError } from '../shared/dice.js'
import { attr, subst, systemOf } from '../shared/systems.js'
import { kindOf, loops } from '../shared/audio.js'

export const rooms = new Map()
export function room(id) {
  let r = rooms.get(id)
  if (!r) { const g = get('SELECT * FROM games WHERE id=?', id); if (!g) return null; rooms.set(id, (r = new Room(g))) }
  return r
}

const TYPES = new Set(['scene', 'item', 'character', 'handout', 'macro', 'table', 'deck', 'track', 'combat', 'sheet', 'folder', 'book', 'mood', 'map', 'monster'])
// item fields a player may never touch, even on a token they control
const ITEM_LOCKED = new Set(['id', 'type', 'sceneId', 'ctrl', 'owner', 'hidden', 'layer', 'gmNotes', 'charId', 'kind', 'locked', 'sight', 'light', 'lib'])
const eq = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b)

function patchDoc(doc, patch) {
  const d = structuredClone(doc)
  for (const [k, v] of Object.entries(patch)) {
    const path = k.split('.')
    if (path.some(p => p === '__proto__' || p === 'constructor' || p === 'prototype')) continue
    let o = d
    for (const p of path.slice(0, -1)) o = o[p] = o[p] && typeof o[p] === 'object' ? o[p] : {}
    const last = path.at(-1)
    if (v === null) { if (Array.isArray(o)) o[last] = null; else delete o[last] } else o[last] = v
  }
  d.id = doc.id; d.type = doc.type
  return d
}

/** How full a bar looks to players who may not know the numbers: steps of 5 %, as the exact share would give them away. */
const share = (k) => (k <= 0 ? 0 : k >= 1 ? 1 : Math.max(0.05, Math.min(0.95, Math.round(k * 20) / 20)))

class Room {
  constructor(g) {
    this.id = g.id; this.name = g.name; this.owner = g.owner; this.invite = g.invite
    this.data = { ...GAME_DEFAULTS, ...JSON.parse(g.data) }
    this.docs = new Map(all('SELECT data FROM docs WHERE game_id=?', g.id).map(r => { const d = JSON.parse(r.data); return [d.id, d] }))
    this.clients = new Set(); this.dirty = new Set(); this.gone = new Set(); this.timers = new Map()
    if (!this.combat()) this.put({ id: newId('d'), type: 'combat', entries: [], turn: 0, round: 0, on: false })
    for (const d of this.docs.values()) if (d.type === 'track' && d.play?.on) this.armTrack(d)
  }
  combat() { for (const d of this.docs.values()) if (d.type === 'combat') return d }
  members() { return all('SELECT u.id,u.name,u.guest,u.settings,m.role FROM members m JOIN users u ON u.id=m.user_id WHERE m.game_id=? ORDER BY m.joined', this.id).map(m => ({ id: m.id, name: m.name, guest: !!m.guest, role: m.role, color: JSON.parse(m.settings).color, img: JSON.parse(m.settings).img, dice: JSON.parse(m.settings).dice, online: [...this.clients].some(c => c.uid === m.id) })) }
  sceneFor(uid) { const a = this.data.assign[uid]; return a && this.docs.has(a) ? a : this.docs.has(this.data.activeScene) ? this.data.activeScene : null }

  /* ------------------------------------------------------- permissions */
  has(list, uid) { return !!list && (list.includes(uid) || list.includes('all')) }
  canEdit(c, d) { return c.gm || (d.type === 'character' || d.type === 'handout' ? this.has(d.edit, c.uid) : d.owner === c.uid) }
  canView(c, d) { return !!this.view(d, c) }
  canControl(c, it) {
    if (c.gm) return true
    if (it.owner === c.uid || this.has(it.ctrl, c.uid)) return true
    const ch = it.charId && this.docs.get(it.charId)
    return !!ch && this.has(ch.edit, c.uid)
  }

  /** What a client may see of a document; null if nothing. */
  view(d, c) {
    if (c.gm) return d
    switch (d.type) {
      case 'scene': { if (d.id !== c.sceneId) return null; const { gmNotes, tracks, ...r } = d; return r }
      case 'item': {
        if (d.sceneId !== c.sceneId) return null
        if (d.layer === 'gm' || (d.hidden && d.owner !== c.uid)) return null
        const mine = this.canControl(c, d)
        const { gmNotes, ...r } = d
        if (d.kind === 'wall') { delete r.src; delete r.mapId; if (d.door === 'secret' && !d.open) { r.door = ''; delete r.lock } } // once it stands open, everyone can look through
        if (d.kind === 'token') {
          if (!mine) {
            r.bars = (d.bars || []).map(b => (!b || !b.vis ? null : b.vis === 'pct' ? { p: b.m > 0 ? share(b.v / b.m) : 0, vis: 'pct' } : b))
            if (!d.showName) delete r.name
            if (!d.showDesc) delete r.desc
            delete r.charId; delete r.initFormula
          } else r.mine = true
        }
        if (d.kind === 'pin' && d.ref) { const t = this.docs.get(d.ref); if (!t || !this.view(t, c)) delete r.ref }
        return r
      }
      case 'character': { if (!this.has(d.view, c.uid) && !this.has(d.edit, c.uid)) return null; const { gmNotes, ...r } = d; return r }
      case 'handout': { if (!this.has(d.view, c.uid) && !this.has(d.edit, c.uid)) return null; const { gmNotes, ...r } = d; return r }
      case 'book': { if (!this.has(d.view, c.uid)) return null; const { view, ...r } = d; return r }
      case 'macro': return d.owner === c.uid || d.shared ? d : null
      case 'table': return d.show ? { id: d.id, type: 'table', name: d.name, show: true, rows: [] } : null
      case 'track': return this.data.playersAudio || d.play?.on || d.owner === c.uid ? d : null
      case 'mood': return this.data.playersAudio ? d : null
      case 'sheet': return d
      case 'folder': return null
      case 'combat': {
        const hiddenTurn = d.entries[d.turn]?.hidden
        const vis = d.entries.filter(e => !e.hidden)
        return { ...d, entries: vis.map(({ note, ...e }) => { const mine = this.entryMine(c, e); return { ...e, ...(!mine && this.nameless(e.ref) ? { name: '???' } : {}), mine } }), turn: hiddenTurn ? -1 : vis.indexOf(d.entries[d.turn]) }
      }
      case 'deck': {
        if (!d.show) return null
        const known = new Set([...(d.discard || []), ...(d.hands?.[c.uid] || []), ...(d.table || [])])
        return { id: d.id, type: 'deck', name: d.name, back: d.back, show: true, draw: d.draw, left: d.pile.length, discard: d.discard, cards: d.cards.filter(x => known.has(x.id)), hands: { [c.uid]: d.hands?.[c.uid] || [] }, counts: Object.fromEntries(Object.entries(d.hands || {}).map(([u, h]) => [u, h.length])) }
      }
    }
    return null
  }
  /** A token whose name the GM keeps from the players. */
  nameless(id) { const it = this.docs.get(id); return it?.kind === 'token' && !it.showName }
  entryMine(c, e) { const it = this.docs.get(e.ref); return !!it && (it.type === 'item' ? this.canControl(c, it) : this.canEdit(c, it)) }

  allowed(c, op, d, patch) {
    if (c.gm) return true
    const S = this.data
    if (d.type === 'item') {
      if (op === 'new') {
        if (d.sceneId !== c.sceneId || d.layer !== 'token') return false
        if (d.kind === 'token') { const ch = this.docs.get(d.charId); return S.playersTokens && !!ch && this.canEdit(c, ch) }
        return S.playersDraw && ['shape', 'text', 'template'].includes(d.kind)
      }
      if (op === 'del') return d.kind !== 'wall' && this.canControl(c, d) && !d.locked && (d.owner === c.uid || S.playersTokens)
      if (d.kind === 'wall' || d.kind === 'pin' || d.locked) return false
      return this.canControl(c, d) && Object.keys(patch).every(k => !ITEM_LOCKED.has(k.split('.')[0]))
    }
    if (d.type === 'character') {
      if (op === 'new') return S.playersChars
      if (op === 'del') return d.owner === c.uid
      return this.canEdit(c, d) && Object.keys(patch).every(k => !['owner', 'gmNotes', 'edit', 'view'].includes(k.split('.')[0]) || d.owner === c.uid && k !== 'owner' && k !== 'gmNotes')
    }
    if (d.type === 'handout') return op === 'new' || (op === 'del' ? d.owner === c.uid : this.canEdit(c, d) && !('owner' in patch) && !('gmNotes' in patch))
    if (d.type === 'macro') return op === 'new' || d.owner === c.uid && !(patch && ('owner' in patch || 'shared' in patch))
    if (d.type === 'track' || d.type === 'mood') return S.playersAudio
    return false
  }

  /* ---------------------------------------------------------- storage */
  put(doc) {
    const old = this.docs.get(doc.id)
    const before = new Map([...this.clients].map(c => [c, old && this.view(old, c)]))
    this.docs.set(doc.id, doc); this.dirty.add(doc.id); this.gone.delete(doc.id); this.schedule()
    for (const c of this.clients) {
      const a = before.get(c), b = this.view(doc, c)
      if (!b) { if (a) c.send({ t: 'del', id: doc.id }); continue }
      if (doc.type === 'item' && doc.sceneId !== c.sceneId) { if (a && old.sceneId === c.sceneId) c.send({ t: 'del', id: doc.id }); continue }
      if (!a) { c.send({ t: 'doc', d: b }); continue }
      const p = {}
      for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (!eq(a[k], b[k])) p[k] = b[k] === undefined ? null : b[k]
      if (Object.keys(p).length) c.send({ t: 'up', id: doc.id, p })
    }
    const cb = doc.kind === 'token' && old && !old.showName !== !doc.showName && this.combat()
    if (cb && cb.entries.some(e => e.ref === doc.id)) for (const c of this.clients) if (!c.gm) c.send({ t: 'doc', d: this.view(cb, c) })
    // a changed character may change who sees its tokens' details
    if (doc.type === 'character' && old && (!eq(old.edit, doc.edit))) for (const d of this.docs.values()) if (d.type === 'item' && d.charId === doc.id) for (const c of this.clients) if (d.sceneId === c.sceneId) { const v = this.view(d, c); if (v) c.send({ t: 'doc', d: v }) }
    if (doc.type === 'handout' && old && !eq(old.view, doc.view)) for (const d of this.docs.values()) if (d.type === 'item' && d.ref === doc.id) for (const c of this.clients) if (d.sceneId === c.sceneId) { const v = this.view(d, c); if (v) c.send({ t: 'doc', d: v }) }
  }
  drop(id) {
    const d = this.docs.get(id); if (!d) return
    for (const c of this.clients) if (this.view(d, c)) c.send({ t: 'del', id })
    this.docs.delete(id); this.dirty.delete(id); this.gone.add(id); this.schedule()
    if (d.type === 'track') this.disarm(id)
    if (d.type === 'scene') {
      for (const x of [...this.docs.values()]) if (x.type === 'item' && x.sceneId === id) this.drop(x.id)
      run('DELETE FROM explored WHERE scene_id=?', id)
      const assign = Object.fromEntries(Object.entries(this.data.assign).filter(([, s]) => s !== id)), was = this.data.activeScene === id
      if (was || Object.keys(assign).length < Object.keys(this.data.assign).length) this.setData({ assign, ...(was ? { activeScene: null } : {}) })
      for (const c of this.clients) if (c.sceneId === id) this.showScene(c, this.startScene(c))
    }
    const cb = this.combat()
    if (cb && (d.type === 'item' || d.type === 'character') && cb.entries.some(e => e.ref === id)) this.setCombat(cb.entries.filter(e => e.ref !== id), cb)
  }
  schedule() { if (!this.closed) this.saveT ||= setTimeout(() => { try { this.flush() } catch (e) { console.error('[save]', e) } }, 400) }
  flush() {
    clearTimeout(this.saveT); this.saveT = null
    if (this.closed || (!this.dirty.size && !this.gone.size)) return
    tx(() => {
      for (const id of this.dirty) { const d = this.docs.get(id); if (d) putDoc(this.id, d) }
      for (const id of this.gone) run('DELETE FROM docs WHERE id=?', id)
      run('UPDATE games SET updated=? WHERE id=?', Date.now(), this.id)
    })
    this.dirty.clear(); this.gone.clear()
  }
  /** The game is being deleted: send everyone away and never write to the database again. */
  close() {
    this.closed = true; clearTimeout(this.saveT); for (const id of [...this.timers.keys()]) this.disarm(id)
    this.cast({ t: 'kicked' }); if (rooms.get(this.id) === this) rooms.delete(this.id); for (const c of [...this.clients]) c.ws?.close()
  }
  setData(p) {
    Object.assign(this.data, p)
    run('UPDATE games SET data=?, name=? WHERE id=?', JSON.stringify(this.data), this.name, this.id)
    for (const c of this.clients) c.send({ t: 'game', g: this.gameView(c) })
    for (const c of this.clients) this.syncScene(c)
  }
  gameView(c) { const { assign, libOff, ...d } = this.data; return { id: this.id, name: this.name, owner: this.owner, invite: c.gm ? this.invite : undefined, ...d, ...(c.gm ? { assign } : { activeScene: undefined }) } }

  startScene(c) { return this.sceneFor(c.uid) || (c.gm ? [...this.docs.values()].find(d => d.type === 'scene')?.id : null) || null }

  /* ---------------------------------------------------------- clients */
  join(c) {
    c.sceneId = c.gm && this.docs.get(c.want)?.type === 'scene' ? c.want : this.startScene(c)
    this.clients.add(c)
    const chat = all('SELECT id,data FROM messages WHERE game_id=? ORDER BY id DESC LIMIT 400', this.id).reverse().map(r => ({ ...JSON.parse(r.data), id: r.id })).filter(m => this.sees(c, m)).slice(-150)
    c.send({ t: 'init', now: Date.now(), game: this.gameView(c), me: { id: c.uid, name: c.name, gm: c.gm }, members: this.members(), docs: this.sceneDocs(c, true), scene: c.sceneId, explored: this.explored(c), chat })
    this.presence()
  }
  leave(c) {
    this.clients.delete(c); if (this.closed) return
    this.cast({ t: 'gone', u: c.uid }); this.presence()
    if (!this.clients.size) { this.flush(); setTimeout(() => { if (!this.clients.size && !this.timers.size && rooms.get(this.id) === this) { this.flush(); rooms.delete(this.id) } }, 60000).unref() }
  }
  presence() { this.cast({ t: 'members', m: this.members() }) }
  sceneDocs(c, everything) {
    const out = []
    for (const d of this.docs.values()) {
      if (d.type === 'item' ? d.sceneId !== c.sceneId : !everything && !(d.type === 'scene' && d.id === c.sceneId)) continue
      const v = this.view(d, c); if (v) out.push(v)
    }
    return out
  }
  explored(c) { return c.sceneId ? get('SELECT data FROM explored WHERE scene_id=? AND user_id=?', c.sceneId, c.uid)?.data || null : null }
  showScene(c, id) { c.sceneId = id; c.send({ t: 'scene', id, docs: this.sceneDocs(c), explored: this.explored(c) }) }
  syncScene(c) { if (c.gm) return; const s = this.sceneFor(c.uid); if (s !== c.sceneId) this.showScene(c, s) }
  cast(m, but, pred) { const s = JSON.stringify(m); for (const c of this.clients) if (c !== but && (!pred || pred(c))) c.raw(s) }
  castScene(m, from) { this.cast(m, from, c => c.sceneId === from.sceneId) }

  /* ------------------------------------------------------------- chat */
  sees(c, m) { return !m.to || (m.to.includes(c.uid) && !(m.blind && !c.gm)) || (m.gm && c.gm) }
  post(m) {
    const msg = { ts: Date.now(), ...m }
    const id = Number(run('INSERT INTO messages(game_id,data) VALUES(?,?)', this.id, JSON.stringify(msg)).lastInsertRowid)
    const hasRoll = msg.rolls?.length || msg.check
    for (const c of this.clients) {
      if (this.sees(c, msg)) c.send({ t: 'chat', m: { ...msg, id } })
      else if (msg.gm && hasRoll && this.data.secretRollNote) c.send({ t: 'chat', m: { id, ts: msg.ts, uid: msg.uid, name: msg.uid === c.uid ? msg.name : c.gm ? msg.name : this.roleName(msg), kind: 'secret', color: msg.color } })
    }
  }
  roleName(m) { return m.alias || m.name }
  color(uid) { return this.members().find(m => m.id === uid)?.color }

  /* ------------------------------------------------- bars <-> sheets */
  /** Linked token bars and character attributes always show the same value. */
  linkFromChar(ch, keys) {
    const def = systemOf(ch.system, this.docs.get(ch.system)), g = k => { const v = attr(def, ch.attrs, k); return v === undefined || v === '' ? 0 : +v || 0 }
    for (const it of [...this.docs.values()]) {
      if (it.type !== 'item' || it.charId !== ch.id || !it.bars) continue
      const bars = it.bars.map(b => (b?.link ? { ...b, v: g(b.link), m: b.linkMax ? g(b.linkMax) : b.m } : b))
      if (!eq(bars, it.bars)) this.put({ ...it, bars })
    }
  }
  linkFromItem(it, old) {
    const ch = it.charId && this.docs.get(it.charId); if (!ch || !it.bars) return
    const patch = {}
    it.bars.forEach((b, i) => { if (b?.link && old.bars?.[i] && b.v !== old.bars[i].v) patch['attrs.' + b.link] = b.v })
    if (Object.keys(patch).length) { const n = patchDoc(ch, patch); this.put(n); this.linkFromChar(n) }
  }

  create(c, d) {
    if (!TYPES.has(d?.type) || d.type === 'combat') return
    if (this.docs.has(d.id)) return // sent again after a lost connection
    const doc = { ...d, id: /^d_[0-9a-f]{16}$/.test(d.id || '') ? d.id : newId('d') }
    if (!c.gm) {
      delete doc.gmNotes; delete doc.hidden; delete doc.shared
      doc.owner = c.uid
      if (doc.type === 'item') { doc.sceneId = c.sceneId; if (doc.kind === 'token') { doc.ctrl = [c.uid]; doc.sight ??= { on: true } } }
      if (doc.type === 'character' || doc.type === 'handout') { doc.edit = [c.uid]; doc.view = [c.uid] }
    } else doc.owner ||= c.uid
    if (!this.allowed(c, 'new', doc)) return
    if (doc.type === 'item' && !this.docs.has(doc.sceneId)) return
    this.put(doc); this.noteBook(doc, false)
    if (doc.type === 'item' && doc.charId) { const ch = this.docs.get(doc.charId); if (ch) this.linkFromChar(ch) }
    return doc
  }
  /** Remember which shared rulebooks this game does not want, so that they do not come back by themselves. */
  noteBook(d, off) {
    if (d.type !== 'book' || !d.lib) return
    const k = String(d.file).slice(2), ls = (this.data.libOff || []).filter(x => x !== k); if (off || ls.length !== (this.data.libOff || []).length) this.setData({ libOff: off ? [...ls, k] : ls })
  }
  update(c, id, patch) {
    const d = this.docs.get(id)
    if (!d || !patch || typeof patch !== 'object' || d.type === 'combat' || !this.allowed(c, 'up', d, patch)) return
    const n = patchDoc(d, patch)
    // a loop that is switched off plays on from where it is and ends with this round
    if (d.type === 'track' && d.loop && !n.loop && n.dur && n.play?.on) n.play = { ...n.play, at: Date.now(), pos: ((n.play.pos || 0) + (Date.now() - n.play.at) / 1000) % n.dur }
    this.put(n)
    if (d.type === 'item' && !eq(d.bars, n.bars)) this.linkFromItem(n, d)
    if (d.type === 'character' && (!eq(d.attrs, n.attrs) || d.system !== n.system)) this.linkFromChar(n)
    if (d.type === 'track' && (!eq(d.play, n.play) || d.loop !== n.loop)) this.armTrack(n)
  }

  /* ------------------------------------------------------- initiative */
  setCombat(entries, base = this.combat(), extra = {}) {
    const cur = base.entries[base.turn]?.id
    let turn = entries.findIndex(e => e.id === cur); if (turn < 0) turn = Math.min(base.turn, Math.max(0, entries.length - 1))
    this.put({ ...base, entries, turn, ...extra })
  }
  sortCombat(es, asc) { return [...es].sort((a, b) => (asc ? 1 : -1) * ((+a.init || 0) - (+b.init || 0))) }
  tokenOf(charId, c) { return [...this.docs.values()].find(d => d.type === 'item' && d.kind === 'token' && d.charId === charId && d.sceneId === c.sceneId) }
  rollInit(c, ids) {
    const cb = this.combat(); let es = [...cb.entries]
    if (!ids.length) throw new DiceError('Wähle zuerst deine Figur auf der Karte aus|Select your token on the map first')
    for (const id of ids) {
      const it = this.docs.get(id); if (!it) continue
      const ch = it.type === 'character' ? it : it.charId && this.docs.get(it.charId)
      if (it.type === 'character' ? !this.canEdit(c, it) : !this.canControl(c, it)) continue
      const def = ch && systemOf(ch.system, this.docs.get(ch.system))
      const formula = it.initFormula || (def ? subst(def.init || '1d20', k => attr(def, ch.attrs, k)) : '1d20')
      const r = roll(formula, rng), name = it.name || ch?.name || '?'
      const hidden = !!it.hidden || it.layer === 'gm', secret = hidden || (c.gm && this.nameless(id))
      const e = es.find(x => x.ref === id)
      if (e) es = es.map(x => (x === e ? { ...x, init: r.total } : x))
      else es.push({ id: newId('d'), ref: id, name, img: it.img || ch?.img || '', init: r.total, hidden, effects: [] })
      this.post({ uid: c.uid, name, color: this.color(c.uid), as: { id: ch?.id || null, img: it.img || '' }, kind: 'roll', rolls: [{ expr: r.expr, total: r.total, parts: r.parts, dice: r.dice, crit: 0, label: 'Initiative|Initiative' }], ...(secret ? { alias: '???', to: [c.uid], gm: true } : {}) })
    }
    this.setCombat(this.sortCombat(es, cb.asc), cb)
  }
  combatOp(c, o) {
    const cb = this.combat(), cur = cb.entries[cb.turn]
    if (o.a === 'roll') { if (!c.gm && !this.data.playersInit) return; return this.rollInit(c, (o.ids || []).slice(0, 100)) }
    if (o.a === 'next' && (c.gm || (cur && this.entryMine(c, cur)))) return this.step(cb, 1)
    if (!c.gm) return
    switch (o.a) {
      case 'prev': return this.step(cb, -1)
      case 'start': return this.put({ ...cb, on: true, turn: 0, round: 1 })
      case 'stop': return this.put({ ...cb, on: false, round: 0, turn: 0 })
      case 'clear': return this.put({ ...cb, on: false, round: 0, turn: 0, entries: [] })
      case 'sort': return this.setCombat(this.sortCombat(cb.entries, cb.asc), cb)
      case 'asc': return this.setCombat(this.sortCombat(cb.entries, !cb.asc), cb, { asc: !cb.asc })
      case 'goto': return this.put({ ...cb, turn: Math.max(0, Math.min(cb.entries.length - 1, o.i | 0)) })
      case 'add': return this.setCombat(this.sortCombat([...cb.entries, { id: newId('d'), name: String(o.name || '?').slice(0, 80), init: +o.init || 0, effects: [], hidden: !!o.hidden, ref: o.ref, img: o.img }], cb.asc), cb)
      case 'set': return this.setCombat(cb.entries.map(e => (e.id === o.id ? { ...e, ...o.p, id: e.id } : e)), cb)
      case 'del': return this.setCombat(cb.entries.filter(e => e.id !== o.id), cb)
      case 'move': { const es = [...cb.entries], i = es.findIndex(e => e.id === o.id); if (i < 0) return; const [e] = es.splice(i, 1); es.splice(Math.max(0, Math.min(es.length, o.to | 0)), 0, e); return this.setCombat(es, cb) }
    }
  }
  step(cb, dir) {
    if (!cb.entries.length) return
    let { turn, round } = cb, entries = cb.entries
    if (!cb.on) return this.put({ ...cb, on: true, turn: 0, round: 1 })
    turn += dir
    if (turn >= entries.length) { turn = 0; round++ }
    if (turn < 0) { if (round <= 1) return; turn = entries.length - 1; round-- }
    // effects count down at the start of their bearer's turn
    if (dir > 0) entries = entries.map((e, i) => (i === turn && e.effects?.length ? { ...e, effects: e.effects.map(x => (x.n > 0 ? { ...x, n: x.n - 1 } : x)).filter(x => x.n !== 0) } : e))
    this.put({ ...cb, on: true, entries, turn, round })
    this.cast({ t: 'turn', ref: entries[turn].hidden ? null : entries[turn].ref })
  }

  /* ------------------------------------------------------------ decks */
  deckOp(c, o) {
    const d = this.docs.get(o.id); if (!d || d.type !== 'deck') return
    const n = structuredClone(d); n.hands ||= {}; n.discard ||= []; n.table ||= []
    const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = rng(i + 1) - 1; [a[i], a[j]] = [a[j], a[i]] } return a }
    const name = id => n.cards.find(x => x.id === id)
    // cards that were taken out of the deck since it was shuffled
    const real = ls => ls.filter(name); n.pile = real(n.pile || []); n.discard = real(n.discard); for (const u in n.hands) n.hands[u] = real(n.hands[u])
    const say = (cards) => this.post({ uid: c.uid, name: c.name, color: this.color(c.uid), kind: 'cards', label: n.name, cards: cards.map(x => ({ name: x.name, text: x.text, img: x.img })) })
    const mine = n.hands[c.uid] ||= []
    if (!c.gm && !(d.show && (o.a === 'play' || o.a === 'discard' || (o.a === 'draw' && d.draw && o.to === c.uid)))) return
    switch (o.a) {
      case 'reset': n.pile = shuffle(n.cards.flatMap(x => Array(Math.max(1, Math.min(99, x.n | 0 || 1))).fill(x.id))); n.hands = {}; n.discard = []; n.table = []; break
      case 'shuffle': shuffle(n.pile); break
      case 'reshuffle': n.pile = shuffle([...n.pile, ...n.discard]); n.discard = []; break
      case 'draw': {
        const k = Math.max(1, Math.min(20, o.n | 0 || 1))
        const to = o.to === 'all' ? this.members().filter(m => m.role !== 'gm').map(m => m.id) : [o.to]
        for (let i = 0; i < k; i++) for (const u of to) { if (!n.pile.length) break; const id = n.pile.pop(); if (u === 'chat') { n.discard.push(id); say([name(id)]) } else (n.hands[u] ||= []).push(id) }
        break
      }
      case 'play': { const i = mine.indexOf(o.card); if (i < 0) return; mine.splice(i, 1); n.discard.push(o.card); say([name(o.card)]); break }
      case 'discard': { const i = mine.indexOf(o.card); if (i < 0) return; mine.splice(i, 1); n.discard.push(o.card); break }
      case 'recall': n.pile = shuffle([...n.pile, ...Object.values(n.hands).flat(), ...n.discard]); n.hands = {}; n.discard = []; break
    }
    this.put(n)
  }

  /* ------------------------------------------------------------ audio */
  disarm(id) { clearTimeout(this.timers.get(id)); this.timers.delete(id) }
  armTrack(d) {
    this.disarm(d.id)
    if (!d.play?.on || loops(d) || !d.dur) return
    const left = (d.dur - (d.play.pos || 0)) * 1000 - (Date.now() - d.play.at)
    this.timers.set(d.id, setTimeout(() => this.trackEnd(d.id), Math.max(200, Math.min(left, 2 ** 31 - 1))))
  }
  tracks(kind) { return [...this.docs.values()].filter(x => x.type === 'track' && (!kind || kindOf(x) === kind)) }
  /** Tracks of a mood that still exist, in order, as [track, item]. */
  moodTracks(m, kind) { return (m?.items || []).map(i => [this.docs.get(i.id), i]).filter(([d]) => d?.type === 'track' && (!kind || kindOf(d) === kind)) }
  trackEnd(id) {
    const d = this.docs.get(id); this.disarm(id); if (!d?.play?.on) return
    const q = d.play.q; this.stopTrack(d)
    if (kindOf(d) !== 'music') return
    if (q) { // next piece of the running mood
      const ls = this.moodTracks(this.docs.get(this.data.mood), 'music'); if (!ls.length) return
      const [n, i] = ls[(ls.findIndex(([x]) => x.id === id) + 1) % ls.length]; return this.playTrack(n.id, 0, { q: true, vol: i.vol })
    }
    const mode = this.data.plMode?.[d.list || ''] || 'stop'; if (mode === 'stop') return
    const list = this.tracks('music').filter(x => (x.list || '') === (d.list || '')).sort((a, b) => (a.sort || 0) - (b.sort || 0))
    let n = list[(list.findIndex(x => x.id === id) + 1) % list.length]
    if (mode === 'shuffle' && list.length > 1) do n = list[rng(list.length) - 1]; while (n.id === id)
    this.playTrack(n.id)
  }
  playTrack(id, pos = 0, { q, vol } = {}) { const d = this.docs.get(id); if (!d) return; const n = { ...d, vol: vol ?? d.vol, play: { on: true, at: Date.now(), pos, ...(q && { q: true }) } }; this.put(n); this.armTrack(n) }
  stopTrack(d) { this.disarm(d.id); if (d.play?.on || d.play?.pos) this.put({ ...d, play: { on: false } }) }
  playMood(m) {
    const music = this.moodTracks(m, 'music'), amb = this.moodTracks(m, 'amb'), keep = new Set(amb.map(([d]) => d.id))
    for (const x of this.tracks()) if (x.play?.on && !keep.has(x.id)) this.stopTrack(x)
    if (music.length) this.playTrack(music[0][0].id, 0, { q: music.length > 1, vol: music[0][1].vol })
    // layers that are already running go on without a gap
    for (const [d, i] of amb) if (!d.play?.on) this.playTrack(d.id, 0, { vol: i.vol }); else if (i.vol != null && i.vol !== d.vol) this.put({ ...d, vol: i.vol })
    this.setData({ mood: m.id })
  }
  audioOp(c, o) {
    if (!c.gm && !this.data.playersAudio) return
    if (o.a === 'stopAll') { for (const x of this.tracks(o.kind)) if (x.play?.on) this.stopTrack(x); if (!o.kind) { this.cast({ t: 'sfxStop' }); if (this.data.mood) this.setData({ mood: null }) } return }
    if (o.a === 'sfxStop') return this.cast({ t: 'sfxStop' })
    const d = this.docs.get(o.id)
    if (o.a === 'mood') return d?.type === 'mood' ? this.playMood(d) : undefined
    if (d?.type !== 'track') return
    if (o.a === 'play') {
      if (kindOf(d) === 'sfx') return this.cast({ t: 'sfx', src: d.src, vol: d.vol ?? 0.8 })
      if (o.solo && kindOf(d) === 'music') for (const x of this.tracks('music')) if (x.id !== d.id && x.play?.on) this.stopTrack(x)
      this.playTrack(d.id, +o.pos || 0, { q: (o.pos != null && d.play?.q) || (o.solo && ((ls) => ls.length > 1 && ls.some(([x]) => x.id === d.id))(this.moodTracks(this.docs.get(this.data.mood), 'music'))) })
    } else if (o.a === 'pause') { this.disarm(d.id); this.put({ ...d, play: { on: false, q: d.play?.q, pos: d.play?.on ? ((d.play.pos || 0) + (Date.now() - d.play.at) / 1000) % (d.dur || 1e9) : d.play?.pos || 0 } }) }
    else if (o.a === 'stop') this.stopTrack(d)
  }

  /* --------------------------------------------------------- messages */
  /** One message from a client. Numbered changes are answered with 'ok' once everything they cause has been sent, see store.js. */
  receive(c, m) { if (this.closed) return; try { this.handle(c, m) } finally { if (m?.n && ['new', 'up', 'del', 'batch'].includes(m.t)) c.send({ t: 'ok', n: m.n }) } }
  handle(c, m) {
    switch (m.t) {
      case 'new': this.create(c, m.d); break
      case 'up': this.update(c, m.id, m.p); break
      case 'del': { const d = this.docs.get(m.id); if (d && d.type !== 'combat' && this.allowed(c, 'del', d)) { this.drop(m.id); this.noteBook(d, true) } break }
      case 'batch': for (const o of (m.ops || []).slice(0, 5000)) if (o.t !== 'batch') this.handle(c, o); break
      case 'chat':
        try { for (const x of processChat(this, c, m)) { if (x.kind === 'help') c.send({ t: 'chat', m: { ...x, id: 'h' + Date.now(), ts: Date.now() } }); else this.post({ ...x, color: this.color(c.uid) }) } }
        catch (e) { if (!(e instanceof DiceError)) console.error(e); c.send({ t: 'err', m: e instanceof DiceError ? e.message : 'Das hat nicht geklappt|That did not work' }) }
        break
      case 'chatMore': { const rows = all('SELECT id,data FROM messages WHERE game_id=? AND id<? ORDER BY id DESC LIMIT 200', this.id, +m.before || 0); c.send({ t: 'chatMore', m: rows.reverse().map(r => ({ ...JSON.parse(r.data), id: r.id })).filter(x => this.sees(c, x)), end: rows.length < 200 }); break }
      case 'chatDel': { const r = get('SELECT data FROM messages WHERE id=? AND game_id=?', +m.id, this.id); if (r && (c.gm || JSON.parse(r.data).uid === c.uid && !JSON.parse(r.data).rolls && !JSON.parse(r.data).check)) { run('DELETE FROM messages WHERE id=?', +m.id); this.cast({ t: 'chatDel', id: +m.id }) } break }
      case 'chatClear': if (c.gm) { run('DELETE FROM messages WHERE game_id=?', this.id); this.cast({ t: 'chatClear' }) } break
      case 'combat': try { this.combatOp(c, m) } catch (e) { c.send({ t: 'err', m: e.message }) } break
      case 'deck': this.deckOp(c, m); break
      case 'audio': this.audioOp(c, m); break
      case 'dur': { const d = this.docs.get(m.id); if (d?.type === 'track' && !d.dur && m.dur > 0 && m.dur < 1e6) { const n = { ...d, dur: +m.dur }; this.put(n); this.armTrack(n) } break }
      case 'view': if (c.gm && this.docs.get(m.id)?.type === 'scene') this.showScene(c, m.id); break
      case 'activate': if (c.gm && this.docs.get(m.id)?.type === 'scene') {
        this.setData({ activeScene: m.id, assign: m.keep ? this.data.assign : {} })
        const s = this.docs.get(m.id)
        const mood = this.docs.get(s.mood)
        if (mood?.type === 'mood') this.playMood(mood)
        else if (s.tracks?.length) { for (const x of [...this.docs.values()]) if (x.type === 'track' && x.play?.on && !s.tracks.includes(x.id)) this.audioOp(c, { a: 'stop', id: x.id }); for (const id of s.tracks) if (!this.docs.get(id)?.play?.on) this.audioOp(c, { a: 'play', id }) }
      } break
      case 'assign': if (c.gm) { const a = { ...this.data.assign }; if (m.id && this.docs.has(m.id)) a[m.u] = m.id; else delete a[m.u]; this.setData({ assign: a }) } break
      case 'game': if (c.gm) { const p = {}; for (const [k, v] of Object.entries(m.p || {})) if ((k in GAME_DEFAULTS && !['assign', 'activeScene'].includes(k)) || k === 'plMode' || k === 'listVol') p[k] = v; if (typeof m.name === 'string' && m.name.trim()) this.name = m.name.trim().slice(0, 100); this.setData(p) } break
      case 'door': {
        const w = this.docs.get(m.id); if (!w || w.kind !== 'wall' || !w.door || w.sceneId !== c.sceneId) return
        if (!c.gm && (!this.data.playersDoors || w.door === 'secret' || w.lock)) { if (w.lock && w.door !== 'secret') c.send({ t: 'err', m: 'Die Tür ist verschlossen|The door is locked' }); return }
        this.put({ ...w, open: !w.open }); break
      }
      case 'explore': { const s = this.docs.get(c.sceneId); if (s && typeof m.data === 'string' && m.data.length < 1.5e6 && /^data:image\/(png|webp);base64,/.test(m.data) && m.id === c.sceneId) run('INSERT INTO explored VALUES(?,?,?,?) ON CONFLICT DO UPDATE SET data=excluded.data', this.id, c.sceneId, c.uid, m.data); break }
      case 'exploreReset': if (c.gm) { run('DELETE FROM explored WHERE scene_id=?', m.id); this.cast({ t: 'exploreReset', id: m.id }) } break
      case 'show': { const d = this.docs.get(m.id); if (!c.gm || !d) return
        const to = m.to === 'all' ? null : m.to
        if ((d.type === 'handout' || d.type === 'character') && !m.peek) this.put({ ...d, view: to ? [...new Set([...(d.view || []), ...to])] : [...new Set([...(d.view || []), 'all'])] })
        this.cast({ t: 'show', id: m.id }, c, x => !to || to.includes(x.uid)); break }
      case 'showImg': if (c.gm && typeof m.src === 'string') this.cast({ t: 'showImg', src: m.src, name: m.name }, c); break
      // short-lived signals
      case 'ping': this.castScene({ t: 'ping', u: c.uid, x: +m.x, y: +m.y, pull: c.gm && !!m.pull }, c); break
      case 'cur': if (this.data.showCursors) this.castScene({ t: 'cur', u: c.uid, x: +m.x, y: +m.y }, c); break
      case 'ruler': this.castScene({ t: 'ruler', u: c.uid, r: Array.isArray(m.r) ? m.r.slice(0, 30) : null }, c); break
      case 'laser': this.castScene({ t: 'laser', u: c.uid, p: Array.isArray(m.p) ? m.p.slice(0, 40) : [] }, c); break
      case 'drag': { const ok = (m.i || []).slice(0, 200).filter(([id]) => { const d = this.docs.get(id); return d && d.sceneId === c.sceneId && this.canControl(c, d) }); this.cast({ t: 'drag', u: c.uid, i: ok }, c, x => x.sceneId === c.sceneId && ok.some(([id]) => this.view(this.docs.get(id), x))); break }
      case 'typing': this.cast({ t: 'typing', u: c.uid }, c); break
      case 'hb': c.send({ t: 'hb', c: m.c, now: Date.now() }); break
    }
  }
}

export function flushAll() { for (const r of rooms.values()) r.flush() }
export { roleOf }
