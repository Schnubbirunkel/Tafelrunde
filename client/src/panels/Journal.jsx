import { useState } from 'preact/hooks'
import { newMonster } from '../board/Monster.jsx'
import { t } from '../i18n.js'
import * as S from '../store.js'
import { Win, Ic, IBtn, Btn, Avatar, Text, Field, Perm, MenuBtn, MI, Menu, Empty, ImgField, confirmDel, closeWin, pickImage, pickFiles, uploadFiles, uploads, assets, ask, Select } from '../ui.jsx'
import { Rich, systemOpts, defOf, barsOf, CharWin } from '../sheet/Sheet.jsx'
import { Suspense, lazy } from 'preact/compat'
import { src } from '../art.js'
import { NpcDialog } from './Ai.jsx'
const PdfSheet = lazy(() => import('../sheet/Pdf.jsx'))

const openS = {}
/** Items grouped into collapsible folders. */
export function Folders({ items, render, keyBase }) {
  const [, f] = useState(0), g = new Map(); for (const i of items) { const k = i.folder || ''; if (!g.has(k)) g.set(k, []); g.get(k).push(i) }
  return [...g.keys()].sort((a, b) => (a ? 1 : 0) - (b ? 1 : 0) || a.localeCompare(b)).map(k => { if (!k) return g.get(k).map(render); const id = keyBase + k, o = openS[id] !== false; return <div class="fold" key={k}><button type="button" class="foldh" aria-expanded={o} onClick={() => { openS[id] = !o; f(x => x + 1) }}><Ic n={o ? 'FolderOpen' : 'Folder'} s={16} />{k}<small>{g.get(k).length}</small></button>{o && <div class="foldb">{g.get(k).map(render)}</div>}</div> })
}
const canNew = () => S.isGm() || S.game.value.playersChars
export async function newChar(sys, extra = {}) { const name = await ask({ title: 'Neue Figur|New character', input: true, ph: 'Name|Name', ok: 'Anlegen|Create' }); if (!name?.trim()) return; const id = S.add({ type: 'character', name: name.trim(), system: sys || S.game.value.system, attrs: {}, img: '', edit: [], view: [], token: { showName: true, barVis: 'pct', sight: { on: true, dark: 0 } }, owner: S.me.value.id, ...extra }); S.emit('open', { type: 'char', id }); return id }

