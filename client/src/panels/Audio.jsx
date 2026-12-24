import { useEffect, useMemo, useState } from 'preact/hooks'
import { signal } from '@preact/signals'
import { t } from '../i18n.js'
import * as S from '../store.js'
import { Ic, IBtn, Btn, Dialog, Empty, Field, MenuBtn, MI, Seg, Text, ask, confirmDel, assets, loadAssets, uploadFiles, pickFiles, uploads, Select } from '../ui.jsx'
import { api } from '../api.js'
import { vol, needClick, unlock, position, fmt, errors, ytId, playSfx } from '../audio.js'
import { src } from '../art.js'
import { ttaMatch } from '../../../shared/tta.js'

const act = (a, id, x) => S.send({ t: 'audio', a, id, ...x })
export const LocalVol = () => <div class="lvol"><IBtn i={vol.value.mute ? 'VolumeX' : 'Volume2'} title="Ton für mich an/aus|Mute for me" on={vol.value.mute} onClick={() => (vol.value = { ...vol.value, mute: !vol.value.mute })} /><input type="range" min="0" max="1" step="0.01" value={vol.value.master} aria-label={t('Lautstärke nur für mich|Volume for me only')} title={t('Lautstärke nur für mich|Volume for me only')} onInput={e => (vol.value = { ...vol.value, master: +e.currentTarget.value, mute: false })} /></div>
function Prog({ d }) { const [, f] = useState(0); useEffect(() => { const i = setInterval(() => f(x => x + 1), 1000); return () => clearInterval(i) }, []); const p = errors.value[d.id] ? 0 : position(d), can = S.isGm() || S.game.value.playersAudio; return <div class="prog"><input type="range" min="0" max={d.dur || 1} step="1" value={p} disabled={!can || !d.dur || errors.value[d.id]} aria-label={t('Position|Position')} onChange={e => act('play', d.id, { pos: +e.currentTarget.value })} /><small>{fmt(p)} / {fmt(d.dur)}</small></div> }
const TYPES = 'audio/*,.mp3,.ogg,.opus,.wav,.flac,.m4a'
const tta = signal(null)
const loadTta = async () => (tta.value ||= await api('/tta'))
const ttaRefs = (ls) => ls.filter(d => d.by === 'tta').map(d => ({ d, src: d.ref || d.src }))
/** Play a track from an uploaded file instead of its web address. */
const useFile = (d, a) => { S.up(d.id, { src: a.id, dur: a.meta.dur, ref: d.ref || d.src }); if (d.play?.on) act('play', d.id, { pos: position(d) }) }
const failed = (d) => (d.by === 'tta' && /^http/.test(d.src) ? t('Tabletop Audio liefert dieses Stück nicht an Tafelrunde aus.|Tabletop Audio does not deliver this track to Tafelrunde.') : t('Lässt sich nicht abspielen|Cannot be played'))
const credit = (d) => d.by === 'tta' ? <a href="https://tabletopaudio.com" target="_blank" rel="noopener noreferrer">Tabletop Audio, CC BY-NC-ND 4.0</a> : ytId(d.src) ? 'YouTube' : null

