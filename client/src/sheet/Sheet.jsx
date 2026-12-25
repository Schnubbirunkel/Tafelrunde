import { useState } from 'preact/hooks'
import { lazy, Suspense } from 'preact/compat'
import { signal } from '@preact/signals'
import { attr, systemOf, SYSTEMS } from '../../../shared/systems.js'
import { t } from '../i18n.js'
import * as S from '../store.js'
import { Win, Ic, IBtn, Btn, Text, Num, Seg, Select, Field, Check, Color, Perm, ImgField, MenuBtn, MI, confirmDel, closeWin, pickImage, Empty, ask } from '../ui.jsx'
import { Md } from '../md.jsx'
import { LightFields, SightFields } from './Token.jsx'
import { board, placeToken } from '../board/board.js'
const PdfSheet = lazy(() => import('./Pdf.jsx'))

export const defOf = (ch) => systemOf(ch?.system, S.get(ch?.system))
export const val = (ch, k) => attr(defOf(ch), ch.attrs, k)
export const barsOf = (ch) => (defOf(ch).bars || []).map(([k, mk]) => ({ k, mk, v: +val(ch, k) || 0, m: mk ? +val(ch, mk) || 0 : 0 }))
export const systemOpts = () => [...Object.values(SYSTEMS).map(d => [d.id, d.name]), ...S.list('sheet').map(d => [d.id, d.def.name])]
const modes = signal({})
/** Send a roll from the sheet to the chat. */
export function runCmd(ch, cmd, row, ev) {
  let m = modes.value[ch.id] || 0; if (ev?.shiftKey) m = 1; if (ev && (ev.ctrlKey || ev.metaKey)) m = -1
  if (row) cmd = cmd.replace(/@\{row\.(\w+)\}/g, (_, k) => row[k] ?? '').replace(/@\{row\.(\w+)\}/g, (_, k) => row[k] ?? '')
  cmd = cmd.replace(/\{d20\}/g, m > 0 ? '2d20kh1' : m < 0 ? '2d20kl1' : '1d20').replace(/\{(bonus|mod)\}/g, m ? (m > 0 ? '+' : '') + m : '').replace(/\[\[[^\][]*\+\s*\]\]/g, x => x.replace(/\+\s*\]\]/, ']]'))
  S.emit('cmd', { text: cmd, as: ch.id })
}
const sg = (f, v) => (f.sign && v >= 0 ? '+' + v : v)