export function CharsPanel() {
  const [npc, sn] = useState(false), ai = S.isGm() && S.user.value.ai, [q, sq] = useState(''), ls = S.list('character').filter(c => c.name.toLowerCase().includes(q.toLowerCase())).sort(S.cmp); S.rev.sheet.value; const gm = S.isGm()
  const fromFile = async () => { const a = (await uploadFiles(await pickFiles('application/pdf,image/*', false)))[0]; if (a) newChar(null, { sheetFile: a.id }) }
  const imp = async () => { for (const f of await pickFiles('.json,application/json')) try { const j = JSON.parse(await f.text()); if (j.format !== 'tafelrunde-char') throw 0; const { format, type, id, owner, ...r } = j; S.add({ ...r, type: 'character', name: String(r.name || '?'), edit: [], view: [], owner: S.me.value.id }) } catch { S.toast('Diese Datei ist keine gespeicherte Figur|This file is not a saved character', 'bad') } }
  return <div class="panel"><div class="row"><input type="search" placeholder={t('Figuren suchen|Search characters')} value={q} onInput={e => sq(e.currentTarget.value)} />{canNew() && <MenuBtn i="Plus" title="Neue Figur|New character"><MI i="UserPlus" onClick={() => newChar()}>{t('Leerer Bogen|Blank sheet')} ({t(systemOpts().find(o => o[0] === S.game.value.system)?.[1])})</MI>{systemOpts().filter(o => o[0] !== S.game.value.system).map(([k, l]) => <MI key={k} i="FileUser" onClick={() => newChar(k)}>{t(l)}</MI>)}<hr />{ai && <MI i="WandSparkles" onClick={() => sn(true)}>{t('NSC mit KI entwerfen|Draft an NPC with AI')}</MI>}<MI i="FileUp" onClick={fromFile}>{t('Eigenen Bogen hochladen (PDF, Bild)|Upload own sheet (PDF, image)')}</MI><MI i="FolderInput" onClick={imp}>{t('Gespeicherte Figur laden|Load saved character')}</MI></MenuBtn>}</div>
    {gm && <Btn i="Skull" onClick={() => (S.scene() ? newMonster() : S.toast('Lege zuerst eine Szene an|Create a scene first'))}>{t('Monster aufstellen|Place a monster')}</Btn>}
    {ai && <Btn i="WandSparkles" onClick={() => sn(true)}>{t('NSC mit KI entwerfen|Draft an NPC with AI')}</Btn>}{npc && <NpcDialog onClose={() => sn(false)} />}
    {!ls.length && <Empty i="Users">{canNew() ? t('Noch keine Figuren. Lege eine an oder lade deinen Charakterbogen als PDF hoch.|No characters yet. Create one or upload your sheet as PDF.') : t('Die Spielleitung hat dir noch keine Figur zugewiesen.|The GM has not assigned you a character yet.')}</Empty>}
    {canNew() && !S.list('character').length && <div class="row"><Btn i="UserPlus" kind="pri" onClick={() => newChar()}>{t('Figur anlegen|Create character')}</Btn><Btn i="FileUp" onClick={fromFile}>{t('Bogen hochladen|Upload sheet')}</Btn></div>}
    <Folders keyBase="c" items={ls} render={c => { const hp = barsOf(c)[0], own = S.members.value.filter(m => c.edit?.includes(m.id)); return <div class="li" key={c.id} draggable onDragStart={e => { e.dataTransfer.setData('tr/char', c.id); e.dataTransfer.effectAllowed = 'copy' }}><button type="button" class="lim" onClick={() => S.emit('open', { type: 'char', id: c.id })}><Avatar img={c.img} name={c.name} color={own[0]?.color} s={38} /><span><b>{c.name}</b><small>{own.map(o => o.name).join(', ') || (gm ? t('Spielleitung|GM') : '')}{hp?.m > 0 ? ` ${hp.v}/${hp.m}` : ''}</small></span></button></div> }} />
    {!!ls.length && <p class="hint">{t('Zieh eine Figur auf die Karte, um sie aufzustellen.|Drag a character onto the map to place it.')}</p>}
  </div>
}

const HAND = 'image/*,application/pdf', isPdf = (f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name), slot = (a) => (a.kind === 'pdf' ? 'file' : 'img')
const onlyHand = (files) => files.filter(f => f.type.startsWith('image/') || isPdf(f) || void S.toast(`${f.name}: ${t('Als Handout gehen nur Bilder und PDFs|Only images and PDFs work as handouts')}`, 'bad'))
/** One handout per picture or PDF. Returns the new handouts' ids. */
export async function uploadHandouts(files) {
  const ids = []; for (const f of onlyHand(files)) for (const a of await uploadFiles([f])) ids.push(S.add({ type: 'handout', name: a.name.replace(/\.\w+$/, '').replace(/_/g, ' ').trim() || t('Neues Handout|New handout'), text: '', view: [], edit: [], owner: S.me.value.id, [slot(a)]: a.id }))
  if (ids.length === 1) S.emit('open', { type: 'handout', id: ids[0] })
  else if (ids.length) S.toast(S.isGm() ? t('{n} Handouts angelegt. Noch siehst nur du sie|{n} handouts created. Only you can see them so far', { n: ids.length }) : t('{n} Handouts angelegt|{n} handouts created', { n: ids.length }))
  return ids
}
/** Makes an element accept files dropped onto it. */
function useFileDrop(on) {
  const [over, so] = useState(false), has = (e) => e.dataTransfer.types.includes('Files')
  return [over, { onDragOver: e => { if (has(e)) { e.preventDefault(); e.stopPropagation(); so(true) } }, onDragLeave: e => { if (!e.currentTarget.contains(e.relatedTarget)) so(false) }, onDrop: e => { so(false); if (e.dataTransfer.files.length) { e.preventDefault(); e.stopPropagation(); on([...e.dataTransfer.files]) } } }]
}
const Progress = () => uploads.value.map(u => <label class="upl" key={u.id}><span>{u.name}</span><progress value={u.p} /></label>)

