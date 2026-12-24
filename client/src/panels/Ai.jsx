import { useState } from 'preact/hooks'
import { signal } from '@preact/signals'
import { t, lang } from '../i18n.js'
import * as S from '../store.js'
import { api } from '../api.js'
import { Ic, IBtn, Btn, Dialog, Field, Select } from '../ui.jsx'
import { Md } from '../md.jsx'
import { attr, systemOf } from '../../../shared/systems.js'
import { systemOpts, barsOf } from '../sheet/Sheet.jsx'
import { board, placeToken } from '../board/board.js'
import { sendChat } from './Chat.jsx'

/* -------------------------------------------------------- rule questions */
// kept outside the component, so answers survive switching tabs
const asked = signal([]), waiting = signal(false), draft = signal('')
async function ask() {
  const text = draft.value.trim(), game = S.game.value.id; if (text.length < 3 || waiting.value) return
  waiting.value = true
  try { const r = await api(`/games/${game}/ai/rules`, 'POST', { text, lang: lang.value }); asked.value = [{ id: Date.now(), game, q: text, ...r }, ...asked.value].slice(0, 20); draft.value = '' } catch (e) { S.fail(e) }
  waiting.value = false
}
// numbers in brackets would be dice in the chat
const share = (a) => sendChat(`&{card} {{name=${a.q.replace(/[{}[\]]/g, '')}}} {{desc=${a.answer.replace(/\s*\[\d+\]/g, '').replace(/[{}]/g, '').replace(/\[\[|\]\]/g, '')}\n${a.sources.map(s => S.get(s.book) && `${S.get(s.book).name.replace(/[{}[\]]/g, '')}, ${t('Seite {n}|page {n}', { n: s.page })}`).filter(Boolean).join('\n')}}}`)

export function AskRules({ books, open }) {
  const ready = books.some(b => b.chars > 0), ls = asked.value.filter(a => a.game === S.game.value.id)
  return <section class="aiq"><h3>{t('Regelfrage|Rule question')}</h3>
    {ready ? <form onSubmit={e => { e.preventDefault(); ask() }}><textarea rows={2} maxLength={1000} aria-label={t('Regelfrage|Rule question')} placeholder={t('Zum Beispiel: Wie funktioniert Ringen?|For example: How does grappling work?')} value={draft.value} onInput={e => (draft.value = e.currentTarget.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); ask() } }} />
      <button class="btn pri" disabled={waiting.value || draft.value.trim().length < 3}><Ic n="BookOpenCheck" s={16} /><span>{waiting.value ? t('Sucht in den Büchern …|Searching the books …') : t('In den Büchern nachschlagen|Look it up in the books')}</span></button></form>
      : <p class="hint">{t('Lade unten ein Regelwerk mit lesbarem Text hoch, dann beantwortet die KI Regelfragen daraus.|Upload a rulebook with readable text below, then the AI answers rule questions from it.')}</p>}
    {ls.map(a => <article class="aia" key={a.id}><header><b>{a.q}</b>{a.found && <IBtn i="MessageSquareShare" s={16} title="In den Chat|Send to chat" onClick={() => share(a)} />}<IBtn i="X" s={14} title="Entfernen|Remove" onClick={() => (asked.value = asked.value.filter(x => x !== a))} /></header>
      {!a.found && <p class="hint">{t('Dazu steht in den gefundenen Textstellen keine klare Antwort.|The passages found do not clearly answer this.')}</p>}{a.answer && <Md text={a.answer} />}
      {a.sources.map((s, i) => { const b = S.get(s.book); return b && <button type="button" class="bhit" key={s.book + s.page} onClick={() => open(b, s.page)}><b>[{i + 1}] {b.name}, {t('Seite {n}|page {n}', { n: s.page })}</b></button> })}</article>)}</section>
}

