import { useState, useEffect, useRef, useLayoutEffect } from 'preact/hooks'
import * as I from 'lucide'
import { t } from './i18n.js'
import * as S from './store.js'
import { src, autoToken, TOKEN_ICONS } from './art.js'
import { MONSTERS, monsterRef } from './monsters.js'
import { api, upload } from './api.js'
import { busy, modals } from './glass.js'

const inner = (n) => (I[n] || I.Circle).map(([tag, a]) => `<${tag} ${Object.entries(a).map(([k, v]) => `${k}="${v}"`).join(' ')}/>`).join('')
const icMemo = {}
export const Ic = ({ n, s = 18, ...p }) => <svg class="ic" width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: icMemo[n] ||= inner(n) }} {...p} />
/** Icon button; the title doubles as its accessible name. */
export const IBtn = ({ i, title, on, danger, s, class: c = '', ...p }) => <button type="button" class={`ib ${on ? 'on' : ''} ${danger ? 'danger' : ''} ${c}`} title={t(title)} aria-label={t(title)} aria-pressed={on === undefined ? undefined : !!on} {...p}><Ic n={i} s={s} /></button>
export const Btn = ({ i, children, kind = '', ...p }) => <button type="button" class={`btn ${kind}`} {...p}>{i && <Ic n={i} s={16} />}<span>{children}</span></button>
export const Avatar = ({ img, name, color, s = 32 }) => <span class="av" style={{ width: s, height: s, borderColor: color }}><img src={src(img, true) || src(autoToken(name, color || '#5b7f8a'))} alt="" loading="lazy" onError={e => { e.currentTarget.onerror = null; e.currentTarget.src = src(autoToken(name, color || '#5b7f8a')) }} /></span>
export const Field = ({ l, hint, children, class: c = '' }) => <label class={`field ${c}`}><span class="fl">{t(l)}</span>{children}{hint && <span class="hint">{t(hint)}</span>}</label>
export const Check = ({ l, hint, v, on, dis }) => <label class="chk"><input type="checkbox" checked={!!v} disabled={dis} onChange={e => on(e.currentTarget.checked)} /><span>{t(l)}{hint && <small>{t(hint)}</small>}</span></label>
/** Segmented control. A pill glides to the chosen button. */
export function Seg({ v, on, opts, label }) {
  const r = useRef(), [p, sp] = useState(null)
  useLayoutEffect(() => {
    const e = r.current, f = () => { const b = e.querySelector('button.on'); sp(o => { const n = b?.offsetWidth ? [b.offsetLeft, b.offsetTop, b.offsetWidth, b.offsetHeight] : null; return String(o) === String(n) ? o : n }) }
    f(); const ro = new ResizeObserver(f); ro.observe(e); return () => ro.disconnect()
  }, [v, opts.map(o => o[1]).join()])
  return <div ref={r} class={`seg ${p ? 'pill' : ''}`} role="group" aria-label={t(label)}>{p && <i class="segp" style={{ transform: `translate(${p[0]}px,${p[1]}px)`, width: p[2], height: p[3] }} />}{opts.map(([k, l, ic]) => <button type="button" key={k} class={v === k ? 'on' : ''} aria-pressed={v === k} title={t(l)} onClick={() => on(k)}>{ic ? <Ic n={ic} s={17} /> : t(l)}</button>)}</div>
}
export const Select = ({ v, on, opts, ...p }) => <select value={v ?? ''} onChange={e => on(e.currentTarget.value)} {...p}>{opts.map(([k, l]) => <option key={k} value={k}>{t(l)}</option>)}</select>
export const Empty = ({ i, children }) => <div class="empty"><Ic n={i} s={26} /><p>{children}</p></div>