export function AudioPanel() {
  const ctl = S.isGm() || S.game.value.playersAudio, tr = S.list('track'), on = tr.filter(x => x.play?.on && !x.sfx), mu = tr.filter(x => !x.sfx).sort(S.cmp), fx = tr.filter(x => x.sfx).sort(S.cmp), [dlg, sd] = useState(null), mode = S.game.value.plMode || {}
  const groups = new Map(); mu.forEach(x => { const k = x.list || ''; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(x) })
  const addTrack = (x) => S.add({ type: 'track', vol: 0.7, loop: true, sort: tr.length, list: '', play: { on: false }, ...x }), pick = async () => uploadFiles(await pickFiles(TYPES), t('Musik|Music'))
  const up = async (sfx) => { const files = await pick(); if (!files.length) return
    const all = sfx ? [] : (await loadTta().catch(() => null))?.tracks || []
    for (const a of files) {
      const mine = sfx ? [] : ttaRefs(S.list('track')).filter(o => ttaMatch(a.name, [o])), x = ttaMatch(a.name, all)
      if (mine.length) mine.forEach(o => useFile(o.d, a))
      else if (x) addTrack({ name: x.title, src: a.id, dur: a.meta.dur, by: 'tta', ref: x.src, img: x.img || undefined })
      else addTrack({ name: a.name.replace(/\.\w+$/, ''), src: a.id, dur: a.meta.dur, sfx, loop: !sfx })
    }
  }
  const replace = async (d) => { const [a] = await uploadFiles(await pickFiles(TYPES, false), t('Musik|Music')); if (a) useFile(S.docs.get(d.id) || d, a) }
  const url = async () => { const u = await ask({ title: 'Webadresse der Musik|Music address', text: 'Direkter Link zu einer Audiodatei, ein Webradio-Stream oder ein YouTube-Link.|Direct link to an audio file, a radio stream or a YouTube link.', input: true, ph: 'https://…', ok: 'Hinzufügen|Add' }); if (!u) return; const y = ytId(u); if (!y && !/^https?:\/\//.test(u)) return S.toast('Das ist keine gültige Adresse|This is not a valid address', 'bad'); let name = y ? 'YouTube ' + y : decodeURIComponent(u.split('/').pop().split('?')[0]).replace(/\.\w+$/, '').replace(/[_-]+/g, ' ') || u; name = (await ask({ title: 'Titel|Title', input: true, value: name })) || name; addTrack({ name, src: y ? 'yt:' + y : u }) }
  return <div class="panel audio">
    {needClick.value && <Btn i="Volume2" kind="pri" onClick={unlock}>{t('Ton einschalten|Turn on sound')}</Btn>}
    <Field l="Lautstärke nur für mich|Volume for me only"><LocalVol /></Field>
    {on.map(d => <div class="now" key={d.id}>{d.img && <img src={src(d.img, true)} alt="" loading="lazy" />}<div><b>{d.name}</b><small>{errors.value[d.id] ? <span class="err">{failed(d)}</span> : credit(d)}</small>{errors.value[d.id] && ctl && !ytId(d.src) ? <Btn i="Upload" onClick={() => replace(d)}>{t('Datei hochladen|Upload file')}</Btn> : <Prog d={d} />}</div>{ctl && <IBtn i="Square" title="Stoppen|Stop" onClick={() => act('stop', d.id)} />}</div>)}
    {!on.length && <p class="hint">{t('Gerade läuft keine Musik.|No music is playing.')}</p>}
    {ctl && <><div class="row"><Btn i="Trees" kind="pri" onClick={() => sd('tta')}>Tabletop Audio</Btn><MenuBtn i="Plus" title="Musik hinzufügen|Add music"><MI i="Upload" onClick={() => up(false)}>{t('Musik hochladen|Upload music')}</MI><MI i="Library" onClick={() => sd('lib')}>{t('Aus der Bibliothek|From library')}</MI><MI i="Link" onClick={url}>{t('Webadresse oder YouTube|Web address or YouTube')}</MI><hr /><MI i="Zap" onClick={() => up(true)}>{t('Soundeffekt hochladen|Upload sound effect')}</MI></MenuBtn>{on.length > 1 && <Btn i="Square" onClick={() => act('stopAll')}>{t('Alles stoppen|Stop all')}</Btn>}</div>
      {uploads.value.map(u => <progress key={u.id} value={u.p} />)}
      {!!fx.length && <section><h3>{t('Soundboard|Soundboard')}</h3><div class="sfx">{fx.map(d => <span key={d.id}><button type="button" class="btn" onClick={() => act('play', d.id)}>{d.name}</button><MenuBtn><TrackMenu d={d} /></MenuBtn></span>)}</div></section>}
      {[...groups].sort(([a], [b]) => a.localeCompare(b)).map(([k, ls]) => <section key={k}><div class="row plh"><h3>{k || t('Ohne Playlist|No playlist')}</h3><IBtn i={{ next: 'ListOrdered', shuffle: 'Shuffle' }[mode[k]] || 'CircleStop'} s={16} title={{ next: 'Nach einem Stück: nächstes|After a track: next', shuffle: 'Nach einem Stück: zufällig|After a track: shuffle' }[mode[k]] || 'Nach einem Stück: Stopp|After a track: stop'} onClick={() => { const n = { undefined: 'next', stop: 'next', next: 'shuffle', shuffle: 'stop' }[mode[k]]; S.send({ t: 'game', p: { plMode: { ...mode, [k]: n } } }); if (n !== 'stop') ls.forEach(d => d.loop && S.up(d.id, { loop: false })) }} /></div>
        {ls.map(d => <div class={`track ${d.play?.on ? 'on' : ''}`} key={d.id}><IBtn i={d.play?.on ? 'Pause' : 'Play'} title={d.play?.on ? 'Pause|Pause' : 'Abspielen (Umschalt: dazumischen)|Play (Shift: mix in)'} onClick={e => (d.play?.on ? act('pause', d.id) : act('play', d.id, { pos: d.play?.pos || 0, solo: !e.shiftKey }))} /><span class="tn" title={d.name}>{d.name}</span><input type="range" min="0" max="1" step="0.01" value={d.vol ?? 0.7} aria-label={t('Lautstärke für alle|Volume for everyone')} title={t('Lautstärke für alle|Volume for everyone')} onChange={e => S.up(d.id, { vol: +e.currentTarget.value })} /><IBtn i="Repeat" s={15} title="Wiederholen|Repeat" on={!!d.loop} onClick={() => S.up(d.id, { loop: !d.loop })} /><MenuBtn><MI i="Layers" onClick={() => act('play', d.id)}>{t('Dazumischen|Mix in')}</MI><TrackMenu d={d} /></MenuBtn></div>)}</section>)}
      {!tr.length && <Empty i="Music">{t('Such dir Stimmungen bei Tabletop Audio aus oder lade eigene Musik hoch. Alle hören sie gleichzeitig.|Pick ambiences from Tabletop Audio or upload your own music. Everyone hears it in sync.')}</Empty>}</>}
    {dlg === 'tta' && <Tta onClose={() => sd(null)} add={addTrack} have={tr} up={() => up(false)} />}
    {dlg === 'lib' && <Lib onClose={() => sd(null)} add={addTrack} />}
  </div>
}
const TrackMenu = ({ d }) => <><MI i="Pencil" onClick={async () => { const n = await ask({ title: 'Umbenennen|Rename', input: true, value: d.name }); if (n) S.up(d.id, { name: n }) }}>{t('Umbenennen|Rename')}</MI><MI i="ListMusic" onClick={async () => { const n = await ask({ title: 'In Playlist verschieben|Move to playlist', input: true, value: d.list, ph: 'z. B. Kampf|e.g. Combat' }); if (n !== null) S.up(d.id, { list: n.trim() }) }}>{t('Playlist …|Playlist …')}</MI><MI i="Zap" onClick={() => S.up(d.id, { sfx: !d.sfx, loop: !!d.sfx })}>{d.sfx ? t('Als Musik verwenden|Use as music') : t('Als Soundeffekt verwenden|Use as sound effect')}</MI><MI i="ArrowUp" onClick={() => S.up(d.id, { sort: (d.sort || 0) - 1.5 })}>{t('Nach oben|Move up')}</MI><MI i="Trash2" danger onClick={() => S.del(d.id)}>{t('Entfernen|Remove')}</MI></>
function Lib({ onClose, add }) { useEffect(() => { if (!assets.value) loadAssets() }, []); const ls = (assets.value || []).filter(a => a.kind === 'audio'); return <Dialog title="Aus der Bibliothek|From library" onClose={onClose}>{ls.map(a => <button type="button" class="li lim" key={a.id} onClick={() => { add({ name: a.name.replace(/\.\w+$/, ''), src: a.id, dur: a.meta.dur }); onClose() }}><Ic n="Music" /><span><b>{a.name}</b><small>{fmt(a.meta.dur)}</small></span></button>)}{!ls.length && <Empty i="Music">{t('Noch keine Audiodateien hochgeladen.|No audio files uploaded yet.')}</Empty>}</Dialog> }

const MOODS = [['', 'Alle|All'], ['fantasy medieval tavern dungeon castle village', 'Fantasy|Fantasy'], ['horror scary cthulhu creepy spooky halloween haunted', 'Horror|Horror'], ['space spaceship alien sci-fi cyberpunk starship', 'Science-Fiction|Sci-fi'], ['modern city urban car office police', 'Modern|Modern'], ['combat battle fight war action', 'Kampf|Combat'], ['peaceful calm quiet nature forest birds', 'Ruhig|Calm'], ['rain storm wind snow ocean sea water', 'Wetter und Wasser|Weather and water']]
function Tta({ onClose, add, have, up }) {
  const [q, sq] = useState(''), [m, sm] = useState(''), [n, sn] = useState(40), [pv, sp] = useState(null)
  useEffect(() => { loadTta().catch(S.fail); if (!assets.value) loadAssets() }, [])
  const files = (assets.value || []).filter(a => a.kind === 'audio'), refs = ttaRefs(have)
  const item = (x, a) => ({ name: x.title, src: a?.id || x.src, dur: a?.meta.dur, ref: x.src, by: 'tta', img: x.img || undefined })
  useEffect(() => { if (!pv) return; const a = new Audio(pv); a.volume = vol.value.master; a.play().catch(e => e.name !== 'AbortError' && S.toast('Tabletop Audio liefert dieses Stück nicht an Tafelrunde aus|Tabletop Audio does not deliver this track to Tafelrunde', 'bad')); return () => { a.pause(); a.src = '' } }, [pv])
  const ls = useMemo(() => { const ws = q.toLowerCase().split(/\s+/).filter(Boolean), ms = m.split(' ').filter(Boolean); return (tta.value?.tracks || []).map(x => ({ x, h: [x.title, x.type, x.text, ...(x.genre || []), ...x.tags].join(' ').toLowerCase() })).filter(({ h }) => ws.every(w => h.includes(w)) && (!ms.length || ms.some(w => h.includes(w)))).map(o => o.x).reverse() }, [tta.value, q, m])
  return <Dialog wide title="Tabletop Audio" onClose={onClose}>
    <p class="hint">{t('Über 300 zehnminütige Klangkulissen von Tim bei |Over 300 ten-minute ambiences by Tim at ')}<a href="https://tabletopaudio.com" target="_blank" rel="noopener noreferrer">tabletopaudio.com</a>{t('. Kostenlos für private Runden (CC BY-NC-ND 4.0).|. Free for private games (CC BY-NC-ND 4.0).')}</p>
    <div class="row ttah"><p class="hint">{t('Spielt ein Stück nicht? Speichere es auf tabletopaudio.com mit „Save“ und lade die Datei hier hoch. Mehrere auf einmal gehen auch, Tafelrunde ordnet sie am Dateinamen zu.|A track does not play? Save it on tabletopaudio.com with “Save” and upload the file here. Several at once work too; Tafelrunde matches them by file name.')}</p><Btn i="Upload" onClick={up}>{t('Dateien hochladen|Upload files')}</Btn></div>
    {uploads.value.map(u => <progress key={u.id} value={u.p} />)}
    <input type="search" autoFocus placeholder={t('Suchen, z. B. tavern, rain, cthulhu|Search, e.g. tavern, rain, cthulhu')} value={q} onInput={e => { sq(e.currentTarget.value); sn(40) }} />
    <div class="chips">{MOODS.map(([k, l]) => <button type="button" key={k} class={`chip ${m === k ? 'on' : ''}`} aria-pressed={m === k} onClick={() => { sm(k); sn(40) }}>{t(l)}</button>)}</div>
    {!tta.value && <p>{t('Liste wird geladen …|Loading list …')}</p>}{tta.value && !tta.value.live && <p class="hint">{t('Die aktuelle Liste ist nicht erreichbar, du siehst die mitgelieferte.|The live list is unavailable, showing the bundled one.')}</p>}
    <div class="tta">{ls.slice(0, n).map(x => { const h = refs.some(o => o.src === x.src), a = files.find(f => ttaMatch(f.name, [x])), u = a ? src(a.id) : x.src; return <div class="ttai" key={x.id}><IBtn i={pv === u ? 'Pause' : 'Headphones'} title="Nur für mich anhören|Preview for me only" onClick={() => sp(pv === u ? null : u)} /><span><b>{x.title}</b><small>{a && <Ic n="HardDrive" s={12} />} {x.tags.slice(0, 7).join(', ')}</small></span>{h ? <Ic n="Check" /> : <><IBtn i="Plus" title="Zur Musik hinzufügen|Add to music" onClick={() => add(item(x, a))} /><IBtn i="Play" title="Für alle abspielen|Play for everyone" onClick={() => { sp(null); const id = add(item(x, a)); act('play', id, { solo: true }) }} /></>}</div> })}</div>
    {ls.length > n && <Btn onClick={() => sn(n + 60)}>{t('Mehr anzeigen|Show more')} ({ls.length - n})</Btn>}{tta.value && !ls.length && <Empty i="SearchX">{t('Nichts gefunden. Die Stichwörter sind englisch.|Nothing found.')}</Empty>}
  </Dialog>
}
