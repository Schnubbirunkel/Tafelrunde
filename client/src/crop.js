// Position of an image inside a square frame of size 1: centre offset x/y, scale k (frame per image pixel), quarter turns rot.
export const MAX = 8 // times the size that just fills the frame
export const cover = (w, h) => ({ x: 0, y: 0, k: 1 / Math.min(w, h), rot: 0 })
/** Keeps the frame filled: no empty edge, whatever was dragged. */
export function fit(v, w, h) {
  const lo = 1 / Math.min(w, h), k = Math.max(lo, Math.min(lo * MAX, v.k)), [a, b] = v.rot % 2 ? [h, w] : [w, h], mx = Math.max(0, (a * k - 1) / 2), my = Math.max(0, (b * k - 1) / 2)
  return { ...v, k, x: Math.max(-mx, Math.min(mx, v.x)), y: Math.max(-my, Math.min(my, v.y)) }
}
/** Zoom by f around a point of the frame, which stays where it is. */
export function zoomAt(v, f, px, py, w, h) {
  const k = fit({ ...v, k: v.k * f }, w, h).k, q = k / v.k
  return fit({ ...v, k, x: px - (px - v.x) * q, y: py - (py - v.y) * q }, w, h)
}
