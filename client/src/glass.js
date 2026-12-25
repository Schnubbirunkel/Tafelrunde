import { signal, effect } from '@preact/signals'

/* Frosted glass is cheap over a resting picture and expensive over one that changes every frame.
   So whoever animates something large says so, and the panels turn solid until it rests (see glass.css). */
const why = new Set(), root = document.documentElement
export function busy(key, on) { if (why.has(key) === !!on) return; on ? why.add(key) : why.delete(key); root.classList.toggle('busy', why.size > 0) }

/** Open dialogs. The board rests its flickering lights meanwhile, or every flicker would redraw all the glass above it. */
export const modals = signal(0)
effect(() => { root.classList.toggle('modal', modals.value > 0) })

/** Frost from a finished picture: the board hands over a tiny blurred copy of itself whenever it rests, and the panes show that.
    A live backdrop-filter would blur everything again for each row the mouse lights up. null goes back to the filter. */
let last = null, turn = 0
export async function frost(url) {
  if (url === last) return; last = url; const n = ++turn
  if (url) { const i = new Image(); i.src = url; try { await i.decode() } catch { return } if (n !== turn) return; root.style.setProperty('--frost', `url(${url})`) } else root.style.removeProperty('--frost')
  root.classList.toggle('frost', !!url)
}

const load = () => { try { return localStorage.getItem('glass') !== '0' } catch { return true } }
/** Transparency on this device, switched in the settings. */
export const glass = signal(load())
export const setGlass = (v) => { glass.value = v; try { v ? localStorage.removeItem('glass') : localStorage.setItem('glass', '0') } catch {} }
const weak = signal(false)
/** The map still stutters at its lowest resolution: solid panels and a smaller canvas until the page is reloaded. */
export const tooSlow = () => { weak.value = true }
effect(() => { root.classList.toggle('noglass', !glass.value || weak.value) })
