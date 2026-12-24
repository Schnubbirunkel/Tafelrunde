// Telling a mouse wheel from a trackpad. Browsers do not say which one it is. No DOM in here.
const GESTURE = 250 // ms of silence that end a swipe

/**
 * True for a notched mouse wheel, false for a trackpad or a touch-sensitive mouse.
 * The first event decides for the whole gesture, so a fast swipe never flips to zooming halfway.
 */
export function isWheel(e, was, gap) {
  if (e.deltaMode) return true // whole lines or pages: only wheels do that
  if (e.deltaX) return false
  if (was !== undefined && gap < GESTURE) return was
  const d = Math.abs(e.deltaY), tick = d * 65536 / 40
  return d >= 50 || (d * 64 % 1 !== 0 && Math.abs(tick - Math.round(tick)) < 1e-6) // the latter: wheels on a Mac, 4.000244140625 and multiples
}
export const wheelZoom = (d) => Math.exp(-Math.max(-240, Math.min(240, d)) * 0.0018)
export const pinchZoom = (d) => Math.exp(-Math.max(-40, Math.min(40, d)) * 0.01)