/* ----------------------------------------------------------------- NPCs */
export function NpcDialog({ onClose }) {
  const [text, st] = useState(''), [sys, ss] = useState(S.game.value.system), [n, sn] = useState(null), [busy, sb] = useState(false)
  const go = async () => { if (busy || text.trim().length < 3) return; sb(true); try { sn(await api(`/games/${S.game.value.id}/ai/npc`, 'POST', { text, system: sys, lang: lang.value })) } catch (e) { S.fail(e) } sb(false) }
  const save = (onMap) => {
    const d = { type: 'character', name: n.name, system: n.system, img: '', attrs: n.attrs, bio: n.bio, gmNotes: n.gmNotes, folder: t('NSCs|NPCs'), edit: [], view: [], owner: S.me.value.id, token: { showName: false, barVis: 'pct', sight: { on: false } } }
    const id = S.add(d)
    if (onMap) { placeToken({ ...d, id, _bars: barsOf(d) }, board.cam.x, board.cam.y, { hidden: true }); S.toast('Figur steht verborgen in der Kartenmitte|Token placed hidden at the map centre') }
    S.emit('open', { type: 'char', id }); onClose()
  }
  const def = n && systemOf(n.system, S.get(n.system)), num = (k) => attr(def, n.attrs, k)
  const stats = def ? def.sections.flatMap(s => s.fields || []).filter(f => f.t === 'stat') : [], bars = n ? barsOf(n).filter(b => b.v || b.m) : []
  const line = (l, x) => x && <p><b>{t(l)}: </b>{x}</p>
  return <Dialog wide title="NSC entwerfen|Draft an NPC" onClose={onClose}><form onSubmit={e => { e.preventDefault(); go() }}>
    <Field l="Wen brauchst du?|Who do you need?"><textarea rows={2} autoFocus maxLength={1000} placeholder={t('Zum Beispiel: Zwielichtiger Hafenmeister, Arkham 1925|For example: Shady harbour master, Arkham 1925')} value={text} onInput={e => st(e.currentTarget.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); go() } }} /></Field>
    <Field l="Regelwerk|System"><Select v={sys} on={ss} opts={systemOpts()} /></Field>
    <div class="row end"><button class={`btn ${n ? '' : 'pri'}`} disabled={busy || text.trim().length < 3}><Ic n="WandSparkles" s={16} /><span>{busy ? t('Wird entworfen …|Drafting …') : n ? t('Neuer Entwurf|New draft') : t('Entwerfen|Draft')}</span></button></div></form>
    {n && <article class={`npc ${busy ? 'old' : ''}`}><h3>{n.name}</h3><p class="hint">{n.concept}</p>{n.bio && <p>{n.bio}</p>}{line('Marotte|Quirk', n.quirk)}{line('Will|Wants', n.goal)}{line('Geheimnis|Secret', n.secret)}
      <dl>{stats.map(f => <div key={f.k}><dt>{t(f.l)}</dt><dd>{num(f.k)}</dd></div>)}{bars.map((b, i) => <div key={'b' + b.k}><dt>{t((def.bars.find(x => x[0] === b.k) || [])[2])}</dt><dd>{b.v}</dd></div>)}</dl>
      {!!n.attrs.attacks?.length && line('Waffen|Weapons', n.attrs.attacks.map(a => a.name + (a.dmg ? ` (${a.dmg})` : '')).join(', '))}
      <p class="hint">{t('Die Werte sind ein Vorschlag. Auf dem Bogen kannst du alles ändern. Spielende sehen die Figur erst, wenn du sie freigibst.|The values are a suggestion. You can change everything on the sheet. Players see the character only once you share it.')}</p>
      <div class="row end"><Btn i="MapPinPlus" disabled={busy || !S.sceneId.value} onClick={() => save(true)}>{t('Anlegen und auf die Karte|Create and place on map')}</Btn><Btn i="UserPlus" kind="pri" disabled={busy} onClick={() => save(false)}>{t('Figur anlegen|Create character')}</Btn></div></article>}
  </Dialog>
}
