import { useState } from 'preact/hooks'
import { t } from '../i18n.js'
import * as S from '../store.js'
import { Win, Ic, IBtn, Btn, Text, Num, Select, Field, Check, Color, Perm, ImgField, closeWin } from '../ui.jsx'
import { STATUS, iconUri } from '../art.js'
import { board } from '../board/board.js'

const unit = () => S.scene()?.unit || { n: 1.5, l: 'm' }
/** distances are stored in cells and shown in the scene's unit */
export const Dist = ({ l, v, on }) => { const u = unit(); return <Field l={l} class="dist"><span class="res"><Num v={v ? Math.round(v * u.n * 10) / 10 : 0} min={0} on={x => on((+x || 0) / u.n)} /><i>{u.l}</i></span></Field> }
export const LightFields = ({ v, on }) => { const l = v || {}, s = (p) => on({ bright: 0, dim: 0, color: '#ffd9a0', angle: 360, ...l, ...p }), lit = l.bright > 0 || l.dim > 0; return <><Check l="Trägt Licht|Emits light" v={lit} on={x => (x ? s({ bright: 4, dim: 8 }) : on(null))} />{lit && <div class="fgrid"><Dist l="Hell|Bright" v={l.bright} on={x => s({ bright: x, dim: Math.max(l.dim || 0, x) })} /><Dist l="Dämmrig bis|Dim up to" v={l.dim} on={x => s({ dim: x })} /><Field l="Winkel|Angle"><Num v={l.angle ?? 360} min={5} max={360} on={x => s({ angle: x })} /></Field><Field l="Farbe|Color"><Color v={l.color} on={x => s({ color: x })} /></Field><Check l="Flackert|Flickers" v={l.flicker} on={x => s({ flicker: x })} /></div>}</> }
export const SightFields = ({ v, on }) => { const l = v || {}; return <><Check l="Kann sehen|Has vision" hint="Bestimmt, was Spielende bei dynamischem Licht sehen|Decides what players see with dynamic lighting" v={l.on} on={x => on({ ...l, on: x })} />{l.on && <div class="fgrid"><Dist l="Dunkelsicht|Darkvision" v={l.dark} on={x => on({ ...l, dark: x })} /><Dist l="Sichtweite (0 = frei)|Range (0 = unlimited)" v={l.range} on={x => on({ ...l, range: x })} /></div>}</> }
export const StatusPick = ({ v = {}, on }) => <div class="stgrid">{STATUS.map(([k, ic, l, c]) => <button type="button" key={k} class={v[k] ? 'on' : ''} title={t(l) + (v[k] ? '\n' + t('Rechtsklick: Zähler|Right-click: counter') : '')} aria-label={t(l)} aria-pressed={!!v[k]} onClick={() => { const n = { ...v }; if (n[k]) delete n[k]; else n[k] = true; on(n) }} onContextMenu={e => { e.preventDefault(); on({ ...v, [k]: v[k] === true || !v[k] ? 1 : v[k] >= 9 ? true : v[k] + 1 }) }}><img src={iconUri(ic, c)} width="20" height="20" alt="" />{v[k] > 0 && v[k] !== true && <b>{v[k]}</b>}</button>)}</div>

/** Who sees the bars of a token: nobody but the GM, the bar alone, or the numbers too. */
export const LIFE = [['', 'Verborgen|Hidden', 'HeartOff'], ['pct', 'Nur Balken|Bar only', 'Heart'], ['all', 'Mit Zahlen|With numbers', 'HeartPulse']]
export const lifeOf = (it) => it.bars?.find(Boolean)?.vis || ''
export const withLife = (it, vis) => ({ bars: it.bars.map(b => b && { ...b, vis }) })

