import { useEffect, useState } from 'preact/hooks'
import { lazy, Suspense } from 'preact/compat'
import { signal } from '@preact/signals'
import { t } from '../i18n.js'
import * as S from '../store.js'
import { api } from '../api.js'
import { SYSTEMS, attr } from '../../../shared/systems.js'
import { Win, Ic, IBtn, Btn, Dialog, Empty, MenuBtn, MI, Perm, Select, Text, Field, ask, confirmDel, closeWin, pickFiles, pickImage, uploadFiles, uploads, assets, loadAssets } from '../ui.jsx'
import { sendChat } from './Chat.jsx'
import { AskRules } from './Ai.jsx'
const Book = lazy(() => import('../sheet/Book.jsx'))

/* ------------------------------------------------------------ reference */
// one file per system, loaded when first needed; every text is 'Deutsch|English'
// c category, n name, s subtitle, d description, f facts, g order, a what goes on a sheet
const REF = { dnd5e: () => import('../ref/dnd5e.json'), dsa5: () => import('../ref/dsa5.json'), coc7: () => import('../ref/coc7.json'), deltagreen: () => import('../ref/deltagreen.json'), bladerunner: () => import('../ref/bladerunner.json'), cyberpunk2020: () => import('../ref/cyberpunk2020.json') }
const loaded = {}
const loadRef = async (sys) => (loaded[sys] ||= REF[sys] ? (await REF[sys]()).default : [])
const MONSTERS = 'Monster|Monsters'

/** Put an entry on a character sheet: set values, append rows. */
async function apply(ch, e) {
  const def = SYSTEMS[ch.system], a = ch.attrs || {}, p = {}, val = (v) => (typeof v === 'string' ? t(v) : v)
  const set = Object.entries(e.a.set || {}), lost = set.filter(([k, v]) => a[k] !== undefined && a[k] !== '' && a[k] !== 0 && String(a[k]) !== String(val(v)))
  if (lost.length && !await ask({ title: 'Werte überschreiben?|Overwrite values?', text: t('Auf dem Bogen von {n} stehen schon {k} Werte, die „{e}“ ersetzt.|{n}’s sheet already has {k} values that “{e}” replaces.', { n: ch.name, k: lost.length, e: t(e.n) }), ok: 'Überschreiben|Overwrite' })) return
  for (const [k, v] of set) p['attrs.' + k] = val(v)
  for (const [l, rows] of Object.entries(e.a.rows || {})) {
    const cols = def.sections.find(s => s.list === l)?.cols || []
    p['attrs.' + l] = [...(a[l] || []), ...rows.map(r => ({ _: Math.random().toString(36).slice(2, 8), ...Object.fromEntries(Object.entries(r).map(([k, v]) => { const m = cols.find(c => c.k === k)?.t === 'num' && /^@\{(\w+)\}$/.exec(v); return [k, m ? +attr(def, a, m[1]) || 0 : val(v)] })) }))]
  }
  S.up(ch.id, p); S.toast(t('{e} steht jetzt auf dem Bogen von {n}|{e} is now on {n}’s sheet', { e: t(e.n), n: ch.name }))
}
function makeNpc(sys, e) {
  const { attacks, ...a } = e.a.npc, id = S.add({ type: 'character', name: t(e.n), system: sys, img: '', attrs: { ...a, attacks: attacks.map((r, i) => ({ _: 'a' + i, ...r, name: t(r.name), note: t(r.note) })) }, folder: t('Gegner|Enemies'), edit: [], view: [], owner: S.me.value.id, token: { mook: true, showName: false, barVis: 'pct', sight: { on: false } } })
  S.emit('open', { type: 'char', id })
}
const toChat = (e) => sendChat(`&{card} {{name=${t(e.n)}}} ${e.s ? `{{${t('Art|Type')}=${t(e.s)}}} ` : ''}${(e.f || []).map(([k, v]) => `{{${t(k)}=${t(v)}}}`).join(' ')} ${e.d ? `{{desc=${t(e.d)}}}` : ''}`)

