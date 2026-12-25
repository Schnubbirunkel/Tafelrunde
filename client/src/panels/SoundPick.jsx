// Finding sounds and putting them on the table: library, YouTube, uploads.
import { useEffect, useRef, useState } from 'preact/hooks'
import { signal } from '@preact/signals'
import { t } from '../i18n.js'
import * as S from '../store.js'
import { Ic, IBtn, Btn, Dialog, Empty, assets, loadAssets, uploadFiles, pickFiles, uploads, ask } from '../ui.jsx'
import { api } from '../api.js'
import { vol, fmt } from '../audio.js'
import { src } from '../art.js'
import { kindOf, ytId } from '../../../shared/audio.js'

export const act = (a, id, x) => S.send({ t: 'audio', a, id, ...x })
export const canPlay = () => S.isGm() || S.game.value.playersAudio
export const tracks = (kind) => S.list('track').filter(d => kindOf(d) === kind).sort(S.cmp)
/** Put a sound on the table and return its id. A sound that is already there is not added twice. */
export function addTrack(kind, x) {
  const have = tracks(kind); return have.find(d => d.src === x.src)?.id || S.add({ type: 'track', kind, vol: x.vol ?? (kind === 'amb' ? 0.5 : 0.7), loop: kind !== 'sfx', list: '', sort: have.length ? have.at(-1).sort + 1 || have.length : 0, play: { on: false }, name: x.name, src: x.src, dur: x.dur || undefined, credit: x.credit, seam: x.seam })
}
/** Hits from the library are only pointers; this makes the server fetch the file. Everything else passes through. */
export async function fetchSound(kind, x) {
  if (!/^sz:/.test(x.src)) return x
  const game = S.game.value.id
  for (let n = 0; ;) {
    try { const r = await api('/sounds/import', 'POST', { id: x.src.slice(3), kind, game }); if (!r.pending) return { ...x, ...r, hear: undefined } }
    // the server goes on loading even if the connection breaks
    catch (e) { if ((e.code && e.code < 502) || ++n > 2) throw e; await new Promise(ok => setTimeout(ok, 2000)) }
  }
}
/** A prepared scene from tracks that are already on the table: [{ id, vol }]. */
export const addMood = (name, items, wait) => S.add({ type: 'mood', name, items, ...(wait?.length && { wait }), sort: S.list('mood').length })

/* Sounds from the library take a while to arrive. The scene is saved at once and lists in `wait` what is still missing:
   { src, name, kind, vol, dur, credit }. That survives a reload, and whatever failed can be tried again. */
