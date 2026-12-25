import { useEffect, useRef, useState } from 'preact/hooks'
import { lazy, Suspense } from 'preact/compat'
import { t } from '../i18n.js'
import * as S from '../store.js'
import { api } from '../api.js'
import { bookSystem } from '../../../shared/rulebooks.js'
import { SYSTEMS, attr, systemOf } from '../../../shared/systems.js'
import { Win, Ic, IBtn, Btn, Dialog, MenuBtn, MI, Perm, Select, Text, Field, ask, confirmDel, closeWin, pickFiles, pickImage, uploadFiles, uploads, assets } from '../ui.jsx'
import { sendChat } from './Chat.jsx'
import { AskRules, askAi, BookSystem } from './Ai.jsx'
import { LibraryDialog, FolderDialog, busy, readBook, offerBook } from '../Library.jsx'
const Book = lazy(() => import('../sheet/Book.jsx'))

/* ------------------------------------------------------------ reference */
// one file per system, loaded when first needed; every text is 'Deutsch|English'
// c category, n name, s subtitle, d description, f facts, g order, a what goes on a sheet
const REF = { dnd5e: () => import('../../../shared/ref/dnd5e.json'), dsa5: () => import('../../../shared/ref/dsa5.json'), coc7: () => import('../../../shared/ref/coc7.json'), deltagreen: () => import('../../../shared/ref/deltagreen.json'), bladerunner: () => import('../../../shared/ref/bladerunner.json'), cyberpunk2020: () => import('../../../shared/ref/cyberpunk2020.json') }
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
const makeIndex = async (id, file) => { const r = await readBook(file); if (r) S.up(id, { pages: r.pages, chars: r.chars }) }
// all of them first, so that none is missing if the page is closed while the texts are read
const addBooks = async (as) => { const ls = as.map(a => [S.add({ type: 'book', name: a.name.replace(/\.pdf$/i, '').replace(/_/g, ' '), file: a.id, view: [], owner: S.me.value.id }), a.id]); for (const [id, file] of ls) await makeIndex(id, file) }
/** Add a book the AI panel found on the server, see /ai/books. */
const addFound = async (b) => {
  if (b.from === 'library') { addShared([{ ...b, id: b.file }]); return }
  if (b.chars) return void S.add({ type: 'book', name: b.name, file: b.file, pages: b.pages, chars: b.chars, view: [], owner: S.me.value.id })
  try { const a = b.from === 'folder' ? await api('/bookfolder', 'POST', { path: b.path, game: S.game.value.id }) : { id: b.file, name: b.name }; await addBooks([a]) } catch (e) { S.fail(e) }
}
const addShared = (ls) => { for (const b of ls) S.add({ type: 'book', name: b.name, file: b.id, pages: b.pages, chars: b.chars, lib: true, view: [], owner: S.me.value.id }) }
const openBook = (b, page, q) => S.emit('open', { type: 'book', id: b.id, page, q, at: Date.now() })

