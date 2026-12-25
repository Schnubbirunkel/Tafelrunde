// Clearing out uploads of all accounts, for whoever manages the server.
import { useEffect, useState } from 'preact/hooks'
import { t, lang } from './i18n.js'
import * as S from './store.js'
import { api } from './api.js'
import { Ic, Btn, Select, Seg, Dialog, Empty, confirmDel, assets } from './ui.jsx'
import { src } from './art.js'

const num = (n, d) => n.toLocaleString(lang.value, { maximumFractionDigits: d })
export const bytes = (b) => (b >= 1073741824 ? num(b / 1073741824, 1) + ' GB' : b >= 1048576 ? num(b / 1048576, b < 10485760 ? 1 : 0) + ' MB' : b ? num(Math.max(1, b / 1024), 0) + ' KB' : '0 MB')
const sum = (ls) => ls.reduce((n, x) => n + x.size, 0), day = (d) => new Date(d).toLocaleDateString(lang.value, { day: 'numeric', month: 'short', year: 'numeric' })
const ICON = { audio: 'Music', pdf: 'FileText', video: 'Film', zip: 'FileArchive' }, PAGE = 200
const state = (f) => (!f.used ? 'free' : f.chats.length && !f.games.length ? 'chat' : 'used')
const names = (gs) => gs.slice(0, 3).map(g => t('{n} (zuletzt gespielt am {d})|{n} (last played {d})', { n: g.name, d: day(g.updated) })).join(', ') + (gs.length > 3 ? t(' und {n} weitere| and {n} more', { n: gs.length - 3 }) : '')
const where = (f) => (f.broken ? t('Abgebrochener Upload|Aborted upload') : f.library ? t('Bei den gemeinsamen Regelwerken|One of the shared rulebooks') + (f.games.length ? ', ' + t('In Benutzung: |In use: ') + names(f.games) : '') : f.games.length ? t('In Benutzung: |In use: ') + names(f.games) : f.chats.length ? t('Nur noch im Chat: |Only in the chat: ') + names(f.chats) : f.used ? t('In den Einstellungen eines Kontos|In an account’s settings') : t('Nirgends benutzt|Not used anywhere'))

