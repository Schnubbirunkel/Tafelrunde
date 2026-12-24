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
  const have = tracks(kind); return have.find(d => d.src === x.src)?.id || S.add({ type: 'track', kind, vol: kind === 'amb' ? 0.5 : 0.7, loop: kind !== 'sfx', list: '', sort: have.length ? have.at(-1).sort + 1 || have.length : 0, play: { on: false }, name: x.name, src: x.src, dur: x.dur || undefined, credit: x.credit })
}
/** A prepared scene from tracks that are already on the table: [{ id, vol }]. */
export const addMood = (name, items) => S.add({ type: 'mood', name, items, sort: S.list('mood').length })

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
  freesound: ['Freesound', 'https://freesound.org/apiv2/apply/', 'Kostenloses Konto bei Freesound anlegen und dort einen API-Schlüssel beantragen. Er gilt sofort und ist für nichtkommerzielle Nutzung frei.|Create a free Freesound account and request an API key there. It works at once and is free for non-commercial use.'],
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

const useLast = (f, deps, ms) => useEffect(() => { let off; const i = setTimeout(() => f(() => off), ms); return () => { off = true; clearTimeout(i) } }, deps)
const Row = ({ x, kind, on, have }) => { const id = have.find(d => d.src === x.src)?.id, name = t(x.name), yt = ytId(x.src); return <div class="sndr" key={x.id}>{yt ? <img src={`https://i.ytimg.com/vi/${yt}/default.jpg`} alt="" width="60" height="45" loading="lazy" /> : <Hear s={x.src} />}<span><b title={name}>{name}</b><small>{fmt(x.dur)} · <Credit c={x.credit} /></small></span>{kind === 'sfx' ? null : <IBtn i="Play" title="Hinzufügen und für alle abspielen|Add and play for everyone" onClick={() => { hear(null); act('play', on({ ...x, name }), { solo: true }) }} />}<IBtn i={id ? 'Check' : 'Plus'} title={id ? 'Schon dabei|Already added' : 'Hinzufügen|Add'} on={!!id} onClick={() => on({ ...x, name })} /></div> }

function Library({ kind, on, onClose }) {
  const [q, sq] = useState(''), [r, sr] = useState(null), [busy, sb] = useState(false), [key, sk] = useState(null), [n, sn] = useState(0), have = tracks(kind)
  const keys = () => api('/sources').then(x => { sk(x.freesound); sn(i => i + 1) }).catch(S.fail)
  useEffect(() => { keys(); return () => hear(null) }, [])
  useLast(async (off) => { sb(true); try { const x = await api(`/sounds?kind=${kind}&q=${encodeURIComponent(q.trim())}`); if (!off()) sr(x) } catch (e) { S.fail(e) } if (!off()) sb(false) }, [q, n, kind], q ? 450 : 0)
  const groups = new Map(); r?.own.forEach(x => { const g = t(x.group); if (!groups.has(g)) groups.set(g, []); groups.get(g).push(x) })
  return <Dialog wide title={kind === 'sfx' ? 'Effekte aus der Bibliothek|Effects from the library' : 'Ambience aus der Bibliothek|Ambience from the library'} onClose={onClose}>
    <input type="search" autoFocus placeholder={t(key ? 'Suchen, bei Freesound am besten auf Englisch: rain, cave, door …|Search: rain, cave, door …' : 'Suchen, z. B. Regen, Höhle, Tür|Search, e.g. rain, cave, door')} value={q} onInput={e => sq(e.currentTarget.value)} />
    {[...groups].map(([g, ls]) => <section key={g}><h3>{g}</h3><div class="snds">{ls.map(x => <Row key={x.id} x={x} kind={kind} on={on} have={have} />)}</div></section>)}
    {!!r?.online.length && <section><h3>Freesound</h3><div class="snds">{r.online.map(x => <Row key={x.id} x={x} kind={kind} on={on} have={have} />)}</div></section>}
    {busy && <p class="hint">{t('Suche läuft …|Searching …')}</p>}{r?.error && <p class="err">{t(r.error)}</p>}
    {!busy && r && !r.own.length && !r.online.length && !r.error && <Empty i="SearchX">{key ? t('Nichts gefunden. Versuch es mit einem englischen Wort.|Nothing found.') : t('In der mitgelieferten Auswahl ist nichts dabei.|Nothing in the bundled selection.')}</Empty>}
    {key === false && <div class="more"><p>{t('Das ist die mitgelieferte Auswahl. Mit einem Freesound-Schlüssel durchsuchst du hier zusätzlich über 600.000 Geräusche.|This is the bundled selection. With a Freesound key you can also search over 600,000 sounds here.')}</p><NoKey who="freesound" onDone={keys}>{t('Den Schlüssel trägt ein, wer den Server verwaltet.|The server administrator can add the key.')}</NoKey></div>}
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
  return <><div class="addb">{kind !== 'music' && <Btn i="LibraryBig" onClick={() => sd('lib')}>{t('Bibliothek|Library')}</Btn>}{kind !== 'sfx' && <Btn i="CirclePlay" onClick={() => sd('yt')}>YouTube</Btn>}<Btn i="Upload" onClick={up}>{t('MP3 hochladen|Upload MP3')}</Btn><IBtn i="FolderOpen" title="Aus eigenen Dateien|From your files" onClick={() => sd('mine')} /><IBtn i="Link" title="Webadresse oder Webradio|Web address or radio" onClick={link} /></div>
    {uploads.value.map(u => <progress key={u.id} value={u.p} aria-label={u.name} />)}
    {dlg === 'lib' && <Library {...p} />}{dlg === 'yt' && <Youtube {...p} />}{dlg === 'mine' && <Mine {...p} />}</>
}

const fxOpen = signal(localStorage.getItem('fxbar') !== '0')
/** Quick buttons for effects on the table; those of the running mood come first. */
export function FxBar() {
  if (!canPlay()) return null
  const all = tracks('sfx'); if (!all.length) return null
  const m = S.docs.get(S.game.value.mood), first = new Set((m?.items || []).map(i => i.id)), ls = [...all.filter(d => first.has(d.id)), ...all.filter(d => !first.has(d.id))], o = fxOpen.value
  return <div class={`fxbar ${o ? 'open' : ''}`}><button type="button" class="btn sm" aria-expanded={o} title={t('Effekte ein- oder ausblenden|Show or hide effects')} onClick={() => { fxOpen.value = !o; localStorage.setItem('fxbar', o ? '0' : '1') }}><Ic n="Zap" s={15} />{t('Effekte|Effects')}<Ic n={o ? 'ChevronDown' : 'ChevronUp'} s={14} /></button>
    {o && <><IBtn i="Square" s={14} title="Effekte stoppen|Stop effects" onClick={() => act('sfxStop')} /><div class="fxs">{ls.map(d => <Fx key={d.id} d={d} hot={first.has(d.id)} />)}</div></>}</div>
}
export function Fx({ d, hot }) {
  const [n, sn] = useState(0), tm = useRef(); useEffect(() => () => clearTimeout(tm.current), [])
  return <button type="button" class={`btn sm fx ${n ? 'go' : ''} ${hot ? 'hot' : ''}`} title={d.name} onClick={() => { act('play', d.id); sn(1); clearTimeout(tm.current); tm.current = setTimeout(() => sn(0), 350) }}>{d.name}</button>
}