export function RulesPanel() {
  const gm = S.isGm(), g = S.game.value, refs = Object.keys(REF), [q, sq] = useState(''), [sys, ss] = useState(g.system), [data, sd] = useState([]), [cat, sc] = useState(''), [hits, sh] = useState(null), [dlg, sg] = useState(false), [max, sm] = useState(60), [sysBook, ssb] = useState(''), top = useRef(), find = useRef()
  const opts = refs.map(k => [k, SYSTEMS[k].name]); if (!REF[g.system]) opts.unshift([g.system, systemOf(g.system, S.get(g.system)).name]); const name = t((opts.find(o => o[0] === sys) || [0, SYSTEMS[g.system]?.name || ''])[1])
  const books = S.list('book').sort(S.cmp), lq = q.trim().toLowerCase()
  useEffect(() => { let dead; sd([]); sc(''); loadRef(sys).then(x => !dead && sd(x), S.fail); return () => { dead = true } }, [sys])
  useEffect(() => { sm(60) }, [q, cat, sys])
  useEffect(() => { if (lq.length < 2 || !books.length) return sh(null); let dead; const tm = setTimeout(async () => { try { const r = await api(`/games/${g.id}/books/search?q=${encodeURIComponent(lq)}`); if (!dead) sh(r) } catch (e) { if (!dead) S.fail(e) } }, 350); return () => { dead = true; clearTimeout(tm) } }, [lq, books.length])
  const vis = data.filter(e => gm || e.c !== MONSTERS), cats = [...new Set(vis.map(e => e.c))]
  const ls = (lq ? vis.filter(e => (!cat || e.c === cat) && lq.split(/\s+/).every(w => (t(e.n) + ' ' + t(e.s) + ' ' + t(e.d)).toLowerCase().includes(w))) : cat ? vis.filter(e => e.c === cat) : []).sort((a, b) => (lq ? t(b.n).toLowerCase().includes(lq) - t(a.n).toLowerCase().includes(lq) : 0) || (a.g ?? 0) - (b.g ?? 0) || (a.g == null ? t(a.n).localeCompare(t(b.n)) : 0))
  const ref = <section><h3>{t('Eingebautes Nachschlagewerk|Built-in reference')}</h3><Select v={sys} on={ss} opts={opts} aria-label={t('Regelwerk|System')} />{!lq && <p class="hint">{REF[sys] ? t('Kurzfassungen zu {n} in eigenen Worten: Werte, Listen, Tabellen. Das vollständige Regelbuch ist nicht dabei.|Short summaries for {n} in our own words: values, lists, tables. The full rulebook is not included.', { n: name }) : t('Für {n} gibt es keine eingebauten Einträge.|There are no built-in entries for {n}.', { n: name })}</p>}
      <div class="chips">{cats.map(c => <button type="button" key={c} class={`chip ${cat === c ? 'on' : ''}`} aria-pressed={cat === c} onClick={() => sc(cat === c ? '' : c)}>{t(c)}</button>)}</div>
      {ls.slice(0, max).map(e => <Entry key={e.c + e.n} e={e} sys={sys} />)}{ls.length > max && <Btn kind="ghost sm" onClick={() => sm(max + 100)}>{t('Weitere {n} zeigen|Show {n} more', { n: ls.length - max })}</Btn>}
      {!ls.length && <p class="hint">{lq ? t('Kein Eintrag passt dazu.|No entry matches.') : !!cats.length && t('Tippe ein Thema an oder suche oben.|Pick a topic or search above.')}</p>}</section>
  return <div class="panel rules" ref={top}>
    {gm && S.user.value.ai && <AskRules books={books} busy={busy.value} onAdd={addFound} onRead={b => makeIndex(b.id, b.file)} open={openBook} openRef={(k, n) => { ss(k); sq(n); setTimeout(() => find.current?.scrollIntoView({ block: 'start' }), 60) }} />}
    <section ref={find}><h3>{t('Stichwort suchen|Search by keyword')}</h3><p class="hint">{books.some(b => b.chars > 0) ? t('Findet jede Stelle in deinen Regelbüchern und im Nachschlagewerk, in der alle Wörter vorkommen. Ohne KI.|Finds every passage in your books and the reference that contains all the words. Without AI.') : t('Durchsucht das eingebaute Nachschlagewerk{x}. Ohne KI.|Searches the built-in reference{x}. Without AI.', { x: vis.length ? t(', zum Beispiel nach „{n}“|, for example for “{n}”', { n: t(vis[0].n).split('/')[0] }) : '' })}</p>
      <input type="search" aria-label={t('Stichwort suchen|Search by keyword')} placeholder={t('Ein oder zwei Stichwörter|One or two keywords')} value={q} onInput={e => sq(e.currentTarget.value)} />
      {lq.length > 1 && <p class="hint" role="status">{hits || !books.length ? t('{n} Treffer im Nachschlagewerk|{n} hits in the reference', { n: ls.length }) + (hits ? t(', {n} in den Büchern|, {n} in the books', { n: hits.length }) : '') : t('Sucht …|Searching …')}</p>}
      {gm && S.user.value.ai === 'ready' && lq.length > 2 && (/\?$|\s\S+\s/.test(lq) || (!ls.length && !hits?.length)) && <Btn i="WandSparkles" kind="sm" onClick={() => { askAi(q); sq(''); top.current?.scrollIntoView({ block: 'start' }) }}>{t('Diese Frage der KI stellen|Ask the AI this question')}</Btn>}</section>
    {!!hits?.length && <section><h3>{t('In den Büchern|In the books')}</h3>{hits.slice(0, 25).map(h => { const b = S.get(h.book); return b && <button type="button" class="bhit" key={h.book + h.page} onClick={() => openBook(b, h.page, q.trim())}><b>{b.name}, {t('Seite {n}|page {n}', { n: h.page })}</b><small>{h.text}</small></button> })}</section>}
    {lq && ref}
    {(gm || !!books.length) && <section><div class="row"><h3>{t('Deine Regelbücher (PDF)|Your rulebooks (PDF)')}</h3><i class="sp" />{gm && <MenuBtn i="Plus" title="Regelwerk hinzufügen|Add rulebook">{!S.user.value.guest && <MI i="LibraryBig" onClick={() => sg('lib')}>{t('Aus den gemeinsamen Regelwerken|From the shared rulebooks')}</MI>}<MI i="Upload" onClick={async () => addBooks(await uploadFiles(await pickFiles('application/pdf'), 'Regelwerke'))}>{t('PDFs hochladen|Upload PDFs')}</MI><MI i="Images" onClick={async () => { const id = await pickImage(['pdf']), a = id && (assets.value || []).find(x => x.id === id); if (a) addBooks([a]) }}>{t('Aus der Datei-Bibliothek|From the file library')}</MI>{S.user.value.admin && <MI i="FolderOpen" onClick={() => sg('folder')}>{t('Aus dem Server-Ordner|From the server folder')}</MI>}</MenuBtn>}</div>
      {uploads.value.map(u => <label class="upl" key={u.id}><span>{u.name}</span><progress value={u.p} /></label>)}
      {!books.length && <p class="hint">{t('Noch keins da. Gemeinsame Regelwerke dieses Servers erscheinen hier von selbst, eigene PDFs holst du über das Plus. Die KI schlägt dann darin nach. Alles bleibt auf deinem Server.|None yet. This server’s shared rulebooks appear here by themselves, add your own PDFs with the plus. The AI then looks things up in them. Everything stays on your server.')}</p>}
      {books.map(b => <div class="li" key={b.id}><button type="button" class="lim" onClick={() => openBook(b)}><Ic n="BookMarked" s={20} /><span><b>{b.name}</b><small>{busy.value[b.file] != null ? t('Text wird gelesen: {n} %|Reading text: {n}%', { n: Math.round(busy.value[b.file] * 100) }) : b.pages ? t('{n} Seiten|{n} pages', { n: b.pages }) + (b.chars ? '' : t(', nur Bilder ohne lesbaren Text|, images without readable text')) : t('Noch nicht durchsuchbar|Not searchable yet')}{[bookSystem(b)].map(k => (k ? ', ' + (k === 'all' ? t('für alle Systeme|for all systems') : t(systemOf(k, S.get(k)).name)) : ''))}</small></span></button>
        {gm && <MenuBtn>{busy.value[b.file] == null && (!b.lib || S.user.value.admin) && <MI i="ScanSearch" onClick={() => makeIndex(b.id, b.file)}>{b.pages ? t('Text neu einlesen|Read text again') : t('Durchsuchbar machen|Make searchable')}</MI>}<MI i="Tag" onClick={() => ssb(b.id)}>{t('Regelsystem festlegen|Set system')}</MI><MI i="Pencil" onClick={async () => { const n = await ask({ title: 'Umbenennen|Rename', input: true, value: b.name }); if (n?.trim()) S.up(b.id, { name: n.trim() }) }}>{t('Umbenennen|Rename')}</MI><MI i={b.view?.includes('all') ? 'EyeOff' : 'Eye'} onClick={() => S.up(b.id, { view: b.view?.includes('all') ? [] : ['all'] })}>{b.view?.includes('all') ? t('Nicht mehr für alle|Stop sharing') : t('Für alle freigeben|Share with everyone')}</MI>{S.user.value.admin && !b.lib && <MI i="LibraryBig" onClick={async () => { if (await offerBook(b.file, b.name)) S.up(b.id, { lib: true }) }}>{t('Allen Spielleitungen anbieten|Offer to all GMs')}</MI>}<MI i="Trash2" danger onClick={async () => (await confirmDel(b.lib ? t('„{n}“ verschwindet aus dieser Runde und kommt nicht von selbst zurück. Über das Plus holst du es bei Bedarf wieder.|“{n}” is removed from this game and will not come back by itself. You can add it again with the plus.', { n: b.name }) : t('„{n}“ verschwindet aus dieser Runde. Die Datei bleibt in deiner Bibliothek.|“{n}” is removed from this game. The file stays in your library.', { n: b.name }))) && S.del(b.id)}>{t('Aus der Runde entfernen|Remove from game')}</MI></MenuBtn>}</div>)}</section>}
    {!lq && ref}
    {sysBook && S.get(sysBook) && <Dialog title={t('Regelsystem von „{n}“|System of “{n}”', { n: S.get(sysBook).name })} onClose={() => ssb('')}><p class="hint">{t('Die KI benutzt nur Bücher zum Regelsystem der Runde. Lesen und durchsuchen kannst du alle.|The AI only uses books for the game’s system. You can read and search all of them.')}</p><BookSystem b={S.get(sysBook)} onDone={() => ssb('')} /></Dialog>}
    {dlg === 'folder' && <FolderDialog onClose={() => sg(false)} onDone={addBooks} />}{dlg === 'lib' && <LibraryDialog have={books.map(b => b.file)} onAdd={addShared} onClose={() => sg(false)} />}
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