/** `<mood> <src>` -> true while loading, or what went wrong. */
export const loading = signal({})
const mark = (k, v) => { const { [k]: _, ...o } = loading.value; loading.value = v ? { ...o, [k]: v } : o }
export const waiting = (m) => (m.wait || []).map(w => ({ ...w, state: loading.value[m.id + ' ' + w.src] }))
/** Save a scene from sounds that may still have to be loaded: [{ kind, x, vol }]. Returns its id at once. */
export function newMood(name, sounds, play) {
  const items = [], wait = []
  for (const { kind, x, vol } of sounds) {
    const nm = x.name.replace(/\|/g, '·'), lib = /^sz:/.test(x.src), have = lib && tracks(kind).find(d => d.credit?.url && d.credit.url === x.credit?.url)?.id
    if (lib && !have) { if (!wait.some(w => w.src === x.src)) wait.push({ src: x.src, name: nm, kind, vol, dur: x.dur, credit: x.credit }) } else { const id = have || addTrack(kind, { ...x, name: nm, vol }); if (!items.some(i => i.id === id)) items.push({ id, vol }) }
  }
  const id = addMood(name, items, wait); loadMood(id, play); return id
}
/** Fetch what a scene is still waiting for, several at once. `play`: start it with the first layer, the others join in. */
export async function loadMood(id, play) {
  const game = S.game.value.id, here = () => S.game.value?.id === game && S.docs.get(id), key = (w) => id + ' ' + w.src
  const todo = (S.docs.get(id).wait || []).filter(w => loading.value[key(w)] !== true).sort((a, b) => (b.kind === 'music') - (a.kind === 'music')), told = new Set()
  let since = 0; const start = () => { since = Date.now(); act('mood', id) }
  if (play && S.docs.get(id).items.some(i => kindOf(S.docs.get(i.id) || {}) !== 'sfx')) start()
  todo.forEach(w => mark(key(w), true))
  const one = async () => {
    for (let w; (w = todo.shift());) {
      if (!here()) { mark(key(w)); continue }
      try {
        const x = await fetchSound(w.kind, w), m = here(); mark(key(w)); if (!m?.wait?.some(y => y.src === w.src)) continue // left the table or taken out meanwhile
        const tr = addTrack(w.kind, x), wait = m.wait.filter(y => y.src !== w.src)
        S.up(id, { items: [...m.items.filter(i => i.id !== tr), { id: tr, vol: w.vol }], wait: wait.length ? wait : null })
        if (w.kind === 'sfx') continue
        if (play && !since) start(); else if (S.game.value.mood === id || Date.now() - since < 1500) act('play', tr, { solo: true })
      } catch (e) { mark(key(w), here() ? e.message : ''); if (here() && !told.has(e.message)) { told.add(e.message); S.toast(`${w.name}: ${t(e.message)}`, 'bad') } }
    }
  }
  await Promise.all([one(), one(), one(), one()])
}

const hearing = signal(null) // preview, only for this person
let pre
export function hear(s) {
  if (pre) { pre.onerror = null; pre.pause(); pre = null }
  if (!s || hearing.value === s) return void (hearing.value = null)
  hearing.value = s; const a = (pre = new Audio(src(s) || s)), bad = () => { if (pre === a) { hear(null); S.toast('Dieser Klang lässt sich nicht abspielen|This sound cannot be played', 'bad') } }
  a.volume = vol.value.master; a.onended = () => pre === a && hear(null); a.onerror = bad; a.play().catch(e => e.name !== 'AbortError' && bad())
}
export const Hear = ({ s }) => <IBtn i={hearing.value === s ? 'Square' : 'Headphones'} title="Nur für mich anhören|Preview for me only" on={hearing.value === s} onClick={() => hear(s)} />
export const Credit = ({ c }) => (c?.url && /^https?:/.test(c.url) ? <a href={c.url} target="_blank" rel="noopener noreferrer">{c.text}</a> : c?.text || null)

