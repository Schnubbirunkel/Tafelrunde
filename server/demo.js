// A ready-made evening: crypt with walls, doors, light, investigators, ghouls,
// handouts, a random table and music. Everything here is original.
import fs from 'node:fs'
import { newId, putDoc, get, all, run, tx, kvGet, kvSet } from './db.js'
import { bundled } from './sounds.js'
import { attr, SYSTEMS } from '../shared/systems.js'
const map = JSON.parse(fs.readFileSync(new URL('./demo-map.json', import.meta.url)))

/** Two prepared sound scenes with ambience and effects from the bundled selection. */
export function demoSounds(gid, uid, en) {
  const put = (d) => { const x = { id: newId('d'), owner: uid, ...d }; putDoc(gid, x); return x.id }, ids = {}
  const vols = { verlies: 0.5, hoehle: 0.45, windheulen: 0.35, kamin: 0.4, fluestern: 0.3 }
  ;['verlies', 'hoehle', 'windheulen', 'fluestern', 'kamin', 'tuerknarren', 'klopfen', 'ketten', 'steine', 'zombie', 'schrei', 'pistole', 'herzschlag', 'buch'].forEach((k, i) => {
    const s = bundled.find(x => x.id === k); if (s) ids[k] = put({ type: 'track', kind: s.kind, name: s.name.split('|')[en ? 1 : 0], src: s.src, dur: s.dur, credit: s.credit, vol: vols[k] ?? 0.7, loop: s.kind === 'amb', sort: i, list: '', play: { on: false } })
  })
  const mood = (sort, name, ...ks) => put({ type: 'mood', name, sort, items: ks.filter(k => ids[k]).map(k => ({ id: ids[k], vol: vols[k] ?? 0.7 })) })
  mood(0, en ? 'In the crypt' : 'In der Gruft', 'verlies', 'hoehle', 'tuerknarren', 'ketten', 'steine')
  mood(1, en ? 'The ghouls are coming' : 'Die Ghule kommen', 'verlies', 'fluestern', 'zombie', 'schrei', 'pistole', 'herzschlag')
  mood(2, en ? 'The hidden library' : 'Die verborgene Bibliothek', 'kamin', 'windheulen', 'buch', 'klopfen')
}

/** The two finds the note about the library speaks of. Their names appear in that note, so it links to them. */
const CLUES = [
  { name: ['Tagebuch des Küsters', 'The sexton’s diary'], in: ['das Tagebuch des Küsters', 'the sexton’s diary'],
    text: ['*Ein schmales Heft, die letzten Seiten sind feucht und in fahriger Schrift beschrieben.*\n\n**12. September 1924**\nWieder Kratzen unter dem Altar. Dem Pfarrer habe ich gesagt, es seien Ratten.\n\n**3. Oktober 1924**\nIch habe ihnen Brot hinuntergebracht. Sie haben es nicht angerührt. Das frische Grab am Nordtor war am Morgen leer.\n\n**29. Oktober 1924**\nEin junger Mann hat nach den alten Räumen gefragt. Matthias heißt er. Ich hätte ihn fortschicken sollen.\n\n**5. November 1924**\nDie Lampen dürfen nicht ausgehen. Solange Licht brennt, bleiben sie hinter dem Zeichen.', '*A slim notebook. The last pages are damp and covered in a shaky hand.*\n\n**12 September 1924**\nScratching below the altar again. I told the priest it was rats.\n\n**3 October 1924**\nI took bread down to them. They did not touch it. By morning the fresh grave at the north gate was empty.\n\n**29 October 1924**\nA young man asked about the old rooms. Matthias is his name. I should have sent him away.\n\n**5 November 1924**\nThe lamps must not go out. As long as there is light, they stay behind the sign.'],
    gm: ['Der Küster hat die Ghule jahrelang gedeckt. Wer das Tagebuch liest, weiß: Sie meiden helles Licht.', 'The sexton covered for the ghouls for years. Whoever reads the diary knows that they avoid bright light.'] },
  { name: ['Zeichen auf dem Kapellenboden', 'The sign on the chapel floor'], in: ['das Zeichen auf dem Kapellenboden', 'the sign on the chapel floor'],
    text: ['Ein Kreis aus dunklem Stein, darin ein fünfzackiger Stern mit einem offenen Auge in der Mitte. Eine der Linien ist zerkratzt, von unten her.\n\nIn dem Lederband ist dasselbe Zeichen abgebildet. Darunter steht: *„Was gräbt, soll nicht hindurch, solange der Kreis geschlossen ist.“*', 'A circle of dark stone, and in it a five-pointed star with an open eye at its centre. One of the lines has been scratched through, from below.\n\nThe leather volume shows the same sign. The words beneath it read: *“What digs shall not pass while the circle is closed.”*'],
    gm: ['Das Schutzzeichen ist gebrochen. Wer die zerkratzte Linie mit Kreide oder Blut schließt, hält die Ghule für eine Nacht auf.', 'The warding sign is broken. Closing the scratched line with chalk or blood holds the ghouls back for one night.'] },
]
const clue = (c, l) => ({ type: 'handout', name: c.name[l], view: [], edit: [], text: c.text[l], gmNotes: c.gm[l] })

