import { useEffect, useState } from 'preact/hooks'
import { signal } from '@preact/signals'
import { t, lang } from '../i18n.js'
import * as S from '../store.js'
import { api } from '../api.js'
import { Ic, IBtn, Btn, Dialog, Field, Select } from '../ui.jsx'
import { Md } from '../md.jsx'
import { AiSetup } from '../AiSetup.jsx'
import { bookSystem } from '../../../shared/rulebooks.js'
import { attr, systemOf, SYSTEMS } from '../../../shared/systems.js'
import { systemOpts, barsOf } from '../sheet/Sheet.jsx'
import { board, placeToken } from '../board/board.js'
import { sendChat } from './Chat.jsx'
import { newMood, hear, Hear, Credit } from './SoundPick.jsx'
import { fmt } from '../audio.js'
import { ytId } from '../../../shared/audio.js'

const ready = () => S.user.value.ai === 'ready'
/** Shown instead of a function while no AI service is connected. */
const Setup = ({ title, what, onClose }) => <Dialog wide title={title} onClose={onClose}><p>{t(what)}</p>{S.user.value.admin ? <AiSetup /> : <p class="hint">{S.user.value.ai === 'locked' ? t('Die KI-Hilfe ist auf diesem Server nur für die Serververwaltung freigegeben. Wer den Server verwaltet, kann sie auf der Startseite unter „Server“ für alle Spielleitungen öffnen.|On this server the AI helper is limited to server administrators. An administrator can open it to all GMs on the start page under “Server”.') : t('Dafür muss erst ein KI-Dienst verbunden werden. Das macht, wer den Server verwaltet, auf der Startseite unter „Server“.|An AI service has to be connected first. The server administrator does this on the start page under “Server”.')}</p>}</Dialog>