const HELP = {
  youtube: ['YouTube', 'https://console.cloud.google.com/apis/library/youtube.googleapis.com', 'In der Google Cloud ein Projekt anlegen, „YouTube Data API v3“ aktivieren und unter „Anmeldedaten“ einen API-Schlüssel erstellen. Kostenlos sind 100 Suchen am Tag.|Create a project in Google Cloud, enable “YouTube Data API v3” and create an API key under “Credentials”. 100 searches a day are free.'],
  soundza: ['Soundza', 'https://soundza.com/developers/keys', 'Kostenloses Konto bei Soundza anlegen, Schlüssel erstellen und hier einfügen. Damit sucht der Server Musik, Ambience und Effekte. Frei sind 250 neue Klänge pro Stunde und 500 pro Woche, geladene bleiben auf deinem Server.|Create a free Soundza account, create a key and paste it here. The server then searches music, ambience and effects. 250 new sounds an hour and 500 a week are free; loaded ones stay on your server.'],
}
/** Server-wide API key; only administrators see it. */
export function KeyForm({ who, state, onDone }) {
  const [v, sv] = useState(''), [busy, sb] = useState(false), [name, url, how] = HELP[who]
  const save = async (k) => { sb(true); try { await api('/admin/keys/' + who, 'PUT', { key: k }); sv(''); S.toast(k ? `${name}: ${t('Schlüssel gespeichert|Key saved')}` : `${name}: ${t('Schlüssel entfernt|Key removed')}`); onDone?.() } catch (e) { S.fail(e) } sb(false) }
  if (state === 'env') return <p class="hint">{name}: {t('Der Schlüssel steht in den Umgebungsvariablen des Containers.|The key is set in the container’s environment variables.')}</p>
  return <form class="keyf" onSubmit={e => { e.preventDefault(); if (v.trim()) save(v) }}><b>{t('{n}-API-Schlüssel|{n} API key', { n: name })}{state === 'set' && <small class="good"> {t('eingerichtet|set up')}</small>}</b><p class="hint">{t(how)} <a href={url} target="_blank" rel="noopener noreferrer">{t('Schlüssel holen|Get a key')}</a></p>
    <div class="row"><input type="password" autocomplete="off" value={v} aria-label={t('{n}-API-Schlüssel|{n} API key', { n: name })} placeholder={state === 'set' ? t('Neuen Schlüssel eintragen|Enter a new key') : t('Schlüssel einfügen|Paste the key')} onInput={e => sv(e.currentTarget.value)} /><Btn kind="pri" disabled={busy || !v.trim()} onClick={() => save(v)}>{busy ? t('Wird geprüft …|Checking …') : t('Prüfen und speichern|Check and save')}</Btn>{state === 'set' && <IBtn i="Trash2" danger title="Schlüssel entfernen|Remove key" onClick={() => save('')} />}</div></form>
}
/** Shown where a key is missing. */
const NoKey = ({ who, onDone, children }) => (S.user.value?.admin ? <KeyForm who={who} onDone={onDone} /> : <p class="hint">{children}</p>)

function Row({ x, kind, on, have }) {
  const [busy, sb] = useState(false), lib = /^sz:/.test(x.src), id = have.find(d => d.src === x.src || (lib && d.credit?.url && d.credit.url === x.credit?.url))?.id, name = t(x.name), yt = ytId(x.src)
  const add = async (play) => { if (busy) return; let to = id; if (!to) { sb(true); try { to = on({ ...(await fetchSound(kind, x)), name }) } catch (e) { S.fail(e) } sb(false) } else on({ ...S.docs.get(id) }); if (play && to) { hear(null); act('play', to, { solo: true }) } }
  return <div class={`sndr ${busy ? 'busy' : ''}`}>{yt ? <img src={`https://i.ytimg.com/vi/${yt}/default.jpg`} alt="" width="60" height="45" loading="lazy" /> : (x.hear || !lib) && <Hear s={x.hear || x.src} />}<span><b title={x.info ? `${name}: ${x.info}` : name}>{name}</b><small>{busy ? t('Wird geladen …|Loading …') : <>{fmt(Math.max(1, x.dur))} · <Credit c={x.credit} /></>}</small></span>{kind !== 'sfx' && <IBtn i="Play" title="Hinzufügen und für alle abspielen|Add and play for everyone" onClick={() => add(true)} />}<IBtn i={id ? 'Check' : 'Plus'} title={id ? 'Schon dabei|Already added' : 'Hinzufügen|Add'} on={!!id} onClick={() => add()} /></div>
}

