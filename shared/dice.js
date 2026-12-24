// Dice expression parser and evaluator. Runs on the server (rolls) and in the
// client (calculated sheet fields, which contain no dice).
//
//   4d6kh3  2d20kl1  1d20+5  3w6  d%  4dF  5d10>7f1  3d6!  3d6!!  3d6!p
//   2d6r<2  2d6ro1  1d20cs>19cf<2  {2d6,1d12}kh1  floor(7/2)  1d8[fire]

const MAX_DICE = 500
const FUNCS = {
  floor: Math.floor, ceil: Math.ceil, round: Math.round, abs: Math.abs, sqrt: Math.sqrt,
  min: Math.min, max: Math.max, sign: Math.sign,
  if: (c, a, b = 0) => (c ? a : b), gt: (a, b) => +(a > b), gte: (a, b) => +(a >= b), eq: (a, b) => +(a === b),
}

export class DiceError extends Error {}

class Parser {
  constructor(src) { this.s = src; this.i = 0 }
  ws() { while (/\s/.test(this.s[this.i] || '')) this.i++ }
  peek(re) { this.ws(); re = new RegExp(re.source, 'iy'); re.lastIndex = this.i; const m = re.exec(this.s); return m }
  take(re) { const m = this.peek(re); if (m) this.i += m[0].length; return m }
  fail(msg) { throw new DiceError(`${msg} (${this.s.slice(0, 80)})`) }

