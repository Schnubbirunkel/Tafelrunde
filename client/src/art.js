// Built-in artwork: token discs and status markers are generated from line icons,
// so a game can start without a single upload.
import * as I from 'lucide'
import { MONSTERS, monster } from './monsters.js'
const NS = 'http://www.w3.org/2000/svg'
const node = (n) => (I[n] || I.CircleHelp || I.Circle).map(([tag, a]) => `<${tag} ${Object.entries(a).map(([k, v]) => `${k}="${v}"`).join(' ')}/>`).join('')
const uri = (s) => 'data:image/svg+xml,' + encodeURIComponent(s)
const memo = new Map()
export const iconUri = (n, color = '#fff', w = 2) => { const k = n + color + w; if (!memo.has(k)) memo.set(k, uri(`<svg xmlns="${NS}" width="96" height="96" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${node(n)}</svg>`)); return memo.get(k) }
const lum = (h) => { const n = parseInt(h.slice(1), 16); return ((n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11) / 255 }
const esc = (s) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)
function disc(kind, val, color) {
  const fg = lum(color) > 0.55 ? '#14252b' : '#fff'
  const inner = kind === 'icon' ? `<g transform="translate(56 56) scale(6)" fill="none" stroke="${fg}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${node(val)}</g>`
    : `<text x="128" y="${val.length > 2 ? 152 : 164}" font-family="Arial,sans-serif" font-weight="700" font-size="${val.length > 2 ? 72 : 100}" text-anchor="middle" fill="${fg}">${esc(val)}</text>`
  return uri(`<svg xmlns="${NS}" width="256" height="256" viewBox="0 0 256 256"><circle cx="128" cy="128" r="128" fill="${color}"/><circle cx="128" cy="128" r="112" fill="none" stroke="${fg}" stroke-opacity=".35" stroke-width="5"/>${inner}</svg>`)
}
/** Resolve an image reference: asset id, "icon:Sword:#c33", "mon:goblin:#6a3", "text:AB:#c33" or URL. */
export function src(ref, thumb) {
  if (!ref) return ''
  if (/^a_[0-9a-f]{16}$/.test(ref)) return `/a/${ref}${thumb ? '/t' : ''}`
  const m = /^(icon|text|mon):([^:]+):(#[0-9a-f]{6})$/i.exec(ref)
  if (m) { if (!memo.has(ref)) memo.set(ref, m[1] === 'mon' ? uri(`<svg xmlns="${NS}" width="256" height="256" viewBox="0 0 256 256">${monster(MONSTERS[m[2]] ? m[2] : 'goblin', m[3])}</svg>`) : disc(m[1], m[2], m[3])); return memo.get(ref) }
  return /^(https?:|\/|data:image\/)/.test(ref) ? ref : ''
}
export const initials = (n = '?') => n.trim().split(/\s+/).map(w => [...w][0]).slice(0, 2).join('').toUpperCase() || '?'
export const autoToken = (name, color = '#5b7f8a') => `text:${initials(name).replace(/:/g, '')}:${color}`
export const TOKEN_ICONS = ['User', 'UserRound', 'PersonStanding', 'Sword', 'Swords', 'Shield', 'Axe', 'BowArrow', 'WandSparkles', 'Crown', 'Skull', 'Ghost', 'Bug', 'Cat', 'Dog', 'Bird', 'Rabbit', 'Rat', 'Fish', 'Snail', 'Squirrel', 'Turtle', 'Worm', 'Bone', 'Eye', 'Flame', 'Snowflake', 'Zap', 'Droplet', 'Leaf', 'TreePine', 'Flower2', 'Moon', 'Sun', 'Star', 'Gem', 'Key', 'Lock', 'Box', 'Package', 'DoorClosed', 'Car', 'Ship', 'Plane', 'Bike', 'TrainFront', 'Rocket', 'Bot', 'Radiation', 'Biohazard', 'Bomb', 'Crosshair', 'Tent', 'Castle', 'Church', 'House', 'Anchor', 'Feather', 'ScrollText', 'BookOpen', 'FlaskConical', 'Lamp', 'Coins', 'MapPin', 'TriangleAlert', 'Syringe', 'Stethoscope', 'Siren', 'Badge', 'Cross'].filter(n => I[n])
export const STATUS = [
  ['dead', 'Skull', 'Tot|Dead', '#e5604d'], ['uncon', 'Moon', 'Bewusstlos|Unconscious', '#8f9bff'], ['bleed', 'Droplet', 'Blutend|Bleeding', '#e5604d'], ['burn', 'Flame', 'Brennend|Burning', '#ff8a3d'], ['poison', 'FlaskConical', 'Vergiftet|Poisoned', '#7fc94a'],
  ['stun', 'Zap', 'Betäubt|Stunned', '#ffd23d'], ['prone', 'ArrowDownToLine', 'Liegend|Prone', '#b9c7c8'], ['blind', 'EyeOff', 'Blind|Blinded', '#9fb0b4'], ['deaf', 'EarOff', 'Taub|Deafened', '#9fb0b4'], ['charm', 'Heart', 'Bezaubert|Charmed', '#ff6f9f'],
  ['fear', 'Ghost', 'Verängstigt|Frightened', '#c58bff'], ['grapple', 'Grab', 'Gepackt|Grappled', '#d9a86c'], ['restrain', 'Link', 'Festgesetzt|Restrained', '#d9a86c'], ['para', 'Snowflake', 'Gelähmt|Paralyzed', '#6ec8f0'], ['stone', 'Mountain', 'Versteinert|Petrified', '#a9a49a'],
  ['invis', 'EyeClosed', 'Unsichtbar|Invisible', '#c9d6d8'], ['conc', 'Brain', 'Konzentration|Concentrating', '#ff9fc4'], ['insane', 'Tornado', 'Wahnsinn|Insane', '#c58bff'], ['shield', 'Shield', 'Geschützt|Protected', '#5aa9ff'], ['bless', 'Sparkles', 'Gesegnet|Blessed', '#ffe08a'],
  ['curse', 'Radiation', 'Verflucht|Cursed', '#b0e04a'], ['mark', 'Crosshair', 'Markiert|Marked', '#ff7a59'], ['haste', 'Wind', 'Schnell|Hasted', '#7fe0d0'], ['slow', 'Turtle', 'Langsam|Slowed', '#8fb573'], ['fly', 'Feather', 'Fliegend|Flying', '#cfe3ff'], ['sleep', 'BedDouble', 'Schlafend|Asleep', '#8f9bff'], ['sick', 'Biohazard', 'Krank|Diseased', '#9bd44a'], ['wait', 'Hourglass', 'Wartet ab|Delaying', '#ffbe3d'],
]
export const statusOf = (k) => STATUS.find(s => s[0] === k)
