import { useEffect, useRef, useState } from 'preact/hooks'
import * as pdfjs from 'pdfjs-dist'
import { t } from '../i18n.js'
import { src } from '../art.js'
import { api } from '../api.js'
import { OPT } from './Pdf.jsx'
import { IBtn, Empty, Ic } from '../ui.jsx'

// books can be hundreds of MB: only the parts being read are fetched
const open = (file) => pdfjs.getDocument({ url: src(file), ...OPT, disableAutoFetch: true, disableStream: true, rangeChunkSize: 262144 })

/** Read the text of every page and store it on the server for searching. */
export async function indexBook(file, onProgress) {
  const task = open(file)
  try {
    const doc = await task.promise, pages = []
    for (let n = 1; n <= doc.numPages; n++) {
      const p = await doc.getPage(n), c = await p.getTextContent(); p.cleanup()
      pages.push(c.items.map(i => (i.str ?? '') + (i.hasEOL ? '\n' : '')).join('')); onProgress?.(n / doc.numPages)
    }
    return await api(`/assets/${file}/text`, 'PUT', { pages })
  } finally { task.destroy() }
}

/** Where the search words are on a page, in page coordinates. */
async function marks(p, vp, q) {
  const words = q.toLowerCase().split(/\s+/).filter(w => w.length > 1); if (!words.length) return []
  // words are often split over several text items, so search the joined text
  const items = (await p.getTextContent()).items.filter(i => i.str), out = []; let all = ''
  const at = items.map(i => { const k = all.length; all += i.str + (i.hasEOL ? '\n' : ''); return k }), low = all.toLowerCase()
  for (const w of words) for (let k = low.indexOf(w); k >= 0; k = low.indexOf(w, k + w.length)) items.forEach((i, n) => {
    const from = Math.max(0, k - at[n]), to = Math.min(i.str.length, k + w.length - at[n]); if (from >= to || !i.width) return
    const x = i.transform[4], y = i.transform[5], u = i.width / i.str.length, [x1, y1] = vp.convertToViewportPoint(x + u * from, y - i.height * 0.2), [x2, y2] = vp.convertToViewportPoint(x + u * to, y + i.height)
    out.push({ left: Math.min(x1, x2), top: Math.min(y1, y2), width: Math.abs(x2 - x1), height: Math.abs(y2 - y1) })
  })
  return out
}

function BookPage({ doc, n, width, ratio, q, root, onSeen }) {
  const el = useRef(), cv = useRef(), [near, sn] = useState(false), [r, sr] = useState(ratio), [mk, sm] = useState([])
  useEffect(() => {
    const a = new IntersectionObserver(e => sn(e.at(-1).isIntersecting), { root: root.current, rootMargin: '700px' }), b = new IntersectionObserver(e => e.at(-1).isIntersecting && onSeen(n), { root: root.current, rootMargin: '-45% 0px -54% 0px' })
    a.observe(el.current); b.observe(el.current); return () => { a.disconnect(); b.disconnect() }
  }, [])
  useEffect(() => {
    if (!near) return
    let task, dead, page; const c = cv.current
    doc.getPage(n).then(async p => {
      if (dead) return; page = p
      const b = p.getViewport({ scale: 1 }), vp = p.getViewport({ scale: width / b.width }), d = Math.min(2, devicePixelRatio || 1)
      sr(b.height / b.width); c.width = vp.width * d; c.height = vp.height * d
      task = p.render({ canvas: c, canvasContext: c.getContext('2d'), viewport: vp, transform: [d, 0, 0, d, 0, 0] }); task.promise.catch(() => {})
      const m = q ? await marks(p, vp, q) : []; if (!dead) sm(m)
    }).catch(e => !dead && console.warn(e))
    // pages out of sight give their memory back
    return () => { dead = true; task?.cancel(); c.width = c.height = 0; page?.cleanup() }
  }, [near, width, q])
  return <div ref={el} class="pdfp" data-n={n} style={{ width, height: width * r }}><canvas ref={cv} style={{ width: '100%', height: '100%' }} />{near && mk.map((m, i) => <i key={i} class="bmark" style={m} />)}</div>
}

const Toc = ({ items, go }) => <ul class="btoc">{items.map((o, i) => <TocItem key={i} o={o} go={go} />)}</ul>
function TocItem({ o, go }) {
  const [e, se] = useState(false)
  return <li><div class="row">{o.items?.length ? <IBtn i={e ? 'ChevronDown' : 'ChevronRight'} s={14} title={e ? 'Einklappen|Collapse' : 'Aufklappen|Expand'} onClick={() => se(!e)} /> : <span class="ib" />}<button type="button" onClick={() => go(o.dest)}>{o.title}</button></div>{e && <Toc items={o.items} go={go} />}</li>
}