  parse() {
    const e = this.expr(); this.ws()
    if (this.i < this.s.length) this.fail(`Unexpected "${this.s.slice(this.i, this.i + 12)}"`)
    return e
  }
  expr() {
    let l = this.term(), m
    while ((m = this.take(/[+-]/))) l = { t: 'bin', op: m[0], l, r: this.term() }
    return l
  }
  term() {
    let l = this.unary(), m
    while ((m = this.take(/\*(?!\*)|\/|%/))) l = { t: 'bin', op: m[0], l, r: this.unary() }
    return l
  }
  unary() {
    if (this.take(/-/)) return { t: 'neg', e: this.unary() }
    if (this.take(/\+/)) return this.unary()
    const b = this.primary()
    if (this.take(/\*\*/)) return { t: 'bin', op: '**', l: b, r: this.unary() }
    return b
  }
  label(node) {
    let m
    while ((m = this.take(/\[([^\]]*)\]/))) node = { t: 'label', e: node, label: m[1] }
    return node
  }
  primary() {
    let m
    if (this.take(/\{/)) {
      const items = [this.expr()]
      while (this.take(/,/)) items.push(this.expr())
      if (!this.take(/\}/)) this.fail('Missing }')
      return this.label({ t: 'group', items, mods: this.mods() })
    }
    if (this.take(/\(/)) {
      const e = this.expr()
      if (!this.take(/\)/)) this.fail('Missing )')
      if (this.peek(/[dw](?=\d|%|f|\()/)) return this.label(this.dice(e))
      return this.label({ t: 'paren', e })
    }
    if ((m = this.take(/(floor|ceil|round|abs|sqrt|min|max|sign|if|gte|gt|eq)\s*\(/))) {
      const args = [this.expr()]
      while (this.take(/,/)) args.push(this.expr())
      if (!this.take(/\)/)) this.fail('Missing )')
      return this.label({ t: 'fn', f: m[1].toLowerCase(), args })
    }
    if (this.peek(/[dw](?=\d|%|f|\()/)) return this.label(this.dice({ t: 'num', v: 1 }))
    if ((m = this.take(/\d+(\.\d+)?|\.\d+/))) {
      const n = { t: 'num', v: parseFloat(m[0]) }
      if (this.peek(/[dw](?=\d|%|f|\()/)) return this.label(this.dice(n))
      return this.label(n)
    }
    this.fail(this.i >= this.s.length ? 'Expression incomplete' : `Unexpected "${this.s.slice(this.i, this.i + 12)}"`)
  }
  dice(count) {
    this.take(/[dw]/)
    let sides, m
    if (this.take(/%/)) sides = { t: 'num', v: 100 }
    else if (this.take(/f/)) sides = 'F'
    else if (this.take(/\(/)) { sides = this.expr(); if (!this.take(/\)/)) this.fail('Missing )') }
    else { m = this.take(/\d+/); sides = { t: 'num', v: +m[0] } }
    return { t: 'dice', count, sides, mods: this.mods() }
  }
  cmp(optional) {
    const m = this.take(/([<>=])\s*(-?\d+)|(\d+)/)
    if (!m) { if (optional) return null; this.fail('Number expected') }
    return m[1] ? { op: m[1], n: +m[2] } : { op: '=', n: +m[3] }
  }
  mods() {
    const out = []
    for (;;) {
      let m
      if ((m = this.take(/(kh|kl|dh|dl)\s*(\d+)?/))) out.push({ k: m[1].toLowerCase(), n: +(m[2] ?? 1) })
      else if ((m = this.take(/k\s*(\d+)/))) out.push({ k: 'kh', n: +m[1] })
      else if ((m = this.take(/d\s*(\d+)/))) out.push({ k: 'dl', n: +m[1] })
      else if (this.take(/ro/)) out.push({ k: 'ro', c: this.cmp() })
      else if (this.take(/r(?!ound)/)) out.push({ k: 'r', c: this.cmp(true) || { op: '=', n: 1 } })
      else if (this.take(/!!/)) out.push({ k: '!!', c: this.cmp(true) })
      else if (this.take(/!p/)) out.push({ k: '!p', c: this.cmp(true) })
      else if (this.take(/!/)) out.push({ k: '!', c: this.cmp(true) })
      else if (this.take(/cs/)) out.push({ k: 'cs', c: this.cmp() })
      else if (this.take(/cf/)) out.push({ k: 'cf', c: this.cmp() })
      else if ((m = this.take(/mi\s*(\d+)/))) out.push({ k: 'mi', n: +m[1] })
      else if ((m = this.take(/ma\s*(\d+)/))) out.push({ k: 'ma', n: +m[1] })
      else if (this.take(/sd/)) out.push({ k: 'sd' })
      else if (this.take(/sa?(?![a-z])/)) out.push({ k: 'sa' })
      else if (this.peek(/[<>=]\s*\d/)) out.push({ k: 'succ', c: this.cmp() })
      else if (out.some(x => x.k === 'succ') && this.take(/f(?=[<>=\d])/)) out.push({ k: 'fail', c: this.cmp() })
      else return out
    }
  }
}

const test = (v, c) => (c.op === '=' ? v === c.n : c.op === '>' ? v >= c.n : v <= c.n)

/** Evaluate. rng(n) must return an integer in 1..n. */
export function roll(src, rng) {
  if (src.length > 2000) throw new DiceError('Expression too long')
  const ast = new Parser(src).parse()
  const dice = []
  let rolled = 0, success = false
  const throwDie = (sides) => {
    if (!rng) throw new DiceError('No dice allowed here')
    if (++rolled > MAX_DICE) throw new DiceError(`Too many dice (max ${MAX_DICE})`)
    const v = sides === 'F' ? rng(3) - 2 : rng(sides)
    dice.push({ s: sides, v })
    return v
  }
  const keep = (rs, m) => {
    const alive = rs.filter(r => !r.drop).sort((a, b) => a.v - b.v)
    const n = Math.min(m.n, alive.length)
    const dropped = m.k === 'kh' ? alive.slice(0, alive.length - n) : m.k === 'kl' ? alive.slice(n) : m.k === 'dl' ? alive.slice(0, n) : alive.slice(alive.length - n)
    dropped.forEach(r => (r.drop = true))
  }
  const count = (rs, mods) => {
    const s = mods.find(m => m.k === 'succ'), f = mods.find(m => m.k === 'fail')
    if (!s) return rs.reduce((a, r) => a + (r.drop ? 0 : r.v), 0)
    success = true
    return rs.reduce((a, r) => {
      if (r.drop) return a
      if (test(r.v, s.c)) { r.s = 1; return a + 1 }
      if (f && test(r.v, f.c)) { r.s = -1; return a - 1 }
      return a
    }, 0)
  }
  const ev = (n) => {
    switch (n.t) {
      case 'num': return { v: n.v, p: [String(n.v)] }
      case 'neg': { const e = ev(n.e); return { v: -e.v, p: ['-', ...e.p] } }
      case 'paren': { const e = ev(n.e); return { v: e.v, p: ['(', ...e.p, ')'] } }
      case 'label': { const e = ev(n.e); return { v: e.v, p: [...e.p, { label: n.label }] } }
      case 'bin': {
        const a = ev(n.l), b = ev(n.r)
        const v = n.op === '+' ? a.v + b.v : n.op === '-' ? a.v - b.v : n.op === '*' ? a.v * b.v : n.op === '/' ? a.v / b.v : n.op === '%' ? a.v % b.v : a.v ** b.v
        if (!Number.isFinite(v)) throw new DiceError('Division by zero')
        return { v, p: [...a.p, ` ${n.op} `, ...b.p] }
      }
      case 'fn': {
        const as = n.args.map(ev)
        return { v: FUNCS[n.f](...as.map(a => a.v)), p: [n.f + '(', ...as.flatMap((a, i) => (i ? [', ', ...a.p] : a.p)), ')'] }
      }
      case 'group': {
        const rs = n.items.map(x => { const e = ev(x); return { v: e.v, sub: e.p } })
        if (rs.length === 1 && n.mods.some(m => m.k !== 'succ' && m.k !== 'fail')) {
          // {4d6+2d8}kh2 – keep across the individual dice
          const flat = rs[0].sub.filter(p => p.rolls).flatMap(p => p.rolls.filter(r => !r.drop))
          const before = flat.reduce((a, r) => a + r.v, 0)
          n.mods.filter(m => /^[kd][hl]$/.test(m.k)).forEach(m => keep(flat, m))
          const v = rs[0].v - before + flat.reduce((a, r) => a + (r.drop ? 0 : r.v), 0)
          return { v, p: ['{', ...rs[0].sub, '}'] }
        }
        n.mods.filter(m => /^[kd][hl]$/.test(m.k)).forEach(m => keep(rs, m))
        return { v: count(rs, n.mods), p: [{ d: '{}', group: true, rolls: rs }] }
      }
      case 'dice': {
        const c = ev(n.count).v, sides = n.sides === 'F' ? 'F' : ev(n.sides).v
        if (!Number.isInteger(c) || c < 0) throw new DiceError('Invalid number of dice')
        if (sides !== 'F' && (!Number.isInteger(sides) || sides < 1 || sides > 1e6)) throw new DiceError('Invalid die')
        const max = sides === 'F' ? 1 : sides, min = sides === 'F' ? -1 : 1
        const one = () => {
          let v = throwDie(sides)
          for (const m of n.mods) {
            if (m.k === 'ro' && test(v, m.c)) v = throwDie(sides)
            if (m.k === 'r') for (let g = 0; g < 100 && test(v, m.c); g++) v = throwDie(sides)
            if (m.k === 'mi') v = Math.max(v, m.n)
            if (m.k === 'ma') v = Math.min(v, m.n)
          }
          return v
        }
        const ex = n.mods.find(m => m.k[0] === '!')
        const exc = ex && (ex.c || { op: '=', n: max })
        if (exc && max > 1 && test(min, exc) && test(max, exc) && exc.op !== '=') throw new DiceError('Would explode forever')
        const rs = []
        for (let i = 0; i < c; i++) {
          let v = one(); const r = { v }; rs.push(r)
          if (ex && max > 1) for (let g = 0; g < 100 && test(v, exc); g++) {
            v = one()
            if (ex.k === '!!') { r.v += v; r.ex = true } else rs.push({ v: ex.k === '!p' ? v - 1 : v, ex: true })
          }
        }
        const cs = n.mods.find(m => m.k === 'cs')?.c || { op: '=', n: max }, cf = n.mods.find(m => m.k === 'cf')?.c || { op: '=', n: min }
        rs.forEach(r => { if (max > 2) { if (test(r.v, cs)) r.crit = 1; else if (test(r.v, cf)) r.crit = -1 } })
        n.mods.filter(m => /^[kd][hl]$/.test(m.k)).forEach(m => keep(rs, m))
        const v = count(rs, n.mods)
        const so = n.mods.find(m => m.k === 'sa' || m.k === 'sd')
        if (so) rs.sort((a, b) => (so.k === 'sa' ? a.v - b.v : b.v - a.v))
        return { v, p: [{ d: `${c}d${sides === 100 ? '%' : sides}`, sides, rolls: rs }] }
      }
    }
  }
  const r = ev(ast)
  const total = Math.round(r.v * 1000) / 1000
  const one = r.p.filter(p => p.rolls && p.sides === 20)
  const kept = one.length === 1 ? one[0].rolls.filter(x => !x.drop) : []
  return { expr: src.trim(), total, parts: r.p, dice, success, crit: kept.length === 1 ? kept[0].crit || 0 : 0 }
}

/** Pure arithmetic; returns 0 for anything invalid. Used for calculated fields. */
export function calc(expr) {
  try { return roll(String(expr), null).total } catch { return 0 }
}

/** Success checks of percentile and 3d20 systems. */
export const checks = {
  // Call of Cthulhu 7e: bonus/penalty dice replace the tens digit
  coc(target, mod, rng) {
    const unit = rng(10) % 10
    const tens = Array.from({ length: 1 + Math.min(3, Math.abs(mod)) }, () => rng(10) % 10)
    const val = t => t * 10 + unit || 100
    const all = tens.map(val)
    const v = mod > 0 ? Math.min(...all) : mod < 0 ? Math.max(...all) : all[0]
    const fumble = v === 100 || (target < 50 && v >= 96)
    const o = v === 1 ? ['Kritischer Erfolg|Critical success', 'crit'] : fumble ? ['Patzer|Fumble', 'bad']
      : v <= Math.floor(target / 5) ? ['Extremer Erfolg|Extreme success', 'crit'] : v <= Math.floor(target / 2) ? ['Schwieriger Erfolg|Hard success', 'good']
      : v <= target ? ['Erfolg|Success', 'good'] : ['Fehlschlag|Failure', 'fail']
    return { total: v, target, outcome: o[0], tone: o[1], dice: [...tens.map(t => ({ s: 'T', v: t })), { s: 10, v: unit || 10, u: 1 }], detail: all.length > 1 ? all.map(x => ({ v: x, drop: x !== v })) : null }
  },
  // Delta Green: doubles are critical
  dg(target, mod, rng) {
    const t = Math.max(1, Math.min(99, target + mod)), v = rng(100)
    const ok = v <= t, dbl = v === 100 || v % 11 === 0
    const o = ok ? (dbl || v === 1 ? ['Kritischer Erfolg|Critical success', 'crit'] : ['Erfolg|Success', 'good']) : dbl ? ['Patzer|Fumble', 'bad'] : ['Fehlschlag|Failure', 'fail']
    return { total: v, target: t, outcome: o[0], tone: o[1], dice: [{ s: 100, v }] }
  },
  // Das Schwarze Auge 5: 3d20 against three attributes, skill points compensate
  dsa(attrs, fw, mod, rng) {
    const r = attrs.map(() => rng(20))
    const over = r.reduce((a, v, i) => a + Math.max(0, v - (attrs[i] + mod)), 0)
    const rest = fw - over, ones = r.filter(v => v === 1).length, twenties = r.filter(v => v === 20).length
    const qs = Math.min(6, Math.max(1, Math.ceil(rest / 3)))
    const o = ones >= 2 ? [`Kritischer Erfolg, QS ${Math.max(qs, 1)}|Critical success, QL ${Math.max(qs, 1)}`, 'crit'] : twenties >= 2 ? ['Patzer|Fumble', 'bad']
      : rest >= 0 ? [`Gelungen, QS ${qs}|Success, QL ${qs}`, 'good'] : [`Misslungen (${rest} FP)|Failed (${rest} SP)`, 'fail']
    return { total: rest, target: null, outcome: o[0], tone: o[1], dice: r.map(v => ({ s: 20, v })), detail: r.map((v, i) => ({ v, of: attrs[i] + mod })) }
  },
  // Blade Runner: one die per attribute and skill, 6+ is a success, 10+ two.
  // Advantage doubles the lowest die, disadvantage drops it.
  br(sides, mod, rng) {
    const pool = [...sides].sort((a, b) => b - a)
    if (mod > 0) pool.push(pool.at(-1)); else if (mod < 0 && pool.length > 1) pool.pop()
    return brResult(pool.map(s => ({ s, v: rng(s) })), 0)
  },
  // Pushing: every die that shows neither a success nor a 1 is rolled again, each 1 then hurts
  brPush(dice, pushes, rng) {
    const kept = dice.map(d => d.v >= 6 || d.v === 1)
    const r = brResult(dice.map((d, i) => ({ s: d.s, v: kept[i] ? d.v : rng(d.s) })), pushes + 1)
    return { ...r, dice: r.pool.filter((_, i) => !kept[i]) }
  },
  // Cyberpunk 2020: d10 + stat + skill; a 10 adds another d10, a 1 always fails
  cp(base, dv, rng) {
    const d = rng(10), x = d === 10 || d === 1 ? rng(10) : 0, total = base + d + (d === 10 ? x : 0)
    const step = [[30, 'fast unmöglich|nearly impossible'], [25, 'sehr schwierig|very difficult'], [20, 'schwierig|difficult'], [15, 'durchschnittlich|average'], [10, 'leicht|easy']].find(s => total >= s[0])
    const both = (a, b) => step[1].split('|').map((l, i) => (i ? b : a) + ` ${l} (${step[0]})`).join('|')
    const o = d === 1 ? (x >= 5 ? ['Patzer|Fumble', 'bad'] : ['Automatischer Fehlschlag|Automatic failure', 'fail'])
      : dv != null ? (total >= dv ? ['Erfolg|Success', d === 10 ? 'crit' : 'good'] : ['Fehlschlag|Failure', 'fail'])
      : step ? [both('Reicht für', 'Beats'), d === 10 ? 'crit' : 'good'] : ['Reicht nicht für leicht (10)|Does not beat easy (10)', 'fail']
    return { total, target: dv, outcome: o[0], tone: o[1], dice: [{ s: 10, v: d }, ...(x ? [{ s: 10, v: x }] : [])], detail: [{ v: d }, ...(x ? [{ v: x }] : [])] }
  },
}

function brResult(pool, pushes) {
  const n = pool.reduce((a, d) => a + (d.v >= 10 ? 2 : d.v >= 6 ? 1 : 0), 0), ones = pool.filter(d => d.v === 1).length
  const o = n >= 2 ? [`Kritischer Erfolg, ${n} Erfolge|Critical success, ${n} successes`, 'crit'] : n ? ['Erfolg|Success', 'good'] : ['Fehlschlag|Failure', 'fail']
  if (pushes && ones) o[0] = o[0].split('|').map((x, i) => `${x}, ${ones} ${i ? 'damage or stress' : 'Schaden oder Stress'}`).join('|')
  return { total: n, target: null, outcome: o[0], tone: o[1], pool, dice: pool, detail: pool.map(d => ({ v: d.v, of: d.v >= 6 ? d.v : 0 })), pushes, canPush: pool.some(d => d.v > 1 && d.v < 6) }
}
