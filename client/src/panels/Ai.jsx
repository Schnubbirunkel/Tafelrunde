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
const asked = signal([]), waiting = signal(null), draft = signal(''), trouble = signal('')
/** `free` asks for the model's own knowledge instead of the books, `old` is the answer this replaces. */
export async function askAi(q, { free, old, sys } = {}) {
  q = q.trim(); if (waiting.value) return
  if (q.length < 3) { trouble.value = 'Schreib erst deine Frage in das Feld.|Write your question into the field first.'; return }
  const game = S.game.value.id; trouble.value = ''; waiting.value = { q, game, free, at: Date.now() }
  try {
    const r = await api(`/games/${game}/ai/rules`, 'POST', { text: q, free, system: sys, lang: lang.value }), a = { id: Date.now(), game, q, sys, ...r }
    asked.value = (old ? asked.value.map(x => (x === old ? a : x)) : [a, ...asked.value]).slice(0, 20); if (draft.value.trim() === q) draft.value = ''
  } catch (e) { trouble.value = e.message || String(e); draft.value ||= q }
  waiting.value = null
}
// numbers in brackets would be dice in the chat
const srcLine = (s) => (s.ref ? `${t('Nachschlagewerk|Reference')}: ${s.name}` : S.get(s.book) && `${S.get(s.book).name}, ${t('Seite {n}|page {n}', { n: s.page })}`)
const share = (a) => sendChat(`&{card} {{name=${a.q.replace(/[{}[\]]/g, '')}}} {{desc=${a.answer.replace(/\s*\[\d+\]/g, '').replace(/[{}]/g, '').replace(/\[\[|\]\]/g, '')}\n${[...a.sources.map(srcLine), a.free && t('Allgemeinwissen der KI|The AI’s general knowledge')].filter(Boolean).map(x => x.replace(/[{}[\]]/g, '')).join('\n')}}}`)