/** Text input that keeps its own draft while focused, so remote updates never eat typing. */
export function Text({ v, on, area, live, class: c, ...p }) {
  const [d, sd] = useState(null), tm = useRef(), cur = useRef(null)
  const now = useRef(); now.current = { v, on } // a delayed change must go to what is on screen by then, not to an old copy of the list around it
  const flush = () => { clearTimeout(tm.current); const x = cur.current; cur.current = null; if (x !== null && x !== String(now.current.v ?? '')) now.current.on(x) }
  useEffect(() => flush, [])
  const P = { value: d ?? v ?? '', class: c, onFocus: () => { sd(String(v ?? '')); cur.current = null }, onInput: e => { const x = e.currentTarget.value; sd(x); cur.current = x; clearTimeout(tm.current); tm.current = setTimeout(flush, live ? 0 : 500) }, onBlur: () => { flush(); sd(null) }, ...p }
  return area ? <textarea {...P} /> : <input type="text" onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()} {...P} />
}
/** Number input that also understands +5, -3 and =10. */
export function Num({ v, on, min, max, rel, ...p }) {
  const [d, sd] = useState(null), typed = useRef(false) // leaving the field untouched must not add a shown -1 once more
  const done = (x) => { sd(null); if (!typed.current) return; typed.current = false; x = String(x).trim().replace(',', '.'); if (x === '') return !(min > 0) && v !== '' && v != null && on(''); let n = rel && /^[+-]\d/.test(x) ? (+v || 0) + +x : +x.replace(/^=/, ''); if (!Number.isFinite(n)) return; if (min != null) n = Math.max(min, n); if (max != null) n = Math.min(max, n); if (n !== v) on(n) }
  return <input type="text" inputmode={rel ? 'text' : 'decimal'} class="num" value={d ?? v ?? ''} onFocus={e => { typed.current = false; sd(String(v ?? '')); e.currentTarget.select() }} onInput={e => { typed.current = true; sd(e.currentTarget.value) }} onBlur={e => done(e.currentTarget.value)} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (!rel && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); const n = Math.min(max ?? Infinity, Math.max(min ?? -Infinity, (+e.currentTarget.value.replace(',', '.') || 0) + (e.key === 'ArrowUp' ? 1 : -1))); typed.current = false; sd(String(n)); on(n) } }} {...p} />
}
export const Color = ({ v, on, none, title = 'Farbe|Color' }) => <span class="color"><input type="color" value={v || '#ffffff'} title={t(title)} aria-label={t(title)} onInput={e => on(e.currentTarget.value)} />{none && <button type="button" class="ib sm" title={t('Keine Farbe|No color')} aria-label={t('Keine Farbe|No color')} onClick={() => on('')}><Ic n={v ? 'X' : 'Ban'} s={14} /></button>}</span>

export function Dialog({ title, onClose, children, wide }) {
  const r = useRef()
  useEffect(() => { const el = r.current; el.showModal(); modals.value++; return () => { modals.value--; if (el.open) el.close() } }, [])
  return <dialog ref={r} class={`dlg ${wide ? 'wide' : ''}`} onCancel={e => { e.preventDefault(); onClose() }} onPointerDown={e => e.target === r.current && onClose()}><div class="dlg-in"><header><h2>{t(title)}</h2><IBtn i="X" title="Schließen|Close" onClick={onClose} /></header><div class="dlg-b">{children}</div></div></dialog>
}
/* one dialog at a time, usable from anywhere: await ask({...}) */
import { signal } from '@preact/signals'
const asking = signal(null)
export const ask = (o) => new Promise(res => (asking.value = { ...o, res }))
export const confirmDel = (what) => ask({ title: 'Wirklich löschen?|Delete this?', text: what, ok: 'Löschen|Delete', danger: true })
export function AskHost() {
  const a = asking.value, [v, sv] = useState(''), ref = useRef()
  useEffect(() => { sv(a?.value ?? ''); setTimeout(() => ref.current?.select?.(), 30) }, [a])
  if (!a) return null
  const end = (x) => { asking.value = null; a.res(x) }
  return <Dialog title={a.title} onClose={() => end(null)}><form onSubmit={e => { e.preventDefault(); end(a.input ? v : true) }}>{a.text && <p>{t(a.text)}</p>}{a.input && (a.opts ? <Select v={v} on={sv} opts={a.opts} /> : <input ref={ref} type="text" value={v} placeholder={t(a.ph)} onInput={e => sv(e.currentTarget.value)} autoFocus />)}<div class="row end">{<Btn onClick={() => end(null)}>{t('Abbrechen|Cancel')}</Btn>}<button class={`btn ${a.danger ? 'danger' : 'pri'}`} type="submit">{t(a.ok || 'Übernehmen|Apply')}</button></div></form></Dialog>
}
/** Running version, for bug reports. A tab left open over an update still runs the old page. */
export function Version() {
  const [v, sv] = useState(S.user.value?.version); useEffect(() => { api('/me').then(r => r.user && sv(r.user.version)).catch(() => {}) }, [])
  return <p class="hint ver"><a href={`https://github.com/Schnubbirunkel/Tafelrunde/releases/tag/v${__VERSION__}`} target="_blank" rel="noreferrer">Tafelrunde {__VERSION__}</a>{v && v !== __VERSION__ && <> <span>{t('Auf dem Server läuft schon {v}.|The server already runs {v}.', { v })}</span> <Btn i="RefreshCw" kind="sm" onClick={() => location.reload()}>{t('Seite neu laden|Reload page')}</Btn></>}</p>
}
export const Toasts = () => <div class="toasts" role="status">{S.toasts.value.map(x => <div key={x.id} class={`toast ${x.tone}`}>{x.msg}</div>)}</div>