export default function Book({ d, w, game }) {
  const [doc, sd] = useState(null), [err, se] = useState(false), [ratio, sr] = useState(1.414), [toc, st] = useState(null), [side, ss] = useState(w.q ? 'find' : ''), [z, sz] = useState(1), [bw, sb] = useState(700), [cur, sc] = useState(1), [pg, sp] = useState(null), [q, sq] = useState(w.q || ''), [hits, sh] = useState(null)
  const box = useRef()
  useEffect(() => { const o = new ResizeObserver(() => box.current && sb(box.current.clientWidth - 24)); o.observe(box.current); return () => o.disconnect() }, [])
  useEffect(() => {
    let dead; const task = open(d.file); sd(null); se(false)
    task.promise.then(async x => { const v = (await x.getPage(1)).getViewport({ scale: 1 }); if (dead) return; sr(v.height / v.width); sd(x); const o = await x.getOutline().catch(() => null); if (!dead) st(o) }).catch(e => { if (!dead) { console.error(e); se(true) } })
    return () => { dead = true; task.destroy() }
  }, [d.file])
  const go = (n) => box.current?.querySelector(`[data-n="${Math.max(1, Math.min(doc?.numPages || 1, n))}"]`)?.scrollIntoView({ block: 'start' })
  useEffect(() => { if (doc && w.page) requestAnimationFrame(() => go(w.page)); if (w.q) sq(w.q) }, [doc, w.page, w.q, w.at])
  useEffect(() => { if (side !== 'find' || q.trim().length < 2) return sh(null); let dead; const tm = setTimeout(async () => { try { const r = await api(`/games/${game}/books/search?book=${d.id}&q=${encodeURIComponent(q)}`); if (!dead) sh(r.sort((a, b) => a.page - b.page)) } catch { if (!dead) sh([]) } }, 300); return () => { dead = true; clearTimeout(tm) } }, [q, side])
  const dest = async (x) => { try { if (typeof x === 'string') x = await doc.getDestination(x); const r = x?.[0]; if (r != null) go((typeof r === 'number' ? r : await doc.getPageIndex(r)) + 1) } catch (e) { console.warn(e) } }
  const W = Math.max(200, Math.round(Math.min(bw, 1100) * z)), mark = side === 'find' ? q.trim() : ''
  return <div class="book"><div class="row pdfbar">
    {!!toc?.length && <IBtn i="ListTree" title="Inhaltsverzeichnis|Table of contents" on={side === 'toc'} onClick={() => ss(side === 'toc' ? '' : 'toc')} />}
    {d.chars > 0 && <IBtn i="Search" title="Im Buch suchen|Search this book" on={side === 'find'} onClick={() => ss(side === 'find' ? '' : 'find')} />}<i class="sp" />
    <IBtn i="ChevronLeft" title="Vorige Seite|Previous page" onClick={() => go(cur - 1)} /><input type="text" inputmode="numeric" class="num" aria-label={t('Seite|Page')} value={pg ?? cur} onFocus={e => { sp(String(cur)); e.currentTarget.select() }} onInput={e => sp(e.currentTarget.value)} onBlur={() => sp(null)} onKeyDown={e => { if (e.key === 'Enter') { const n = +e.currentTarget.value; e.currentTarget.blur(); if (n) go(n) } }} /><span class="hint">/ {doc?.numPages || '–'}</span><IBtn i="ChevronRight" title="Nächste Seite|Next page" onClick={() => go(cur + 1)} /><i class="sp" />
    <IBtn i="ZoomOut" title="Kleiner|Zoom out" onClick={() => sz(Math.max(0.5, z - 0.25))} /><IBtn i="ZoomIn" title="Größer|Zoom in" onClick={() => sz(Math.min(3, z + 0.25))} /></div>
    <div class="bookb">{side && <aside class="bside">{side === 'toc' ? <Toc items={toc} go={dest} /> : <><input type="search" autoFocus placeholder={t('Im Buch suchen|Search this book')} value={q} onInput={e => sq(e.currentTarget.value)} />{hits?.map(h => <button type="button" class="bhit" key={h.page} onClick={() => go(h.page)}><b>{t('Seite {n}|Page {n}', { n: h.page })}</b><small>{h.text}</small></button>)}{hits && !hits.length && <p class="hint">{t('Nichts gefunden|Nothing found')}</p>}</>}</aside>}
      <div class="bpages" ref={box}>{err && <Empty i="FileX">{t('Das Buch lässt sich nicht öffnen. Vielleicht wurde die Datei aus der Bibliothek gelöscht.|The book cannot be opened. The file may have been deleted from the library.')}</Empty>}{!doc && !err && <p class="hint"><Ic n="BookOpen" /> {t('Buch wird geöffnet …|Opening book …')}</p>}{doc && Array.from({ length: doc.numPages }, (_, i) => <BookPage key={`${i}-${ratio}`} doc={doc} n={i + 1} width={W} ratio={ratio} q={mark} root={box} onSeen={sc} />)}</div></div></div>
}
