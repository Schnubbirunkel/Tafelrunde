// Looks of the 3D dice. Only data and colour maths here, the painting is in skinpaint.js.
//   sys      game systems that get this look with "Automatic"
//   base     colour of the die, alt: colour of the pattern, ink: numbers, trim: rounded edges and frame
//   surf     [roughness, metalness] of the faces, inkSurf and trimSurf of numbers and edges
//   pattern  function in skinpaint.js, frame: '' | 'line' | 'double' | 'notch', cut: numbers engraved (1) or printed (0)
//   own      always in the player's colour; all others only if the player wants that
export const FONTS = {
  sans: '700 100px "Bricolage Grotesque Variable"', antiqua: '700 100px "Cinzel"', gothic: '700 100px "Grenze Gotisch"',
  stencil: '400 100px "Saira Stencil One"', tech: '700 100px "Orbitron"',
}
const GOLD = '#e9bd62', PLASTIC = [0.36, 0], METAL = [0.28, 0.9], GILT = [0.36, 0.4]
export const SKINS = {
  lantern: { n: 'Laternenlicht|Lantern light', sys: ['free'], base: '#17505a', alt: '#2b7b83', ink: '#ffd98a', trim: GOLD, surf: [0.34, 0.1], inkSurf: GILT, trimSurf: METAL, font: 'sans', pattern: 'lattice', frame: 'line', cut: 1 },
  dragon: { n: 'Drachenschatz|Dragon hoard', sys: ['dnd5e'], base: '#8d1420', alt: '#4d0710', ink: '#ffe0a0', trim: GOLD, surf: [0.3, 0.15], inkSurf: GILT, trimSurf: METAL, font: 'antiqua', pattern: 'scales', frame: 'line', cut: 1 },
  deep: { n: 'Aus der Tiefe|From the deep', sys: ['coc7'], base: '#123a37', alt: '#2f7a68', ink: '#d9f7c4', trim: '#5f9a83', surf: [0.24, 0.1], inkSurf: [0.6, 0], trimSurf: [0.45, 0.7], font: 'antiqua', pattern: 'tentacles', frame: '', cut: 1, glow: 0.35 },
  agency: { n: 'Geheimakte|Classified', sys: ['deltagreen'], base: '#4b5638', alt: '#343d27', ink: '#f1ecd6', trim: '#99a08a', surf: [0.62, 0.35], inkSurf: [0.75, 0], trimSurf: [0.4, 0.85], font: 'stencil', pattern: 'worn', frame: 'notch', cut: 0 },
  rune: { n: 'Runenholz|Rune wood', sys: ['dsa5'], base: '#74441f', alt: '#48260f', ink: '#ffe3a3', trim: '#c08b45', surf: [0.5, 0], inkSurf: GILT, trimSurf: [0.35, 0.85], font: 'gothic', pattern: 'wood', frame: 'double', cut: 1 },
  rain: { n: 'Neonregen|Neon rain', sys: ['bladerunner'], base: '#14202e', alt: '#1f8f9c', ink: '#ff9130', trim: '#3f5a70', surf: [0.16, 0.3], inkSurf: [0.4, 0], trimSurf: [0.2, 0.9], font: 'tech', pattern: 'rain', frame: '', cut: 0, glow: 0.55 },
  circuit: { n: 'Schaltkreis|Circuit', sys: ['cyberpunk2020'], base: '#1b1430', alt: '#e0318c', ink: '#5ff3ff', trim: '#b9bfd0', surf: [0.3, 0.35], inkSurf: [0.4, 0], trimSurf: [0.18, 1], font: 'tech', pattern: 'circuit', frame: 'notch', cut: 0, glow: 0.8 },
  bone: { n: 'Knochen|Bone', base: '#e6d8b8', alt: '#a98e60', ink: '#3a2415', trim: '#cdb98d', surf: [0.55, 0], inkSurf: [0.8, 0], trimSurf: [0.5, 0], font: 'gothic', pattern: 'bone', frame: '', cut: 1 },
  obsidian: { n: 'Obsidian und Gold|Obsidian and gold', base: '#16151b', alt: '#d9a94e', ink: '#f3cc78', trim: GOLD, surf: [0.12, 0.2], inkSurf: GILT, trimSurf: METAL, font: 'antiqua', pattern: 'veins', frame: '', cut: 1 },
  galaxy: { n: 'Sternennebel|Nebula', base: '#1c1a4a', alt: '#a14fc4', ink: '#ffffff', trim: '#7d83d6', surf: [0.18, 0.1], inkSurf: [0.4, 0], trimSurf: [0.2, 0.5], font: 'sans', pattern: 'galaxy', frame: '', cut: 0 },
  ice: { n: 'Gletschereis|Glacier ice', base: '#a9dcec', alt: '#ffffff', ink: '#0d3a57', trim: '#e2f7ff', surf: [0.08, 0], inkSurf: [0.4, 0], trimSurf: [0.1, 0], font: 'antiqua', pattern: 'cracks', frame: '', cut: 1, opacity: 0.88 },
  amber: { n: 'Bernstein|Amber', base: '#d98216', alt: '#ffd36b', ink: '#3b1a04', trim: '#f0a53a', surf: [0.1, 0], inkSurf: [0.5, 0], trimSurf: [0.12, 0], font: 'gothic', pattern: 'bubbles', frame: '', cut: 1, opacity: 0.9 },
  emerald: { n: 'Smaragd|Emerald', base: '#0b6b45', alt: '#3fd394', ink: '#f4ffe9', trim: '#46b985', surf: [0.08, 0.1], inkSurf: [0.35, 0.3], trimSurf: [0.1, 0.2], font: 'antiqua', pattern: 'facets', frame: '', cut: 1, opacity: 0.92 },
  steel: { n: 'Schmiedestahl|Forged steel', base: '#a4abb3', alt: '#6e767f', ink: '#15191d', trim: '#dfe4e8', surf: [0.36, 0.92], inkSurf: [0.7, 0.2], trimSurf: [0.2, 1], font: 'stencil', pattern: 'brushed', frame: 'line', cut: 1 },
  plain: { n: 'Glatt|Smooth', own: 1, surf: PLASTIC, inkSurf: [0.5, 0], trimSurf: PLASTIC, font: 'sans', pattern: '', frame: '', cut: 1 },
  marble: { n: 'Marmoriert|Marbled', own: 1, surf: [0.22, 0], inkSurf: [0.5, 0], trimSurf: [0.22, 0], font: 'sans', pattern: 'marble', frame: '', cut: 1 },
  metal: { n: 'Metall|Metal', own: 1, surf: [0.32, 0.85], inkSurf: [0.7, 0.1], trimSurf: [0.2, 1], font: 'sans', pattern: 'brushed', frame: '', cut: 1 },
  glass: { n: 'Glas|Glass', own: 1, surf: [0.06, 0], inkSurf: [0.4, 0], trimSurf: [0.08, 0], font: 'sans', pattern: 'facets', frame: '', cut: 1, opacity: 0.82 },
}
/** The look for a player's setting ('auto' or nothing: the one of the game's system). */
export const skinFor = (style, system) => (Object.hasOwn(SKINS, style || '') ? style : Object.keys(SKINS).find(k => SKINS[k].sys?.includes(system)) || 'lantern')

