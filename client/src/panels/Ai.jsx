import { useEffect, useState } from 'preact/hooks'
import { signal } from '@preact/signals'
import { t, lang } from '../i18n.js'
import * as S from '../store.js'
import { api } from '../api.js'
import { Ic, IBtn, Btn, Dialog, Field, Select } from '../ui.jsx'
import { Md } from '../md.jsx'
import { AiSetup } from '../AiSetup.jsx'
import { attr, systemOf } from '../../../shared/systems.js'
import { systemOpts, barsOf } from '../sheet/Sheet.jsx'
import { board, placeToken } from '../board/board.js'
import { sendChat } from './Chat.jsx'
import { act, addTrack, addMood, hear, Hear, Credit } from './SoundPick.jsx'
import { fmt } from '../audio.js'
import { ytId } from '../../../shared/audio.js'

const ready = () => S.user.value.ai === 'ready'
/** Shown instead of a function while no AI service is connected. */
const Setup = ({ title, what, onClose }) => <Dialog wide title={title} onClose={onClose}><p>{t(what)}</p>{S.user.value.admin ? <AiSetup /> : <p class="hint">{S.user.value.ai === 'locked' ? t('Die KI-Hilfe ist auf diesem Server nur für die Serververwaltung freigegeben. Wer den Server verwaltet, kann sie auf der Startseite unter „Server“ für alle Spielleitungen öffnen.|On this server the AI helper is limited to server administrators. An administrator can open it to all GMs on the start page under “Server”.') : t('Dafür muss erst ein KI-Dienst verbunden werden. Das macht, wer den Server verwaltet, auf der Startseite unter „Server“.|An AI service has to be connected first. The server administrator does this on the start page under “Server”.')}</p>}</Dialog>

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
  const [setup, ss] = useState(false), text = books.some(b => b.chars > 0), ls = asked.value.filter(a => a.game === S.game.value.id)
  return <section class="aiq"><h3>{t('Regelfrage an die KI|Ask the AI about rules')}</h3>
    {!ready() ? <><p class="hint">{t('Fragen wie „Wie funktioniert Ringen?“ beantwortet die KI aus deinen Regelbüchern, mit Buch und Seite.|The AI answers questions such as “How does grappling work?” from your rulebooks, with book and page.')}</p><Btn i="Plug" onClick={() => ss(true)}>{t('KI einrichten|Set up AI')}</Btn>{setup && <Setup title="KI einrichten|Set up AI" what="Danach kannst du Regelfragen stellen, NSCs entwerfen und Klangszenen zusammenstellen lassen.|Then you can ask rules questions, draft NPCs and have sound scenes put together." onClose={() => ss(false)} />}</>
      : text ? <form onSubmit={e => { e.preventDefault(); ask() }}><textarea rows={2} maxLength={1000} aria-label={t('Regelfrage|Rule question')} placeholder={t('Zum Beispiel: Wie funktioniert Ringen?|For example: How does grappling work?')} value={draft.value} onInput={e => (draft.value = e.currentTarget.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); ask() } }} />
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
  if (!ready()) return <Setup title="NSC mit KI entwerfen|Draft an NPC with AI" what="Aus einem Satz wie „Zwielichtiger Hafenmeister, Arkham 1925“ wird eine Figur mit Werten, Marotte und Geheimnis.|One sentence such as “Shady harbour master, Arkham 1925” becomes a character with stats, a quirk and a secret." onClose={onClose} />
  const def = n && systemOf(n.system, S.get(n.system)), num = (k) => attr(def, n.attrs, k)
  const stats = def ? def.sections.flatMap(s => s.fields || []).filter(f => f.t === 'stat') : [], bars = n ? barsOf(n).filter(b => b.v || b.m) : []
  const line = (l, x) => x && <p><b>{t(l)}: </b>{x}</p>
  return <Dialog wide title="NSC mit KI entwerfen|Draft an NPC with AI" onClose={onClose}><form onSubmit={e => { e.preventDefault(); go() }}>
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