/** Context menu at S.menu-like position, kept inside the window. */
export function Menu({ x, y, onClose, children }) {
  const r = useRef()
  useLayoutEffect(() => { const e = r.current, w = e.offsetWidth, h = e.offsetHeight; e.style.left = Math.max(6, Math.min(x, innerWidth - w - 6)) + 'px'; e.style.top = Math.max(6, Math.min(y, innerHeight - h - 6)) + 'px'; const f = (ev) => { if (!e.contains(ev.target)) onClose() }, k = (ev) => ev.key === 'Escape' && onClose(); setTimeout(() => addEventListener('pointerdown', f)); addEventListener('keydown', k); return () => { removeEventListener('pointerdown', f); removeEventListener('keydown', k) } }, [x, y])
  return <div ref={r} class="menu" role="menu" style={{ left: x, top: y }} onClick={e => e.target.closest('button:not([data-keep])') && onClose()}>{children}</div>
}
export const MI = ({ i, children, danger, on, ...p }) => <button type="button" role="menuitem" class={danger ? 'danger' : ''} {...p}><Ic n={i} s={16} /><span>{children}</span>{on && <Ic n="Check" s={14} />}</button>
export function MenuBtn({ i = 'EllipsisVertical', title = 'Mehr|More', label, children }) {
  const [p, sp] = useState(null), open = (e) => { e.stopPropagation(); const b = e.currentTarget.getBoundingClientRect(); sp(p ? null : [b.left, b.bottom + 4]) }
  return <>{label ? <Btn i={i} kind="sm" title={t(title)} onClick={open}>{t(label)}</Btn> : <IBtn i={i} title={title} onClick={open} />}{p && <Menu x={p[0]} y={p[1]} onClose={() => sp(null)}>{children}</Menu>}</>
}

/** Who may see / edit something. */
export function Perm({ l, v = [], on }) {
  const all = v.includes('all'), ps = S.members.value.filter(m => m.role !== 'gm')
  const tg = (id) => on(v.includes(id) ? v.filter(x => x !== id) : [...v, id])
  return <div class="field"><span class="fl">{t(l)}</span><div class="chips"><button type="button" class={`chip ${all ? 'on' : ''}`} aria-pressed={all} onClick={() => tg('all')}>{t('Alle|Everyone')}</button>{ps.map(m => <button type="button" key={m.id} class={`chip ${all || v.includes(m.id) ? 'on' : ''}`} aria-pressed={v.includes(m.id)} disabled={all} onClick={() => tg(m.id)}>{m.img ? <Avatar img={m.img} name={m.name} color={m.color} s={18} /> : <i style={{ background: m.color }} />}{m.name}</button>)}{!ps.length && <span class="hint">{t('Noch keine Mitspielenden|No players yet')}</span>}</div></div>
}

