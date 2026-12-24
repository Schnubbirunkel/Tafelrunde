// NPCs from one sentence. The AI fills in a form derived from the sheet of the
// game system; everything it returns is checked before it reaches a sheet.
import { attr, subst } from '../shared/systems.js'
import { roll } from '../shared/dice.js'
import { rng } from './db.js'
import { complete, STR, obj, arr } from './ai.js'

const de = (l) => String(l ?? '').split('|')[0]
// what the numbers mean, and the range that values must stay in: [abilities, skills]
const HINT = {
  dnd5e: 'Abilities 3 to 20 (10 is average). Skill and saving throw keys ending in _p: 1 proficient, 2 expertise. hp_max and ac fit the danger. Attack bonus "atk" is a plain number such as 5, damage like 1d8+3.',
  coc7: 'Characteristics and skills are percentages: average person 50, skills 20 to 80. An investigator-era human. "skill" of a weapon refers to the sheet, like @{sk_handgun}. "san" is 0 to 99.',
  deltagreen: 'Statistics 3 to 18 (10 is average), skills are percentages 0 to 90. "skill" of a weapon refers to the sheet, like @{sk_firearms}.',
  dsa5: 'Attributes 8 to 16, skills 0 to 14, lep_max about 25 to 40, asp_max and kap_max 0 unless a spellcaster or blessed one. at and pa are 6 to 16, damage like 1d6+4.',
  bladerunner: 'Attributes and skills are dice sizes: only 6, 8, 10 or 12. Dice pool of a weapon like "@{agi} @{sk_firearms}".',
  cyberpunk2020: 'Stats 2 to 10 (5 is average), skills 0 to 10, armor SP 0 to 25. "skill" of a weapon like @{ref_e}+@{sk_handgun}, "wa" like +1 or -1 or 0, damage like 2d6+1.',
}
const RANGE = { dnd5e: [[1, 30], [0, 2]], coc7: [[1, 200], [0, 99]], deltagreen: [[1, 30], [0, 99]], dsa5: [[1, 25], [0, 25]], bladerunner: [[6, 12], [6, 12]], cyberpunk2020: [[1, 15], [0, 10]] }
const NOT = new Set(['xp', 'ap_ges', 'ap_frei', 'ip', 'promotion', 'humanity', 'chinyen', 'major', 'uncon', 'tinsane', 'iinsane', 'inspiration', 'mythos'])

/** Which values of a sheet can be filled in: key -> { l, kind, min, max, opts }. */
export function fields(def) {
  const out = {}, [ab, sk] = RANGE[def.id] || [[0, 9999], [0, 9999]]
  for (const s of def.sections || []) for (const f of s.fields || []) {
    if (NOT.has(f.k) || f.t === 'calc' || f.t === 'track') continue
    const l = (s.title && f.t !== 'area' ? de(s.title) + ': ' : '') + de(f.l), o = f.opts?.map(x => x[0])
    if (f.t === 'res') { if (f.maxc) { if (f.k === 'san') out.san = { l, kind: 'num', min: 0, max: 99 } } else if (f.max) out[f.max] = { l: l + ' (max)', kind: 'num', min: 0, max: 9999, cur: f.k } }
    else if (f.t === 'skill' && !f.edit) out[f.k + '_p'] = { l, kind: 'num', min: 0, max: f.steps || 1 }
    else if (f.t === 'text' || f.t === 'area') out[f.k] = { l, kind: 'text', dice: /\/r @\{/.test(f.roll || '') }
    else if (f.t === 'check') out[f.k] = { l, kind: 'num', min: 0, max: 1 }
    else if (o) out[f.k] = { l, kind: 'opts', opts: o }
    else { const [min, max] = f.t === 'stat' ? ab : f.t === 'skill' ? sk : [-99, 9999]; out[f.k] = { l, kind: 'num', min, max } }
  }
  return out
}
const lists = (def) => (def.sections || []).filter(s => s.list && s.list !== 'crits')

const number = (v) => { const m = /-?\d+(?:[.,]\d+)?/.exec(String(v ?? '')); return m ? Math.round(+m[0].replace(',', '.')) : null }
const line = (v, n = 300) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n)
const para = (v, n = 2000) => String(v ?? '').replace(/\r/g, '').trim().slice(0, n)

