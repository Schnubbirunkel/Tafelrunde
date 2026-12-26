// The player's own picture: choose one, cut out a round piece, take it away again.
import { useEffect, useRef, useState } from 'preact/hooks'
import { signal } from '@preact/signals'
import { t } from './i18n.js'
import * as S from './store.js'
import { api, upload } from './api.js'
import { src } from './art.js'
import { Avatar, Btn, IBtn, Ic, Dialog, MenuBtn, MI, assets, pickFiles, pickImage } from './ui.jsx'
import { MAX, cover, fit, zoomAt } from './crop.js'

const OUT = 512, VIEW = 600 // size of the saved picture, pixels of the preview
const cropping = signal(null)

const load = (url) => new Promise((ok, no) => { const i = new Image(); i.onload = () => (i.naturalWidth || i.width ? ok(i) : no(new Error())); i.onerror = no; i.src = url })
/** Opens the cutting dialog for a file or an image reference. */
async function choose(from) {
  const url = from instanceof Blob ? URL.createObjectURL(from) : src(from)
  try { cropping.value = { img: await load(url), url } } catch { URL.revokeObjectURL(url); S.toast('Dieses Bild lässt sich nicht öffnen. Nimm am besten JPG, PNG oder WebP|This image cannot be opened. JPG, PNG or WebP work best', 'bad') }
}
async function save(asset) {
  const { img } = await api('/me/picture', 'PUT', { asset }), { img: _, ...settings } = S.user.value.settings || {}
  S.user.value = { ...S.user.value, settings: img ? { ...settings, img } : settings }; assets.value = null
}

function Crop({ img, onClose }) {
  const cv = useRef(), W = img.naturalWidth || img.width, H = img.naturalHeight || img.height, [v, sv] = useState(() => cover(W, H)), [busy, sb] = useState(false), pts = useRef(new Map())
  const paint = (c, n) => { c.save(); c.scale(n, n); c.translate(0.5 + v.x, 0.5 + v.y); c.rotate(v.rot * Math.PI / 2); c.scale(v.k, v.k); c.imageSmoothingQuality = 'high'; c.drawImage(img, -W / 2, -H / 2, W, H); c.restore() }
  useEffect(() => {
    const c = cv.current.getContext('2d'); c.clearRect(0, 0, VIEW, VIEW); paint(c, VIEW)
    c.fillStyle = 'rgba(8,18,22,.66)'; c.beginPath(); c.rect(0, 0, VIEW, VIEW); c.arc(VIEW / 2, VIEW / 2, VIEW / 2 - 2, 0, Math.PI * 2, true); c.fill()
    c.strokeStyle = S.user.value.settings?.color || '#fff'; c.lineWidth = 4; c.beginPath(); c.arc(VIEW / 2, VIEW / 2, VIEW / 2 - 3, 0, Math.PI * 2); c.stroke()
  }, [v])
  const at = (e) => { const b = cv.current.getBoundingClientRect(); return [(e.clientX - b.left) / b.width - 0.5, (e.clientY - b.top) / b.height - 0.5] }
  const move = (dx, dy) => sv(o => fit({ ...o, x: o.x + dx, y: o.y + dy }, W, H)), zoom = (f, x = 0, y = 0) => sv(o => zoomAt(o, f, x, y, W, H))
  // the wheel listener must not be passive, or the dialog scrolls along
  useEffect(() => { const el = cv.current, f = (e) => { e.preventDefault(); zoom(Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) * 0.004), ...at(e)) }; el.addEventListener('wheel', f, { passive: false }); return () => el.removeEventListener('wheel', f) }, [])
  const drag = (e) => {
    const m = pts.current, was = m.get(e.pointerId); if (!was) return
    const now = at(e), other = [...m].find(([id]) => id !== e.pointerId)?.[1]; m.set(e.pointerId, now)
    if (!other) return move(now[0] - was[0], now[1] - was[1])
    const d = (a) => Math.hypot(a[0] - other[0], a[1] - other[1]); move((now[0] - was[0]) / 2, (now[1] - was[1]) / 2); if (d(was) > 0.02) zoom(d(now) / d(was), (now[0] + other[0]) / 2, (now[1] + other[1]) / 2)
  }
  const key = (e) => { const s = { ArrowLeft: [-0.02, 0], ArrowRight: [0.02, 0], ArrowUp: [0, -0.02], ArrowDown: [0, 0.02] }[e.key]; if (s) move(...s); else if (e.key === '+') zoom(1.1); else if (e.key === '-') zoom(1 / 1.1); else return; e.preventDefault() }
  const done = async () => {
    sb(true)
    try {
      const c = document.createElement('canvas'); c.width = c.height = OUT; paint(c.getContext('2d'), OUT)
      const b = await new Promise(ok => c.toBlob(ok, 'image/webp', 0.9)) // browsers without WebP hand back a PNG
      const a = await upload(new File([b], `${t('Profilbild|Profile picture')}.${b.type.split('/')[1]}`, { type: b.type }), { folder: 'Profilbild' })
      await save(a.id); S.toast('Profilbild gespeichert|Profile picture saved'); onClose()
    } catch (e) { S.fail(e); sb(false) }
  }
  const lo = cover(W, H).k
  return <Dialog title="Ausschnitt wählen|Choose the section" onClose={onClose}><div class="crop">
    <canvas ref={cv} width={VIEW} height={VIEW} tabIndex={0} role="img" aria-label={t('Bild verschieben und vergrößern, auch mit Pfeiltasten, Plus und Minus|Move and zoom the image, also with arrow keys, plus and minus')} onKeyDown={key}
      onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); pts.current.set(e.pointerId, at(e)) }} onPointerMove={drag} onLostPointerCapture={e => pts.current.delete(e.pointerId)} />
    <div class="row"><Ic n="ZoomIn" /><input type="range" min="0" max="1" step="0.005" value={Math.log(v.k / lo) / Math.log(MAX)} aria-label={t('Vergrößern|Zoom')} onInput={e => { const k = lo * MAX ** +e.currentTarget.value; sv(o => zoomAt(o, k / o.k, 0, 0, W, H)) }} /><IBtn i="RotateCw" title="Drehen|Rotate" onClick={() => sv(o => fit({ ...o, rot: (o.rot + 1) % 4, x: -o.y, y: o.x }, W, H))} /></div>
    <p class="hint">{t('Ziehe das Bild zurecht. Mausrad oder zwei Finger vergrößern.|Drag the image into place. Use the wheel or two fingers to zoom.')}</p>
    <div class="row end"><Btn onClick={onClose}>{t('Abbrechen|Cancel')}</Btn><button type="button" class="btn pri" disabled={busy} onClick={done}>{busy ? t('Wird gespeichert …|Saving …') : t('Übernehmen|Apply')}</button></div></div></Dialog>
}

