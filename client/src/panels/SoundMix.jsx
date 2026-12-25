// The sound menu in the bar at the bottom: start scenes and set volumes without opening the panel.
import { useEffect, useRef, useState } from 'preact/hooks'
import { t } from '../i18n.js'
import * as S from '../store.js'
import { Ic, IBtn, Btn } from '../ui.jsx'
import { errors, halted, ytId } from '../audio.js'
import { kindOf } from '../../../shared/audio.js'
import { KIND, LocalVol, Slider } from './Audio.jsx'
import { act, canPlay, tracks, Fx } from './SoundPick.jsx'

export function SoundMix() {
  const [open, so] = useState(false), [pic, sp] = useState(false), box = useRef(), order = Object.keys(KIND)
  useEffect(() => {
    if (!open) return
    const out = (e) => { if (!box.current?.contains(e.target)) so(false) }, key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); so(false) } }
    addEventListener('pointerdown', out, true); addEventListener('keydown', key, true); return () => { removeEventListener('pointerdown', out, true); removeEventListener('keydown', key, true) }
  }, [open])
  const ctl = canPlay(), on = S.list('track').filter(d => d.play?.on && kindOf(d) !== 'sfx').sort((a, b) => order.indexOf(kindOf(a)) - order.indexOf(kindOf(b))), moods = ctl ? S.list('mood').sort(S.cmp) : [], cur = on.length ? S.game.value.mood : null
  const first = new Set((S.docs.get(S.game.value.mood)?.items || []).map(i => i.id)), fx = ctl ? tracks('sfx') : [], mine = fx.filter(d => first.has(d.id)), rest = fx.filter(d => !first.has(d.id))
  const tube = on.filter(d => ytId(d.src)), stuck = tube.some(d => halted.value[d.id]), show = open && pic && tube.length > 0
  return <div class="mixw" ref={box}><IBtn i="Music" title="Klangszenen und Lautstärke|Sound scenes and volume" on={open || on.length > 0} aria-expanded={open} onClick={() => so(!open)} />
    <div id="yt" class={show ? 'show' : ''} inert={!show} />
    {open && <div class="mix" role="group" aria-label={t('Klangszenen und Lautstärke|Sound scenes and volume')}>
      {ctl && <section><h3>{t('Klangszenen|Sound scenes')}</h3>{moods.length ? <div class="mixs">{moods.map(m => { const x = cur === m.id; return <button type="button" key={m.id} class={`btn sm ${x ? 'on' : ''}`} aria-pressed={x} title={x ? t('Alles stoppen|Stop all') : t('Alles zusammen starten|Start everything together')} onClick={() => (x ? act('stopAll') : act('mood', m.id))}><Ic n={x ? 'Square' : 'Play'} s={14} /><span>{m.name}</span></button> })}</div> : <p class="hint">{t('Klangszenen legst du rechts unter „Musik und Geräusche“ an.|Create sound scenes on the right under “Music and sounds”.')}</p>}</section>}
      {!!fx.length && <section><div class="row plh"><h3>{t('Effekte|Effects')}</h3><IBtn i="Square" s={15} title="Effekte stoppen|Stop effects" onClick={() => act('sfxStop')} /></div>
        {!!mine.length && <div class="mixs">{mine.map(d => <Fx key={d.id} d={d} hot />)}</div>}{!!mine.length && !!rest.length && <h4>{t('Weitere|More')}</h4>}{!!rest.length && <div class="mixs">{rest.map(d => <Fx key={d.id} d={d} />)}</div>}</section>}
      <section><div class="row plh"><h3>{t('Läuft gerade|Now playing')}</h3>{ctl && on.length > 0 && <Btn i="Square" onClick={() => act('stopAll')}>{t('Alles stoppen|Stop all')}</Btn>}</div>
        {on.map(d => <div class="mixt" key={d.id}><Ic n={KIND[kindOf(d)][0]} s={16} /><span class={errors.value[d.id] ? 'err' : ''} title={errors.value[d.id] ? t('Lässt sich nicht abspielen|Cannot be played') : d.name}>{d.name}</span>{ctl && <><Slider v={d.vol ?? 0.7} l="Lautstärke für alle|Volume for everyone" on={v => S.up(d.id, { vol: v })} /><IBtn i="Square" s={15} title="Stoppen|Stop" onClick={() => act('stop', d.id)} /></>}</div>)}
        {!on.length && <p class="hint">{t('Gerade läuft nichts.|Nothing is playing.')}</p>}
        {stuck && <p class="err">{t('YouTube hat das Video angehalten. Blende das Bild ein und klick darauf.|YouTube has paused the video. Show the picture and click it.')}</p>}
        {!!tube.length && <Btn i={pic ? 'EyeOff' : 'Eye'} aria-pressed={pic} onClick={() => sp(!pic)}>{pic ? t('YouTube-Bild ausblenden|Hide YouTube picture') : t('YouTube-Bild einblenden|Show YouTube picture')}</Btn>}</section>
      <section><h3>{t('Lautstärke nur für mich|Volume for me only')}</h3><LocalVol /></section>
    </div>}</div>
}
