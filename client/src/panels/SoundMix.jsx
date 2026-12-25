// The sound menu in the bar at the bottom: start scenes and set volumes without opening the panel.
import { useEffect, useRef, useState } from 'preact/hooks'
import { t } from '../i18n.js'
import * as S from '../store.js'
import { Ic, IBtn, Btn } from '../ui.jsx'
import { errors } from '../audio.js'
import { kindOf } from '../../../shared/audio.js'
import { KIND, LocalVol, Slider } from './Audio.jsx'
import { act, canPlay } from './SoundPick.jsx'

export function SoundMix() {
  const [open, so] = useState(false), box = useRef(), order = Object.keys(KIND)
  useEffect(() => {
    if (!open) return
    const out = (e) => { if (!box.current?.contains(e.target)) so(false) }, key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); so(false) } }
    addEventListener('pointerdown', out, true); addEventListener('keydown', key, true); return () => { removeEventListener('pointerdown', out, true); removeEventListener('keydown', key, true) }
  }, [open])
  const ctl = canPlay(), on = S.list('track').filter(d => d.play?.on && kindOf(d) !== 'sfx').sort((a, b) => order.indexOf(kindOf(a)) - order.indexOf(kindOf(b))), moods = ctl ? S.list('mood').sort(S.cmp) : [], cur = on.length ? S.game.value.mood : null
  return <div class="mixw" ref={box}><IBtn i="Music" title="Klangszenen und Lautstärke|Sound scenes and volume" on={open || on.length > 0} aria-expanded={open} onClick={() => so(!open)} />
    {open && <div class="mix" role="group" aria-label={t('Klangszenen und Lautstärke|Sound scenes and volume')}>
      {ctl && <section><h3>{t('Klangszenen|Sound scenes')}</h3>{moods.length ? <div class="mixs">{moods.map(m => { const x = cur === m.id; return <button type="button" key={m.id} class={`btn sm ${x ? 'on' : ''}`} aria-pressed={x} title={x ? t('Alles stoppen|Stop all') : t('Alles zusammen starten|Start everything together')} onClick={() => (x ? act('stopAll') : act('mood', m.id))}><Ic n={x ? 'Square' : 'Play'} s={14} /><span>{m.name}</span></button> })}</div> : <p class="hint">{t('Klangszenen legst du rechts unter „Musik und Geräusche“ an.|Create sound scenes on the right under “Music and sounds”.')}</p>}</section>}
      <section><div class="row plh"><h3>{t('Läuft gerade|Now playing')}</h3>{ctl && on.length > 0 && <Btn i="Square" onClick={() => act('stopAll')}>{t('Alles stoppen|Stop all')}</Btn>}</div>
        {on.map(d => <div class="mixt" key={d.id}><Ic n={KIND[kindOf(d)][0]} s={16} /><span class={errors.value[d.id] ? 'err' : ''} title={errors.value[d.id] ? t('Lässt sich nicht abspielen|Cannot be played') : d.name}>{d.name}</span>{ctl && <><Slider v={d.vol ?? 0.7} l="Lautstärke für alle|Volume for everyone" on={v => S.up(d.id, { vol: v })} /><IBtn i="Square" s={15} title="Stoppen|Stop" onClick={() => act('stop', d.id)} /></>}</div>)}
        {!on.length && <p class="hint">{t('Gerade läuft nichts.|Nothing is playing.')}</p>}</section>
      <section><h3>{t('Lautstärke nur für mich|Volume for me only')}</h3><LocalVol /></section>
    </div>}</div>
}
