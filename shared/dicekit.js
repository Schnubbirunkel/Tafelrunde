// Dice built by the players. A custom die is a `macro` doc with a `die` config;
// its chat command is generated here, so it also works as #Name and in sheets.
//   digits:  { dice: [{ s, l, c }], order: ''|'hi'|'lo', zero }   each die is one digit
//   pool:    { dice: [{ n, s, l, c }], rule: 'sum'|'kh'|'kl'|'succ', k, min, ones, ex, re }
//   faces:   { dice: [{ n, f: 'hit, hit, shield, -', l, c }] }
//   formula: { f }
// All: plus (number or formula), out (outcome texts, see outcome() in dice.js)
import { DIGIT_COLORS, digitName } from './dice.js'

const word = (s) => String(s ?? '').replace(/[[\]{}#;@%?\n\r]/g, '').trim().slice(0, 40)
const int = (v, lo, hi, d = lo) => { const n = Math.round(+v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d }
const tags = (d) => (word(d.l) ? `[${word(d.l)}]` : '') + (/^#[0-9a-f]{6}$/i.test(d.c || '') ? `[${d.c}]` : '')
export const faces = (f) => String(f ?? '').split(/[,\n]/).map(word)

export function dieExpr(o) {
  const ds = o.dice || []
  let e
  if (o.mode === 'digits') {
    e = `digits${o.order || ''}${o.zero ? '0' : ''}(${ds.map(d => { const s = int(d.s, 2, 10, 6); return (s === 10 ? '1d{0,1,2,3,4,5,6,7,8,9}' : `1d${s}`) + tags({ c: d.c, l: o.order ? '' : d.l }) }).join(',')})`
  } else if (o.mode === 'pool') {
    const keep = o.rule === 'kh' || o.rule === 'kl' ? o.rule + int(o.k, 1, 100) : ''
    const rows = ds.map(d => {
      const s = int(d.s, 2, 1000, 6)
      return `${int(d.n, 1, 100)}d${s}${o.re ? 'ro1' : ''}${o.ex ? `!=${s}` : ''}${ds.length < 2 ? keep : ''}${o.rule === 'succ' ? `>${int(o.min, 1, 1000)}${o.ones ? 'f1' : ''}` : ''}${tags(d)}`
    })
    e = keep && ds.length > 1 ? `{${rows.join(' + ')}}${keep}` : rows.join(' + ')
  } else if (o.mode === 'faces') e = ds.map(d => `${int(d.n, 1, 100)}d{${faces(d.f).join(',')}}${tags(d)}`).join(' + ')
  else e = String(o.f || '').replace(/^\s*\/(r|roll|w|wurf)\s+/i, '').replace(/\s#[\s\S]*$/, '').split('??')[0].trim()
  const plus = String(o.plus ?? '').replace(/[#\n]/g, '').trim()
  if (plus && plus !== '0') e += /^[+-]?\d+$/.test(plus) ? ` ${plus < 0 ? '-' : '+'} ${Math.abs(plus)}` : ` + (${plus.replace(/^\+/, '')})`
  return e
}

/** Full chat command. `pre` is /r, /gr, /blind or /sr, `mod` the modifier set in the dice tray. */
export function dieCmd(o, name, pre = '/r', mod = 0) {
  const out = String(o.out || '').split('\n').map(x => x.replace(/[[\]{}#;@%]/g, '').replace(/\?{2,}/g, '?').trim()).filter(Boolean).join('; ')
  return `${pre} ${dieExpr(o)}${mod ? ` ${mod < 0 ? '-' : '+'} ${Math.abs(mod)}` : ''}${out ? ` ?? ${out}` : ''} # ${String(name || '').replace(/[\n[\]{}]/g, '').trim()}`
}

export const newDigit = (i, n, s = 6) => ({ s, l: digitName(i, n), c: DIGIT_COLORS[i % 4] })
const digits = (n, s) => Array.from({ length: n }, (_, i) => newDigit(i, n, s))
const [R, W, B, G] = DIGIT_COLORS

/** Starting points: [name, short text on the button, description, config]. */
export const TEMPLATES = [
  ['W66|D66', 'W66|D66', 'Zwei W6, einer ist die Zehner-, einer die Einerstelle: 11 bis 66|Two d6, one is the tens, one the ones digit: 11 to 66', { mode: 'digits', dice: digits(2, 6) }],
  ['W666|D666', '666', 'Drei W6 als dreistellige Zahl: 111 bis 666|Three d6 as a three-digit number: 111 to 666', { mode: 'digits', dice: digits(3, 6) }],
  ['W100 aus zwei W10|D100 from two d10', '00', 'Zehner und Einer in zwei Farben, 00 zählt als 100|Tens and ones in two colours, 00 counts as 100', { mode: 'digits', dice: digits(2, 10), zero: true }],
  ['Erfolgswürfel|Success pool', '≥5', 'Sechs W6, jeder ab 5 ist ein Erfolg|Six d6, each 5 or more is a success', { mode: 'pool', dice: [{ n: 6, s: 6, c: G }], rule: 'succ', min: 5 }],
  ['Gemischter Wurf|Mixed roll', 'Mix', 'Verschiedene Würfel zusammen, zum Beispiel die besten zwei|Different dice together, for example the best two', { mode: 'pool', dice: [{ n: 1, s: 8, c: B }, { n: 1, s: 6, c: W }, { n: 1, s: 6, c: W }], rule: 'kh', k: 2 }],
  ['Symbolwürfel|Symbol dice', '✦', 'Seiten mit eigenen Wörtern oder Zeichen, Gleiches wird gezählt|Faces with your own words or signs, equal ones are counted', { mode: 'faces', dice: [{ n: 3, f: 'Treffer, Treffer, Treffer, Schild, Schild, –|Hit, Hit, Hit, Shield, Shield, –', c: R }] }],
  ['Zahlen nach Wahl|Your own numbers', '±', 'Seiten mit eigenen Zahlen, zum Beispiel −1, 0 und +1|Faces with your own numbers, for example −1, 0 and +1', { mode: 'faces', dice: [{ n: 4, f: '-1, -1, 0, 0, +1, +1', c: W }] }],
  ['Münze|Coin', '½', 'Kopf oder Zahl|Heads or tails', { mode: 'faces', dice: [{ n: 1, f: 'Kopf, Zahl|Heads, Tails', c: '#d9a441' }] }],
  ['Freie Formel|Free formula', 'fx', 'Alles, was der Chat versteht, zum Beispiel 2d20kh1 + 1d4|Anything the chat understands, for example 2d20kh1 + 1d4', { mode: 'formula', f: '2d20kh1 + 1d4' }],
]