function FieldView({ ch, def, f, ed }) {
  const a = ch.attrs || {}, v = attr(def, a, f.k), set = (k, x) => S.up(ch.id, { ['attrs.' + k]: x }), roll = f.roll && (e => runCmd(ch, f.roll, null, e))
  const L = roll ? <button type="button" class="rl" onClick={roll} title={t('Würfeln|Roll')}><Ic n="Dices" s={14} />{t(f.l)}</button> : <span class="fl">{t(f.l)}</span>
  switch (f.t) {
    case 'stat': return <div class="stat"><button type="button" class="rl" onClick={roll} disabled={!roll} title={t('Würfeln|Roll')}>{t(f.l)}</button>{f.mod ? <b>{(x => (x >= 0 ? '+' : '') + x)(attr(def, a, f.mod))}</b> : null}{f.opts ? <Select v={v} on={x => set(f.k, +x)} opts={f.opts} disabled={!ed} aria-label={t(f.l)} /> : <Num v={v} on={x => set(f.k, x)} disabled={!ed} aria-label={t(f.l)} class={f.mod ? 'num sm' : 'num big'} />}{f.half && <small>{Math.floor(v / 2)} / {Math.floor(v / 5)}</small>}{f.x5 && <small>×5 = {v * 5}</small>}</div>
    case 'skill': { const p = +a[f.k + '_p'] || 0; return <div class="skill">{f.steps && <button type="button" class={`prof p${p}`} disabled={!ed} title={t(f.stepHint || (p === 0 ? 'Nicht geübt|Not proficient' : p === 1 ? 'Geübt|Proficient' : 'Expertise|Expertise'))} aria-label={t(f.l) + ' ' + t(f.stepHint || 'Übung|Proficiency')} onClick={() => set(f.k + '_p', (p + 1) % (f.steps + 1))}>{f.stepHint && p ? <Ic n="Check" s={11} /> : null}</button>}{roll ? <button type="button" class="rl" onClick={roll}>{t(f.l)}</button> : <span>{t(f.l)}</span>}{f.hint && <small>{f.hint}</small>}{f.opts ? <Select v={v} on={x => set(f.k, +x)} opts={f.opts} disabled={!ed} aria-label={t(f.l)} /> : f.edit ? <Num v={v} on={x => set(f.k, x)} disabled={!ed} aria-label={t(f.l)} /> : <b>{sg(f, v)}</b>}</div> }
    case 'res': return <div class="field">{L}<span class="res"><Num rel v={v} on={x => set(f.k, x)} disabled={!ed} aria-label={t(f.l)} title={t('+5 oder -3 eintippen, um zu ändern|Type +5 or -3 to change')} /><i>/</i><Num v={attr(def, a, f.max)} on={x => set(f.max, x)} disabled={!ed} aria-label={t(f.l) + ' max'} /></span></div>
    case 'track': return <div class="field">{L}<span class="track">{Array.from({ length: f.n }, (_, i) => <button type="button" key={i} class={i < (+v || 0) ? 'on' : ''} disabled={!ed} aria-label={`${t(f.l)} ${i + 1}`} aria-pressed={i < (+v || 0)} onClick={() => set(f.k, +v === i + 1 ? i : i + 1)} />)}</span></div>
    case 'check': return <Check l={f.l} v={v} on={x => set(f.k, x ? 1 : 0)} dis={!ed} />
    case 'calc': return <div class="field">{L}<b class="calc">{sg(f, v)}</b></div>
    case 'select': return <div class="field">{L}<Select v={v} on={x => set(f.k, x)} opts={f.opts} disabled={!ed} aria-label={t(f.l)} /></div>
    case 'area': return <div class="field wide">{L}<Text area rows={f.rows || 4} v={v} on={x => set(f.k, x)} disabled={!ed} aria-label={t(f.l)} /></div>
    case 'text': return <div class="field">{L}<Text v={v} on={x => set(f.k, x)} disabled={!ed} placeholder={f.ph} aria-label={t(f.l)} /></div>
    default: return <div class="field">{L}<Num rel v={v} on={x => set(f.k, x)} disabled={!ed} aria-label={t(f.l)} /></div>
  }
}
function List({ ch, s, ed }) {
  const rows = ch.attrs?.[s.list] || [], set = (r) => S.up(ch.id, { ['attrs.' + s.list]: r })
  return <div class="list" style={{ '--cols': `${s.roll ? '30px ' : ''}${s.cols.map(c => `minmax(0,${c.w || 1}fr)`).join(' ')} 28px` }}>
    {!!rows.length && <div class="lh">{s.roll && <span />}{s.cols.map(c => <span key={c.k}>{t(c.l)}</span>)}<span /></div>}
    {rows.map((r, i) => <div class="lr" key={r._ || i}>{s.roll && <IBtn i="Dices" s={16} title="Würfeln|Roll" onClick={e => runCmd(ch, s.roll, r, e)} />}{s.cols.map(c => { const P = { key: c.k, v: r[c.k], disabled: !ed, 'aria-label': t(c.l), title: r[c.k] || t(c.l), on: x => set(rows.map((y, j) => (j === i ? { ...y, [c.k]: x } : y))) }; return c.t === 'num' ? <Num rel {...P} /> : c.k === 'desc' ? <Text area rows={1} {...P} /> : <Text placeholder={c.ph} {...P} /> })}{ed ? <IBtn i="X" s={14} title="Zeile entfernen|Remove row" onClick={() => set(rows.filter((_, j) => j !== i))} /> : <span />}</div>)}
    {ed && <Btn i="Plus" kind="ghost sm" onClick={() => set([...rows, { _: Math.random().toString(36).slice(2, 8) }])}>{t('Zeile hinzufügen|Add row')}</Btn>}
  </div>
}
export function Section({ ch, def, s, ed }) { return <section class={`sec ${s.style || ''}`}>{s.title && <h3>{t(s.title)}</h3>}{s.list ? <List ch={ch} s={s} ed={ed} /> : <div class="grid" style={{ '--n': s.cols || 3 }}>{s.fields.map(f => <FieldView key={f.k} ch={ch} def={def} f={f} ed={ed} />)}</div>}</section> }