export function JournalPanel() {
  const [over, drop] = useFileDrop(uploadHandouts), up = async () => uploadHandouts(await pickFiles(HAND))
  const [q, sq] = useState(''), lq = q.toLowerCase(), ls = S.list('handout').filter(h => !q || h.name.toLowerCase().includes(lq) || (h.text || '').toLowerCase().includes(lq)).sort(S.cmp)
  const nu = (x = {}) => { const id = S.add({ type: 'handout', name: t('Neues Handout|New handout'), text: '', view: [], edit: [], owner: S.me.value.id, ...x }); S.emit('open', { type: 'handout', id, edit: true }) }
  return <div class={`panel ${over ? 'filedrop' : ''}`} {...drop}><input type="search" placeholder={t('Titel und Text durchsuchen|Search title and text')} value={q} onInput={e => sq(e.currentTarget.value)} />
    <div class="row"><Btn i="Upload" kind="pri" onClick={up}>{t('Bild oder PDF hochladen|Upload image or PDF')}</Btn><Btn i="NotebookPen" onClick={() => nu()}>{S.isGm() ? t('Text|Text') : t('Notiz|Note')}</Btn></div>
    <Progress />
    {!ls.length && <Empty i="BookOpenText">{S.isGm() ? t('Briefe, Bilder, Karten, Regel-PDFs: Hier liegt alles, was du der Runde zeigen willst. Du kannst Dateien auch einfach hierher ziehen.|Letters, pictures, maps, rule PDFs: everything you want to show your players. You can also drop files here.') : t('Hier erscheinen Handouts, die dir gezeigt wurden, und deine eigenen Notizen.|Handouts shown to you and your own notes appear here.')}</Empty>}
    <Folders keyBase="h" items={ls} render={h => <div class="li" key={h.id} draggable={S.isGm()} onDragStart={e => e.dataTransfer.setData('tr/handout', h.id)}><button type="button" class="lim" onClick={() => S.emit('open', { type: 'handout', id: h.id })}>{h.img ? <span class="thumb"><img src={src(h.img, true)} alt="" loading="lazy" /></span> : <span class="thumb"><Ic n={h.file ? 'FileText' : 'ScrollText'} s={20} /></span>}<span><b>{h.name}</b>{S.isGm() && <small class={h.view?.length ? '' : 'sec-c'}>{h.view?.includes('all') ? t('Für alle sichtbar|Visible to everyone') : h.view?.length ? t('Sichtbar für {n}|Visible to {n}', { n: S.members.value.filter(m => h.view.includes(m.id)).map(m => m.name).join(', ') }) : t('Nur für dich|Only you')}</small>}</span></button>{S.isGm() && <ShowBtn d={h} />}</div>} />
  </div>
}
/** Open something on the players' screens right now. */
export function ShowBtn({ d, label }) { const ps = S.members.value.filter(m => m.role !== 'gm'), go = (to) => { S.send({ t: 'show', id: d.id, to }); S.toast('Wird gerade gezeigt|Showing now') }; return <MenuBtn i="Presentation" title="Spielenden zeigen|Show to players" label={label}><MI i="Users" onClick={() => go('all')}>{t('Allen zeigen|Show to everyone')}</MI>{ps.map(m => <MI key={m.id} i="User" onClick={() => go([m.id])}>{m.name}</MI>)}</MenuBtn> }

