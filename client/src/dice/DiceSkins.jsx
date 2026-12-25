import { useEffect, useState } from 'preact/hooks'
import { t } from '../i18n.js'
import * as S from '../store.js'
import { api } from '../api.js'
import { Win, Btn, Check, Color, Field, Select } from '../ui.jsx'
import { SYSTEMS } from '../../../shared/systems.js'
import { vol } from '../audio.js'
import { THROWS } from './knock.js'
import { SKINS, skinFor } from './skins.js'

/** My own dice setting: { style, color, dye }. No style: the look follows the game's system. */
export const diceSet = () => S.user.value?.settings?.dice || {}
let last = Promise.resolve() // pictures are drawn one after the other, so the page stays responsive

/** Picture of dice in one look, drawn with the same code as the real ones. */
function Portrait({ skin, color, kinds, w, h }) {
  const [url, su] = useState('')
  useEffect(() => { let off; const wait = setTimeout(() => { last = last.then(async () => { if (off) return; const { portrait } = await import('./dice3d.js'), u = await portrait(skin, color, kinds, w, h); if (!off) su(u); await new Promise(r => setTimeout(r)) }).catch(e => console.warn('No dice preview', e)) }, url ? 200 : 0); return () => { off = true; clearTimeout(wait) } }, [skin, color])
  return url ? <img src={url} width={w} height={h} alt="" /> : <i class="dskw" style={{ aspectRatio: `${w}/${h}` }} />
}

export function DiceSkinWin({ w }) {
  const u = S.user.value, st = u.settings || {}, d = diceSet(), sys = S.game.value.system, auto = skinFor('', sys), on = Object.hasOwn(SKINS, d.style || '') ? d.style : '', now = on || auto, own = SKINS[now].own, color = d.color || st.color
  const set = async (p) => { const dice = { ...d, ...p }; S.user.value = { ...u, settings: { ...st, dice } }; try { await api('/me', 'PATCH', { settings: { dice } }) } catch (e) { S.fail(e) } }
  const dyed = (k) => (SKINS[k].own || d.dye ? color : ''), card = (k, key, name, small) => <button type="button" key={k || 'auto'} aria-pressed={on === k} onClick={() => set({ style: k })}><Portrait skin={key} color={dyed(key)} kinds={[6, 20]} w={132} h={70} /><b>{t(name)}</b>{small && <small>{t(small)}</small>}</button>
  const of = (k) => SKINS[k].sys?.map(s => SYSTEMS[s]?.name).filter(Boolean).map(t).join(', '), group = (f) => Object.keys(SKINS).filter(f).map(k => card(k, k, SKINS[k].n, of(k)))
  return <Win w={w} title={t('Meine Würfel|My dice')} icon="Dices"><div class="dsk">
    <div class="dskp"><Portrait skin={now} color={dyed(now)} kinds={[4, 6, 8, 10, 12, 20]} w={600} h={112} /></div>
    <div class="row dsko">{own ? <Field l="Farbe|Colour"><Color v={color} on={x => set({ color: x })} /></Field> : <><Check l="In meiner Farbe einfärben|Dye in my colour" v={d.dye} on={x => set({ dye: x })} />{d.dye && <Color v={color} title="Würfelfarbe|Dice colour" on={x => set({ color: x })} />}</>}<i class="sp" /><Btn i="Dices" kind="pri" onClick={() => S.emit('tryDice')}>{t('Probewurf|Try them')}</Btn></div>
    <p class="hint">{t('Deine Würfel sehen alle am Tisch so. Den Probewurf siehst nur du. Eigene Würfel mit festen Farben, etwa beim W66, behalten ihre Farben.|Everyone at the table sees your dice like this. Only you see the test throw. Your own dice with fixed colours, as with a d66, keep their colours.')}</p>
    <div class="row dsko"><Field l="Klang des Wurfs|Sound of the throw"><Select v={Object.hasOwn(THROWS, vol.value.throw || '') ? vol.value.throw : ''} on={x => { vol.value = { ...vol.value, throw: x }; S.emit('tryDice') }} opts={[['', 'Beide im Wechsel|Both in turn'], ...Object.entries(THROWS).map(([k, x]) => [k, x.n])]} /></Field><Field l="Lautstärke des Wurfs|Volume of the throw"><input type="range" min="0" max="1" step="0.05" value={vol.value.dice} onInput={e => (vol.value = { ...vol.value, dice: +e.currentTarget.value })} /></Field></div>
    <p class="hint">{t('Klang und Lautstärke gelten nur für dieses Gerät. Aufnahmen: |Sound and volume are only for this device. Recordings: ')}{Object.values(THROWS).map((x, i) => <span key={x.url}>{i > 0 && ', '}<a href={x.url} target="_blank" rel="noreferrer">{x.by} ({x.lic})</a></span>)}</p>
    <h3>{t('Passend zum Regelwerk|To match the game')}</h3><div class="dskg">{card('', auto, 'Automatisch|Automatic', 'Folgt dem Regelwerk der Runde|Follows the game’s system')}{group(k => SKINS[k].sys)}</div>
    <h3>{t('Weitere|More')}</h3><div class="dskg">{group(k => !SKINS[k].sys && !SKINS[k].own)}</div>
    <h3>{t('Schlicht, in deiner Farbe|Plain, in your colour')}</h3><div class="dskg">{group(k => SKINS[k].own)}</div>
  </div></Win>
}
