import { useEffect, useRef, useState } from 'preact/hooks'
import * as pdfjs from 'pdfjs-dist'
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { t } from '../i18n.js'
import { src } from '../art.js'
import { IBtn, Btn, Text, Empty } from '../ui.jsx'
pdfjs.GlobalWorkerOptions.workerSrc = worker
export const OPT = { cMapUrl: '/pdf/cmaps/', cMapPacked: true, standardFontDataUrl: '/pdf/standard_fonts/', wasmUrl: '/pdf/wasm/', isEvalSupported: false }
export const keyOf = (n) => String(n).replace(/\./g, '․') // dots separate paths in updates

const toView = ([a, b, c, d, e, f], [x0, y0, x1, y1]) => { const X = [a * x0 + c * y0 + e, a * x1 + c * y1 + e], Y = [b * x0 + d * y0 + f, b * x1 + d * y1 + f]; return [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)] }
function Page({ doc, n, width, values, edit, onValue }) {
  const cv = useRef(), wrap = useRef(), [f, sf] = useState([]), [vp, sv] = useState(null), [near, sn] = useState(n < 3)
  useEffect(() => { const o = new IntersectionObserver(e => e.some(x => x.isIntersecting) && sn(true), { rootMargin: '800px' }); o.observe(wrap.current); return () => o.disconnect() }, [])
  useEffect(() => {
    let task, dead
    doc.getPage(n).then(async p => {
      const b = p.getViewport({ scale: 1 }), v = p.getViewport({ scale: width / b.width }); if (dead) return; sv(v); if (!near) return
      const d = Math.min(2, devicePixelRatio || 1), c = cv.current; c.width = v.width * d; c.height = v.height * d
      task = p.render({ canvas: c, canvasContext: c.getContext('2d'), viewport: v, transform: [d, 0, 0, d, 0, 0], annotationMode: pdfjs.AnnotationMode.ENABLE_FORMS }); task.promise.catch(() => {})
      const an = await p.getAnnotations({ intent: 'display' }); if (!dead) sf(an.filter(a => a.subtype === 'Widget' && a.fieldName && !a.hidden && !a.pushButton))
    }); return () => { dead = true; task?.cancel() }
  }, [doc, n, width, near])
  return <div ref={wrap} class="pdfp" style={{ width, height: vp?.height || width * 1.414 }}><canvas ref={cv} style={{ width: '100%', height: '100%' }} />
    {vp && f.map(a => { const r = toView(vp.transform, a.rect), k = keyOf(a.fieldName), st = { left: r[0], top: r[1], width: r[2] - r[0], height: r[3] - r[1] }, v = values[k], dis = !edit || a.readOnly, h = r[3] - r[1]
      if (a.checkBox || a.radioButton) { const on = a.exportValue ?? a.buttonValue ?? 'Yes', c = v !== undefined ? v === on : a.fieldValue === on; return <input key={a.id} type={a.radioButton ? 'radio' : 'checkbox'} style={st} checked={c} disabled={dis} aria-label={a.alternativeText || a.fieldName} title={a.alternativeText || a.fieldName} onClick={() => onValue(k, c && a.checkBox ? 'Off' : on)} /> }
      if (a.fieldType === 'Ch') return <select key={a.id} style={{ ...st, fontSize: Math.min(15, h * 0.68) }} disabled={dis} value={v ?? [].concat(a.fieldValue)[0] ?? ''} aria-label={a.fieldName} onChange={e => onValue(k, e.currentTarget.value)}><option value="" />{a.options.map(o => <option value={o.exportValue}>{o.displayValue}</option>)}</select>
      const fs = a.multiLine ? 12 * vp.scale * 0.85 : Math.min(h * 0.7, a.defaultAppearanceData?.fontSize ? a.defaultAppearanceData.fontSize * vp.scale : 99, 22)
      return <Text key={a.id} area={a.multiLine} style={{ ...st, fontSize: Math.max(7, fs), textAlign: ['left', 'center', 'right'][a.textAlignment] || 'left' }} v={v ?? a.fieldValue ?? ''} on={x => onValue(k, x)} disabled={dis} maxLength={a.maxLen || undefined} aria-label={a.alternativeText || a.fieldName} title={`${a.alternativeText || a.fieldName}\n@{${a.fieldName}}`} /> })}
  </div>
}
export default function PdfSheet({ file, values, onValue, edit, onReplace, onRemove, name }) {
  const [doc, sd] = useState(null), [err, se] = useState(null), [img, si] = useState(false), [z, sz] = useState(1), box = useRef(), [bw, sb] = useState(700)
  useEffect(() => { const o = new ResizeObserver(() => box.current && sb(box.current.clientWidth - 4)); o.observe(box.current); return () => o.disconnect() }, [])
  useEffect(() => { let d; se(null); sd(null); si(false); (async () => { try { const r = await fetch(src(file)); if (!r.ok) throw 0; if (r.headers.get('content-type')?.startsWith('image/')) return si(true); d = await pdfjs.getDocument({ data: await r.arrayBuffer(), ...OPT }).promise; sd(d) } catch (e) { console.error(e); se(true) } })(); return () => d?.loadingTask?.destroy() }, [file])
  const save = async () => { for (let n = 1; n <= doc.numPages; n++) for (const a of await (await doc.getPage(n)).getAnnotations()) { if (!a.fieldName) continue; const v = values[keyOf(a.fieldName)]; if (v === undefined) continue; doc.annotationStorage.setValue(a.id, { value: a.checkBox || a.radioButton ? v === (a.exportValue ?? a.buttonValue ?? 'Yes') : v }) } const l = document.createElement('a'); l.href = URL.createObjectURL(new Blob([await doc.saveDocument()], { type: 'application/pdf' })); l.download = (name || 'Bogen').replace(/[^\p{L}\p{N} _-]/gu, '') + '.pdf'; l.click() }
  const W = Math.round(Math.min(bw, 1000) * z)
  return <div ref={box} class="pdf"><div class="row pdfbar"><IBtn i="ZoomOut" title="Kleiner|Zoom out" onClick={() => sz(Math.max(0.5, z - 0.25))} /><span>{Math.round(z * 100)} %</span><IBtn i="ZoomIn" title="Größer|Zoom in" onClick={() => sz(Math.min(3, z + 0.25))} /><i class="sp" />{doc && onValue && <Btn i="Download" kind="sm" onClick={save}>{t('Ausgefüllt herunterladen|Download filled')}</Btn>}{onReplace && <Btn i="RefreshCw" kind="sm" onClick={onReplace}>{t('Ersetzen|Replace')}</Btn>}{onRemove && <IBtn i="Trash2" title="Entfernen|Remove" onClick={onRemove} />}</div>
    <div class="pdfs">{err && <Empty i="FileX">{t('Die Datei lässt sich nicht öffnen. Lade sie noch einmal hoch.|The file cannot be opened. Upload it again.')}</Empty>}{img && <img src={src(file)} alt="" style={{ width: W }} />}{doc && Array.from({ length: doc.numPages }, (_, i) => <Page key={i} doc={doc} n={i + 1} width={W} values={values} edit={edit && !!onValue} onValue={onValue} />)}</div></div>
}