export function seedDemo(gid, uid, en) {
  const L = (de, e) => (en ? e : de), G = map.size, put = (d) => { const x = { id: newId('d'), owner: uid, ...d }; putDoc(gid, x); return x }
  tx(() => {
    demoSounds(gid, uid, en)
    const scene = put({ type: 'scene', name: L('Die Gruft', 'The crypt'), w: map.w, h: map.h, bg: '#1b2224', sort: 0, grid: { type: 'square', size: G, ox: 0, oy: 0, color: '#000000', alpha: 0.22 }, unit: { n: 1.5, l: 'm' }, diag: 'cheb', light: { on: true, day: false, explore: true }, fog: { on: false, base: 'closed', shapes: [] }, weather: 'none', gmNotes: L('Geheimtür in der Ostwand der Kapelle führt zur Bibliothek. Die Westtür der Kapelle ist verschlossen, der Schlüssel liegt im offenen Sarkophag.', 'A secret door in the chapel’s east wall leads to the library. The chapel’s west door is locked; the key is in the open sarcophagus.') })
    const item = (d) => put({ type: 'item', sceneId: scene.id, ...d }), at = (x, y) => ({ x: (x + 0.5) * G, y: (y + 0.5) * G })
    item({ kind: 'image', layer: 'map', x: map.w / 2, y: map.h / 2, w: map.w, h: map.h, rot: 0, img: '/demo/gruft.webp', locked: true, z: 0 })
    for (const w of map.walls) item({ kind: 'wall', layer: 'light', ...w })
    const light = (x, y, bright, dim, color, flicker) => item({ kind: 'light', layer: 'light', ...at(x, y), light: { bright, dim, color, flicker, angle: 360 } })
    light(13, 12, 2, 5, '#ffb35c', true); light(21, 17, 2, 5, '#ffb35c', true); light(17, 5.4, 2, 6, '#ff5a4a', true); light(28, 16, 1, 4, '#8dffd0', false); light(25.6, 5, 2, 4, '#ffd9a0', false)
    const char = (name, img, attrs, x = {}) => put({ type: 'character', name, img, system: 'coc7', attrs, view: [], edit: [], abilities: [], bio: '', ...x, token: { showName: true, barVis: 'pct', sight: { on: true, dark: 0 }, ...x.token } })
    const token = (ch, x, y, e = {}) => { const g = k => +attr(SYSTEMS.coc7, ch.attrs, k) || 0, mook = ch.token.mook; return item({ kind: 'token', layer: 'token', ...at(x, y), w: G, h: G, rot: 0, z: 5, img: ch.img, name: ch.name, showName: ch.token.showName, ring: ch.token.ring, charId: ch.id, status: {}, bars: [['hp', 'hp_max'], ...(mook ? [] : [['san', 'san_max']])].map(([a, b]) => ({ v: g(a), m: g(b), vis: ch.token.barVis, ...(mook ? {} : { link: a, linkMax: b }) })), sight: ch.token.sight, light: ch.token.light, ...e }) }
    const clara = char('Dr. Clara Winter', 'icon:Stethoscope:#3f8f9c', { occupation: L('Ärztin', 'Doctor'), age: 34, str: 45, con: 60, siz: 55, dex: 60, app: 65, int: 80, pow: 65, edu: 85, hp: 11, san: 65, mp: 13, luck: 55, db: '0', sk_medicine: 70, sk_firstaid: 65, sk_library: 55, sk_spot: 50, sk_psych: 45, sk_listen: 45, sk_persuade: 40, sk_occult: 20, sk_handgun: 30, attacks: [{ name: L('Taschenpistole', 'Pocket pistol'), skill: '@{sk_handgun}', dmg: '1d6', range: '10 m', ammo: '6' }], gear: [{ name: L('Arzttasche', 'Doctor’s bag') }, { name: L('Sturmlaterne', 'Hurricane lantern') }] }, { token: { ring: '#5fc6d3', light: { bright: 4, dim: 7, color: '#ffd9a0', angle: 360 } }, bio: L('Hat in Verdun Dinge gesehen, die sie nicht erklären kann. Sucht seit Monaten ihren Bruder **Matthias**.', 'Saw things at Verdun she cannot explain. Has been searching for her brother **Matthias** for months.') })
    const emil = char('Emil Brandt', 'icon:Feather:#b4643a', { occupation: L('Reporter', 'Reporter'), age: 28, str: 60, con: 55, siz: 65, dex: 70, app: 60, int: 70, pow: 50, edu: 65, hp: 12, san: 50, mp: 10, luck: 60, db: '1d4', sk_fasttalk: 60, sk_stealth: 50, sk_brawl: 55, sk_spot: 60, sk_locksmith: 40, sk_library: 45, sk_listen: 40, attacks: [{ name: L('Brechstange', 'Crowbar'), skill: '@{sk_brawl}', dmg: '1d8+1d4', range: '–' }] }, { token: { ring: '#e39b6a', light: { bright: 6, dim: 10, color: '#fff3d6', angle: 70 } }, bio: L('Schreibt für das *Abendblatt*. Hält Gerüchte grundsätzlich für wahr.', 'Writes for the *Evening Post*. Believes every rumour on principle.') })
    const ghoul = char(L('Ghul', 'Ghoul'), 'icon:Skull:#5d6b3f', { str: 85, con: 65, siz: 65, dex: 65, int: 65, pow: 65, hp: 13, hp_max: 13, sk_brawl: 40, sk_stealth: 70, db: '1d4', attacks: [{ name: L('Klauen', 'Claws'), skill: '@{sk_brawl}', dmg: '1d6+1d4' }, { name: L('Biss', 'Bite'), skill: '@{sk_brawl}', dmg: '1d6' }] }, { folder: L('Gegner', 'Enemies'), token: { mook: true, showName: false, ring: '#8a9a5b', sight: { on: false } }, gmNotes: L('Stabilitätsverlust beim Anblick: 0/1W6. Flieht vor hellem Licht.', 'Sanity loss on sight: 0/1d6. Flees from bright light.') })
    token(clara, 5, 14); token(emil, 5, 16, { rot: 90 }); token(ghoul, 26, 13, { name: L('Ghul 1', 'Ghoul 1') }); token(ghoul, 27, 15, { name: L('Ghul 2', 'Ghoul 2') }); token(ghoul, 8, 5, { name: L('Ghul 3', 'Ghoul 3'), hidden: true })
    const letter = put({ type: 'handout', name: L('Brief von Matthias', 'Letter from Matthias'), view: ['all'], edit: [], text: L('Köln, den 3. November 1924\n\nLiebe Clara,\n\nwenn dich dieser Brief erreicht, bin ich noch unten. Unter dem Altar von **St. Gereon** gibt es mehr Räume, als der Küster zugeben will. Nachts höre ich sie graben.\n\nKomm nicht allein. Bring Licht, viel Licht. *Sie mögen es nicht.*\n\nDein Matthias', 'Cologne, 3 November 1924\n\nDear Clara,\n\nif this letter reaches you, I am still down there. Below the altar of **St. Gereon** there are more rooms than the sexton will admit. At night I hear them digging.\n\nDo not come alone. Bring light, plenty of it. *They do not like it.*\n\nYours, Matthias') })
    const lib = put({ type: 'handout', name: L('Die verborgene Bibliothek', 'The hidden library'), view: [], edit: [], text: L('In den Regalen stehen Kirchenbücher, dazwischen ein Band in fleckigem Leder ohne Titel.\n\n- [Bibliotheksnutzung](/coc 55 # Bibliotheksnutzung): das Tagebuch des Küsters\n- [Okkultismus](/coc 20 # Okkultismus): das Zeichen auf dem Kapellenboden', 'Parish registers fill the shelves, and between them an untitled volume in stained leather.\n\n- [Library Use](/coc 55 # Library Use): the sexton’s diary\n- [Occult](/coc 20 # Occult): the sign on the chapel floor'), gmNotes: L('Matthias ist hier gewesen. Seine Brille liegt unter dem Tisch.', 'Matthias was here. His glasses lie under the table.') })
    for (const c of CLUES) put(clue(c, en ? 1 : 0))
    item({ kind: 'pin', layer: 'gm', ...at(26.6, 6.6), name: L('Bibliothek', 'Library'), ref: lib.id, z: 9 }); item({ kind: 'pin', layer: 'token', ...at(3.4, 17), name: L('Brief', 'Letter'), ref: letter.id, icon: 'ScrollText', z: 9 })
    put({ type: 'table', name: L('Geräusche', 'Noises'), show: false, rows: L(['Scharren hinter der Wand', 'Ein Tropfen, dann [[1d6]] weitere', 'Leises Lachen, wie von einem Kind', 'Stein auf Stein', 'Atem, dicht am Ohr', 'Stille. Zu viel Stille.'], ['Scratching behind the wall', 'One drip, then [[1d6]] more', 'Soft laughter, like a child’s', 'Stone on stone', 'Breath, close to your ear', 'Silence. Too much silence.']).map((text, i) => ({ text, w: i === 5 ? 2 : 1 })) })
    const g = get('SELECT data FROM games WHERE id=?', gid); run('UPDATE games SET data=? WHERE id=?', JSON.stringify({ ...JSON.parse(g.data), system: 'coc7', activeScene: scene.id }), gid)
  })
}