export function StorageDialog({ users, user = '', onClose, onChange }) {
  const [d, sd] = useState(null), [who, sw] = useState(user), [st, ss] = useState('free'), [age, sa] = useState('0'), [sort, so] = useState('size'), [sel, sl] = useState(new Set()), [max, sm] = useState(PAGE), [busy, sb] = useState(false)
  const load = () => api('/admin/files').then(sd).catch(S.fail); useEffect(() => { load() }, [])
  if (!d) return <Dialog wide title="Speicher aufräumen|Clear out storage" onClose={onClose}><p>{t('Dateien werden geprüft …|Checking files …')}</p></Dialog>
  const name = Object.fromEntries(users.map(u => [u.id, u.name])), mine = d.files.filter(f => !who || f.user === who), of = (k) => mine.filter(f => state(f) === k)
  const ls = (st === 'all' ? mine : of(st)).filter(f => f.created <= Date.now() - age * 864e5); if (sort === 'old') ls.sort((a, b) => a.created - b.created)
  const on = ls.filter(f => sel.has(f.id)), all = ls.length > 0 && on.length === ls.length, pick = (ids, v) => { const n = new Set(sel); for (const id of ids) v ? n.add(id) : n.delete(id); sl(n) }
  const del = async (body, text) => {
    if (!await confirmDel(text.replaceAll('|', '/'))) return // file names may contain the language separator
    sb(true)
    try {
      const r = await api('/admin/files/delete', 'POST', body); assets.value = null; sl(new Set())
      S.toast(t('{b} freigegeben|Freed {b}', { b: bytes(r.size) }) + (r.kept ? t('. {n} Dateien sind geblieben, weil sie inzwischen benutzt werden|. {n} files were kept because they are in use by now', { n: r.kept }) : ''))
      await load(); onChange()
    } catch (e) { S.fail(e) } sb(false)
  }
  const go = () => {
    const used = on.filter(f => f.used), gs = [...new Set(used.flatMap(f => [...f.games, ...f.chats, ...(f.library ? [{ name: t('Gemeinsame Regelwerke|Shared rulebooks') }] : [])]).map(g => g.name))]
    del({ ids: on.map(f => f.id), used: used.map(f => f.id) }, (on.length === 1 ? t('„{n}“, {b}.|“{n}”, {b}.', { n: on[0].name, b: bytes(sum(on)) }) : t('{n} Dateien, zusammen {b}.|{n} files, {b} in total.', { n: on.length, b: bytes(sum(on)) }))
      + (used.length ? ' ' + t('Achtung, noch in Benutzung ({n}) und danach weg in: {g}.|Careful, still in use ({n}) and gone afterwards in: {g}.', { n: used.length, g: gs.slice(0, 5).join(', ') + (gs.length > 5 ? ' …' : '') || t('Einstellungen eines Kontos|an account’s settings') }) : '') + ' ' + t('Das lässt sich nicht rückgängig machen.|This cannot be undone.'))
  }
  return <Dialog wide title="Speicher aufräumen|Clear out storage" onClose={onClose}>
    <p>{t('Unbenutzt: {a}. In Benutzung: {b}. Nur noch im Chat: {c}.|Unused: {a}. In use: {b}. Only in the chat: {c}.', { a: bytes(sum(of('free'))), b: bytes(sum(of('used'))), c: bytes(sum(of('chat'))) })}</p>
    <p class="hint">{t('Unbenutzt heißt: Die Datei kommt in keiner Runde, keinem Chat, keinem Konto und nicht bei den gemeinsamen Regelwerken vor. Es kann trotzdem etwas dabei sein, das jemand für später hochgeladen hat.|Unused means the file does not appear in any game, chat, account or among the shared rulebooks. It may still be something a person uploaded for later.')}</p>
    <div class="row wrap stf"><Seg label="Verwendung|Usage" v={st} on={ss} opts={[['free', 'Unbenutzt|Unused'], ['chat', 'Nur im Chat|Only in chat'], ['used', 'In Benutzung|In use'], ['all', 'Alle|All']]} />
      <Select v={who} on={sw} aria-label={t('Konto|Account')} opts={[['', 'Alle Konten|All accounts'], ...users.map(u => [u.id, u.name])]} />
      <Select v={age} on={sa} aria-label={t('Alter|Age')} opts={[['0', 'Jedes Alter|Any age'], ['30', 'Älter als 30 Tage|Older than 30 days'], ['90', 'Älter als 90 Tage|Older than 90 days'], ['365', 'Älter als 1 Jahr|Older than 1 year']]} />
      <Select v={sort} on={so} aria-label={t('Reihenfolge|Order')} opts={[['size', 'Größte zuerst|Largest first'], ['old', 'Älteste zuerst|Oldest first']]} /></div>
    {d.strays.n > 0 && <div class="row note"><Ic n="FileX" /><span>{t('Dazu liegen {b} an Resten auf der Platte, die zu keinem Konto mehr gehören.|There are also {b} of leftovers on the disk that belong to no account.', { b: bytes(d.strays.size) })}</span><i class="sp" /><Btn kind="sm" disabled={busy} onClick={() => del({ strays: true }, t('Reste ohne Konto, {b}.|Leftovers without an account, {b}.', { b: bytes(d.strays.size) }))}>{t('Reste löschen|Delete leftovers')}</Btn></div>}
    {ls.length ? <><label class="chk"><input type="checkbox" checked={all} indeterminate={on.length > 0 && !all} onChange={() => pick(ls.map(f => f.id), !all)} /><span>{t('Alle {n} auswählen, {b}|Select all {n}, {b}', { n: ls.length, b: bytes(sum(ls)) })}</span></label>
      <div class="ulist stl">{ls.slice(0, max).map(f => <div class={`li ${sel.has(f.id) ? 'on' : ''}`} key={f.id}><label class="lim"><input type="checkbox" checked={sel.has(f.id)} onChange={e => pick([f.id], e.currentTarget.checked)} /><span class="thumb">{f.thumb ? <img src={src(f.id, true)} alt="" loading="lazy" /> : <Ic n={ICON[f.kind] || 'Image'} />}</span><span><b>{f.name}</b><small>{bytes(f.size)}, {name[f.user]}, {day(f.created)}</small><small class={f.used ? 'inuse' : ''}>{where(f)}</small></span></label>
        {!f.broken && f.kind !== 'zip' && <a class="ib" href={'/a/' + f.id} target="_blank" rel="noreferrer" title={t('Datei ansehen|View file')} aria-label={t('Datei ansehen|View file')}><Ic n="ExternalLink" /></a>}</div>)}
        {ls.length > max && <Btn onClick={() => sm(max + PAGE)}>{t('{n} weitere zeigen|Show {n} more', { n: Math.min(PAGE, ls.length - max) })}</Btn>}</div></>
      : <Empty i="Sparkles">{t('Hier gibt es nichts aufzuräumen.|Nothing to clear out here.')}</Empty>}
    <div class="row end"><Btn i="Trash2" kind="danger" disabled={!on.length || busy} onClick={go}>{on.length ? t('{n} löschen, {b}|Delete {n}, {b}', { n: on.length, b: bytes(sum(on)) }) : t('Löschen|Delete')}</Btn></div>
  </Dialog>
}