/* --------------------------------------------------------- sound scenes */
const KIND = { music: ['Music', 'Musik|Music'], amb: ['CloudRain', 'Ambience|Ambience'], sfx: ['Zap', 'Effekte|Effects'] }
// a suggestion survives closing the window by accident
const plan = signal(null), scene = signal('')
export function MoodAi({ onClose, onEdit }) {
  const [busy, sb] = useState(false), [tube, st] = useState(''), p = plan.value?.game === S.game.value.id ? plan.value : null
  useEffect(() => () => hear(null), [])
  const quiet = () => { hear(null); st('') }
  const go = async () => {
    if (busy || scene.value.trim().length < 3) return; sb(true); quiet()
    try { const game = S.game.value.id, r = await api(`/games/${game}/ai/sound`, 'POST', { text: scene.value.trim(), lang: lang.value }); plan.value = { game, ...r, slots: r.slots.map((s, i) => ({ ...s, key: i, at: 0 })) } } catch (e) { S.fail(e) }
    sb(false)
  }
  const set = (k, x) => { quiet(); plan.value = { ...p, slots: p.slots.map(s => (s.key === k ? { ...s, ...x } : s)) } }, full = p?.slots.filter(s => s.options.length) || []
  const save = (play) => {
    quiet(); const items = []
    for (const s of full) { const o = s.options[s.at], id = addTrack(s.kind, { ...o, name: o.name.replace(/\|/g, '·') }); if (!items.some(i => i.id === id)) items.push({ id, vol: s.vol }) }
    const id = addMood(p.name.trim() || t('Klangszene|Sound scene'), items); if (play) act('mood', id)
    S.toast(play ? 'Klangszene gespeichert und gestartet|Sound scene saved and started' : 'Klangszene gespeichert|Sound scene saved'); plan.value = null; scene.value = ''
    if (play) onClose(); else onEdit(id)
  }
  if (!ready()) return <Setup title="Klangszene mit KI|Sound scene with AI" what="Du beschreibst eine Szene, die KI sucht Musik, Ambience und Effekte dazu aus.|You describe a scene, the AI picks music, ambience and effects for it." onClose={onClose} />
  return <Dialog wide title="Klangszene mit KI|Sound scene with AI" onClose={onClose}><form onSubmit={e => { e.preventDefault(); go() }}>
    <Field l="Was soll man hören?|What should be heard?"><textarea rows={2} autoFocus maxLength={1000} placeholder={t('Zum Beispiel: Tropfsteinhöhle, dunkle Musik, Wind im Hintergrund|For example: Dripstone cave, dark music, wind in the background')} value={scene.value} onInput={e => (scene.value = e.currentTarget.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); go() } }} /></Field>
    <div class="row end"><button class={`btn ${p ? '' : 'pri'}`} disabled={busy || scene.value.trim().length < 3}><Ic n="WandSparkles" s={16} /><span>{busy ? t('Wird zusammengestellt …|Putting it together …') : p ? t('Neuer Vorschlag|New suggestion') : t('Vorschlag holen|Get a suggestion')}</span></button></div></form>
    {p && <div class={`npc ${busy ? 'old' : ''}`}><Field l="Name|Name"><input type="text" maxLength={60} value={p.name} onInput={e => (plan.value = { ...p, name: e.currentTarget.value })} /></Field>
      <p class="hint">{t('Die KI wählt nur nach Titeln. Hör kurz rein und tausche, was nicht passt. Das hörst nur du.|The AI only goes by titles. Have a quick listen and swap what does not fit. Only you hear this.')}</p>
      {Object.entries(KIND).map(([k, [ic, l]]) => { const ls = p.slots.filter(s => s.kind === k); return !!ls.length && <section class="moods" key={k}><h3><Ic n={ic} /> {t(l)}</h3>{ls.map(s => { const o = s.options[s.at], yt = o && ytId(o.src); return <div class="aislot" key={s.key}><b>{s.label}</b>
        {o ? <><div class="row">{yt ? <IBtn i={tube === yt ? 'Square' : 'Headphones'} title="Nur für mich anhören|Preview for me only" on={tube === yt} onClick={() => { hear(null); st(tube === yt ? '' : yt) }} /> : <span onClick={() => st('')}><Hear s={o.src} /></span>}
          <Select v={s.at} on={i => set(s.key, { at: +i })} aria-label={t('Klang für {n}|Sound for {n}', { n: s.label })} opts={s.options.map((x, i) => [i, x.name.replace(/\|/g, '·')])} />
          {s.options.length > 1 && <IBtn i="RefreshCw" title="Nächster Treffer|Next hit" onClick={() => set(s.key, { at: (s.at + 1) % s.options.length })} />}
          <input type="range" min="0" max="1" step="0.01" value={s.vol} aria-label={t('Lautstärke in dieser Szene|Volume in this scene')} title={t('Lautstärke in dieser Szene|Volume in this scene')} onChange={e => (plan.value = { ...p, slots: p.slots.map(x => (x.key === s.key ? { ...x, vol: +e.currentTarget.value } : x)) })} />
          <IBtn i="X" title="Weglassen|Leave out" onClick={() => { quiet(); plan.value = { ...p, slots: p.slots.filter(x => x.key !== s.key) } }} /></div><small>{o.dur ? fmt(o.dur) + ' ' : ''}<Credit c={o.credit} /></small>
          {yt && tube === yt && <iframe src={`https://www.youtube-nocookie.com/embed/${yt}?autoplay=1`} title={o.name} allow="autoplay; encrypted-media" referrerpolicy="strict-origin-when-cross-origin" />}</>
          : <p class="hint">{t('Dazu wurde nichts gefunden. Nach dem Speichern kannst du selbst etwas ergänzen.|Nothing was found for this. You can add something yourself after saving.')}</p>}</div> })}</section> })}
      {p.errors.map(e => <p class="err" key={e}>{t(e)}</p>)}
      {(p.missing.youtube || p.missing.freesound) && <p class="hint">{p.missing.youtube && t('Ohne YouTube-Schlüssel kommt Musik nur aus deinen eigenen Dateien. |Without a YouTube key, music only comes from your own files. ')}{p.missing.freesound && t('Ohne Freesound-Schlüssel gibt es nur die mitgelieferten Geräusche. |Without a Freesound key there are only the bundled sounds. ')}{t('Schlüssel trägt man auf der Startseite unter „Server“ ein.|Keys are entered under “Server” on the start page.')}</p>}
      <div class="row end"><Btn i="Save" disabled={busy || !full.length} onClick={() => save(false)}>{t('Speichern und bearbeiten|Save and edit')}</Btn><Btn i="Play" kind="pri" disabled={busy || !full.length} onClick={() => save(true)}>{t('Speichern und für alle starten|Save and start for everyone')}</Btn></div></div>}
  </Dialog>
}