/* -------------------------------------------------------- rule questions */
// kept outside the component, so answers survive switching tabs
const asked = signal([]), waiting = signal(null), draft = signal(''), trouble = signal('')
/** `free` asks for the model's own knowledge instead of the books, `old` is the answer this replaces. */
export async function askAi(q, { free, old } = {}) {
  q = q.trim(); if (waiting.value) return
  if (q.length < 3) { trouble.value = 'Schreib erst deine Frage in das Feld.|Write your question into the field first.'; return }
  const game = S.game.value.id; trouble.value = ''; waiting.value = { q, game, free, at: Date.now() }
  try {
    const r = await api(`/games/${game}/ai/rules`, 'POST', { text: q, free, lang: lang.value }), a = { id: Date.now(), game, q, asked: free, ...r }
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
  return <article class="aia" role="status"><header><b>{w.q}</b></header><span class="wait"><i /><i /><i /></span><p class="hint">{w.free ? t('Die KI überlegt …|The AI is thinking …') : t('Die KI sucht die Antwort …|The AI is looking for the answer …')} {s > 4 && t('{s} Sekunden|{s} seconds', { s })}</p></article>
}
const FROM = { library: 'gemeinsames Regelwerk|shared rulebook', files: 'aus deinen Dateien|from your files', folder: 'aus dem Server-Ordner|from the server folder' }
/** Choose the system of a book in this game; for shared books an admin's choice counts on the whole server. */
export function BookSystem({ b, onDone }) {
  const g = S.game.value, own = !SYSTEMS[g.system] && [[g.system, systemOf(g.system, S.get(g.system)).name]]
  const set = async (system) => { if (!system) return; S.up(b.id, { system }); onDone?.(); if (b.lib && S.user.value.admin && (SYSTEMS[system] || system === 'all')) try { await api('/library/' + b.file, 'PATCH', { system }) } catch (e) { S.fail(e) } }
  return <Select v={bookSystem(b)} on={set} aria-label={t('Regelsystem|System')} opts={[['', 'Bitte wählen …|Please choose …'], ...(SYSTEMS[g.system] ? [[g.system, SYSTEMS[g.system].name]] : own), ['all', 'Passt zu allen, zum Beispiel Hausregeln|Fits all, for example house rules'], ...Object.values(SYSTEMS).filter(d => d.id !== g.system).map(d => [d.id, d.name])]} />
}
/** Which books the AI can look into, and what to do about those it cannot. */
function Sources({ busy, sysName, onAdd, onRead, info }) {
  const [adding, sa] = useState(''), [all, sl] = useState(false); if (!info) return null
  const with_ = (f) => info.books.map(x => [S.get(x.id), x]).filter(([b, x]) => b && f(x)), can = with_(x => x.use === 'yes' && x.text), mute = with_(x => x.use === 'yes' && !x.text), ask = with_(x => x.use === 'ask'), other = with_(x => x.use === 'no')
  const fits = info.more.filter(b => b.fits), offer = all || !fits.length ? info.more : fits, shown = (can.length || ask.length) && !fits.length && !all ? [] : offer.slice(0, all ? 99 : 5)
  const take = async (b) => { sa(b.name); await onAdd(b); sa('') }
  return <div class="srcs">{can.length ? <><p>{t('Nachgeschlagen wird für {n} in:|For {n} it looks things up in:', { n: sysName })}</p><ul>{can.map(([b]) => <li key={b.id}><Ic n="BookOpenCheck" s={16} />{b.name}</li>)}</ul></> : <p class="warn"><Ic n="BookX" s={16} /> {mute.length || ask.length ? t('Im Regelbuch kann die KI noch nicht nachschlagen:|The AI cannot look into the rulebook yet:') : t('In dieser Runde liegt noch kein Regelbuch zu {n}. Die KI kann deshalb nur aus Allgemeinwissen antworten.|There is no rulebook for {n} in this game yet, so the AI can only answer from general knowledge.', { n: sysName })}</p>}
    {ask.map(([b]) => <div key={b.id} class="which"><p><b>{b.name}: </b>{t('Zu welchem Regelsystem gehört das Buch? Vorher benutzt die KI es nicht.|Which system does this book belong to? Until then the AI does not use it.')}</p><BookSystem b={b} /></div>)}
    {mute.map(([b]) => <p key={b.id} class="hint"><b>{b.name}: </b>{busy[b.file] != null ? t('Der Text wird gerade eingelesen, {n} %. Lass die Seite so lange offen.|The text is being read, {n}%. Keep this page open meanwhile.', { n: Math.round(busy[b.file] * 100) }) : b.pages ? t('Das PDF besteht nur aus Bildern, darin lässt sich nichts suchen. Du brauchst eine Fassung mit markierbarem Text.|This PDF only contains images, so nothing can be searched. You need a version with selectable text.') : b.lib && !S.user.value.admin ? t('Der Text ist noch nicht eingelesen. Das kann nur, wer den Server verwaltet.|The text has not been read yet. Only a server administrator can do that.') : <>{t('Der Text ist noch nicht eingelesen.|The text has not been read yet.')} <Btn i="ScanSearch" kind="sm" onClick={() => onRead(b)}>{t('Jetzt einlesen|Read it now')}</Btn></>}</p>)}
    {!!other.length && <p class="hint">{t('Nicht benutzt, weil anderes Regelsystem: {b}|Not used, other system: {b}', { b: other.map(([b]) => b.name).join(', ') })}</p>}
    {!!shown.length && <><p class="hint">{fits.length && !all ? t('Diese Bücher passen zu {n} und sind noch nicht in der Runde:|These books fit {n} and are not in this game yet:', { n: sysName }) : t('Diese Bücher kannst du in die Runde holen:|You can add these books to the game:')}</p>
      {shown.map(b => <button type="button" class="bhit add" key={b.from + (b.file || b.path)} disabled={!!adding} onClick={() => take(b)}><Ic n={adding === b.name ? 'LoaderCircle' : 'Plus'} s={16} /><span><b>{b.name}</b><small>{adding === b.name ? t('Wird in die Runde geholt …|Adding to the game …') : t(FROM[b.from])}</small></span></button>)}</>}
    {info.more.length > shown.length && <Btn kind="ghost sm" onClick={() => sl(true)}>{t('Weitere Bücher auf diesem Server zeigen|Show more books on this server')}</Btn>}</div>
}
export function AskRules({ books, busy, open, openRef, onAdd, onRead }) {
  const [setup, ss] = useState(false), [info, si] = useState(null), ls = asked.value.filter(a => a.game === S.game.value.id), w = waiting.value?.game === S.game.value.id && waiting.value, go = () => askAi(draft.value)
  const sys = S.game.value.system, sysName = t(systemOf(sys, S.get(sys)).name)
  const state = books.map(b => b.id + b.file + b.pages + b.chars + b.system + b.name + (busy[b.file] != null)).join(), can = !!info?.books.some(b => b.use === 'yes' && b.text)
  useEffect(() => { if (!ready()) return; let dead; const i = setTimeout(() => api(`/games/${S.game.value.id}/ai/books`).then(x => !dead && si(x), S.fail), 250); return () => { dead = true; clearTimeout(i) } }, [state, sys, S.user.value.ai])
  const link = (s, n) => { if (s.ref) return <button type="button" class="bhit" key={s.ref + s.name} onClick={() => openRef(s.ref, s.name)}><b>{n ? `[${n}] ` : ''}{t('Nachschlagewerk|Reference')}: {s.name}</b></button>; const b = S.get(s.book); return b && <button type="button" class="bhit" key={s.book + s.page} onClick={() => open(b, s.page)}><b>{n ? `[${n}] ` : ''}{b.name}, {t('Seite {n}|page {n}', { n: s.page })}</b></button> }
  return <section class="aiq"><h3>{t('KI fragen zu {n}|Ask the AI about {n}', { n: sysName })}</h3>
    {!ready() ? <><p class="hint">{t('Fragen wie „Wie funktioniert Ringen?“ beantwortet die KI aus deinen Regelbüchern, mit Buch und Seite.|The AI answers questions such as “How does grappling work?” from your rulebooks, with book and page.')}</p><Btn i="Plug" onClick={() => ss(true)}>{t('KI einrichten|Set up AI')}</Btn>{setup && <Setup title="KI einrichten|Set up AI" what="Danach kannst du Regelfragen stellen, NSCs entwerfen und Klangszenen zusammenstellen lassen.|Then you can ask rules questions, draft NPCs and have sound scenes put together." onClose={() => ss(false)} />}</>
      : <form onSubmit={e => { e.preventDefault(); go() }}><textarea rows={2} maxLength={1000} aria-label={t('Regelfrage|Rule question')} placeholder={t('Zum Beispiel: Wie funktioniert Ringen?|For example: How does grappling work?')} value={draft.value} onInput={e => { draft.value = e.currentTarget.value; trouble.value = '' }} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); go() } }} />
        <button class="btn pri" disabled={!!waiting.value}><Ic n="WandSparkles" s={16} /><span>{waiting.value ? t('KI antwortet …|AI is answering …') : t('KI fragen|Ask the AI')}</span></button>{trouble.value && <p class="err" role="alert">{t(trouble.value)}</p>}<Sources {...{ busy, sysName, onAdd, onRead, info }} /></form>}
    {w && <Waiting w={w} />}
    {ls.map(a => <article class="aia" key={a.id}><header><b>{a.q}</b>{a.found && <IBtn i="MessageSquareShare" s={16} title="In den Chat|Send to chat" onClick={() => share(a)} />}<IBtn i="X" s={14} title="Entfernen|Remove" onClick={() => (asked.value = asked.value.filter(x => x !== a))} /></header>
      {!a.found && <p class="hint">{a.free ? t('Das weiß die KI nicht sicher.|The AI does not know this for sure.') : t('Auf den gelesenen Seiten habe ich keine Antwort gefunden. Im Buch kann sie trotzdem stehen. Versuch es mit dem Begriff, den dein Buch benutzt.|I found no answer on the pages I read. It may still be in the book. Try the term your book uses.')}</p>}{a.answer && <Md text={a.answer} />}
      {a.found && a.missing && <p class="hint">{t('Dazu habe ich keine passende Seite gefunden: {m}. Im Buch kann es trotzdem stehen.|I found no fitting page for this: {m}. It may still be in the book.', { m: a.missing.replace(/[.\s]+$/, '') })}</p>}{!!a.searched?.length && <p class="hint">{t('Nachgeschlagen in: {b}|Looked up in: {b}', { b: a.searched.map(id => S.get(id)?.name).filter(Boolean).join(', ') })}</p>}
      {a.free && <p class="hint">{!a.asked && <b>{t('Nicht im Regelbuch nachgeschlagen, weil in der Runde keins zum Regelsystem bereitsteht. |Not looked up in a rulebook, because this game has none ready for its system. ')}</b>}{a.sources.length ? t('Sätze mit Nummer stammen aus dem Nachschlagewerk, der Rest ist Allgemeinwissen der KI und kann falsch sein.|Numbered statements come from the reference, the rest is the AI’s general knowledge and may be wrong.') : t('Quelle: Allgemeinwissen der KI, nicht deine Bücher. Es kann falsch sein.|Source: the AI’s general knowledge, not your books. It may be wrong.')}</p>}
      {a.sources.map((s, i) => link(s, i + 1))}{!!a.near?.length && <><p class="hint">{a.loose ? t('Die KI hat keine genaue Stelle genannt. Gelesen hat sie diese Seiten:|The AI named no exact passage. It read these pages:') : t('Am ehesten passt das hier:|This comes closest:')}</p>{a.near.map(s => link(s))}</>}
      {a.free && can && <Btn i="BookOpenCheck" kind="sm" disabled={!!waiting.value} onClick={() => askAi(a.q, { old: a })}>{t('Jetzt im Regelbuch nachschlagen|Look it up in the rulebook now')}</Btn>}
      {!a.found && !a.free && <Btn i="WandSparkles" kind="sm" disabled={!!waiting.value} onClick={() => askAi(a.q, { free: true, old: a })}>{t('Aus Allgemeinwissen beantworten|Answer from general knowledge')}</Btn>}</article>)}</section>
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
    quiet(); const id = newMood(p.name.trim() || t('Klangszene|Sound scene'), full.map(s => ({ kind: s.kind, x: s.options[s.at], vol: s.vol })), play)
    S.toast(S.docs.get(id).wait ? 'Klangszene gespeichert, die Klänge werden geladen|Sound scene saved, the sounds are loading' : 'Klangszene gespeichert|Sound scene saved'); plan.value = null; scene.value = ''
    if (play) onClose(); else onEdit(id)
  }
  if (!ready()) return <Setup title="Klangszene mit KI|Sound scene with AI" what="Du beschreibst eine Szene, die KI sucht Musik, Ambience und Effekte dazu aus.|You describe a scene, the AI picks music, ambience and effects for it." onClose={onClose} />
  return <Dialog wide title="Klangszene mit KI|Sound scene with AI" onClose={onClose}><form onSubmit={e => { e.preventDefault(); go() }}>
    <Field l="Was soll man hören?|What should be heard?"><textarea rows={2} autoFocus maxLength={1000} placeholder={t('Zum Beispiel: Tropfsteinhöhle, dunkle Musik, Wind im Hintergrund|For example: Dripstone cave, dark music, wind in the background')} value={scene.value} onInput={e => (scene.value = e.currentTarget.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); go() } }} /></Field>
    <div class="row end"><button class={`btn ${p ? '' : 'pri'}`} disabled={busy || scene.value.trim().length < 3}><Ic n="WandSparkles" s={16} /><span>{busy ? t('Wird zusammengestellt …|Putting it together …') : p ? t('Neuer Vorschlag|New suggestion') : t('Vorschlag holen|Get a suggestion')}</span></button></div></form>
    {p && <div class={`npc ${busy ? 'old' : ''}`}><Field l="Name|Name"><input type="text" maxLength={60} value={p.name} onInput={e => (plan.value = { ...p, name: e.currentTarget.value })} /></Field>
      <p class="hint">{t('Die KI wählt nur nach Titel und Beschreibung. Hör kurz rein und tausche, was nicht passt. Das hörst nur du.|The AI only goes by title and description. Have a quick listen and swap what does not fit. Only you hear this.')}</p>
      {Object.entries(KIND).map(([k, [ic, l]]) => { const ls = p.slots.filter(s => s.kind === k); return !!ls.length && <section class="moods" key={k}><h3><Ic n={ic} /> {t(l)}</h3>{ls.map(s => { const o = s.options[s.at], yt = o && ytId(o.src); return <div class="aislot" key={s.key}><b>{s.label}</b>
        {o ? <><div class="row">{yt ? <IBtn i={tube === yt ? 'Square' : 'Headphones'} title="Nur für mich anhören|Preview for me only" on={tube === yt} onClick={() => { hear(null); st(tube === yt ? '' : yt) }} /> : <span onClick={() => st('')}><Hear s={o.hear || o.src} /></span>}
          <Select v={s.at} on={i => set(s.key, { at: +i })} aria-label={t('Klang für {n}|Sound for {n}', { n: s.label })} opts={s.options.map((x, i) => [i, x.name.replace(/\|/g, '·') + (ytId(x.src) ? ' (YouTube)' : '')])} />
          {s.options.length > 1 && <IBtn i="RefreshCw" title="Nächster Treffer|Next hit" onClick={() => set(s.key, { at: (s.at + 1) % s.options.length })} />}
          <input type="range" min="0" max="1" step="0.01" value={s.vol} aria-label={t('Lautstärke in dieser Szene|Volume in this scene')} title={t('Lautstärke in dieser Szene|Volume in this scene')} onChange={e => (plan.value = { ...p, slots: p.slots.map(x => (x.key === s.key ? { ...x, vol: +e.currentTarget.value } : x)) })} />
          <IBtn i="X" title="Weglassen|Leave out" onClick={() => { quiet(); plan.value = { ...p, slots: p.slots.filter(x => x.key !== s.key) } }} /></div><small>{o.dur ? fmt(o.dur) + ' ' : ''}<Credit c={o.credit} />{o.info && ' · ' + o.info}</small>
          {yt && tube === yt && <iframe src={`https://www.youtube-nocookie.com/embed/${yt}?autoplay=1`} title={o.name} allow="autoplay; encrypted-media" referrerpolicy="strict-origin-when-cross-origin" />}</>
          : <p class="hint">{t('Dazu wurde nichts gefunden. Nach dem Speichern kannst du selbst etwas ergänzen.|Nothing was found for this. You can add something yourself after saving.')}</p>}</div> })}</section> })}
      {p.errors.map(e => <p class="err" key={e}>{t(e)}</p>)}
      {(p.missing.youtube || p.missing.soundza) && <p class="hint">{p.missing.soundza && t('Ohne Soundza-Schlüssel gibt es nur die mitgelieferten Geräusche. |Without a Soundza key there are only the bundled sounds. ')}{p.missing.youtube && t('Ohne YouTube-Schlüssel fehlt YouTube bei der Musik. |Without a YouTube key, music from YouTube is missing. ')}{t('Schlüssel trägt man auf der Startseite unter „Server“ ein.|Keys are entered under “Server” on the start page.')}</p>}
      <div class="row end"><Btn i="Save" disabled={busy || !full.length} onClick={() => save(false)}>{t('Speichern und bearbeiten|Save and edit')}</Btn><Btn i="Play" kind="pri" disabled={busy || !full.length} onClick={() => save(true)}>{t('Speichern und für alle starten|Save and start for everyone')}</Btn></div></div>}
  </Dialog>
}
