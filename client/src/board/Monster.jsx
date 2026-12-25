import { useEffect, useState } from 'preact/hooks'
import { signal } from '@preact/signals'
import { t } from '../i18n.js'
import * as S from '../store.js'
import { opts, placeMonster } from './board.js'
import { Btn, IBtn, Avatar, Seg, Num, Color, Field, Check, Dialog, MonsterGrid, confirmDel, pickImage, pickFiles, uploadFiles, uploads, assets, loadAssets } from '../ui.jsx'
import { LIFE } from '../sheet/Token.jsx'
import { MONSTERS, monsterRef } from '../monsters.js'
import { src } from '../art.js'

/* A `monster` doc (GM only) is a template: { name, desc, img, hp, size, vis, showName, showDesc, hidden, frame }.
   Placing it copies everything into a token, so changing it later leaves the ones on the map alone. */
const form = signal(null), FRESH = { name: '', desc: '', hp: 10, size: 1, vis: '', showName: true, showDesc: false, hidden: false }
/** Open the form; with { x, y } the new monster goes straight to that spot. */
export const newMonster = (at = {}) => (form.value = { at, d: { ...FRESH, img: monsterRef('goblin') } })
const arm = (id) => { opts.mon.value = id; S.tool.value = 'monster' }

/** Options of the monster tool: pick a saved one, then click on the map as often as needed. */
export function MonsterBar() {
  const ls = S.list('monster').sort(S.cmp), id = opts.mon.value, cur = ls.find(d => d.id === id)
  useEffect(() => { if (!ls.length) newMonster() }, [])
  return <div class="opt mbar2"><Btn i="Plus" kind={ls.length ? 'sm' : 'sm pri'} onClick={() => newMonster()}>{t('Neues Monster|New monster')}</Btn>
    {ls.map(d => <button type="button" key={d.id} class={`mpick ${d === cur ? 'on' : ''}`} aria-pressed={d === cur} onClick={() => (opts.mon.value = d === cur ? '' : d.id)}><Avatar img={d.img} name={d.name} s={30} /><span>{d.name}{d.hp > 0 && <small>{t('{n} LP|{n} HP', { n: d.hp })}</small>}</span></button>)}
    {cur && <><IBtn i="Pencil" s={16} title={t('{n} ändern|Edit {n}', { n: cur.name })} onClick={() => (form.value = { id: cur.id, at: {}, d: { ...FRESH, ...cur } })} /><IBtn i="Trash2" s={16} title={t('{n} aus der Liste löschen|Delete {n} from the list', { n: cur.name })} onClick={async () => { if (await confirmDel(t('{n} verschwindet aus der Liste. Figuren auf der Karte bleiben stehen.|{n} is removed from the list. Tokens on the map stay.', { n: cur.name }))) S.del(cur.id) }} /></>}
    <span class="hint">{cur ? t('Jeder Klick auf die Karte stellt eins auf|Every click on the map places one') : ls.length ? t('Monster auswählen, dann auf die Karte klicken|Pick a monster, then click on the map') : ''}</span></div>
}