const CATS = {
  music: [['Fantasy|Fantasy', 'fantasy orchestral'], ['Taverne|Tavern', 'medieval tavern'], ['Kampf|Combat', 'epic battle'], ['Spannung|Suspense', 'dark suspense'], ['Horror|Horror', 'horror underscore'], ['Düster|Dark', 'dark ambient'], ['Ruhig|Calm', 'calm peaceful'], ['Geheimnis|Mystery', 'mystery magical'], ['Traurig|Sad', 'sad emotional piano'], ['Science-Fiction|Science fiction', 'sci-fi synth'], ['1920er|1920s', '1920s jazz']],
  amb: [['Wetter|Weather', 'rain storm'], ['Natur|Nature', 'forest'], ['Wasser|Water', 'ocean river'], ['Höhle|Cave', 'cave'], ['Verlies|Dungeon', 'dungeon'], ['Feuer|Fire', 'fire crackling'], ['Menschen|People', 'crowd chatter'], ['Stadt|City', 'city street'], ['Grusel|Horror', 'horror'], ['Nacht|Night', 'night'], ['Technik|Tech', 'machine hum'], ['Raumschiff|Spaceship', 'spaceship']],
  sfx: [['Schwerter|Swords', 'sword'], ['Treffer|Hits', 'punch hit'], ['Schüsse|Guns', 'gunshot'], ['Explosionen|Explosions', 'explosion'], ['Magie|Magic', 'magic spell'], ['Monster|Monsters', 'monster'], ['Tiere|Animals', 'animal'], ['Grusel|Horror', 'horror'], ['Stimmen|Voices', 'scream'], ['Türen|Doors', 'door'], ['Schritte|Footsteps', 'footsteps'], ['Gegenstände|Objects', 'coins chest'], ['Wetter|Weather', 'thunder'], ['Technik|Tech', 'sci-fi computer']],
}
const lastCat = {}
function Library({ kind, on, onClose }) {
  const [q, sq] = useState(''), [cat, sc] = useState(lastCat[kind] ?? 0), [r, sr] = useState(null), [busy, sb] = useState(false), [key, sk] = useState(null), have = tracks(kind), run = useRef(0)
  const keys = () => api('/sources').then(x => sk(x.soundza)).catch(S.fail), own = cat === 'own' && !q.trim(), text = q.trim() || CATS[kind][cat]?.[1] || ''
  useEffect(() => { keys(); return () => hear(null) }, [])
  const load = async (page) => {
    const n = ++run.current; sb(true); if (page === 1) sr(null)
    try { const x = await api('/sounds?' + new URLSearchParams({ kind, page, q: key && !own ? text : q.trim(), ...(own ? { own: 1 } : {}) })); if (n === run.current) sr(o => ({ ...x, page, online: page > 1 && o ? [...o.online, ...x.online.filter(y => !o.online.some(z => z.id === y.id))] : x.online })) } catch (e) { S.fail(e) }
    if (n === run.current) sb(false)
  }
  useEffect(() => { if (key === null) return; const i = setTimeout(() => load(1), q ? 450 : 0); return () => { clearTimeout(i); run.current++ } }, [q, cat, key, kind])
  const pick = (c) => { hear(null); sq(''); sc(lastCat[kind] = c) }, groups = new Map(); r?.own.forEach(x => { const g = t(x.group); if (!groups.has(g)) groups.set(g, []); groups.get(g).push(x) })
  return <Dialog wide title={{ music: 'Musik aus der Bibliothek|Music from the library', amb: 'Ambience aus der Bibliothek|Ambience from the library', sfx: 'Effekte aus der Bibliothek|Effects from the library' }[kind]} onClose={onClose}>
    {key === false && <><p>{t('Mit einem kostenlosen Schlüssel von Soundza durchsuchst du hier eine große Bibliothek mit Musik, Ambience und Effekten.|With a free key from Soundza you can search a large library of music, ambience and effects here.')}</p><NoKey who="soundza" onDone={keys}>{t('Den Schlüssel trägt ein, wer den Server verwaltet.|The server administrator can add the key.')}</NoKey></>}
    {(key || (key === false && kind !== 'music')) && <input type="search" autoFocus aria-label={t('Suchen|Search')} placeholder={t({ music: 'Suchen, z. B. düster, Mittelalter, Schlacht|Search, e.g. dark, medieval, battle', amb: 'Suchen, z. B. Regen, Höhle, Taverne|Search, e.g. rain, cave, tavern', sfx: 'Suchen, z. B. Schwert, Tür, Schrei|Search, e.g. sword, door, scream' }[kind])} value={q} onInput={e => sq(e.currentTarget.value)} />}
    {key && <div class="cats">{CATS[kind].map(([l], i) => <button type="button" key={l} class={`btn sm ${!q.trim() && cat === i ? 'on' : ''}`} aria-pressed={!q.trim() && cat === i} onClick={() => pick(i)}>{t(l)}</button>)}{kind !== 'music' && <button type="button" class={`btn sm ${own ? 'on' : ''}`} aria-pressed={own} onClick={() => pick('own')}>{t('Mitgelieferte|Bundled')}</button>}</div>}
    {[...groups].map(([g, ls]) => <section key={g}><h3>{g}</h3><div class="snds">{ls.map(x => <Row key={x.id} x={x} kind={kind} on={on} have={have} />)}</div></section>)}
    {!!r?.online.length && <div class="snds">{r.online.map(x => <Row key={x.id} x={x} kind={kind} on={on} have={have} />)}</div>}
    {r?.more && !busy && <div class="row"><Btn i="Plus" onClick={() => load(r.page + 1)}>{t('Mehr anzeigen|Show more')}</Btn></div>}
    {busy && <p class="hint">{t('Suche läuft …|Searching …')}</p>}{r?.error && <p class="err">{t(r.error)}</p>}
    {!busy && r && !r.own.length && !r.online.length && !r.error && (key || kind !== 'music') && <Empty i="SearchX">{key ? t('Nichts gefunden. Versuch es mit einem anderen Wort.|Nothing found. Try another word.') : t('In der mitgelieferten Auswahl ist nichts dabei.|Nothing in the bundled selection.')}</Empty>}
    {key && !own && <p class="by"><a href="https://soundza.com" target="_blank" rel="noopener noreferrer">Powered by soundza</a></p>}
    {kind !== 'music' && <p class="by">{t('Noch mehr Aufnahmen hat das |There are more recordings in the ')}<a href="https://sound-effects.bbcrewind.co.uk/" target="_blank" rel="noopener noreferrer">{t('Klangarchiv der BBC|BBC sound archive')}</a>{t('. Für private Runden kannst du sie dort herunterladen und hier hochladen.|. For private games you can download them there and upload them here.')}</p>}
  </Dialog>
}

