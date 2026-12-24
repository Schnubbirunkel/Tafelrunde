import { useState } from 'preact/hooks'
import { signal } from '@preact/signals'
import { t } from '../i18n.js'
import * as S from '../store.js'
import { Ic, IBtn, Btn, Seg, Field, Check, Select, Color, Dialog, confirmDel } from '../ui.jsx'
import { roll, outcome, DIGIT_COLORS, digitName } from '../../../shared/dice.js'
import { TEMPLATES, dieExpr, dieCmd, faces, newDigit } from '../../../shared/dicekit.js'
import { RollView, sendChat } from '../panels/Chat.jsx'

/** null: closed, {}: overview, { id }: edit a die, { draft }: a new one */
export const kit = signal(null)
export const myDice = () => S.list('macro').filter(m => m.die).sort(S.cmp)
const mayEdit = (m) => S.isGm() || m.owner === S.me.value.id
const rnd = (n) => 1 + crypto.getRandomValues(new Uint32Array(1))[0] % n

/** Button picture: one tile per die (up to three) in the colours of the dice, with the short text on top. */
export function KitIcon({ m, s = 34 }) {
  const cs = (m.die.dice || []).flatMap(d => Array(Math.min(3, Math.max(1, +d.n || 1))).fill(d.c || '#5b7f8a')).slice(0, 3), txt = [...(t(m.short) || t(m.name) || '?')].slice(0, 4).join('')
  if (!cs.length) cs.push('#5b7f8a')
  const w = 24 / cs.length
  return <svg viewBox="0 0 24 24" width={s} height={s} aria-hidden="true"><clipPath id={'k' + cs.length}><rect x="1.500" y="3" width="21" height="18" rx="4" /></clipPath><g clip-path={`url(#k${cs.length})`}>{cs.map((c, i) => <rect key={i} x={i * w} y="3" width={w + 0.1} height="18" fill={c} />)}<rect x="0" y="7.200" width="24" height="9.600" fill="#0c1a1f" fill-opacity=".82" /></g><rect x="1.500" y="3" width="21" height="18" rx="4" fill="none" stroke="currentColor" stroke-width="1.300" /><text x="12" y="15" text-anchor="middle" font-size={txt.length > 3 ? 7 : 8.500} font-weight="700" fill="#fff">{txt}</text></svg>
}

export function DiceKitHost() {
  const k = kit.value; if (!k || !S.game.value) return null
  const m = k.id && S.get(k.id)
  return m || k.draft ? <Editor key={k.id || 'new'} id={m ? k.id : null} from={m || k.draft} /> : <Overview />
}

function Overview() {
  const ls = myDice(), close = () => (kit.value = null)
  const move = (i, d) => { const o = [...ls], [x] = o.splice(i, 1); o.splice(i + d, 0, x); o.forEach((m, n) => mayEdit(m) && m.sort !== n + 1 && S.up(m.id, { sort: n + 1 })) }
  const start = ([name, short, , die]) => { const d = structuredClone(die); d.dice?.forEach(x => { if (x.f) x.f = t(x.f) }); kit.value = { draft: { name: t(name), short: t(short), bar: true, die: d } } }
  return <Dialog wide title="Eigene Würfel|Your own dice" onClose={close}>
    {!!ls.length && <div class="klist">{ls.map((m, i) => <div class="li" key={m.id}><button type="button" class="lim" title={t('Würfeln|Roll')} onClick={() => { sendChat(m.cmd); close() }}><KitIcon m={m} /><span><b>{m.name}</b><small>{m.shared ? t('Für alle|For everyone') : t('Nur für dich|Just for you')}{m.bar ? '' : t(', nicht in der Leiste|, not in the bar')}</small></span></button>
      {mayEdit(m) && <><IBtn i="ArrowUp" s={15} title="Weiter nach vorn|Move forward" disabled={!i} onClick={() => move(i, -1)} /><IBtn i="ArrowDown" s={15} title="Weiter nach hinten|Move back" disabled={i === ls.length - 1} onClick={() => move(i, 1)} /></>}
      <IBtn i="Copy" s={15} title="Als neue Vorlage nehmen|Use as a starting point" onClick={() => (kit.value = { draft: { name: t('{n} (Kopie)|{n} (copy)', { n: m.name }), short: m.short, bar: true, die: structuredClone(m.die) } })} />
      {mayEdit(m) && <><IBtn i={m.bar ? 'Eye' : 'EyeOff'} s={15} on={!!m.bar} title="In der Leiste zeigen|Show in the bar" onClick={() => S.up(m.id, { bar: !m.bar })} /><IBtn i="Pencil" s={15} title="Bearbeiten|Edit" onClick={() => (kit.value = { id: m.id })} /></>}</div>)}</div>}
    <h3>{t('Neuer Würfel|New die')}</h3><p class="hint">{t('Such dir einen Startpunkt aus. Alles daran lässt sich danach ändern.|Pick a starting point. You can change everything about it afterwards.')}</p>
    <div class="ktpl">{TEMPLATES.map(x => <button type="button" key={x[0]} onClick={() => start(x)}><KitIcon m={{ name: x[0], short: x[1], die: x[3] }} s={40} /><span><b>{t(x[0])}</b><small>{t(x[2])}</small></span></button>)}</div>
  </Dialog>
}

