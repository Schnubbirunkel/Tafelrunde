// The sound menu in the bar at the bottom: start scenes and set volumes without opening the panel.
import { useEffect, useRef, useState } from 'preact/hooks'
import { signal, computed, effect } from '@preact/signals'
import { t } from '../i18n.js'
import * as S from '../store.js'
import { Ic, IBtn, Btn } from '../ui.jsx'
import { errors, halted, ytId } from '../audio.js'
import { kindOf } from '../../../shared/audio.js'
import { KIND, LocalVol, Slider } from './Audio.jsx'
import { act, canPlay, tracks, Fx } from './SoundPick.jsx'

/* What the menu lists: everything that has played since the last scene was started, and that scene's own sounds. Stopping leaves a sound in the list. */
const shelf = signal({ game: null, mood: null, ids: [] }), room = computed(() => S.game.value?.id), scene = computed(() => S.game.value?.mood || null)
const keep = (v) => { shelf.value = v; try { localStorage.setItem('shelf:' + v.game, JSON.stringify(v)) } catch {} }
effect(() => {
  const game = room.value, now = scene.value, on = S.list('track').filter(d => d.play?.on && kindOf(d) !== 'sfx').map(d => d.id), items = (S.list('mood').find(m => m.id === now)?.items || []).map(i => i.id); if (!game) return
  let v = shelf.peek(); if (v.game !== game) { v = { game, mood: null, ids: [] }; try { v = { ...v, ...JSON.parse(localStorage.getItem('shelf:' + game)) } } catch {} }
  const fresh = now && now !== v.mood, ids = [...new Set([...(fresh ? items : v.ids), ...on])]
  if (fresh || v.game !== shelf.peek().game || ids.length !== v.ids.length) keep({ game, mood: now || v.mood, ids })
})

export function SoundMix() {
  const [open, so] = useState(false), [pic, sp] = useState(false), box = useRef(), order = Object.keys(KIND)
  useEffect(() => {
    if (!open) return
    const out = (e) => { if (!box.current?.contains(e.target)) so(false) }, key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); so(false) } }
    addEventListener('pointerdown', out, true); addEventListener('keydown', key, true); return () => { removeEventListener('pointerdown', out, true); removeEventListener('keydown', key, true) }
  }, [open])
  const ctl = canPlay(), on = S.list('track').filter(d => d.play?.on && kindOf(d) !== 'sfx').sort((a, b) => order.indexOf(kindOf(a)) - order.indexOf(kindOf(b))), moods = ctl ? S.list('mood').sort(S.cmp) : [], cur = on.length ? S.game.value.mood : null
  const all = ctl ? S.list('track').filter(d => kindOf(d) !== 'sfx' && (d.play?.on || shelf.value.ids.includes(d.id))).sort((a, b) => order.indexOf(kindOf(a)) - order.indexOf(kindOf(b)) || shelf.value.ids.indexOf(a.id) - shelf.value.ids.indexOf(b.id)) : on
  const first = new Set((S.docs.get(shelf.value.mood)?.items || []).map(i => i.id)), fx = ctl ? tracks('sfx') : [], mine = fx.filter(d => first.has(d.id)), rest = fx.filter(d => !first.has(d.id))
  const tube = on.filter(d => ytId(d.src)), stuck = tube.some(d => halted.value[d.id]), show = open && pic && tube.length > 0
  return <div class="mixw" ref={box}><IBtn i="Music" title="Klangszenen und Lautstärke|Sound scenes and volume" on={open || on.length > 0} aria-expanded={open} onClick={() => so(!open)} />
    <div id="yt" class={show ? 'show' : ''} inert={!show} />
    {open && <div class="mix" role="group" aria-label={t('Klangszenen und Lautstärke|Sound scenes and volume')}>
      {ctl && <section><h3>{t('Klangszenen|Sound scenes')}</h3>{moods.length ? <div class="mixs">{moods.map(m => { const x = cur === m.id; return <button type="button" key={m.id} class={`btn sm ${x ? 'on' : ''}`} aria-pressed={x} title={x ? t('Alles stoppen|Stop all') : t('Alles zusammen starten|Start everything together')} onClick={() => (x ? act('stopAll') : act('mood', m.id))}><Ic n={x ? 'Square' : 'Play'} s={14} /><span>{m.name}</span></button> })}</div> : <p class="hint">{t('Klangszenen legst du rechts unter „Musik und Geräusche“ an.|Create sound scenes on the right under “Music and sounds”.')}</p>}</section>}
      {!!fx.length && <section><div class="row plh"><h3>{t('Effekte|Effects')}</h3><IBtn i="Square" s={15} title="Effekte stoppen|Stop effects" onClick={() => act('sfxStop')} /></div>
        {!!mine.length && <div class="mixs">{mine.map(d => <Fx key={d.id} d={d} hot />)}</div>}{!!mine.length && !!rest.length && <h4>{t('Weitere|More')}</h4>}{!!rest.length && <div class="mixs">{rest.map(d => <Fx key={d.id} d={d} />)}</div>}</section>}
      <section><div class="row plh"><h3>{t('Musik und Ambience|Music and ambience')}</h3>{ctl && on.length > 0 && <Btn i="Square" onClick={() => act('stopAll')}>{t('Alles stoppen|Stop all')}</Btn>}</div>
        {all.map(d => <div class={`mixt ${d.play?.on ? '' : 'off'}`} key={d.id}><Ic n={KIND[kindOf(d)][0]} s={16} /><span class={errors.value[d.id] ? 'err' : ''} title={errors.value[d.id] ? t('Lässt sich nicht abspielen|Cannot be played') : d.name}>{d.name}</span>{ctl && <><Slider v={d.vol ?? 0.7} l="Lautstärke für alle|Volume for everyone" on={v => S.up(d.id, { vol: v })} />{!d.play?.on && <IBtn i="X" s={15} title="Aus dieser Liste nehmen|Remove from this list" onClick={() => keep({ ...shelf.value, ids: shelf.value.ids.filter(x => x !== d.id) })} />}<IBtn i={d.play?.on ? 'Square' : 'Play'} s={15} title={d.play?.on ? 'Stoppen|Stop' : 'Abspielen|Play'} onClick={() => act(d.play?.on ? 'stop' : 'play', d.id, d.play?.on ? {} : { pos: d.play?.pos || 0, solo: true })} /></>}</div>)}
        {!all.length && <p class="hint">{t('Gerade läuft nichts.|Nothing is playing.')}</p>}
        {stuck && <p class="err">{t('YouTube hat das Video angehalten. Blende das Bild ein und klick darauf.|YouTube has paused the video. Show the picture and click it.')}</p>}
        {!!tube.length && <Btn i={pic ? 'EyeOff' : 'Eye'} aria-pressed={pic} onClick={() => sp(!pic)}>{pic ? t('YouTube-Bild ausblenden|Hide YouTube picture') : t('YouTube-Bild einblenden|Show YouTube picture')}</Btn>}</section>
      <section><h3>{t('Lautstärke nur für mich|Volume for me only')}</h3><LocalVol /></section>
    </div>}</div>
}