export function TokenWin({ w }) {
  const it = S.useDoc(w.id); S.rev.scene.value; S.rev.character.value; const [adv, sa] = useState(false)
  if (!it) { setTimeout(() => closeWin(w.key)); return null }
  const up = (p) => S.up(it.id, p), gm = S.isGm(), g = board?.grid.size || 70, ch = it.charId && S.get(it.charId), bars = [0, 1, 2].map(i => it.bars?.[i] || null), setBar = (i, p) => up({ bars: bars.map((b, j) => (j === i ? (p ? { v: 0, m: 0, vis: 'pct', ...b, ...p } : null) : b)) })
  const auras = it.auras || []
  return <Win w={w} title={it.name || t('Figur|Token')} icon="CircleUserRound"><div class="sheet">
    <div class="sh-top"><ImgField v={it.img} name={it.name} on={x => up({ img: x })} /><div class="sh-n"><Text class="h" v={it.name} on={x => up({ name: x })} placeholder={t('Name der Figur|Token name')} aria-label="Name" /><Check l="Name für alle sichtbar|Name visible to all" v={it.showName} on={x => up({ showName: x })} /></div></div>
    <div class="two"><section class="sec"><h3>{t('Balken|Bars')}</h3>
      {bars.map((b, i) => <div class="barrow" key={i}><i class={'bdot b' + i} />{b ? <><span class="res"><Num rel v={b.v} on={x => setBar(i, { v: x })} aria-label={t('Wert|Value')} /><i>/</i><Num v={b.m} on={x => setBar(i, { m: x })} aria-label={t('Maximum|Maximum')} /></span><Select v={b.vis || ''} on={x => setBar(i, { vis: x })} aria-label={t('Sichtbarkeit|Visibility')} opts={[['', 'Verdeckt|Hidden'], ['pct', 'Balken|Bar'], ['all', 'Mit Zahlen|With numbers']]} />{b.link && <Ic n="Link" s={14} title={t('Mit dem Bogen verbunden|Linked to the sheet')} />}<IBtn i="X" s={14} title="Balken entfernen|Remove bar" onClick={() => setBar(i, null)} /></> : <Btn i="Plus" kind="ghost sm" onClick={() => setBar(i, { v: 10, m: 10 })}>{t('Balken hinzufügen|Add bar')}</Btn>}</div>)}
      <h3>{t('Beschreibung|Description')}</h3><Text area rows={3} v={it.desc} on={x => up({ desc: x })} aria-label={t('Beschreibung|Description')} placeholder={t('Was ist das für ein Wesen?|What kind of creature is this?')} />{gm && <Check l="Spielende dürfen sie lesen|Players may read it" v={it.showDesc} on={x => up({ showDesc: x })} />}
      <h3>{t('Zustände|Conditions')}</h3><StatusPick v={it.status} on={x => up({ status: x })} />
      <h3>{t('Auren|Auras')}</h3>
      {auras.map((a, i) => <div class="row" key={i}><Dist l="Radius|Radius" v={a.r} on={x => up({ auras: auras.map((b, j) => (j === i ? { ...b, r: x } : b)) })} /><Color v={a.color} on={x => up({ auras: auras.map((b, j) => (j === i ? { ...b, color: x } : b)) })} /><Check l="Alle sehen sie|Visible to all" v={a.vis !== false} on={x => up({ auras: auras.map((b, j) => (j === i ? { ...b, vis: x } : b)) })} /><IBtn i="X" title="Entfernen|Remove" onClick={() => up({ auras: auras.filter((_, j) => j !== i) })} /></div>)}
      {auras.length < 3 && <Btn i="Plus" kind="ghost sm" onClick={() => up({ auras: [...auras, { r: 2, color: '#5aa9ff', vis: true }] })}>{t('Aura hinzufügen|Add aura')}</Btn>}
    </section><section class="sec"><h3>{t('Darstellung|Appearance')}</h3>
      <div class="fgrid"><Field l="Größe in Feldern|Size in cells"><Num v={Math.round(it.w / g * 100) / 100} min={0.25} on={x => up({ w: x * g, h: x * g })} /></Field><Field l="Höhe über Boden|Elevation"><Num v={it.elev || 0} on={x => up({ elev: +x || 0 })} /></Field><Field l="Drehung|Rotation"><Num v={it.rot || 0} on={x => up({ rot: +x || 0 })} /></Field><Field l="Rahmen|Ring"><Color v={it.ring} on={x => up({ ring: x })} none /></Field><Field l="Tönung|Tint"><Color v={it.tint} on={x => up({ tint: x })} none /></Field><Field l="Form|Shape"><Select v={it.frame || 'circle'} on={x => up({ frame: x })} opts={[['circle', 'Rund|Round'], ['none', 'Freigestellt|Cut-out']]} /></Field></div>
      <Check l="Blickrichtung zeigen|Show facing" v={it.nose} on={x => up({ nose: x })} />
      {gm && <><h3>{t('Licht und Sicht|Light and vision')}</h3><LightFields v={it.light} on={x => up({ light: x })} /><SightFields v={it.sight} on={x => up({ sight: x })} />
        <h3>{t('Zuordnung|Assignment')}</h3><Field l="Gehört zu|Belongs to"><Select v={it.charId || ''} on={x => up({ charId: x || null })} opts={[['', 'Keiner Figur|No character'], ...S.list('character').sort(S.cmp).map(c => [c.id, c.name])]} /></Field><Perm l="Darf bewegen|May move" v={it.ctrl} on={x => up({ ctrl: x })} />
        <Field l="Initiative-Wurf|Initiative roll"><Text v={it.initFormula} on={x => up({ initFormula: x })} placeholder={ch ? t('laut Bogen|from sheet') : '1d20+2'} /></Field>
        <Field l="Notiz der Spielleitung|GM note" class="secret"><Text area rows={3} v={it.gmNotes} on={x => up({ gmNotes: x })} /></Field></>}
    </section></div></div></Win>
}