export function HandoutWin({ w }) {
  const h = S.useDoc(w.id), ed = !!h && S.canEditDoc(h), gm = S.isGm(), up = (p) => S.up(h.id, p)
  const attach = async (files) => { if (ed) for (const a of await uploadFiles(onlyHand(files))) up({ [slot(a)]: a.id }) }, [over, drop] = useFileDrop(attach)
  if (!h) { setTimeout(() => closeWin(w.key)); return null }
  return <Win w={w} title={h.name} icon="ScrollText" tools={<>{gm && <ShowBtn d={h} label="Zeigen|Show" />}{ed && <MenuBtn><MI i="Upload" onClick={async () => attach(await pickFiles(HAND, false))}>{t('Bild oder PDF hochladen|Upload image or PDF')}</MI><MI i="Image" onClick={async () => { const r = await pickImage(); if (r) up({ img: r }) }}>{t('Bild wählen|Choose image')}</MI>{h.img && <MI i="ImageOff" onClick={() => up({ img: null })}>{t('Bild entfernen|Remove image')}</MI>}<MI i="FileText" onClick={async () => { const r = await pickImage(['pdf']); if (r) up({ file: r }) }}>{t('PDF anhängen|Attach PDF')}</MI>{h.file && <MI i="FileX" onClick={() => up({ file: null })}>{t('PDF entfernen|Remove PDF')}</MI>}{(gm || h.owner === S.me.value.id) && <MI i="Trash2" danger onClick={async () => (await confirmDel(h.name)) && S.del(h.id)}>{t('Löschen|Delete')}</MI>}</MenuBtn>}</>}>
    <div class={`sheet handout ${over ? 'filedrop' : ''}`} {...(ed ? drop : {})}>{ed && <Text class="h" v={h.name} on={x => x.trim() && up({ name: x.trim() })} aria-label={t('Titel|Title')} />}
      {ed && !h.img && !h.file && <div class="row hup"><Btn i="Upload" onClick={async () => attach(await pickFiles(HAND, false))}>{t('Bild oder PDF hochladen|Upload image or PDF')}</Btn><Btn i="Images" onClick={async () => { const r = await pickImage(['image', 'pdf']); if (r) up({ [assets.value?.find(a => a.id === r)?.kind === 'pdf' ? 'file' : 'img']: r }) }}>{t('Aus der Bibliothek|From the library')}</Btn></div>}
      {h.img && <img class="hero" src={src(h.img)} alt="" onClick={() => S.emit('open', { type: 'img', id: h.img, src: h.img, name: h.name })} />}
      {h.file && <Suspense fallback={null}><PdfSheet file={h.file} values={{}} name={h.name} /></Suspense>}
      {(h.text || ed) && <Rich self={h.id} v={h.text} on={x => up({ text: x })} ed={ed} ph="Text des Handouts|Handout text" />}
      {gm && <section class="sec secret"><h3><Ic n="EyeOff" s={15} />{t('Nur für die Spielleitung|GM only')}</h3><Rich self={h.id} v={h.gmNotes} on={x => up({ gmNotes: x })} ed ph="Was die Runde nicht wissen soll|What the players should not know" /></section>}
      {gm && <div class="fgrid"><Perm l="Sichtbar für|Visible to" v={h.view} on={x => up({ view: x })} /><Perm l="Bearbeiten dürfen|May edit" v={h.edit} on={x => up({ edit: x })} /><Field l="Ordner|Folder"><Text v={h.folder} on={x => up({ folder: x })} /></Field></div>}
    </div></Win>
}
export const ImgWin = ({ w }) => <Win w={w} title={w.name || t('Bild|Image')} icon="Image" tools={S.isGm() && <IBtn i="Presentation" title="Allen zeigen|Show to everyone" onClick={() => { S.send({ t: 'showImg', src: w.src, name: w.name }); S.toast('Wird gerade gezeigt|Showing now') }} />}><img class="full" src={src(w.src)} alt={w.name || ''} /></Win>
