// Rulebooks on this server: reading their text, the drop folder and the library shared by all GMs.
import { useEffect, useState } from 'preact/hooks'
import { signal } from '@preact/signals'
import { t } from './i18n.js'
import * as S from './store.js'
import { api } from './api.js'
import { bytes } from './Storage.jsx'
import { SYSTEMS } from '../../shared/systems.js'
import { Ic, Btn, Dialog, Field, Select, Empty, MenuBtn, MI, ask, confirmDel, pickFiles, uploadFiles, uploads, loadAssets } from './ui.jsx'

export const busy = signal({}) // file id -> share of pages read
/** Read the text of a PDF for searching: { pages, chars } or null. chars is 0 for scans. */
export async function readBook(file) {
  if (busy.value[file] != null) return null
  busy.value = { ...busy.value, [file]: 0 }; let r = null
  try {
    const { indexBook } = await import('./sheet/Book.jsx'); r = await indexBook(file, p => (busy.value = { ...busy.value, [file]: p }))
    if (!r.chars) S.toast('Das Buch besteht nur aus Bildern. Es lässt sich lesen, aber nicht durchsuchen|This book only contains images. It can be read but not searched')
  } catch (e) { console.error(e); S.toast('Der Text des Buchs lässt sich nicht auslesen|The text of this book cannot be read', 'bad') }
  const { [file]: _, ...rest } = busy.value; busy.value = rest; return r
}
/** Admin: put a PDF into the shared library. */
export async function offerBook(asset, name) {
  try { const b = await api('/library', 'POST', { asset, name }); if (b.pages == null) await readBook(asset); S.toast(t('„{n}“ steht jetzt allen Spielleitungen zur Verfügung|“{n}” is now available to all GMs', { n: b.name })); return b } catch (e) { S.fail(e); return null }
}

/** PDFs that were copied to the server by hand. */
export function FolderDialog({ onClose, onDone }) {
  const [ls, sl] = useState(null), [on, so] = useState([]), [wait, sw] = useState(false)
  useEffect(() => { api('/bookfolder').then(sl, e => { S.fail(e); onClose() }) }, [])
  const go = async () => { sw(true); const done = []; for (const path of on) try { done.push(await api('/bookfolder', 'POST', { path, game: S.game.value?.id })) } catch (e) { S.fail(e) } loadAssets(); onClose(); onDone(done) }
  return <Dialog title="Aus dem Server-Ordner|From the server folder" onClose={onClose}><p class="hint">{t('Lege PDFs in den Ordner „regelwerke“ im Datenordner von Tafelrunde, unter ZimaOS: /DATA/AppData/tafelrunde/data/regelwerke|Put PDFs into the “regelwerke” folder inside Tafelrunde’s data folder, on ZimaOS: /DATA/AppData/tafelrunde/data/regelwerke')}</p>
    {ls && !ls.length && <Empty i="FolderOpen">{t('Der Ordner ist noch leer.|The folder is still empty.')}</Empty>}
    {ls?.map(f => <label class="chk" key={f.path}><input type="checkbox" checked={on.includes(f.path)} onChange={() => so(on.includes(f.path) ? on.filter(x => x !== f.path) : [...on, f.path])} /><span>{f.path}<small>{(f.size / 1048576).toFixed(0)} MB</small></span></label>)}
    <div class="row end"><Btn onClick={onClose}>{t('Abbrechen|Cancel')}</Btn><Btn kind="pri" disabled={!on.length || wait} onClick={go}>{wait ? t('Wird übernommen …|Adding …') : t('Übernehmen|Add')}</Btn></div></Dialog>
}