/** Picture with its buttons, for the account dialog and the settings at the table. */
export function PictureEdit() {
  const u = S.user.value, img = u.settings?.img, c = cropping.value
  const file = async () => { const [f] = await pickFiles('image/*', false); if (f) choose(f) }, lib = async () => { const r = await pickImage(['image'], { url: false }); if (r) choose(r) }
  const close = () => { URL.revokeObjectURL(c.url); cropping.value = null }
  return <><div class="pic" onDragOver={e => e.preventDefault()} onDrop={e => { const f = e.dataTransfer?.files[0]; if (f) { e.preventDefault(); e.stopPropagation(); choose(f) } }}>
    <button type="button" class="imgf" style={{ width: 84, height: 84 }} title={t('Profilbild ändern|Change profile picture')} aria-label={t('Profilbild ändern|Change profile picture')} onClick={file}><Avatar img={img} name={u.name} color={u.settings?.color} s={84} /></button>
    <div><div class="row"><Btn i="ImageUp" onClick={file}>{img ? t('Anderes Bild|Change picture') : t('Profilbild hochladen|Upload picture')}</Btn><MenuBtn><MI i="Images" onClick={lib}>{t('Aus Bibliothek oder fertigen Bildern|From library or built-in images')}</MI>{img && <MI i="Trash2" danger onClick={() => save(null).catch(S.fail)}>{t('Profilbild entfernen|Remove profile picture')}</MI>}</MenuBtn></div><p class="hint">{t('Alle in deinen Runden sehen es.|Everyone in your games sees it.')}</p></div></div>
    {c && <Crop key={c.url} img={c.img} onClose={close} />}</>
}
