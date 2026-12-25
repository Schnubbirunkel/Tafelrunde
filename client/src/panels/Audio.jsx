import { useEffect, useState } from 'preact/hooks'
import { signal } from '@preact/signals'
import { t } from '../i18n.js'
import * as S from '../store.js'
import { Ic, IBtn, Btn, Dialog, Empty, Field, MenuBtn, MI, Seg, Text, Select, ask, confirmDel } from '../ui.jsx'
import { vol, needClick, unlock, position, fmt, errors, halted } from '../audio.js'
import { kindOf } from '../../../shared/audio.js'
import { MoodAi } from './Ai.jsx'
import { act, canPlay, tracks, AddSounds, addMood, loadMood, waiting, Credit, Fx } from './SoundPick.jsx'

export const KIND = { music: ['Music', 'Musik|Music'], amb: ['CloudRain', 'Ambience|Ambience'], sfx: ['Zap', 'Effekte|Effects'] }
const setVol = (p) => (vol.value = { ...vol.value, ...p })
export const Slider = ({ v, on, l, live }) => <input type="range" min="0" max="1" step="0.01" value={v} aria-label={t(l)} title={t(l)} {...{ [live ? 'onInput' : 'onChange']: e => on(+e.currentTarget.value) }} />
export const LocalVol = () => <div class="lvol"><IBtn i={vol.value.mute ? 'VolumeX' : 'Volume2'} title="Ton für mich an/aus|Mute for me" on={vol.value.mute} onClick={() => setVol({ mute: !vol.value.mute })} /><Slider live v={vol.value.master} l="Lautstärke nur für mich|Volume for me only" on={x => setVol({ master: x, mute: false })} /></div>
function MyVolume() {
  const [o, so] = useState(false)
  return <div class="field"><span class="fl">{t('Lautstärke nur für mich|Volume for me only')}</span><div class="row"><LocalVol /><IBtn i="SlidersHorizontal" title="Musik, Ambience und Effekte einzeln|Music, ambience and effects separately" on={o} onClick={() => so(!o)} /></div>
    {o && Object.entries(KIND).map(([k, [i, l]]) => <label class="row kvol" key={k}><Ic n={i} s={16} /><span>{t(l)}</span><Slider live v={vol.value[k] ?? 1} l={l} on={x => setVol({ [k]: x })} /></label>)}</div>
}
function Prog({ d }) { const [, f] = useState(0); useEffect(() => { const i = setInterval(() => f(x => x + 1), 1000); return () => clearInterval(i) }, []); const p = position(d); return <div class="prog"><input type="range" min="0" max={d.dur || 1} step="1" value={p} disabled={!canPlay() || !d.dur} aria-label={t('Position|Position')} onChange={e => act('play', d.id, { pos: +e.currentTarget.value })} /><small>{fmt(p)} / {fmt(d.dur)}</small></div> }

function Now({ ctl }) {
  const on = S.list('track').filter(x => x.play?.on && kindOf(x) !== 'sfx').sort((a, b) => (kindOf(b) === 'music') - (kindOf(a) === 'music')), mood = on.length ? S.docs.get(S.game.value.mood) : null
  if (!on.length) return null
  return <section class="nows"><div class="row plh"><h3>{mood ? mood.name : t('Läuft gerade|Now playing')}</h3>{ctl && <Btn i="Square" onClick={() => act('stopAll')}>{t('Alles stoppen|Stop all')}</Btn>}</div>
    {on.map(d => <div class="now" key={d.id}><Ic n={KIND[kindOf(d)][0]} /><div><b>{d.name}</b><small>{errors.value[d.id] ? <span class="err">{t('Lässt sich nicht abspielen|Cannot be played')}</span> : halted.value[d.id] ? <span class="err">{t('YouTube hat dieses Video angehalten. Blende unten im Klang-Menü das YouTube-Bild ein und klick darauf, damit es weiterläuft.|YouTube has paused this video. Show the YouTube picture in the sound menu at the bottom and click it to continue.')}</span> : <Credit c={d.credit} />}</small>{!errors.value[d.id] && kindOf(d) === 'music' && <Prog d={d} />}</div>{ctl && kindOf(d) === 'amb' && <Slider v={d.vol ?? 0.5} l="Lautstärke für alle|Volume for everyone" on={v => S.up(d.id, { vol: v })} />}{ctl && <IBtn i="Square" title="Stoppen|Stop" onClick={() => act('stop', d.id)} />}</div>)}</section>
}