/* ---------------------------------------------------------- asset picking */
export const assets = signal(null)
export const loadAssets = async () => { try { assets.value = await api('/assets?game=' + (S.game.value?.id || '')) } catch (e) { S.fail(e) } }
export const uploads = signal([])
export async function uploadFiles(files, folder = '') {
  const done = []
  for (const f of files) {
    const u = { id: Math.random(), name: f.name, p: 0 }; uploads.value = [...uploads.value, u]
    try { const a = await upload(f, { folder, game: S.game.value?.id, onProgress: p => (uploads.value = uploads.value.map(x => (x.id === u.id ? { ...x, p } : x))) }); done.push(a); assets.value = [a, ...(assets.value || [])] } catch (e) { S.toast(`${f.name}: ${t(e.message)}`, 'bad') }
    uploads.value = uploads.value.filter(x => x.id !== u.id)
  }
  return done
}
export const pickFiles = (accept, multiple = true) => new Promise(res => { const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.multiple = multiple; i.onchange = () => res([...i.files]); i.oncancel = () => res([]); i.click() })

/** All drawn monster faces; on(ref) gets the picked one in its own colour. */
export const MonsterGrid = ({ v, on }) => <div class="igrid mons">{Object.entries(MONSTERS).map(([k, [n]]) => <button type="button" key={k} title={t(n)} aria-label={t(n)} aria-pressed={!!v?.startsWith(`mon:${k}:`)} class={v?.startsWith(`mon:${k}:`) ? 'on' : ''} onClick={() => on(monsterRef(k), t(n))}><img src={src(monsterRef(k))} alt="" width="52" height="52" /></button>)}</div>