function Entry({ e, sys }) {
  const [o, so] = useState(false), chars = S.list('character').filter(c => c.system === sys && S.canEditDoc(c)).sort(S.cmp)
  return <div class={`ref ${o ? 'open' : ''}`}><button type="button" class="refh" aria-expanded={o} onClick={() => so(!o)}><b>{t(e.n)}</b>{e.s && <small>{t(e.s)}</small>}</button>
    {o && <div class="refb">{e.d && <p>{t(e.d)}</p>}{!!e.f?.length && <dl>{e.f.map(([k, v]) => <div key={k}><dt>{t(k)}</dt><dd>{t(v)}</dd></div>)}</dl>}
      <div class="row">{e.a?.npc && S.isGm() && <Btn i="UserPlus" kind="sm" onClick={() => makeNpc(sys, e)}>{t('Als Gegner anlegen|Create enemy')}</Btn>}
        {(e.a?.set || e.a?.rows) && (chars.length === 1 ? <Btn i="FileUser" kind="sm" onClick={() => apply(chars[0], e)}>{t('Auf den Bogen von {n}|Add to {n}’s sheet', { n: chars[0].name })}</Btn> : chars.length > 1 && <MenuBtn i="FileUser" title="Auf einen Bogen übernehmen|Add to a sheet">{chars.map(c => <MI key={c.id} i="UserRound" onClick={() => apply(c, e)}>{c.name}</MI>)}</MenuBtn>)}
        <IBtn i="MessageSquareShare" s={16} title="In den Chat|Send to chat" onClick={() => toChat(e)} /></div></div>}</div>
}

/* ------------------------------------------------------------ rulebooks */
const busy = signal({}) // book id -> share of pages read
const running = new Set()
async function makeIndex(id, file) {
  if (running.has(id)) return; running.add(id)
  try {
    const { indexBook } = await import('../sheet/Book.jsx'), r = await indexBook(file, p => (busy.value = { ...busy.value, [id]: p }))
    S.up(id, { pages: r.pages, chars: r.chars < r.pages * 20 ? 0 : r.chars })
    if (r.chars < r.pages * 20) S.toast('Das Buch besteht nur aus Bildern. Es lässt sich lesen, aber nicht durchsuchen|This book only contains images. It can be read but not searched')
  } catch (e) { console.error(e); S.toast('Der Text des Buchs lässt sich nicht auslesen|The text of this book cannot be read', 'bad') }
  running.delete(id); const { [id]: _, ...rest } = busy.value; busy.value = rest
}
const addBooks = async (as) => { for (const a of as) { const id = S.add({ type: 'book', name: a.name.replace(/\.pdf$/i, '').replace(/_/g, ' '), file: a.id, view: [], owner: S.me.value.id }); await makeIndex(id, a.id) } }
const openBook = (b, page, q) => S.emit('open', { type: 'book', id: b.id, page, q, at: Date.now() })

function FolderDialog({ onClose }) {
  const [ls, sl] = useState(null), [on, so] = useState([]), [wait, sw] = useState(false)
  useEffect(() => { api('/bookfolder').then(sl, e => { S.fail(e); onClose() }) }, [])
  const go = async () => { sw(true); const done = []; for (const path of on) try { done.push(await api('/bookfolder', 'POST', { path, game: S.game.value.id })) } catch (e) { S.fail(e) } loadAssets(); onClose(); addBooks(done) }
  return <Dialog title="Aus dem Server-Ordner|From the server folder" onClose={onClose}><p class="hint">{t('Lege PDFs in den Ordner „regelwerke“ im Datenordner von Tafelrunde, unter ZimaOS: /DATA/AppData/tafelrunde/data/regelwerke|Put PDFs into the “regelwerke” folder inside Tafelrunde’s data folder, on ZimaOS: /DATA/AppData/tafelrunde/data/regelwerke')}</p>
    {ls && !ls.length && <Empty i="FolderOpen">{t('Der Ordner ist noch leer.|The folder is still empty.')}</Empty>}
    {ls?.map(f => <label class="chk" key={f.path}><input type="checkbox" checked={on.includes(f.path)} onChange={() => so(on.includes(f.path) ? on.filter(x => x !== f.path) : [...on, f.path])} /><span>{f.path}<small>{(f.size / 1048576).toFixed(0)} MB</small></span></label>)}
    <div class="row end"><Btn onClick={onClose}>{t('Abbrechen|Cancel')}</Btn><Btn kind="pri" disabled={!on.length || wait} onClick={go}>{wait ? t('Wird übernommen …|Adding …') : t('Übernehmen|Add')}</Btn></div></Dialog>
}