function Mode({ ch, def }) {
  const m = modes.value[ch.id] || 0, set = (x) => (modes.value = { ...modes.value, [ch.id]: x })
  if (def.mode === 'd20') return <Seg label="Wurfart|Roll mode" v={m} on={set} opts={[[-1, 'Nachteil|Disadvantage'], [0, 'Normal|Normal'], [1, 'Vorteil|Advantage']]} />
  if (def.mode === 'adv') return <Seg label="Vorteil oder Nachteil|Advantage or disadvantage" v={Math.sign(m)} on={set} opts={[[-1, 'Nachteil|Disadvantage'], [0, 'Normal|Normal'], [1, 'Vorteil|Advantage']]} />
  if (def.mode === 'bonus') return <Seg label="Bonuswürfel|Bonus dice" v={m} on={set} opts={[[-2, '−2'], [-1, 'Strafe|Penalty'], [0, 'Normal|Normal'], [1, 'Bonus|Bonus'], [2, '+2']]} />
  if (def.mode === 'mod') return <label class="row mod"><span>{t('Modifikator|Modifier')}</span><Num v={m} on={x => set(+x || 0)} /></label>
  return null
}

export function CharWin({ w }) {
  const ch = S.useDoc(w.id); const [tb, st] = useState(w.tab ?? (ch?.sheetFile && !Object.keys(ch.attrs || {}).length ? 'pdf' : 0))
  S.rev.sheet.value
  if (!ch) { setTimeout(() => closeWin(w.key)); return null }
  const def = defOf(ch), ed = S.canEditDoc(ch), gm = S.isGm(), up = (p) => S.up(ch.id, p), own = gm || ch.owner === S.me.value.id
  const tabs = [...def.tabs.map((x, i) => [i, x]), ['acts', 'Aktionen|Abilities'], ['pdf', 'Bogen-Datei|Sheet file'], ['bio', 'Biografie|Bio'], ...(own ? [['set', 'Einstellungen|Settings']] : [])]
  const place = () => { if (!S.sceneId.value) return S.toast('Lege zuerst eine Szene an|Create a scene first'); placeToken({ ...ch, _bars: barsOf(ch) }, board.cam.x, board.cam.y); S.toast('Figur steht in der Kartenmitte|Token placed at the map centre') }
  return <Win w={w} title={ch.name} icon="UserRound" tools={<><IBtn i="MapPinPlus" title="Figur auf die Karte stellen|Place token on map" onClick={place} /><MenuBtn>
    <MI i="Speech" on={S.speakAs.value === ch.id} onClick={() => (S.speakAs.value = S.speakAs.value === ch.id ? '' : ch.id)}>{t('Im Chat so sprechen|Speak as in chat')}</MI>
    {gm && <MI i="Eye" onClick={() => S.send({ t: 'show', id: ch.id, to: 'all', peek: false })}>{t('Allen zeigen|Show to everyone')}</MI>}
    {(gm || S.game.value.playersChars) && <MI i="Copy" onClick={() => { const { id, mine, ...r } = structuredClone(ch); S.emit('open', { type: 'char', id: S.add({ ...r, name: ch.name + t(' (Kopie)| (copy)') }) }) }}>{t('Duplizieren|Duplicate')}</MI>}
    <MI i="Download" onClick={() => { const { id, owner, edit, view, mine, ...r } = ch; const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ format: 'tafelrunde-char', ...r }, null, 1)], { type: 'application/json' })); a.download = ch.name.replace(/[^\p{L}\p{N} _-]/gu, '') + '.json'; a.click() }}>{t('Als Datei speichern|Save as file')}</MI>
    {own && <MI i="Trash2" danger onClick={async () => { if (await confirmDel(ch.name)) S.del(ch.id) }}>{t('Löschen|Delete')}</MI>}</MenuBtn></>}>
    <div class="sheet">
      <div class="sh-top"><ImgField v={ch.img} name={ch.name} on={x => ed && up({ img: x })} /><div class="sh-n"><Text class="h" v={ch.name} on={x => x.trim() && up({ name: x.trim() })} disabled={!ed} aria-label="Name" /><div class="row"><span class="hint">{t(def.name)}</span><Mode ch={ch} def={def} /></div></div></div>
      <nav class="tabs">{tabs.map(([k, l]) => <button type="button" key={k} class={tb === k ? 'on' : ''} aria-current={tb === k} onClick={() => st(k)}>{t(l)}</button>)}</nav>
      {typeof tb === 'number' && def.sections.filter(s => (s.tab || 0) === tb).map((s, i) => <Section key={i} ch={ch} def={def} s={s} ed={ed} />)}
      {tb === 'acts' && <Abilities ch={ch} ed={ed} up={up} />}
      {tb === 'pdf' && <SheetFile ch={ch} ed={ed} up={up} />}
      {tb === 'bio' && <Rich self={ch.id} v={ch.bio} on={x => up({ bio: x })} ed={ed} ph="Aussehen, Vorgeschichte, Ziele|Looks, background, goals" />}
      {tb === 'bio' && gm && <section class="sec secret"><h3><Ic n="EyeOff" s={15} />{t('Nur für die Spielleitung|GM only')}</h3><Rich self={ch.id} v={ch.gmNotes} on={x => up({ gmNotes: x })} ed ph="Geheimnisse, Pläne, Motive|Secrets, plans, motives" /></section>}
      {tb === 'set' && <Settings ch={ch} up={up} gm={gm} def={def} />}
    </div>
  </Win>
}
function Abilities({ ch, ed, up }) {
  const ab = ch.abilities || [], set = (x) => up({ abilities: x })
  return <div class="sec"><p class="hint">{t('Eigene Wurfbefehle dieser Figur. Im Chat auch als %{Name} nutzbar. Beispiel: /r 1d20+@{dex_mod} # Schleichen|Custom rolls for this character. Also available in chat as %{Name}. Example: /r 1d20+@{dex_mod} # Sneak')}</p>
    {ab.map((a, i) => <div class="abil" key={i}><Btn i="Dices" onClick={e => runCmd(ch, a.cmd, null, e)}>{a.name || '–'}</Btn>{ed && <><Text v={a.name} on={x => set(ab.map((y, j) => (j === i ? { ...y, name: x } : y)))} placeholder="Name" /><Text area rows={1} v={a.cmd} on={x => set(ab.map((y, j) => (j === i ? { ...y, cmd: x } : y)))} placeholder="/r 1d20" /><IBtn i="Trash2" title="Löschen|Delete" onClick={() => set(ab.filter((_, j) => j !== i))} /></>}</div>)}
    {!ab.length && !ed && <Empty i="Zap">{t('Noch keine Aktionen.|No abilities yet.')}</Empty>}
    {ed && <Btn i="Plus" onClick={() => set([...ab, { name: t('Neue Aktion|New ability'), cmd: '/r 1d20' }])}>{t('Aktion hinzufügen|Add ability')}</Btn>}</div>
}
function SheetFile({ ch, ed, up }) {
  const pick = async () => { const a = await pickImage(['pdf', 'image']); if (a) up({ sheetFile: a }) }
  if (!ch.sheetFile) return <Empty i="FileUp">{t('Lade deinen eigenen Charakterbogen als PDF oder Bild hoch. Formularfelder in PDFs lassen sich direkt hier ausfüllen.|Upload your own character sheet as PDF or image. PDF form fields can be filled in right here.')}<br />{ed && <Btn i="Upload" kind="pri" onClick={pick}>{t('Bogen hochladen|Upload sheet')}</Btn>}</Empty>
  return <Suspense fallback={<p class="hint">{t('Bogen wird geladen …|Loading sheet …')}</p>}><PdfSheet file={ch.sheetFile} values={ch.pdf || {}} name={ch.name} edit={ed} onValue={(k, v) => up({ ['pdf.' + k]: v === '' ? null : v })} onReplace={ed && pick} onRemove={ed && (async () => { if (await confirmDel('Der Bogen wird von der Figur entfernt. Die Datei bleibt in deiner Bibliothek.|The sheet is detached. The file stays in your library.')) up({ sheetFile: null }) })} /></Suspense>
}
export function Rich({ v, on, ed, ph, self }) {
  const [e, se] = useState(false)
  return e ? <div><Text area rows={12} v={v} on={on} autoFocus placeholder={t(ph)} /><div class="row"><span class="hint">{t('**fett**, *kursiv*, # Überschrift, - Liste, [[Name eines Handouts]], [Probe](/r 1d20). Namen vorhandener Handouts und Figuren werden von selbst zu Links.|**bold**, *italic*, # heading, - list, [[handout name]], [check](/r 1d20). Names of existing handouts and characters become links by themselves.')}</span><Btn i="Check" onClick={() => se(false)}>{t('Fertig|Done')}</Btn></div></div>
    : <div class="rich">{v ? <Md text={v} self={self} /> : <p class="hint">{t(ph)}</p>}{ed && <Btn i="Pencil" kind="sm" onClick={() => se(true)}>{t('Bearbeiten|Edit')}</Btn>}</div>
}
function Settings({ ch, up, gm, def }) {
  const tk = ch.token || {}, st = (p) => up({ token: { ...tk, ...p } })
  return <div class="two"><section class="sec"><h3>{t('Figur auf der Karte|Token on the map')}</h3>
    <div class="row"><ImgField v={tk.img || ch.img} name={ch.name} on={x => st({ img: x })} title="Eigenes Bild für die Karte|Separate map image" /><div><Field l="Größe in Feldern|Size in cells"><Num v={tk.size || 1} min={0.5} on={x => st({ size: x || 1 })} /></Field><Field l="Rahmen|Ring"><Color v={tk.ring} on={x => st({ ring: x })} none /></Field></div></div>
    <Field l="Form|Shape"><Select v={tk.frame || 'circle'} on={x => st({ frame: x })} opts={[['circle', 'Runder Spielstein|Round token'], ['none', 'Freigestelltes Bild|Cut-out image']]} /></Field>
    <Field l="Balken für andere|Bars for others"><Select v={tk.barVis ?? 'pct'} on={x => st({ barVis: x })} opts={[['', 'Unsichtbar|Hidden'], ['pct', 'Nur der Balken|Bar only'], ['all', 'Balken und Zahlen|Bar and numbers']]} /></Field>
    <Check l="Name für alle sichtbar|Name visible to all" v={tk.showName ?? true} on={x => st({ showName: x })} />
    {gm && <Check l="Mehrfach verwendbar (Gegner)|Reusable (enemy)" hint="Jede Figur bekommt eigene Trefferpunkte und eine Nummer|Each token gets its own hit points and a number" v={tk.mook} on={x => st({ mook: x })} />}
    <SightFields v={tk.sight || { on: true }} on={x => st({ sight: x })} /><LightFields v={tk.light} on={x => st({ light: x })} />
  </section><section class="sec"><h3>{t('Zugriff|Access')}</h3>
    <Perm l="Darf bearbeiten und spielen|May edit and play" v={ch.edit} on={x => up({ edit: x })} /><Perm l="Darf ansehen|May view" v={ch.view} on={x => up({ view: x })} />
    <h3>{t('Bogen|Sheet')}</h3><Field l="Regelwerk|System"><Select v={ch.system} on={x => up({ system: x })} opts={systemOpts()} /></Field>
    <Field l="Ordner|Folder"><Text v={ch.folder} on={x => up({ folder: x })} placeholder={t('z. B. Gegner|e.g. Enemies')} /></Field>
  </section></div>
}