const picking = signal(null)
/** Choose an image: library, upload, web address or built-in token. */
export const pickImage = (kinds = ['image'], { url = true } = {}) => new Promise(res => (picking.value = { kinds, url, res }))
export function PickHost() {
  const p = picking.value, [q, sq] = useState(''), [tab, st] = useState('lib'), [col, sc] = useState('#3f7d8c'), [url, su] = useState('')
  useEffect(() => { if (p && !assets.value) loadAssets() }, [p])
  if (!p) return null
  const end = (v) => { picking.value = null; p.res(v) }, isImg = p.kinds.includes('image'), tb = isImg && (p.url || tab !== 'url') ? tab : 'lib'
  const accept = p.kinds.map(k => ({ image: 'image/*', video: 'video/mp4,video/webm', pdf: 'application/pdf', audio: 'audio/*' })[k]).join(',')
  const ls = (assets.value || []).filter(a => p.kinds.includes(a.kind) && a.name.toLowerCase().includes(q.toLowerCase()))
  return <Dialog wide title={isImg ? 'Bild auswählen|Choose an image' : 'Datei auswählen|Choose a file'} onClose={() => end(null)}>
    {isImg && <Seg v={tb} on={st} opts={[['lib', 'Bibliothek|Library'], ['mon', 'Monster|Monsters'], ['icon', 'Fertige Spielsteine|Built-in tokens'], ...(p.url ? [['url', 'Webadresse|Web address']] : [])]} />}
    {tb === 'lib' && <><div class="row"><input type="search" placeholder={t('Suchen|Search')} value={q} onInput={e => sq(e.currentTarget.value)} /><Btn i="Upload" kind="pri" onClick={async () => { const a = await uploadFiles(await pickFiles(accept, false)); if (a[0]) end(a[0].id) }}>{t('Hochladen|Upload')}</Btn></div>
      {uploads.value.map(u => <progress key={u.id} value={u.p} />)}
      <div class="agrid">{ls.map(a => <button type="button" key={a.id} class="asset" title={a.name} onClick={() => end(a.id)}>{a.meta.thumb ? <img src={src(a.id, true)} alt="" loading="lazy" /> : <Ic n={a.kind === 'pdf' ? 'FileText' : a.kind === 'video' ? 'Film' : 'Image'} s={34} />}<span>{a.name}</span></button>)}</div>{!ls.length && <Empty i="Images">{t('Hier ist noch nichts. Lade eine Datei hoch.|Nothing here yet. Upload a file.')}</Empty>}</>}
    {tb === 'mon' && <MonsterGrid on={end} />}
    {tb === 'icon' && <><div class="row"><Field l="Farbe|Color"><Color v={col} on={sc} /></Field></div><div class="igrid">{TOKEN_ICONS.map(n => <button type="button" key={n} title={n} onClick={() => end(`icon:${n}:${col}`)}><img src={src(`icon:${n}:${col}`)} alt={n} width="52" height="52" /></button>)}</div></>}
    {tb === 'url' && <form class="row" onSubmit={e => { e.preventDefault(); if (/^https?:\/\//.test(url)) end(url) }}><input type="url" placeholder="https://…" value={url} onInput={e => su(e.currentTarget.value)} /><button class="btn pri">{t('Verwenden|Use')}</button></form>}
  </Dialog>
}
export const ImgField = ({ v, on, name, color, s = 84, title = 'Bild ändern|Change image' }) => <button type="button" class="imgf" title={t(title)} aria-label={t(title)} style={{ width: s, height: s }} onClick={async () => { const r = await pickImage(); if (r) on(r) }}><img src={src(v, s < 200) || src(autoToken(name, color))} alt="" /></button>

/* --------------------------------------------------------------- windows */
let zTop = 10
export function openWin(w) {
  const id = w.id ? w.type + w.id : w.type, ex = S.windows.value.find(x => x.key === id)
  if (ex) { S.windows.value = S.windows.value.map(x => (x === ex ? { ...x, ...w, z: ++zTop, min: false } : x)); return }
  const n = S.windows.value.length, [ww, h] = w.size || [760, 640], W = Math.min(ww, innerWidth - 24), H = Math.min(h, innerHeight - 90)
  S.windows.value = [...S.windows.value, { x: Math.max(70, Math.min(90 + n * 34, innerWidth - W - 12)), y: Math.max(8, Math.min(62 + n * 28, innerHeight - H - 12)), w: W, h: H, ...w, key: id, z: ++zTop }]
}
export const closeWin = (key) => (S.windows.value = S.windows.value.filter(x => x.key !== key))
export function Win({ w, title, icon, tools, children }) {
  const el = useRef(), set = (p) => (S.windows.value = S.windows.value.map(x => (x.key === w.key ? { ...x, ...p } : x)))
  const drag = (e, kind) => {
    if (e.target.closest('button') || innerWidth < 760) return; e.preventDefault(); const sx = e.clientX, sy = e.clientY, o = { ...w }, tg = e.currentTarget; tg.setPointerCapture(e.pointerId); busy('win', true)
    const mv = (ev) => { const dx = ev.clientX - sx, dy = ev.clientY - sy; if (kind) { el.current.style.width = Math.max(320, o.w + dx) + 'px'; el.current.style.height = Math.max(200, o.h + dy) + 'px' } else { el.current.style.left = Math.max(-o.w + 90, Math.min(innerWidth - 60, o.x + dx)) + 'px'; el.current.style.top = Math.max(0, Math.min(innerHeight - 40, o.y + dy)) + 'px' } }
    const upf = () => { busy('win', false); tg.removeEventListener('pointermove', mv); const b = el.current; set({ x: parseFloat(b.style.left), y: parseFloat(b.style.top), w: parseFloat(b.style.width), h: parseFloat(b.style.height) || o.h }) }
    tg.addEventListener('pointermove', mv); tg.addEventListener('lostpointercapture', upf, { once: true })
  }
  return <section ref={el} class={`win ${w.min ? 'min' : ''}`} style={{ left: w.x, top: w.y, width: w.w, height: w.min ? 'auto' : w.h, zIndex: w.z }} aria-label={title} onPointerDownCapture={() => w.z < zTop && set({ z: ++zTop })}>
    <header onPointerDown={e => drag(e)} onDblClick={e => !e.target.closest('button') && set({ min: !w.min })}><Ic n={icon} s={17} /><h2>{title}</h2>{tools}<IBtn i={w.min ? 'ChevronDown' : 'Minus'} title={w.min ? 'Aufklappen|Expand' : 'Einklappen|Collapse'} onClick={() => set({ min: !w.min })} /><IBtn i="X" title="Schließen|Close" onClick={() => closeWin(w.key)} /></header>
    {!w.min && <div class="win-b">{children}</div>}{!w.min && <div class="grip" onPointerDown={e => drag(e, 1)} />}
  </section>
}