function Youtube({ kind, on, onClose }) {
  const [q, sq] = useState(''), [r, sr] = useState(null), [busy, sb] = useState(false), [key, sk] = useState(null), have = tracks(kind), id = ytId(q.trim())
  const keys = () => api('/sources').then(x => sk(x.youtube)).catch(S.fail); useEffect(() => { keys() }, [])
  // one search costs quota, so it only runs on Enter
  const go = async () => { if (!q.trim()) return; sb(true); try { sr(id ? [{ id, src: 'yt:' + id, ...(await api('/youtube/' + id)) }] : await api('/youtube?q=' + encodeURIComponent(q.trim()))) } catch (e) { if (id) sr([{ id, src: 'yt:' + id, name: 'YouTube ' + id, credit: { text: 'YouTube', url: 'https://youtu.be/' + id } }]); else S.fail(e) } sb(false) }
  useEffect(() => { if (id) go() }, [id])
  return <Dialog wide title={kind === 'amb' ? 'Ambience von YouTube|Ambience from YouTube' : 'Musik von YouTube|Music from YouTube'} onClose={onClose}>
    <form class="row" onSubmit={e => { e.preventDefault(); go() }}><input type="search" autoFocus placeholder={t(key ? 'Suchen oder YouTube-Link einfügen|Search or paste a YouTube link' : 'YouTube-Link einfügen|Paste a YouTube link')} value={q} onInput={e => sq(e.currentTarget.value)} /><Btn i="Search" kind="pri" disabled={busy || !q.trim() || (!key && !id)} onClick={go}>{t('Suchen|Search')}</Btn></form>
    {busy && <p class="hint">{t('Suche läuft …|Searching …')}</p>}
    {!!r?.length && <div class="snds">{r.map(x => <Row key={x.id} x={x} kind={kind} on={on} have={have} />)}</div>}{r && !r.length && <Empty i="SearchX">{t('Nichts gefunden.|Nothing found.')}</Empty>}
    {key === false && <div class="more"><p>{t('Links funktionieren sofort. Für die Suche braucht der Server einmalig einen YouTube-API-Schlüssel.|Links work right away. Searching needs a YouTube API key on the server, once.')}</p><NoKey who="youtube" onDone={keys}>{t('Den Schlüssel trägt ein, wer den Server verwaltet.|The server administrator can add the key.')}</NoKey></div>}
  </Dialog>
}