const MODES = [['digits', 'Stellen|Digits'], ['pool', 'Mehrere Würfel|Several dice'], ['faces', 'Eigene Seiten|Own faces'], ['formula', 'Formel|Formula']]
const In = ({ v, on, ...p }) => <input type="text" value={v ?? ''} onInput={e => on(e.currentTarget.value)} {...p} />
const Nr = ({ v, on, ...p }) => <In class="num" inputmode="numeric" v={v} on={x => on(x.replace(/\D/g, ''))} {...p} />

function Editor({ id, from }) {
  const [d, sd] = useState(() => ({ name: from.name, short: from.short || '', bar: from.bar !== false, shared: !!from.shared, die: structuredClone(from.die) })), [try_, st] = useState(null)
  const o = d.die, ds = o.dice || [], put = (p) => { sd(x => ({ ...x, ...p })); st(null) }, set = (p) => put({ die: { ...o, ...p } })
  const row = (i, p) => set({ dice: ds.map((x, j) => (j === i ? { ...x, ...p } : x)) }), back = () => (kit.value = {})
  const name2 = (list) => list.map((x, i) => (list.length !== ds.length && (!x.l || ds.some((_, j) => t(digitName(j, ds.length)) === t(x.l))) ? { ...x, l: digitName(i, list.length) } : x))
  const mode = (m) => {
    if (m === o.mode) return
    const keep = { mode: m, out: o.out, plus: o.plus }, c = (i) => ds[i]?.c || DIGIT_COLORS[i % 4]
    if (m === 'digits') keep.dice = [0, 1].map(i => ({ ...newDigit(i, 2), c: c(i) }))
    if (m === 'pool') Object.assign(keep, { rule: 'sum', dice: (ds.length ? ds : [{}]).map((x, i) => ({ n: x.n || 1, s: x.s || 6, c: c(i) })) })
    if (m === 'faces') keep.dice = [{ n: 1, f: t('Treffer, Treffer, Schild, Schild, –, –|Hit, Hit, Shield, Shield, –, –'), c: c(0) }]
    if (m === 'formula') keep.f = dieExpr({ ...o, plus: '' })
    put({ die: keep })
  }
  let err = '', probe = null
  const test = () => { const r = roll(dieExpr(o).replace(/[@?]\{[^{}]*\}/g, '1').replace(/\[\[([^\]]+)\]\]/g, '($1)'), rnd); return { ...r, label: d.name, out: outcome(String(o.out || ''), r.total) } }
  try { probe = test() } catch (e) { err = t(e.message) }
  if (!d.name.trim()) err ||= t('Der Würfel braucht einen Namen.|The die needs a name.')
  const save = () => {
    const name = d.name.replace(/[{}[\]\n]/g, '').trim(), doc = { name, short: d.short.trim(), bar: d.bar, die: o, cmd: dieCmd(o, name) }
    if (S.isGm()) doc.shared = d.shared
    if (id) S.up(id, doc); else S.add({ type: 'macro', owner: S.me.value.id, sort: Math.max(0, ...myDice().map(m => m.sort || 0)) + 1, ...doc })
    kit.value = null
  }
  const del = async () => { if (await confirmDel(t('Der Würfel „{n}“ verschwindet auch aus der Leiste.|The die “{n}” also disappears from the bar.', { n: d.name }))) { S.del(id); back() } }
  const trash = (i) => <IBtn i="X" s={15} title="Würfel entfernen|Remove die" disabled={ds.length < (o.mode === 'digits' ? 3 : 2)} onClick={() => set({ dice: name2(ds.filter((_, j) => j !== i)) })} />
  const col = (x, i) => <Color v={x.c} title="Farbe des Würfels|Colour of the die" on={c => row(i, { c })} />
  return <Dialog wide title={id ? 'Würfel bearbeiten|Edit die' : 'Neuer Würfel|New die'} onClose={() => (kit.value = null)}><div class="kit">
    <div class="ktop"><KitIcon m={d} s={52} /><Field l="Name|Name" class="grow"><In v={d.name} maxLength={60} on={x => put({ name: x })} /></Field><Field l="Text auf dem Knopf|Text on the button"><In v={d.short} maxLength={4} style={{ width: '90px' }} on={x => put({ short: x })} /></Field></div>
    <Seg label="Art des Würfels|Kind of die" v={o.mode} on={mode} opts={MODES} />

    {o.mode === 'digits' && <><p class="hint">{t('Jeder Würfel ist fest eine Stelle der Zahl, nichts wird addiert. Die Farbe siehst du beim Wurf auf dem Tisch wieder.|Each die is a fixed digit of the number, nothing is added up. You see its colour again when the dice roll on the table.')}</p>
      {ds.map((x, i) => <div class="krow" key={i}>{col(x, i)}<In v={t(x.l)} aria-label={t('Stelle|Digit')} on={l => row(i, { l })} disabled={!!o.order} /><Select v={x.s} aria-label={t('Seiten|Sides')} on={s => row(i, { s: +s })} opts={[2, 3, 4, 5, 6, 7, 8, 9].map(n => [n, `W${n}|d${n}`]).concat([[10, 'W10 (0 bis 9)|d10 (0 to 9)']])} /><IBtn i="ArrowUpDown" s={15} title="Mit dem nächsten tauschen|Swap with the next one" disabled={i === ds.length - 1} onClick={() => set({ dice: ds.map((y, j) => (j === i ? { ...ds[i + 1], l: y.l } : j === i + 1 ? { ...ds[i], l: y.l } : y)) })} />{trash(i)}</div>)}
      <Btn i="Plus" kind="sm" disabled={ds.length >= 4} onClick={() => set({ dice: name2([...ds, { ...newDigit(ds.length, ds.length + 1, ds.at(-1)?.s), l: '' }]) })}>{t('Noch eine Stelle|Another digit')}</Btn>
      <Field l="Welcher Würfel steht vorn?|Which die comes first?"><Select v={o.order || ''} on={x => set({ order: x })} opts={[['', 'Fest, wie oben eingestellt|Fixed, as set above'], ['hi', 'Immer der höchste|Always the highest'], ['lo', 'Immer der niedrigste|Always the lowest']]} /></Field>
      {ds.every(x => +x.s === 10) && <Check l={t('{a} zählt als {b}|{a} counts as {b}', { a: '0'.repeat(ds.length), b: 10 ** ds.length })} v={o.zero} on={x => set({ zero: x })} />}</>}

    {o.mode === 'pool' && <>{ds.map((x, i) => <div class="krow" key={i}>{col(x, i)}<Nr v={x.n} aria-label={t('Anzahl|Count')} on={n => row(i, { n })} /><span>{t('Würfel mit|dice with')}</span><Nr v={x.s} aria-label={t('Seiten|Sides')} on={s => row(i, { s })} /><span>{t('Seiten|sides')}</span><In v={x.l} placeholder={t('Bezeichnung, z. B. Feuer|Label, e.g. Fire')} aria-label={t('Bezeichnung|Label')} on={l => row(i, { l })} />{trash(i)}</div>)}
      <Btn i="Plus" kind="sm" disabled={ds.length >= 8} onClick={() => set({ dice: [...ds, { n: 1, s: 6, c: DIGIT_COLORS[ds.length % 4] }] })}>{t('Weitere Würfel|More dice')}</Btn>
      <div class="krow"><Field l="Was zählt?|What counts?" class="grow"><Select v={o.rule || 'sum'} on={x => set({ rule: x, k: o.k || 1, min: o.min || 5 })} opts={[['sum', 'Alles zusammenzählen|Add everything up'], ['kh', 'Nur die höchsten|Only the highest'], ['kl', 'Nur die niedrigsten|Only the lowest'], ['succ', 'Erfolge zählen|Count successes']]} /></Field>
        {(o.rule === 'kh' || o.rule === 'kl') && <Field l="Wie viele?|How many?"><Nr v={o.k} on={k => set({ k })} /></Field>}{o.rule === 'succ' && <Field l="Erfolg ab|Success from"><Nr v={o.min} on={min => set({ min })} /></Field>}</div>
      {o.rule === 'succ' && <Check l="Jede 1 zieht einen Erfolg ab|Each 1 takes one success away" v={o.ones} on={x => set({ ones: x })} />}
      <Check l="Höchste Zahl würfelt noch einmal dazu (explodiert)|The highest number rolls again on top (explodes)" v={o.ex} on={x => set({ ex: x })} /><Check l="Eine 1 wird einmal neu gewürfelt|A 1 is rerolled once" v={o.re} on={x => set({ re: x })} /></>}

    {o.mode === 'faces' && <><p class="hint">{t('Eine Seite pro Eintrag, durch Komma getrennt: Wörter, Zeichen oder Zahlen. Mehrfach genannte Seiten kommen öfter vor. „–“ ist leer, „Treffer+Schild“ oder „2 Treffer“ ist beides auf einer Seite.|One entry per face, separated by commas: words, signs or numbers. Repeat a face to make it more likely. “–” is blank, “Hit+Shield” or “2 Hit” puts both on one face.')}</p>
      {ds.map((x, i) => <div class="krow" key={i}>{col(x, i)}<Nr v={x.n} aria-label={t('Anzahl|Count')} on={n => row(i, { n })} /><span>×</span><textarea rows={2} class="grow" value={x.f} aria-label={t('Seiten|Faces')} onInput={e => row(i, { f: e.currentTarget.value })} /><small class="kn">{t('{n} Seiten|{n} faces', { n: faces(x.f).length })}</small>{trash(i)}</div>)}
      <Btn i="Plus" kind="sm" disabled={ds.length >= 8} onClick={() => set({ dice: [...ds, { n: 1, f: ds.at(-1)?.f || '1, 2, 3', c: DIGIT_COLORS[ds.length % 4] }] })}>{t('Weiterer Würfel|Another die')}</Btn></>}

    {o.mode === 'formula' && <Field l="Formel wie im Chat|Formula as in the chat"><In v={o.f} on={f => set({ f })} /><span class="hint">{t('Zum Beispiel 4d6kh3, d66, 3d6!, digits(1d8,1d6) oder {a}. {b} fragt vor dem Wurf nach.|For example 4d6kh3, d66, 3d6!, digits(1d8,1d6) or {a}. {b} asks before rolling.', { a: '@{selected|bar1}', b: '?{Bonus|0}' })}</span></Field>}

    {o.mode !== 'formula' && <Field l="Immer dazurechnen|Always add"><In v={o.plus} style={{ width: '180px' }} placeholder="0" on={x => set({ plus: x.replace('−', '-') })} /><span class="hint">{t('Eine Zahl wie 2 oder −1. Mit {b} fragt der Knopf jedes Mal nach.|A number such as 2 or −1. With {b} the button asks every time.', { b: '?{Bonus|0}' })}</span></Field>}
    <Field l="Texte zum Ergebnis, einer pro Zeile (freiwillig)|Texts for results, one per line (optional)"><textarea rows={3} value={o.out || ''} placeholder={t('11-16 = Patzer\n61-65 = Volltreffer\n66 = Kritisch|11-16 = Fumble\n61-65 = Direct hit\n66 = Critical')} onInput={e => set({ out: e.currentTarget.value })} /></Field>
    <div class="row"><Check l="Als Knopf in der Würfelleiste|As a button in the dice bar" v={d.bar} on={x => put({ bar: x })} />{S.isGm() && <Check l="Für alle verfügbar|Available to everyone" v={d.shared} on={x => put({ shared: x })} />}</div>
    <div class="ktry"><Btn i="Dices" disabled={!probe} onClick={e => { const el = e.currentTarget.parentElement; st(test()); setTimeout(() => el.scrollIntoView({ block: 'nearest' }), 30) }}>{t('Probewurf|Test roll')}</Btn>{err ? <p class="kerr" role="alert">{err}</p> : try_ ? <RollView r={try_} /> : <span class="hint">{t('Nur du siehst ihn, er landet nicht im Chat.|Only you see it, it does not go to the chat.')}</span>}</div>
    <div class="row end">{id && <Btn i="Trash2" kind="danger" onClick={del}>{t('Löschen|Delete')}</Btn>}<i class="sp" /><Btn onClick={back}>{t('Zurück|Back')}</Btn><Btn i="Check" kind="pri" disabled={!!err} onClick={save}>{t('Speichern|Save')}</Btn></div>
  </div></Dialog>
}

/** The saved dice next to the normal ones; one click rolls. */
export function KitButtons({ pre, mod }) {
  const ls = myDice().filter(m => m.bar)
  return <div class="cdice">{ls.map(m => <button type="button" key={m.id} class="die own" title={t('{n} würfeln. Rechtsklick: bearbeiten|Roll {n}. Right-click: edit', { n: m.name })} aria-label={t('{n} würfeln|Roll {n}', { n: m.name })} onClick={() => sendChat(dieCmd(m.die, m.name, pre, mod))} onContextMenu={e => { e.preventDefault(); if (mayEdit(m)) kit.value = { id: m.id } }}><KitIcon m={m} /></button>)}<IBtn i="Plus" title="Eigene Würfel erstellen und verwalten|Create and manage your own dice" class="dadd" onClick={() => (kit.value = {})} /></div>
}