export function MonsterDlg() {
  useEffect(() => S.on('monsterAt', at => { const d = S.get(opts.mon.value); d?.type === 'monster' ? (S.sel.value = [placeMonster(d, at.x, at.y)]) : newMonster(at) }), [])
  const f = form.value; return f && <Form key={f.id || 'new'} f={f} />
}
const FOLDER = 'Monster' // uploads made here stay together in the library and are offered next to the drawn faces
function Form({ f }) {
  const [over, so] = useState(false); useEffect(() => { if (!assets.value) loadAssets() }, [])
  const [d, sd] = useState(f.d), up = (p) => sd(o => ({ ...o, ...p })), close = () => (form.value = null), here = f.at.x != null
  const auto = Object.values(MONSTERS).some(([n]) => t(n) === d.name), col = /#[0-9a-f]{6}$/i.exec(d.img)?.[0], drawn = /^(mon|icon):/.test(d.img)
  const own = (assets.value || []).filter(a => a.kind === 'image' && a.folder === FOLDER)
  const use = async (files) => { const pics = files.filter(x => x.type.startsWith('image/')); if (pics.length < files.length) S.toast('Hier gehen nur Bilder|Only images work here', 'bad'); const got = (await uploadFiles(pics, FOLDER)).filter(a => a.kind === 'image'); if (got[0]) up({ img: got[0].id }) }
  const done = (e) => {
    e.preventDefault(); const { id, ...r } = d, x = { ...r, name: d.name.trim() || t('Monster|Monster'), desc: d.desc.trim(), hp: Math.max(0, Math.round(+d.hp || 0)), frame: drawn ? 'circle' : d.frame || 'circle' }; close()
    if (f.id) return S.up(f.id, x)
    const nid = S.add({ type: 'monster', ...x, owner: S.me.value.id }); if (!S.scene()) return
    if (here) { S.tool.value = 'select'; S.sel.value = [placeMonster(x, f.at.x, f.at.y)] } else { arm(nid); S.toast('Klick jetzt auf die Karte, dorthin kommt das Monster|Now click on the map to place the monster') }
  }
  return <Dialog wide title={f.id ? 'Monster ändern|Edit monster' : 'Neues Monster|New monster'} onClose={close}><form onSubmit={done} class={over ? 'dropin' : ''} onDragOver={e => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); so(true) } }} onDragLeave={e => !e.currentTarget.contains(e.relatedTarget) && so(false)} onDrop={e => { e.preventDefault(); so(false); use([...e.dataTransfer.files]) }}><div class="two mform"><div>
    <div class="mtop"><div class="mprev" aria-hidden="true">{d.hp > 0 && <span class={`mhp ${d.vis ? '' : 'lifeoff'}`}>{d.hp}/{d.hp}</span>}<img src={src(d.img)} class={d.frame === 'none' && !drawn ? 'cut' : ''} alt="" /></div>
      <div><Field l="Name|Name"><input type="text" value={d.name} maxLength={80} autoFocus placeholder={t('z. B. Goblin|e.g. Goblin')} onInput={e => up({ name: e.currentTarget.value })} /></Field>
        <div class="fgrid"><Field l="Lebenspunkte|Hit points"><Num v={d.hp} min={0} on={x => up({ hp: x })} /></Field><Field l="Größe in Feldern|Size in cells"><Num v={d.size} min={0.25} max={20} on={x => up({ size: x || 1 })} /></Field></div></div></div>
    <Field l="Beschreibung|Description"><textarea rows={3} maxLength={2000} value={d.desc} placeholder={t('Was ist das für ein Wesen?|What kind of creature is this?')} onInput={e => up({ desc: e.currentTarget.value })} /></Field>
    <h3>{t('Was Spielende sehen|What players see')}</h3>
    <div class="field"><span class="fl">{t('Leben|Life')}</span><Seg label="Leben|Life" v={d.vis} on={x => up({ vis: x })} opts={LIFE.map(([k, l]) => [k, l])} /><span class="hint">{t({ '': 'Nur du siehst die Lebenspunkte.|Only you see the hit points.', pct: 'Alle sehen den Balken, aber keine Zahlen.|Everyone sees the bar, but no numbers.', all: 'Alle sehen Balken und Lebenspunkte.|Everyone sees the bar and the hit points.' }[d.vis])}</span></div>
    <Check l="Name|Name" v={d.showName} on={x => up({ showName: x })} /><Check l="Beschreibung, wenn sie die Figur anklicken|Description, when they click the token" v={d.showDesc} on={x => up({ showDesc: x })} />
    <Check l="Zuerst verborgen aufstellen|Place it hidden at first" hint="Spielende sehen die Figur erst, wenn du sie zeigst|Players only see the token once you show it" v={d.hidden} on={x => up({ hidden: x })} />
  </div><div><div class="row"><h3>{t('Aussehen|Looks')}</h3><i class="sp" />{drawn && <Color v={col} on={x => up({ img: d.img.replace(/#[0-9a-f]{6}$/i, x) })} />}</div>
    <div class="row wrap"><Btn i="Upload" kind="pri sm" onClick={async () => use(await pickFiles('image/*'))}>{t('Eigenes Bild hochladen|Upload your own image')}</Btn><Btn i="Images" kind="sm" onClick={async () => { const r = await pickImage(); if (r) up({ img: r }) }}>{t('Aus der Bibliothek|From the library')}</Btn></div>
    {uploads.value.map(u => <label class="upl" key={u.id}><span>{u.name}</span><progress value={u.p} /></label>)}
    {!!own.length && <><span class="fl">{t('Deine Bilder|Your images')}</span><div class="igrid mons ownm">{own.map(a => <button type="button" key={a.id} title={a.name} aria-label={a.name} aria-pressed={d.img === a.id} class={d.img === a.id ? 'on' : ''} onClick={() => up({ img: a.id })}><img src={src(a.id, true)} alt="" width="52" height="52" loading="lazy" /></button>)}</div></>}
    {!drawn && <Check l="Ohne runden Rahmen|Without the round frame" hint="Für freigestellte Bilder mit durchsichtigem Hintergrund|For cut-out images with a transparent background" v={d.frame === 'none'} on={x => up({ frame: x ? 'none' : 'circle' })} />}
    {!!own.length && <span class="fl">{t('Fertige Symbole|Built-in symbols')}</span>}<MonsterGrid v={d.img} on={(r, n) => up({ img: r, ...(!d.name.trim() || auto ? { name: n } : {}) })} /></div></div>
    <div class="row end">{f.id ? <span class="hint">{t('Figuren, die schon auf der Karte stehen, ändern sich nicht.|Tokens already on the map do not change.')}</span> : <span class="hint">{t('Bleibt in deiner Monsterliste und lässt sich mehrfach aufstellen.|Stays in your monster list and can be placed many times.')}</span>}<Btn onClick={close}>{t('Abbrechen|Cancel')}</Btn><button class="btn pri">{f.id ? t('Speichern|Save') : S.scene() ? t('Auf die Karte stellen|Place on the map') : t('Anlegen|Create')}</button></div></form></Dialog>
}