function Waiting({ w }) {
  const [, tick] = useState(0); useEffect(() => { const i = setInterval(() => tick(n => n + 1), 1000); return () => clearInterval(i) }, [])
  const s = Math.round((Date.now() - w.at) / 1000)
  return <article class="aia" role="status"><header><b>{w.q}</b></header><span class="wait"><i /><i /><i /></span><p class="hint">{w.free ? t('Die KI überlegt …|The AI is thinking …') : t('Die KI schlägt in deinen Büchern nach …|The AI is looking it up in your books …')} {s > 4 && t('{s} Sekunden|{s} seconds', { s })}</p></article>
}
export function AskRules({ books, reading, open, sys, sysName, openRef }) {
  const [setup, ss] = useState(false), usable = books.filter(b => b.chars > 0), ls = asked.value.filter(a => a.game === S.game.value.id), w = waiting.value?.game === S.game.value.id && waiting.value, go = () => askAi(draft.value, { free: !usable.length, sys })
  const from = usable.length ? t('Die KI schlägt in deinen Regelbüchern nach und nennt die Seite: {b}. Du kannst auf Deutsch fragen, auch wenn ein Buch auf Englisch ist. Dazu kommt das eingebaute Nachschlagewerk.|The AI looks things up in your rulebooks and names the page: {b}. Ask in your language, even if a book is in German or English. It also uses the built-in reference.', { b: usable.map(b => b.name).join(', ') })
    : t('Die KI antwortet zu {n} aus ihrem Allgemeinwissen und dem eingebauten Nachschlagewerk.|The AI answers on {n} from its general knowledge and the built-in reference.', { n: sysName }) + ' ' + (reading ? t('Dein Buch wird gerade eingelesen, danach schlägt sie darin nach.|Your book is being read right now, after that the AI looks things up in it.') : books.length ? t('Deine Bücher haben noch keinen lesbaren Text. Bei „Deine Regelbücher“ steht, woran es liegt.|Your books have no readable text yet. See “Your rulebooks” for the reason.') : t('Lädst du unten dein Regelbuch als PDF hoch, schlägt sie darin nach und nennt die Seite.|Upload your rulebook as PDF below and it looks things up there and names the page.'))
  const link = (s, n) => { if (s.ref) return <button type="button" class="bhit" key={s.ref + s.name} onClick={() => openRef(s.ref, s.name)}><b>{n ? `[${n}] ` : ''}{t('Nachschlagewerk|Reference')}: {s.name}</b></button>; const b = S.get(s.book); return b && <button type="button" class="bhit" key={s.book + s.page} onClick={() => open(b, s.page)}><b>{n ? `[${n}] ` : ''}{b.name}, {t('Seite {n}|page {n}', { n: s.page })}</b></button> }
  return <section class="aiq"><h3>{t('KI fragen|Ask the AI')}</h3>
    {!ready() ? <><p class="hint">{t('Fragen wie „Wie funktioniert Ringen?“ beantwortet die KI aus deinen Regelbüchern, mit Buch und Seite.|The AI answers questions such as “How does grappling work?” from your rulebooks, with book and page.')}</p><Btn i="Plug" onClick={() => ss(true)}>{t('KI einrichten|Set up AI')}</Btn>{setup && <Setup title="KI einrichten|Set up AI" what="Danach kannst du Regelfragen stellen, NSCs entwerfen und Klangszenen zusammenstellen lassen.|Then you can ask rules questions, draft NPCs and have sound scenes put together." onClose={() => ss(false)} />}</>
      : <form onSubmit={e => { e.preventDefault(); go() }}><p class="hint">{from}</p><textarea rows={2} maxLength={1000} aria-label={t('Regelfrage|Rule question')} placeholder={t('Zum Beispiel: Wie funktioniert Ringen?|For example: How does grappling work?')} value={draft.value} onInput={e => { draft.value = e.currentTarget.value; trouble.value = '' }} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); go() } }} />
        <button class="btn pri" disabled={!!waiting.value}><Ic n="WandSparkles" s={16} /><span>{waiting.value ? t('KI antwortet …|AI is answering …') : t('KI fragen|Ask the AI')}</span></button>{trouble.value && <p class="err" role="alert">{t(trouble.value)}</p>}</form>}
    {w && <Waiting w={w} />}
    {ls.map(a => <article class="aia" key={a.id}><header><b>{a.q}</b>{a.found && <IBtn i="MessageSquareShare" s={16} title="In den Chat|Send to chat" onClick={() => share(a)} />}<IBtn i="X" s={14} title="Entfernen|Remove" onClick={() => (asked.value = asked.value.filter(x => x !== a))} /></header>
      {!a.found && <p class="hint">{a.free ? t('Das weiß die KI nicht sicher.|The AI does not know this for sure.') : t('In deinen Büchern steht dazu keine klare Antwort.|Your books do not seem to give a clear answer.')}</p>}{a.answer && <Md text={a.answer} />}
      {a.free && <p class="hint">{a.sources.length ? t('Sätze mit Nummer stammen aus dem Nachschlagewerk, der Rest ist Allgemeinwissen der KI und kann falsch sein.|Numbered statements come from the reference, the rest is the AI’s general knowledge and may be wrong.') : t('Quelle: Allgemeinwissen der KI, nicht deine Bücher. Es kann falsch sein.|Source: the AI’s general knowledge, not your books. It may be wrong.')}</p>}
      {a.sources.map((s, i) => link(s, i + 1))}{!!a.near?.length && <><p class="hint">{t('Am ehesten passt das hier:|This comes closest:')}</p>{a.near.map(s => link(s))}</>}
      {!a.found && !a.free && <Btn i="WandSparkles" kind="sm" disabled={!!waiting.value} onClick={() => askAi(a.q, { free: true, old: a, sys: a.sys })}>{t('Aus Allgemeinwissen beantworten|Answer from general knowledge')}</Btn>}</article>)}</section>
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