const rgb = (h) => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255] }
export const rgba = (h, a) => `rgba(${rgb(h).join()},${a})`
export const mix = (a, b, k) => { const B = rgb(b); return '#' + rgb(a).map((v, i) => Math.round(v + (B[i] - v) * k).toString(16).padStart(2, '0')).join('') }
const light = (h) => { const [r, g, b] = rgb(h).map(v => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
export const contrast = (a, b) => { const x = light(a), y = light(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }
const HEX = /^#[0-9a-f]{6}$/i, DARK = '#10191d', PALE = '#fffaf0'

/** Colours of a skin, dyed if a colour is given. The numbers always stay readable on it. */
export function palette(key, color) {
  const s = SKINS[key], dye = HEX.test(color || '') ? color : s.own ? '#ffbe3d' : null
  if (!dye) return { base: s.base, alt: s.alt, ink: s.ink, trim: s.trim }
  const pale = light(dye) > 0.3, ink = s.ink && contrast(s.ink, dye) >= 4.5 ? s.ink : contrast(DARK, dye) > contrast(PALE, dye) ? DARK : PALE
  return { base: dye, alt: mix(dye, pale ? '#000000' : '#ffffff', 0.3), ink, trim: s.own ? mix(dye, '#ffffff', 0.22) : s.trim }
}