export function RulesPanel() {
  const gm = S.isGm(), g = S.game.value, refs = Object.keys(REF), [q, sq] = useState(''), [sys, ss] = useState(REF[g.system] ? g.system : refs[0]), [data, sd] = useState([]), [cat, sc] = useState(''), [hits, sh] = useState(null), [dlg, sg] = useState(false), [max, sm] = useState(60)
  const books = S.list('book').sort(S.cmp), lq = q.trim().toLowerCase()
  useEffect(() => { let dead; sd([]); sc(''); loadRef(sys).then(x => !dead && sd(x), S.fail); return () => { dead = true } }, [sys])
  useEffect(() => { sm(60) }, [q, cat, sys])
  useEffect(() => { if (lq.length < 2 || !books.length) return sh(null); let dead; const tm = setTimeout(async () => { try { const r = await api(`/games/${g.id}/books/search?q=${encodeURIComponent(lq)}`); if (!dead) sh(r) } catch (e) { if (!dead) S.fail(e) } }, 350); return () => { dead = true; clearTimeout(tm) } }, [lq, books.length])
  const vis = data.filter(e => gm || e.c !== MONSTERS), cats = [...new Set(vis.map(e => e.c))]
  const ls = (lq ? vis.filter(e => (!cat || e.c === cat) && lq.split(/\s+/).every(w => (t(e.n) + ' ' + t(e.s) + ' ' + t(e.d)).toLowerCase().includes(w))) : cat ? vis.filter(e => e.c === cat) : []).sort((a, b) => (lq ? t(b.n).toLowerCase().includes(lq) - t(a.n).toLowerCase().includes(lq) : 0) || (a.g ?? 0) - (b.g ?? 0) || (a.g == null ? t(a.n).localeCompare(t(b.n)) : 0))
  return <div class="panel rules">
    {gm && S.user.value.ai && <AskRules books={books} open={openBook} />}
    <input type="search" placeholder={t('Regeln und Bücher durchsuchen|Search rules and books')} value={q} onInput={e => sq(e.currentTarget.value)} />
    {hits && <section><h3>{t('In den Büchern|In the books')}</h3>{hits.slice(0, 25).map(h => { const b = S.get(h.book); return b && <button type="button" class="bhit" key={h.book + h.page} onClick={() => openBook(b, h.page, q.trim())}><b>{b.name}, {t('Seite {n}|page {n}', { n: h.page })}</b><small>{h.text}</small></button> })}{!hits.length && <p class="hint">{t('Nichts gefunden|Nothing found')}</p>}</section>}
    {(gm || !!books.length) && <section><div class="row"><h3>{t('Bücher|Books')}</h3><i class="sp" />{gm && <MenuBtn i="Plus" title="Regelwerk hinzufügen|Add rulebook"><MI i="Upload" onClick={async () => addBooks(await uploadFiles(await pickFiles('application/pdf'), 'Regelwerke'))}>{t('PDFs hochladen|Upload PDFs')}</MI><MI i="Images" onClick={async () => { const id = await pickImage(['pdf']), a = id && (assets.value || []).find(x => x.id === id); if (a) addBooks([a]) }}>{t('Aus der Bibliothek|From the library')}</MI>{S.user.value.admin && <MI i="FolderOpen" onClick={() => sg(true)}>{t('Aus dem Server-Ordner|From the server folder')}</MI>}</MenuBtn>}</div>
      {uploads.value.map(u => <label class="upl" key={u.id}><span>{u.name}</span><progress value={u.p} /></label>)}
      {!books.length && <p class="hint">{t('Lade deine Regelwerke als PDF hoch. Sie bleiben auf deinem Server, lassen sich hier lesen und im Volltext durchsuchen.|Upload your rulebooks as PDF. They stay on your server and can be read and searched right here.')}</p>}
      {books.map(b => <div class="li" key={b.id}><button type="button" class="lim" onClick={() => openBook(b)}><Ic n="BookMarked" s={20} /><span><b>{b.name}</b><small>{busy.value[b.id] != null ? t('Text wird gelesen: {n} %|Reading text: {n}%', { n: Math.round(busy.value[b.id] * 100) }) : b.pages ? t('{n} Seiten|{n} pages', { n: b.pages }) + (b.chars ? '' : t(', nur Bilder|, images only')) : t('Noch nicht durchsuchbar|Not searchable yet')}</small></span></button>
        {gm && <MenuBtn>{busy.value[b.id] == null && <MI i="ScanSearch" onClick={() => makeIndex(b.id, b.file)}>{b.pages ? t('Text neu einlesen|Read text again') : t('Durchsuchbar machen|Make searchable')}</MI>}<MI i="Pencil" onClick={async () => { const n = await ask({ title: 'Umbenennen|Rename', input: true, value: b.name }); if (n?.trim()) S.up(b.id, { name: n.trim() }) }}>{t('Umbenennen|Rename')}</MI><MI i={b.view?.includes('all') ? 'EyeOff' : 'Eye'} onClick={() => S.up(b.id, { view: b.view?.includes('all') ? [] : ['all'] })}>{b.view?.includes('all') ? t('Nicht mehr für alle|Stop sharing') : t('Für alle freigeben|Share with everyone')}</MI><MI i="Trash2" danger onClick={async () => (await confirmDel(t('„{n}“ verschwindet aus dieser Runde. Die Datei bleibt in deiner Bibliothek.|“{n}” is removed from this game. The file stays in your library.', { n: b.name }))) && S.del(b.id)}>{t('Aus der Runde entfernen|Remove from game')}</MI></MenuBtn>}</div>)}</section>}
    <section><div class="row"><h3>{t('Nachschlagen|Reference')}</h3><i class="sp" /><Select v={sys} on={ss} opts={refs.map(k => [k, SYSTEMS[k].name])} aria-label={t('Regelwerk|System')} /></div>
      <div class="chips">{cats.map(c => <button type="button" key={c} class={`chip ${cat === c ? 'on' : ''}`} aria-pressed={cat === c} onClick={() => sc(cat === c ? '' : c)}>{t(c)}</button>)}</div>
      {ls.slice(0, max).map(e => <Entry key={e.c + e.n} e={e} sys={sys} />)}{ls.length > max && <Btn kind="ghost sm" onClick={() => sm(max + 100)}>{t('Weitere {n} zeigen|Show {n} more', { n: ls.length - max })}</Btn>}
      {!ls.length && <p class="hint">{lq ? t('Kein Eintrag passt dazu.|No entry matches.') : t('Wähle ein Thema oder suche oben.|Pick a topic or search above.')}</p>}</section>
    {dlg && <FolderDialog onClose={() => sg(false)} />}
  </div>
}

export function BookWin({ w }) {
  const b = S.useDoc(w.id); if (!b) { setTimeout(() => closeWin(w.key)); return null }
  return <Win w={w} title={b.name} icon="BookMarked" tools={S.isGm() && <Share b={b} />}><Suspense fallback={<p class="hint">{t('Buch wird geöffnet …|Opening book …')}</p>}><Book d={b} w={w} game={S.game.value.id} /></Suspense></Win>
}
function Share({ b }) {
  const [o, so] = useState(false)
  return <><IBtn i="Users" title="Wer darf mitlesen?|Who may read this?" on={!!b.view?.length} onClick={() => so(true)} />{o && <Dialog title="Buch freigeben|Share book" onClose={() => so(false)}><Perm l="Darf lesen und durchsuchen|May read and search" v={b.view} on={x => S.up(b.id, { view: x })} /><Field l="Name|Name"><Text v={b.name} on={x => x.trim() && S.up(b.id, { name: x.trim() })} /></Field></Dialog>}</>
}
