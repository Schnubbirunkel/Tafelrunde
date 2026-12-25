import { roll, checks, outcome, DiceError } from '../shared/dice.js'
import { attr, subst, systemOf } from '../shared/systems.js'
import { rng, get } from './db.js'

const slim = (r, label) => ({ expr: r.expr, total: r.total, parts: r.parts, dice: r.dice.slice(0, 60), crit: r.crit, success: r.success, label, ...(r.syms && { syms: r.syms }) })

/** Turns one chat input into messages. Returns an array of message bodies. */
export function processChat(room, c, { text, as, sel }) {
  text = String(text || '').slice(0, 8000).trim()
  if (!text) return []
  const gm = c.gm, chars = [...room.docs.values()].filter(d => d.type === 'character')
  const speaker = as && chars.find(d => d.id === as && room.canEdit(c, d))
  const item = sel && room.docs.get(sel), seen = item && room.view(item, c) // only what this person may know about it
  const base = { uid: c.uid, name: speaker?.name || c.name, as: speaker ? { id: speaker.id, img: speaker.img || '' } : null }

  const lookup = (key) => {
    const [a, b] = key.includes('|') ? key.split('|').map(s => s.trim()) : [null, key]
    let ch = a === null ? speaker : a === 'selected' ? item && room.docs.get(item.charId) : chars.find(d => d.name.toLowerCase() === a.toLowerCase())
    if (a === 'selected' && item && /^bar[123](_max)?$/.test(b)) { const x = seen?.bars?.[+b[3] - 1]; if (x?.v == null) throw new DiceError('Diesen Wert kennst du nicht|You do not know this value'); return b.endsWith('max') ? x?.m : x?.v }
    if (a === 'selected' && b === 'name') return seen?.name
    if (!ch && a === null && item?.charId) ch = room.docs.get(item.charId)
    if (!ch && a === null && !gm) { const own = chars.filter(d => room.canEdit(c, d)); if (own.length === 1) ch = own[0] }
    if (!ch) throw new DiceError(a ? `Charakter „${a}“ nicht gefunden|Character “${a}” not found` : `Für @{${b}} fehlt ein Charakter: links neben dem Eingabefeld auswählen|@{${b}} needs a character: pick one next to the input`)
    if (!room.canView(c, ch)) throw new DiceError(`Kein Zugriff auf ${a}|No access to ${a}`)
    if (b === 'name') return ch.name
    return attr(systemOf(ch.system, room.docs.get(ch.system)), ch.attrs, b) ?? ch.pdf?.[b.replace(/\./g, '․')]
  }
  const expand = (s) => {
    for (let i = 0; i < 6; i++) {
      const before = s
      s = s.replace(/%\{([^}]+)\}/g, (_, k) => {
        const [a, b] = k.includes('|') ? k.split('|') : [null, k]
        const ch = a ? chars.find(d => d.name.toLowerCase() === a.trim().toLowerCase()) : speaker
        const ab = ch && room.canView(c, ch) && (ch.abilities || []).find(x => x.name.toLowerCase() === b.trim().toLowerCase())
        if (!ab) throw new DiceError(`Aktion „${b}“ nicht gefunden|Ability “${b}” not found`)
        return ab.cmd
      })
      s = s.replace(/(^|\n)#(?:\{([^}]+)\}|(\S+))/g, (all, pre, a, b) => {
        const m = [...room.docs.values()].find(d => d.type === 'macro' && room.canView(c, d) && d.name.toLowerCase() === (a || b).toLowerCase())
        return m ? pre + m.cmd : all
      })
      if (s === before) break
    }
    return subst(s, lookup)
  }
  const doTable = (name, n = 1) => {
    const t = [...room.docs.values()].find(d => d.type === 'table' && d.name.toLowerCase() === name.trim().toLowerCase())
    if (!t || !(gm || t.show)) throw new DiceError(`Tabelle „${name}“ nicht gefunden|Table “${name}” not found`)
    const all = (t.rows || []).map(r => [r, +(r.w ?? 1)]).filter(([, w]) => w > 0), k = all.every(([, w]) => Number.isInteger(w)) ? 1 : 1000 // weights may be fractions
    const rows = all.map(([r, w]) => [r, Math.max(1, Math.round(w * k))]), sum = rows.reduce((a, [, w]) => a + w, 0)
    if (!rows.length) throw new DiceError('Die Tabelle ist leer|The table is empty')
    return Array.from({ length: Math.min(n, 20) }, () => { let x = rng(sum); return rows.find(([, w]) => (x -= w) <= 0)[0] })
  }

  const rollList = (rolls) => (s) => {
    s = s.replace(/\[\[\s*(\d*)t\[([^\]]+)\]\s*\]\]/g, (_, n, name) => doTable(name, +n || 1).map(r => r.text).join(', '))
    // innermost first, so [[ [[1d4]]d6 ]] works
    for (let i = 0; i < 30; i++) {
      const m = /\[\[((?:(?!\[\[|\]\]).)*)\]\](?!\])/s.exec(s)
      if (!m) break
      const nested = s.lastIndexOf('[[', m.index - 1) > -1 && s.slice(0, m.index).split('[[').length > s.slice(0, m.index).split(']]').length
      const r = slim(roll(m[1], rng))
      if (nested) s = s.slice(0, m.index) + r.total + s.slice(m.index + m[0].length)
      else { rolls.push(r); s = s.slice(0, m.index) + `\u0001${rolls.length - 1}\u0001` + s.slice(m.index + m[0].length) }
    }
    return s
  }

  const single = (raw) => {
    const m = { ...base }, rolls = []
    let s = expand(raw).trim()
    const inline = rollList(rolls)
    const done = (x) => { if (rolls.length) m.rolls = rolls; return Object.assign(m, x) }
    const splitLabel = (e) => { const i = e.search(/\s#\s*/); return i < 0 ? [e, ''] : [e.slice(0, i), e.slice(i).replace(/^\s#\s*/, '')] }

    // prefix that hides the result: /gr, /gmroll, /blind – may also wrap a check: "/gr /coc 50"
    let cmd = /^\/(\S+)\s*([\s\S]*)$/.exec(s)
    if (cmd && /^(gr|gmroll|blind|br|self|sr)$/.test(cmd[1].toLowerCase())) {
      const k = cmd[1].toLowerCase()
      if (k === 'self' || k === 'sr') m.to = [c.uid]; else { m.to = [c.uid]; m.gm = true; if (k[0] === 'b') m.blind = true }
      s = cmd[2].startsWith('/') ? cmd[2] : '/r ' + cmd[2]
      cmd = /^\/(\S+)\s*([\s\S]*)$/.exec(s)
    }
    if (!cmd) {
      if (/^&\{\w+\}|^\{\{/.test(s)) return done({ ...m, kind: 'card', card: card(s, inline) })
      return done({ kind: 'msg', text: inline(s) })
    }
    const k = cmd[1].toLowerCase(), arg = cmd[2]
    switch (k) {
      case 'r': case 'roll': case 'w': case 'wurf': {
        // "/w name text" is a whisper, "/w 2w6" a roll
        if (k === 'w' && !/^[\d({]*[dw(]?\s*[\d(%]/i.test(arg)) return whisper(arg)
        const [f, label] = splitLabel(arg), [e, ...out] = f.split('??')
        const flat = e.replace(/\[\[([^\]]+)\]\]/g, '($1)')
        const r = slim(roll(flat.trim() || '1d20', rng), label), o = outcome(out.join('??'), r.total)
        if (o) r.out = o
        return done({ kind: 'roll', rolls: [r] })
      }
      case 'whisper': case 'fl': return whisper(arg)
      case 'me': case 'em': return done({ kind: 'em', text: inline(arg) })
      case 'desc': if (!gm) throw new DiceError('Nur für die Spielleitung|GM only'); return done({ kind: 'desc', text: inline(arg) })
      case 'as': { if (!gm) throw new DiceError('Nur für die Spielleitung|GM only'); const a = /^(?:"([^"]+)"|(\S+))\s+([\s\S]+)$/.exec(arg); if (!a) throw new DiceError('So geht es: /as "Name" Text|Usage: /as "Name" text'); return done({ kind: 'msg', name: a[1] || a[2], as: { id: null, img: '' }, text: inline(a[3]) }) }
      case 'ooc': return done({ kind: 'msg', name: c.name, as: null, ooc: true, text: inline(arg) })
      case 'coc': case 'dg': case 'dsa': {
        const [e, label] = splitLabel(arg)
        const num = (x) => { const v = Math.floor(roll(x, null).total); return v }
        let r
        if (k === 'dsa') {
          const a = /^\s*(\S+?)\/(\S+?)\/(\S+)\s+(-?\d+)\s*([+-]?\s*\d+)?\s*$/.exec(e)
          if (!a) throw new DiceError('So geht es: /dsa 13/12/14 7 -1|Usage: /dsa 13/12/14 7 -1')
          r = checks.dsa([num(a[1]), num(a[2]), num(a[3])], +a[4], +(a[5] || '0').replace(/\s/g, ''), rng)
          r.sub = `${a[1]}/${a[2]}/${a[3]}, FW ${a[4]}${+(a[5] || 0) ? `, Mod ${a[5]}` : ''}`
        } else {
          const a = /^\s*(\(.*\)|\S+)\s*([+-]?\s*\d+)?\s*$/.exec(e)
          if (!a) throw new DiceError(`So geht es: /${k} 55|Usage: /${k} 55`)
          r = checks[k](num(a[1]), +(a[2] || '0').replace(/\s/g, ''), rng)
          if (k === 'coc' && +(a[2] || 0)) r.sub = +a[2] > 0 ? `${a[2]} Bonus|${a[2]} bonus` : `${-a[2]} Strafe|${-a[2]} penalty`
        }
        return done({ kind: 'check', check: { ...r, label, sys: k } })
      }
      case 'blade': {
        const push = /^\s*push(?:en)?(?:\s+(\d+))?\s*$/i.exec(arg)
        if (push) {
          const rows = push[1] ? [get('SELECT id,data FROM messages WHERE id=? AND game_id=?', +push[1], room.id)] : [get("SELECT id,data FROM messages WHERE game_id=? AND json_extract(data,'$.uid')=? AND json_extract(data,'$.check.sys')='br' ORDER BY id DESC LIMIT 1", room.id, c.uid)]
          const old = rows[0] && JSON.parse(rows[0].data), ck = old?.check
          if (ck?.sys !== 'br' || (old.uid !== c.uid && !gm)) throw new DiceError('Hier gibt es keinen eigenen Wurf zum Pushen|There is no roll of yours to push')
          const who = old.as?.id && room.docs.get(old.as.id), max = +who?.attrs?.replicant ? 2 : 1
          if (ck.pushes >= max || get("SELECT 1 FROM messages WHERE game_id=? AND id>? AND json_extract(data,'$.check.from')=?", room.id, rows[0].id, rows[0].id)) throw new DiceError('Dieser Wurf ist schon gepusht|This roll has already been pushed')
          if (!ck.canPush) throw new DiceError('Kein Würfel lässt sich neu werfen|No die can be rolled again')
          const r = checks.brPush(ck.pool, ck.pushes, rng)
          return done({ kind: 'check', name: old.name, as: old.as, to: old.to, gm: old.gm, blind: old.blind, check: { ...r, canPush: r.canPush && r.pushes < max, sub: 'Gepusht|Pushed', label: ck.label, sys: 'br', from: rows[0].id } })
        }
        const [e, label] = splitLabel(arg), a = /^\s*[wd]?(6|8|10|12)(?:\s+[wd]?(6|8|10|12))?\s*([+-]\s*\d+)?\s*$/i.exec(e)
        if (!a) throw new DiceError('So geht es: /blade 10 8, mit Vorteil /blade 10 8 +1|Usage: /blade 10 8, with advantage /blade 10 8 +1')
        const mod = Math.sign(+(a[3] || '0').replace(/\s/g, '')), r = checks.br([a[1], a[2]].filter(Boolean).map(Number), mod, rng)
        r.sub = r.pool.map(d => 'W' + d.s).join(' + ') + '|' + r.pool.map(d => 'd' + d.s).join(' + ')
        return done({ kind: 'check', check: { ...r, label, sys: 'br' } })
      }
      case 'cp': {
        const [e, label] = splitLabel(arg), a = /^\s*(\(.*\)|\S+?)\s*([+-]\s*\d+)?\s*(?:>\s*(\d+))?\s*$/.exec(e)
        if (!a) throw new DiceError('So geht es: /cp 14 oder /cp 14 +2 >20|Usage: /cp 14 or /cp 14 +2 >20')
        const base = Math.floor(roll(a[1], null).total), mod = +(a[2] || '0').replace(/\s/g, ''), r = checks.cp(base + mod, a[3] ? +a[3] : null, rng)
        r.sub = `${base}${mod ? (mod > 0 ? '+' : '') + mod : ''} + W10|${base}${mod ? (mod > 0 ? '+' : '') + mod : ''} + d10`
        return done({ kind: 'check', check: { ...r, label, sys: 'cp' } })
      }
      case 'table': case 'tabelle': { const a = /^(?:(\d+)\s+)?(.+)$/.exec(arg); if (!a) throw new DiceError('So geht es: /table Name|Usage: /table name'); const rs = doTable(a[2], +a[1] || 1); return done({ kind: 'table', label: a[2], rows: rs.map(r => ({ text: inline(r.text || ''), img: r.img || '' })) }) }
      case 'init': { room.rollInit(c, item && room.canControl(c, item) ? [item.id] : speaker ? [room.tokenOf(speaker.id, c)?.id || speaker.id] : []); return null }
      case 'help': case 'hilfe': case '?': return { ...m, kind: 'help', to: [c.uid] }
      default: throw new DiceError(`Unbekannter Befehl /${k}. /help zeigt alle Befehle|Unknown command /${k}. /help lists all commands`)
    }
    function whisper(a) {
      const w = /^(?:"([^"]+)"|(\S+))\s+([\s\S]+)$/.exec(a)
      if (!w) throw new DiceError('So geht es: /w Name Text|Usage: /w name text')
      const n = (w[1] || w[2]).toLowerCase()
      if (n === 'gm' || n === 'sl') return done({ kind: 'msg', to: [c.uid], gm: true, toName: 'SL|GM', text: inline(w[3]) })
      const u = room.members().find(x => x.name.toLowerCase() === n)
      const viaChar = chars.find(d => d.name.toLowerCase() === n && d.edit?.length)
      const ids = u ? [u.id] : viaChar ? viaChar.edit.filter(x => x !== 'all') : null
      if (!ids) throw new DiceError(`Niemand heißt „${w[1] || w[2]}“|Nobody is called “${w[1] || w[2]}”`)
      return done({ kind: 'msg', to: [...new Set([c.uid, ...ids])], toName: u?.name || viaChar.name, text: inline(w[3]) })
    }
  }
  const card = (s, inline) => {
    const out = { name: '', rows: [], desc: '' }
    for (const m of s.matchAll(/\{\{([^=}]+)=([\s\S]*?)\}\}(?!\})/g)) {
      const k = m[1].trim(), raw = m[2].trim()
      if (!raw || raw === '[[]]' || raw === '[[0]]') continue
      const v = inline(raw)
      if (k === 'name') out.name = v; else if (k === 'desc') out.desc = v; else out.rows.push([k, v])
    }
    return out
  }

  const lines = expandLines(text)
  return lines.map(single).filter(Boolean)
}

function expandLines(t) {
  const ls = t.split('\n')
  if (ls.length > 1 && ls.every(l => !l.trim() || /^\s*[/&]/.test(l))) return ls.filter(l => l.trim()).slice(0, 12)
  return [t]
}