const rename = async (d) => { const n = await ask({ title: 'Umbenennen|Rename', input: true, value: d.name }); if (n) S.up(d.id, { name: n }) }
const move = (ls, d, k) => { const a = ls.filter(x => x !== d); a.splice(Math.max(0, ls.indexOf(d) + k), 0, d); a.forEach((x, i) => x.sort !== i && S.up(x.id, { sort: i })) }
const TrackMenu = ({ d, ls }) => { const k = kindOf(d); return <><MI i="Pencil" onClick={() => rename(d)}>{t('Umbenennen|Rename')}</MI>
  {k === 'music' && <><MI i="Layers" onClick={() => act('play', d.id)}>{t('Zur laufenden Musik dazumischen|Mix into the running music')}</MI><MI i="ListMusic" onClick={async () => { const n = await ask({ title: 'In Playlist verschieben|Move to playlist', input: true, value: d.list, ph: 'z. B. Kampf|e.g. Combat' }); if (n !== null) S.up(d.id, { list: n.trim() }) }}>{t('Playlist …|Playlist …')}</MI></>}
  <MI i="ArrowUp" onClick={() => move(ls, d, -1)}>{t('Nach oben|Move up')}</MI><MI i="ArrowDown" onClick={() => move(ls, d, 1)}>{t('Nach unten|Move down')}</MI>
  {Object.entries(KIND).filter(([x]) => x !== k && !(x === 'sfx' && /^yt:/.test(d.src))).map(([x, [i, l]]) => <MI key={x} i={i} onClick={() => { act('stop', d.id); S.up(d.id, { kind: x, loop: x !== 'sfx' }) }}>{t('Verschieben nach: {k}|Move to: {k}', { k: t(l) })}</MI>)}
  <MI i="Trash2" danger onClick={() => S.del(d.id)}>{t('Entfernen|Remove')}</MI></> }
const Track = ({ d, ls }) => <div class={`track ${d.play?.on ? 'on' : ''}`}><IBtn i={d.play?.on ? 'Pause' : 'Play'} title={d.play?.on ? 'Pause|Pause' : 'Abspielen|Play'} onClick={() => (d.play?.on ? act(kindOf(d) === 'amb' ? 'stop' : 'pause', d.id) : act('play', d.id, { pos: d.play?.pos || 0, solo: true }))} /><span class="tn" title={d.name}>{d.name}</span>{kindOf(d) === 'music' && !d.play?.on && tracks('music').some(x => x.play?.on) && <IBtn i="Layers" s={15} title="Dazumischen, die andere Musik läuft weiter|Mix in, the other music keeps playing" onClick={() => act('play', d.id)} />}<Slider v={d.vol ?? 0.7} l="Lautstärke für alle|Volume for everyone" on={v => S.up(d.id, { vol: v })} /><IBtn i="Repeat" s={15} title="Wiederholen|Repeat" on={!!d.loop} onClick={() => S.up(d.id, { loop: !d.loop })} /><MenuBtn><TrackMenu d={d} ls={ls} /></MenuBtn></div>

function MusicTab() {
  const mu = tracks('music'), mode = S.game.value.plMode || {}, groups = new Map(); mu.forEach(x => { const k = x.list || ''; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(x) })
  const next = (k, ls) => { const n = { undefined: 'next', stop: 'next', next: 'shuffle', shuffle: 'stop' }[mode[k]]; S.send({ t: 'game', p: { plMode: { ...mode, [k]: n } } }); if (n !== 'stop') ls.forEach(d => d.loop && S.up(d.id, { loop: false })) }
  return <><AddSounds kind="music" />
    {[...groups].sort(([a], [b]) => a.localeCompare(b)).map(([k, ls]) => <section key={k}>{(groups.size > 1 || k || ls.length > 1) && <div class="row plh"><h3>{k || t('Ohne Playlist|No playlist')}</h3>{S.isGm() && <IBtn i={{ next: 'ListOrdered', shuffle: 'Shuffle' }[mode[k]] || 'CircleStop'} s={16} title={{ next: 'Nach einem Stück: nächstes|After a track: next', shuffle: 'Nach einem Stück: zufällig|After a track: shuffle' }[mode[k]] || 'Nach einem Stück: Stopp|After a track: stop'} onClick={() => next(k, ls)} />}</div>}{ls.map(d => <Track key={d.id} d={d} ls={ls} />)}</section>)}
    {!mu.length && <Empty i="Music">{t('Hol dir Hintergrundmusik aus der Bibliothek, von YouTube oder lade eigene MP3s hoch. Es läuft immer ein Stück, Ambience und Effekte kommen dazu.|Get background music from the library, from YouTube or upload your own MP3s. One piece plays at a time, ambience and effects are added on top.')}</Empty>}</>
}
function AmbTab() { const ls = tracks('amb'); return <><AddSounds kind="amb" />{ls.map(d => <Track key={d.id} d={d} ls={ls} />)}{!ls.length && <Empty i="CloudRain">{t('Regen, Höhle, Taverne: Ambience läuft in Schleife neben der Musik, auch mehrere übereinander.|Rain, cave, tavern: ambience loops next to the music, several at once if you like.')}</Empty>}</> }
function FxTab() {
  const m = S.docs.get(S.game.value.mood), first = new Set((m?.items || []).map(i => i.id)), all = tracks('sfx'), ls = [...all.filter(d => first.has(d.id)), ...all.filter(d => !first.has(d.id))]
  return <><AddSounds kind="sfx" />{!!ls.length && <div class="row end"><Btn i="Square" onClick={() => act('sfxStop')}>{t('Effekte stoppen|Stop effects')}</Btn></div>}{ls.map(d => <div class="track" key={d.id}><Fx d={d} hot={first.has(d.id)} /><i class="sp" /><Slider v={d.vol ?? 0.7} l="Lautstärke für alle|Volume for everyone" on={v => S.up(d.id, { vol: v })} /><MenuBtn><TrackMenu d={d} ls={all} /></MenuBtn></div>)}
    {!ls.length && <Empty i="Zap">{t('Türknarren, Donner, Schrei: Effekte spielst du hier per Knopf über alles andere.|Creaking door, thunder, scream: play effects over everything from here.')}</Empty>}</>
}