/** Up to 1.0 the demo put two macro buttons on the table. Take them out of existing demo games once, unless someone changed them. */
const OLD = ['/table Geräusche', '/table Noises', '/coc ?{Fertigkeitswert|50} # Verborgenes erkennen|Spot Hidden', '/coc ?{Skill value|50} # Verborgenes erkennen|Spot Hidden'], NAMES = ['Geräusch', 'Noise', 'Verborgenes erkennen', 'Spot Hidden']
if (!kvGet('demoMacrosGone')) tx(() => {
  for (const r of all("SELECT id, data FROM docs WHERE type='macro'")) { const d = JSON.parse(r.data); if (OLD.includes(d.cmd) && NAMES.includes(d.name)) run('DELETE FROM docs WHERE id=?', r.id) }
  kvSet('demoMacrosGone', true)
})

/** Up to 1.18 the library note named two finds that did not exist. Add them once to existing demo games. */
if (!kvGet('demoClues')) tx(() => {
  for (const r of all("SELECT game_id, data FROM docs WHERE type='handout'")) {
    const d = JSON.parse(r.data), l = ['Die verborgene Bibliothek', 'The hidden library'].indexOf(d.name); if (l < 0) continue
    const have = all("SELECT data FROM docs WHERE type='handout' AND game_id=?", r.game_id).map(x => JSON.parse(x.data).name)
    for (const c of CLUES) if (String(d.text).includes(c.in[l]) && !have.includes(c.name[l])) putDoc(r.game_id, { id: newId('d'), owner: d.owner, ...clue(c, l) })
  }
  kvSet('demoClues', true)
})