/** A formula the dice accept, or its usable part, or nothing. */
export function formula(v, get) {
  const ok = (s) => { try { roll(subst(s, get), rng); return true } catch { return false } }
  const s = line(v, 120).replace(/^\+\s*/, '').replace(/(\d)\s*[wW](\d)/g, '$1d$2').replace(/[−–]/g, '-')
  if (!s) return ''
  if ([...s.matchAll(/@\{([^{}]*)\}/g)].every(m => get(m[1]) !== undefined) && ok(s)) return s
  const m = /(\d*)\s*[dD]\s*(\d+)(\s*[+-]\s*\d+)?/.exec(s), part = m ? `${m[1] || 1}d${m[2]}${(m[3] || '').replace(/\s/g, '')}` : /^-?\d+/.exec(s)?.[0]
  return part && ok(part) ? part : ''
}

/** Turn the AI's answer into a character for the sheet of this system. */
export function toCharacter(r, def, lang = 'de') {
  const F = fields(def), a = {}
  for (const x of Array.isArray(r.values) ? r.values : []) {
    const f = Object.hasOwn(F, x?.k) && F[x.k]; if (!f) continue
    if (f.kind === 'text') { const s = para(x.v, 1200); if (s && !f.dice) a[x.k] = s; else if (f.dice && formula(s, () => undefined)) a[x.k] = formula(s, () => undefined); continue }
    let n = number(x.v)
    if (f.kind === 'opts') { const o = f.opts.find(o => String(o) === String(x.v).trim()) ?? f.opts.filter(o => typeof o === 'number' && n !== null).sort((p, q) => Math.abs(p - n) - Math.abs(q - n))[0]; if (o !== undefined) a[x.k] = o; continue }
    if (n === null) continue
    a[x.k] = Math.max(f.min, Math.min(f.max, n)); if (f.cur) a[f.cur] = a[x.k]
  }
  if (def.id === 'coc7') {
    // build and damage bonus follow from strength and size
    const s = (+attr(def, a, 'str') || 0) + (+attr(def, a, 'siz') || 0), i = [65, 85, 125, 165, 205].filter(x => s >= x).length + Math.max(0, Math.ceil((s - 284) / 80))
    a.build = i - 2; a.db = ['-2', '-1', '0', '1d4', '1d6'][i] || `${i - 3}d6`
    a.san ??= +attr(def, a, 'pow') || 0; a.luck ??= 50
  }
  if (def.id === 'deltagreen') a.san ??= (+attr(def, a, 'pow') || 0) * 5
  // current points start full
  for (const s of def.sections || []) for (const f of s.fields || []) if (f.t === 'res' && f.max && a[f.k] === undefined) { const m = +attr(def, a, f.max) || 0; if (m) a[f.k] = m }
  const get = (k) => attr(def, a, k)
  for (const s of lists(def)) {
    const rows = []
    for (const x of (Array.isArray(r[s.list]) ? r[s.list] : []).slice(0, 12)) {
      if (!x || !line(x.name)) continue
      const row = { _: Math.random().toString(36).slice(2, 8) }
      for (const c of s.cols) if (c.t === 'num') { const n = number(x[c.k]); if (n !== null) row[c.k] = n } else row[c.k] = line(x[c.k])
      for (const c of s.cols) {
        const v = row[c.k], here = (k) => (k.startsWith('row.') ? row[k.slice(4)] : get(k))
        if (c.k === 'pool') { const p = subst(String(v || ''), get).trim(); if (!/^(6|8|10|12)(\s+(6|8|10|12))?$/.test(p) || /@\{(?!agi|str|int|emp|sk_)/.test(v)) row[c.k] = c.ph }
        else if (c.k === 'probe') { if (!/^\d+\/\d+\/\d+$/.test(subst(String(v || ''), get).replace(/\s/g, ''))) row[c.k] = c.ph; else row[c.k] = v.replace(/\s/g, '') }
        else if (c.k === 'wa') { const n = number(v) || 0; row[c.k] = (n < 0 ? '' : '+') + n }
        else if (c.t === 'text' && c.ph && (/@\{|\dd\d/.test(c.ph))) row[c.k] = formula(v, here) || (/@\{/.test(c.ph) && /^(skill|atk)$/.test(c.k) ? c.ph : '')
      }
      rows.push(row)
    }
    if (rows.length) a[s.list] = rows
  }
  const H = lang === 'en' ? ['How to play them', 'Quirk', 'Wants', 'Secret', 'Ways into the story'] : ['So spielst du die Figur', 'Marotte', 'Will', 'Geheimnis', 'Aufhänger']
  const part = [r.voice, r.quirk, r.goal, r.secret, r.hooks].map(x => para(Array.isArray(x) ? x.map(y => '- ' + line(y)).join('\n') : x))
  return { name: line(r.name, 80) || (lang === 'en' ? 'Unnamed' : 'Namenlos'), concept: line(r.concept, 160), attrs: a, bio: para(r.looks), gmNotes: H.map((h, i) => part[i] && `**${h}**\n${part[i]}`).filter(Boolean).join('\n\n'), quirk: part[1], goal: part[2], secret: part[3] }
}

export async function makeNpc({ text, system, def, game, lang }) {
  const F = fields(def), ls = lists(def)
  const schema = obj({
    name: STR, concept: STR, looks: STR, voice: STR, quirk: STR, goal: STR, secret: STR, hooks: arr(STR),
    values: arr(obj({ k: { type: 'string', enum: Object.keys(F) }, v: STR })),
    ...Object.fromEntries(ls.map(s => [s.list, arr(obj(Object.fromEntries(s.cols.map(c => [c.k, STR]))))])),
  })
  const r = await complete(`You create non-player characters for the game master of a pen & paper round. Write in ${lang === 'en' ? 'English' : 'German'}. Fit the tone, era and setting of the game system and make the character concrete and easy to play at once, not a cliché. Invent an original person; do not copy characters or text from published books.
name: a fitting full name. concept: who they are in at most 10 words. looks: what the players notice, 2 sentences. voice: how to play and speak them, 1 or 2 sentences with one sample line. quirk, goal, secret: one sentence each. hooks: 2 short ways to bring them into the story.
values: all abilities, the health value if listed, and the 5 to 12 skills that matter for this character, as key and value. Leave out everything unimportant. Numbers as plain digits. Texts such as appearance only where a key asks for them. Other lists: only what they really carry or can do, usually 1 or 2 weapons and up to 5 items; empty list if nothing fits. Dice are written like 1d6+2.
Values must follow the rules of the system and fit how dangerous the character is; most people are ordinary.`,
  `Game system: ${de(def.name)}\n${HINT[system] || 'A freeform or custom sheet. Choose sensible values for it.'}\nGame: ${game}\n\nKeys for values:\n${Object.entries(F).map(([k, f]) => `${k}: ${f.l}${f.opts ? ` (one of ${f.opts.join(', ')})` : ''}`).join('\n')}\n\nLists:\n${ls.map(s => `${s.list} (${de(s.title)}): ${s.cols.map(c => `${c.k} = ${de(c.l)}${c.ph ? `, e.g. ${c.ph}` : ''}`).join('; ')}`).join('\n')}\n\nWanted: ${text}`, 'npc', schema)
  return { ...toCharacter(r, def, lang), system }
}
