import { SoundMix } from '../panels/SoundMix.jsx'
import { useEffect, useRef, useState } from 'preact/hooks'
import { t } from '../i18n.js'
import * as S from '../store.js'
import { Ic, IBtn, Btn, Seg } from '../ui.jsx'
import { rolling, sendChat } from '../panels/Chat.jsx'
import { diceSet } from './DiceSkins.jsx'
import { KitButtons } from './DiceKit.jsx'
import { knock, readyKnock } from '../audio.js'
import { busy } from '../glass.js'

const SHAPE = { 4: 'M12 3 22 20H2z', 6: 'M4 4h16v16H4z', 8: 'M12 2l9 10-9 10-9-10z', 10: 'M12 2l10 8-3 7-7 5-7-5-3-7z', 12: 'M12 2l9.500 7-3.600 11H6.100L2.500 9z', 20: 'M12 1.500l9 5.200v10.600l-9 5.200-9-5.200V6.700z', '%': 'M12 2a10 10 0 100 20 10 10 0 000-20z' }
const Die = ({ d }) => <svg viewBox="0 0 24 24" width="34" height="34" aria-hidden="true"><path d={SHAPE[d]} fill="currentColor" fill-opacity=".16" stroke="currentColor" stroke-width="1.500" stroke-linejoin="round" /><text x="12" y={d === 4 ? 17.5 : 15.6} text-anchor="middle" font-size={d === '%' ? 9 : 8.5} font-weight="700" fill="currentColor">{d === '%' ? '%' : d}</text></svg>
export function DiceTray() {
  const [p, sp] = useState({}), [mod, sm] = useState(0), [adv, sa] = useState(0), [vis, sv] = useState('all'), [open, so] = useState(false)
  const n = Object.values(p).reduce((a, b) => a + b, 0), add = (d, k) => sp(o => ({ ...o, [d]: Math.max(0, Math.min(40, (o[d] || 0) + k)) }))
  const pre = { all: '/r', gm: '/gr', blind: '/blind', self: '/sr' }[vis]
  const roll = (single) => {
    const q = single ? { [single]: 1 } : p, e = Object.entries(q).filter(([, k]) => k).map(([d, k]) => (d === '20' && k === 1 && adv ? (adv > 0 ? '2d20kh1' : '2d20kl1') : `${k}d${d}`)).join('+') || (adv ? (adv > 0 ? '2d20kh1' : '2d20kl1') : ''); if (!e) return
    sendChat(`${pre} ${e}${mod ? (mod > 0 ? '+' : '') + mod : ''}`); if (!single) sp({})
  }
  return <div class={`tray ${open ? 'open' : ''}`}>
    {open && <div class="tray-x"><Seg label="Wer sieht den Wurf?|Who sees the roll?" v={vis} on={sv} opts={[['all', 'Alle|Everyone'], ['gm', 'Nur SL|GM only'], ['blind', 'Blind|Blind'], ['self', 'Nur ich|Only me']]} /><Seg label="W20|d20" v={adv} on={sa} opts={[[-1, 'Nachteil|Disadvantage'], [0, 'Normal|Normal'], [1, 'Vorteil|Advantage']]} /><div class="row"><span>{t('Modifikator|Modifier')}</span><IBtn i="Minus" title="Kleiner|Less" onClick={() => sm(mod - 1)} /><b class="modv">{mod > 0 ? '+' : ''}{mod}</b><IBtn i="Plus" title="Größer|More" onClick={() => sm(mod + 1)} /></div><Btn i="Palette" onClick={() => S.emit('open', { type: 'dice' })}>{t('Aussehen und Klang der Würfel|Look and sound of the dice')}</Btn></div>}
    <div class="dice">{[4, 6, 8, 10, 12, 20, '%'].map(d => <button type="button" key={d} class="die" title={t('Klick: hinzufügen. Rechtsklick: entfernen. Doppelklick: sofort würfeln|Click: add. Right-click: remove. Double-click: roll now')} aria-label={t('W{d} hinzufügen|Add d{d}', { d })} onClick={() => add(d, 1)} onContextMenu={e => { e.preventDefault(); add(d, -1) }} onDblClick={() => { sp({}); roll(d) }}><Die d={d} />{p[d] > 0 && <b>{p[d]}</b>}</button>)}
      <i class="dsep" /><KitButtons pre={pre} mod={mod} />
      <button type="button" class="btn pri rollb" disabled={!n && !adv} onClick={() => roll()}>{t('Würfeln|Roll')}{vis !== 'all' && <Ic n="EyeOff" s={14} />}</button>{n > 0 && <IBtn i="X" title="Auswahl leeren|Clear" onClick={() => sp({})} />}<IBtn i="SlidersHorizontal" title="Modifikator, Vorteil, verdeckt|Modifier, advantage, hidden" on={open || !!(mod || adv || vis !== 'all')} onClick={() => so(!open)} /><i class="dsep" /><SoundMix /></div>
  </div>
}
export function DiceStage() {
  const host = useRef()
  useEffect(() => {
    let box, dead, load
    const ready = async () => { load ||= import('./dice3d.js'); const M = await load; if (!dead && !box) { box = new M.DiceBox(host.current); box.onBusy = b => { S.dicing.value = b; busy('dice', b) } } return M }
    // load and compile while nothing else happens, not in the middle of the first throw
    const idle = setTimeout(() => (window.requestIdleCallback || setTimeout)(() => { if (!dead && S.user.value?.settings?.dice3d !== false) ready().catch(() => { load = null }) }), 1500)
    const throwDice = (M, ds, dice, mine) => { readyKnock(); return box.roll(ds.filter(M.canShow), { color: dice?.color || mine, style: dice?.style, dye: dice?.dye, system: S.game.value?.system, onHit: knock }) }
    const offTry = S.on('tryDice', async () => { try { const M = await ready(); if (!dead) await throwDice(M, [4, 6, 8, 10, 12, 20].map(s => ({ s, v: 1 + Math.floor(Math.random() * s) })), diceSet(), S.user.value?.settings?.color) } catch (e) { console.warn('3D dice unavailable', e); S.toast('Dieses Gerät kann keine 3D-Würfel zeigen|This device cannot show 3D dice', 'bad') } })
    const off = S.on('chat', async m => {
      if (Date.now() + S.offset.value - m.ts > 8000 || S.user.value?.settings?.dice3d === false || document.hidden) return
      const ds = m.check?.dice || m.rolls?.flatMap(r => r.dice) || []; if (!ds.length || (m.blind && !S.isGm())) return
      const mem = S.members.value.find(x => x.id === m.uid)
      rolling.value = new Set([...rolling.value, m.id]); const done = () => { const s = new Set(rolling.value); s.delete(m.id); rolling.value = s }; const guard = setTimeout(done, 7000)
      try { const M = await ready(); if (dead) return; await throwDice(M, ds, mem?.dice, mem?.color) } catch (e) { console.warn('3D dice unavailable', e) }
      clearTimeout(guard); done()
    })
    return () => { dead = true; clearTimeout(idle); off(); offTry(); box?.destroy() }
  }, [])
  return <div class="stage" ref={host} aria-hidden="true" />
}