/** The shared library. In a game (`onAdd`) books can be taken over, admins also manage it. */
export function LibraryDialog({ have = [], onAdd, onClose }) {
  const [ls, sl] = useState(null), [on, so] = useState([]), [dir, sd] = useState(false), [sysOf, ssys] = useState(null), admin = S.user.value.admin
  const load = () => api('/library').then(sl, e => { S.fail(e); onClose() }); useEffect(() => { load() }, [])
  const free = (b) => onAdd && !have.includes(b.id), act = async (f) => { try { await f() } catch (e) { S.fail(e) } load() }
  const offer = async (as) => { for (const a of as) { const p = offerBook(a.id); setTimeout(load, 600); const b = await p; await load(); if (b) so(x => [...new Set([...x, b.id])]) } }
  const picked = (ls || []).filter(b => on.includes(b.id) && free(b))
  const note = (b) => (busy.value[b.id] != null ? t('Text wird gelesen: {n} %|Reading text: {n}%', { n: Math.round(busy.value[b.id] * 100) }) : !b.pages ? t('Wird noch vorbereitet|Still being prepared') : [t('{n} Seiten|{n} pages', { n: b.pages }) + (b.chars ? '' : t(', nur Bilder|, images only')), bytes(b.size), have.includes(b.id) ? t('schon in dieser Runde|already in this game') : '', b.fits === 'all' ? t('für alle Regelsysteme|for all systems') : b.fits ? SYSTEMS[b.fits]?.name : t('Regelsystem noch festlegen|system not set yet')].filter(Boolean).join(', '))
  return <Dialog title="Gemeinsame Regelwerke|Shared rulebooks" onClose={onClose}>
    <p class="hint">{admin ? t('Bücher, die du hier hinterlegst, sind in jeder Runde mit passendem Regelsystem von selbst da. Das System erkennt Tafelrunde am Namen, im Menü des Buchs kannst du es ändern. Die KI benutzt nur Bücher zum System der Runde. Mitspielende sehen ein Buch erst nach der Freigabe in der Runde.|Books you place here appear by themselves in every game with a matching system. Tafelrunde recognises the system by the name, you can change it in the book’s menu. The AI only uses books for the game’s system. Players only see a book once it is shared in the game.') : t('Bücher zum Regelsystem deiner Runde sind von selbst da. Hier holst du dir auch die anderen. Mitspielende sehen ein Buch erst, wenn du es in der Runde freigibst.|Books for your game’s system are there by themselves. Here you can add the others too. Players only see a book once you share it in the game.')}</p>
    {uploads.value.map(u => <label class="upl" key={u.id}><span>{u.name}</span><progress value={u.p} /></label>)}
    {ls && !ls.length && !uploads.value.length && <Empty i="LibraryBig">{admin ? t('Noch leer. Lade ein PDF hoch, um es allen Spielleitungen anzubieten.|Still empty. Upload a PDF to offer it to all GMs.') : t('Noch leer. Bücher legt hier ab, wer den Server verwaltet.|Still empty. Whoever manages the server places books here.')}</Empty>}
    <div class="ulist">{ls?.map(b => { const text = <span><b>{b.name}</b><small>{note(b)}</small></span>; return <div class="li" key={b.id}>
      {onAdd ? <label class="lim"><input type="checkbox" disabled={!free(b)} checked={have.includes(b.id) || (on.includes(b.id) && !!free(b))} onChange={() => so(on.includes(b.id) ? on.filter(x => x !== b.id) : [...on, b.id])} />{text}</label> : <span class="lim"><Ic n="BookMarked" s={20} />{text}</span>}
      {admin && <MenuBtn>{busy.value[b.id] == null && <MI i="ScanSearch" onClick={() => act(() => readBook(b.id))}>{b.pages ? t('Text neu einlesen|Read text again') : t('Text einlesen|Read text')}</MI>}
        <MI i="Pencil" onClick={async () => { const n = await ask({ title: 'Umbenennen|Rename', input: true, value: b.name }); if (n?.trim()) act(() => api('/library/' + b.id, 'PATCH', { name: n })) }}>{t('Umbenennen|Rename')}</MI>
        <MI i="Tag" onClick={() => ssys(b)}>{t('Regelsystem festlegen|Set system')}</MI>
        <MI i="Trash2" danger onClick={async () => (await confirmDel(t('„{n}“ wird nicht mehr angeboten und verschwindet aus den Runden. Nur wo es selbst hinzugefügt oder für Mitspielende freigegeben wurde, bleibt es. Die Datei selbst löschst du unter „Speicher aufräumen“.|“{n}” is no longer offered and disappears from the games. It only stays where it was added by hand or shared with players. Delete the file itself under “Clear out storage”.', { n: b.name }))) && act(() => api('/library/' + b.id, 'DELETE'))}>{t('Aus den gemeinsamen Regelwerken nehmen|Take out of the shared rulebooks')}</MI></MenuBtn>}</div> })}</div>
    <div class="row wrap">{admin && <><Btn i="Upload" onClick={async () => offer(await uploadFiles(await pickFiles('application/pdf'), 'Regelwerke'))}>{t('PDFs hochladen|Upload PDFs')}</Btn><Btn i="FolderOpen" onClick={() => sd(true)}>{t('Aus dem Server-Ordner|From the server folder')}</Btn></>}<i class="sp" />
      {onAdd && <Btn kind="pri" disabled={!picked.length} onClick={() => { onAdd(picked); onClose() }}>{t('In diese Runde holen|Add to this game')}</Btn>}</div>
    {dir && <FolderDialog onClose={() => sd(false)} onDone={offer} />}
    {sysOf && <Dialog title={t('Regelsystem von „{n}“|System of “{n}”', { n: sysOf.name })} onClose={() => ssys(null)}><Field l="Zu welchem Regelsystem gehört das Buch?|Which system does this book belong to?"><Select v={sysOf.system || 'auto'} on={v => { act(() => api('/library/' + sysOf.id, 'PATCH', { system: v === 'auto' ? null : v })); ssys(null) }} opts={[['auto', 'Am Namen erkennen|Recognise by name'], ['all', 'In allen Runden, zum Beispiel Hausregeln|In all games, for example house rules'], ...Object.values(SYSTEMS).map(d => [d.id, d.name])]} /></Field></Dialog>}</Dialog>
}