function Mine({ kind, on, onClose }) {
  useEffect(() => { if (!assets.value) loadAssets(); return () => hear(null) }, []); const ls = (assets.value || []).filter(a => a.kind === 'audio'), have = tracks(kind)
  return <Dialog title="Eigene Dateien|Your files" onClose={onClose}>{ls.map(a => <Row key={a.id} x={{ id: a.id, src: a.id, name: a.name.replace(/\.\w+$/, ''), dur: a.meta.dur }} kind={kind} on={on} have={have} />)}{!ls.length && <Empty i="Music">{t('Noch keine Audiodateien hochgeladen.|No audio files uploaded yet.')}</Empty>}</Dialog>
}

/** Buttons that add sounds of one kind; onAdd gets the id of each new track. */
export function AddSounds({ kind, onAdd }) {
  const [dlg, sd] = useState(null), on = (x) => { const id = addTrack(kind, x); onAdd?.(id); return id }
  const up = async () => { for (const a of await uploadFiles(await pickFiles('audio/*,.mp3,.ogg,.opus,.wav,.flac,.m4a'), t({ music: 'Musik|Music', amb: 'Ambience|Ambience', sfx: 'Effekte|Effects' }[kind]))) on({ name: a.name.replace(/\.\w+$/, ''), src: a.id, dur: a.meta.dur }) }
  const link = async () => { const u = (await ask({ title: 'Webadresse|Web address', text: 'Direkter Link zu einer Audiodatei oder ein Webradio-Stream|Direct link to an audio file or a radio stream', input: true, ph: 'https://…', ok: 'Hinzufügen|Add' }))?.trim(); if (!u) return; if (!/^https?:\/\/./.test(u)) return S.toast('Das ist keine gültige Adresse|This is not a valid address', 'bad'); const y = kind !== 'sfx' && ytId(u); let n = u; try { n = decodeURIComponent(u.split(/[?#]/)[0].split('/').filter(Boolean).pop()).replace(/\.\w+$/, '').replace(/[_-]+/g, ' ') } catch {} on({ name: y ? 'YouTube ' + y : n, src: y ? 'yt:' + y : u }) }
  const p = { kind, on, onClose: () => sd(null) }
  return <><div class="addb"><Btn i="LibraryBig" onClick={() => sd('lib')}>{t('Bibliothek|Library')}</Btn>{kind !== 'sfx' && <Btn i="CirclePlay" onClick={() => sd('yt')}>YouTube</Btn>}<Btn i="Upload" onClick={up}>{t('MP3 hochladen|Upload MP3')}</Btn><IBtn i="FolderOpen" title="Aus eigenen Dateien|From your files" onClick={() => sd('mine')} /><IBtn i="Link" title="Webadresse oder Webradio|Web address or radio" onClick={link} /></div>
    {uploads.value.map(u => <progress key={u.id} value={u.p} aria-label={u.name} />)}
    {dlg === 'lib' && <Library {...p} />}{dlg === 'yt' && <Youtube {...p} />}{dlg === 'mine' && <Mine {...p} />}</>
}

export function Fx({ d, hot }) {
  const [n, sn] = useState(0), tm = useRef(); useEffect(() => () => clearTimeout(tm.current), [])
  return <button type="button" class={`btn sm fx ${n ? 'go' : ''} ${hot ? 'hot' : ''}`} title={d.name} onClick={() => { act('play', d.id); sn(1); clearTimeout(tm.current); tm.current = setTimeout(() => sn(0), 350) }}>{d.name}</button>
}