const count = (m) => { const n = { music: 0, amb: 0, sfx: 0 }; (m.items || []).forEach(i => { const d = S.docs.get(i.id); if (d) n[kindOf(d)]++ }); return n }
function MoodTab() {
  const [ed, se] = useState(null), [ai, sa] = useState(false), ms = S.list('mood').sort(S.cmp), running = S.list('track').filter(d => d.play?.on), cur = running.length && S.game.value.mood
  const create = async (items) => { const n = await ask({ title: 'Name der Klangszene|Name of the sound scene', input: true, ph: 'z. B. Tropfsteinhöhle|e.g. Dripstone cave', ok: 'Anlegen|Create' }); if (n?.trim()) se(addMood(n.trim(), items)) }
  return <><div class="addb"><Btn i="Plus" onClick={() => create([])}>{t('Neue Klangszene|New sound scene')}</Btn>{S.isGm() && S.user.value.ai && <Btn i="WandSparkles" onClick={() => sa(true)}>{t('Mit KI zusammenstellen|Put together with AI')}</Btn>}{!!running.length && <Btn i="Save" onClick={() => create(running.map(d => ({ id: d.id, vol: d.vol })))}>{t('Aus dem, was läuft|From what is playing')}</Btn>}</div>
    {ms.map(m => { const n = count(m), on = cur === m.id; return <div class={`mood ${on ? 'on' : ''}`} key={m.id}><button type="button" class="moodp" title={t(on ? 'Alles stoppen|Stop all' : 'Alles zusammen starten|Start everything together')} aria-pressed={on} onClick={() => (on ? act('stopAll') : act('mood', m.id))}><Ic n={on ? 'Square' : 'Play'} s={22} /><span><b>{m.name}</b><small>{Object.keys(KIND).filter(k => n[k]).map(k => <span key={k} title={t(KIND[k][1])}><Ic n={KIND[k][0]} s={13} /> {n[k]}</span>)}<Missing m={m} />{!m.items?.length && !m.wait && t('Noch leer|Still empty')}</small></span></button><IBtn i="Pencil" title="Bearbeiten|Edit" onClick={() => se(m.id)} /><MenuBtn><MI i="Copy" onClick={() => addMood(m.name + ' 2', m.items || [])}>{t('Kopieren|Duplicate')}</MI><MI i="ArrowUp" onClick={() => move(ms, m, -1)}>{t('Nach oben|Move up')}</MI><MI i="ArrowDown" onClick={() => move(ms, m, 1)}>{t('Nach unten|Move down')}</MI><MI i="Trash2" danger onClick={async () => { if (await confirmDel(m.name)) S.del(m.id) }}>{t('Löschen|Delete')}</MI></MenuBtn></div> })}
    {!ms.length && <Empty i="Clapperboard">{t('Bereite einen Ort vor: Musik, Ambience und Effekte unter einem Knopf. Am Spielabend drückst du nur noch auf Play.|Prepare a location: music, ambience and effects under one button. On game night you just press play.')}</Empty>}
    {ai && <MoodAi onClose={() => sa(false)} onEdit={id => { sa(false); se(id) }} />}
    {ed && S.docs.has(ed) && <MoodEdit m={S.docs.get(ed)} onClose={() => se(null)} />}</>
}
const Missing = ({ m }) => { const w = waiting(m), n = w.filter(x => x.state === true).length; return !w.length ? null : n ? <span class="wait"><Ic n="LoaderCircle" s={13} /> {t('Lädt noch: {n}|Loading: {n}', { n })}</span> : <span class="err">{t('Fehlt noch: {n}|Missing: {n}', { n: w.length })}</span> }
/** A sound of the scene that is not on the server yet. */
const Wait = ({ m, w }) => <div class="track"><span class="tn" title={w.name}>{w.name}<small class={w.state === true ? '' : 'err'}>{w.state === true ? t('Wird geladen …|Loading …') : t(w.state || 'Noch nicht geladen|Not loaded yet')}</small></span>{w.state === true ? <Ic n="LoaderCircle" s={16} class="spin" /> : <IBtn i="RefreshCw" title="Noch einmal laden|Load again" onClick={() => loadMood(m.id)} />}<IBtn i="X" title="Aus der Szene nehmen|Remove from scene" onClick={() => { const r = (S.docs.get(m.id).wait || []).filter(x => x.src !== w.src); S.up(m.id, { wait: r.length ? r : null }) }} /></div>
function MoodEdit({ m, onClose }) {
  S.list('mood'); const get = () => S.docs.get(m.id)?.items || [], put = (items) => S.up(m.id, { items }), add = (id) => { if (!get().some(i => i.id === id)) put([...get(), { id, vol: S.docs.get(id)?.vol }]) }
  return <Dialog wide title={m.name} onClose={onClose}><Field l="Name|Name"><Text v={m.name} on={x => x.trim() && S.up(m.id, { name: x.trim() })} /></Field>
    {Object.entries(KIND).map(([k, [ic, l]]) => { const its = (m.items || []).map(i => [S.docs.get(i.id), i]).filter(([d]) => d && kindOf(d) === k), rest = tracks(k).filter(d => !its.some(([x]) => x.id === d.id)); return <section class="moods" key={k}><h3><Ic n={ic} /> {t(l)}</h3>
      {its.map(([d, i]) => <div class="track" key={d.id}><span class="tn" title={d.name}>{d.name}</span>{k !== 'sfx' && <Slider v={i.vol ?? d.vol ?? 0.7} l="Lautstärke in dieser Szene|Volume in this scene" on={v => put(get().map(x => (x.id === d.id ? { ...x, vol: v } : x)))} />}<IBtn i="X" title="Aus der Szene nehmen|Remove from scene" onClick={() => put(get().filter(x => x.id !== d.id))} /></div>)}
      {waiting(m).filter(w => w.kind === k).map(w => <Wait key={w.src} m={m} w={w} />)}
      {k === 'music' && its.length > 1 && <p class="hint">{t('Die Stücke laufen nacheinander und beginnen dann von vorn.|The pieces play one after another, then start over.')}</p>}
      <div class="row addr">{!!rest.length && <Select v="" on={add} aria-label={t('Vorhandenes hinzufügen|Add existing')} opts={[['', 'Vorhandenes hinzufügen …|Add existing …'], ...rest.map(d => [d.id, d.name.replace(/\|/g, '/')])]} />}<AddSounds kind={k} onAdd={add} /></div></section> })}
    <div class="row end"><Btn i="Play" onClick={() => act('mood', m.id)}>{t('Für alle starten|Start for everyone')}</Btn><Btn kind="pri" onClick={onClose}>{t('Fertig|Done')}</Btn></div></Dialog>
}

const tab = signal('mood'), TABS = [['mood', 'Szenen|Scenes', MoodTab], ['music', 'Musik|Music', MusicTab], ['amb', 'Ambience|Ambience', AmbTab], ['sfx', 'Effekte|Effects', FxTab]]
export function AudioPanel() {
  const ctl = canPlay(), T = TABS.find(x => x[0] === tab.value)[2]
  return <div class="panel audio">
    {needClick.value && <Btn i="Volume2" kind="pri" onClick={unlock}>{t('Ton einschalten|Turn on sound')}</Btn>}
    <MyVolume /><Now ctl={ctl} />
    {ctl ? <><Seg label="Bereich|Section" v={tab.value} on={k => (tab.value = k)} opts={TABS.map(x => x.slice(0, 2))} /><T /></> : !S.list('track').some(x => x.play?.on) && <p class="hint">{t('Gerade läuft nichts.|Nothing is playing.')}</p>}
  </div>
}
