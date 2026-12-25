import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { convert, readWav, TAIL } from '../server/soundfile.js'
import { toEnglish } from '../server/soundwords.js'
import { kindOf, loops, ytId, upgradeTrack } from '../shared/audio.js'
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'tr-audio-'))
const { createGame, run, newId } = await import('../server/db.js')
const { room } = await import('../server/room.js')
const { bundled, searchSounds, isoDur, searchYoutube, fromSoundza, importSound } = await import('../server/sounds.js')

test('old tracks: refused addresses go, own files stay', () => {
  assert.equal(upgradeTrack({ src: 'https://sounds.tabletopaudio.com/1_x.mp3', by: 'tta' }), null)
  const d = upgradeTrack({ src: 'a_0123456789abcdef', by: 'tta', ref: 'x', name: 'N' }); assert.equal(d.kind, 'music'); assert.match(d.credit.text, /Tabletop Audio/); assert.ok(!('ref' in d))
  assert.equal(upgradeTrack({ src: 'a_0123456789abcdef', sfx: true }).kind, 'sfx')
})
test('youtube addresses', () => {
  for (const u of ['https://www.youtube.com/watch?v=jNQXAC9IVRw', 'https://youtu.be/jNQXAC9IVRw?t=3', 'https://www.youtube.com/watch?list=x&v=jNQXAC9IVRw', 'yt:jNQXAC9IVRw']) assert.equal(ytId(u), 'jNQXAC9IVRw')
  assert.equal(ytId('dungeon music'), undefined); assert.equal(isoDur('PT1H2M3S'), 3723); assert.equal(isoDur('P0D'), 0)
})
test('every bundled sound has a file, a source and two names', () => {
  assert.equal(new Set(bundled.map(s => s.id)).size, bundled.length)
  for (const s of bundled) { assert.ok(fs.statSync(new URL('../client/public' + s.src, import.meta.url)).size > 1000, s.id); assert.ok(s.by && s.fs && s.dur > 0 && s.name.split('|').length === 2, s.id) }
})
test('search finds bundled sounds in both languages and needs a key online', async () => {
  assert.ok((await searchSounds('regen', 'amb')).own.some(s => s.id === 'regen')); assert.ok((await searchSounds('cave', 'amb')).own.some(s => s.id === 'hoehle')); assert.equal((await searchSounds('regen', 'sfx')).own.length, 0)
  await assert.rejects(searchYoutube('x'), /API/)
  assert.deepEqual(fromSoundza({ id: 'abc12345', title: 'A | B', duration: 2, url: 'https://soundza.com/sound/a', preview_files: [{ link: 'javascript:x' }] }, 'sfx').credit, { text: 'Soundza', url: 'https://soundza.com/sound/a' })
  await assert.rejects(importSound('../../etc', 'sfx', 'u_x'), /Klang/); await assert.rejects(importSound('abc12345', 'sfx', 'u_x'), /Soundza/)
})
run('INSERT INTO users(id,name,pass,guest,admin,settings,created) VALUES(?,?,?,?,?,?,?)', 'u_x', 'x', null, 0, 0, '{}', 0)
const table = () => {
  const rm = room(createGame('u_x', 'T')), casts = []; rm.cast = (m) => casts.push(m)
  const c = { gm: true, uid: 'u_x' }, add = (kind, x) => { const id = newId('d'); rm.put({ id, type: 'track', kind, name: kind, src: '/x', loop: kind !== 'sfx', play: { on: false }, ...x }); return id }
  return { rm, c, add, casts, on: (id) => !!rm.docs.get(id).play.on, op: (a, id, x) => rm.audioOp(c, { a, id, ...x }), end: () => { for (const t of rm.timers.values()) clearTimeout(t); clearTimeout(rm.saveT) } }
}
test('music, ambience and effects run independently', () => {
  const { add, on, op, casts, end } = table(), m1 = add('music'), m2 = add('music'), a1 = add('amb'), a2 = add('amb'), f = add('sfx')
  op('play', m1, { solo: true }); op('play', a1, { solo: true }); op('play', a2, { solo: true }); op('play', f)
  assert.ok(on(m1) && on(a1) && on(a2)); assert.ok(!on(f)); assert.equal(casts.at(-1).t, 'sfx')
  op('play', m2, { solo: true }); assert.ok(!on(m1) && on(m2) && on(a1) && on(a2))
  op('stopAll', null, { kind: 'amb' }); assert.ok(on(m2) && !on(a1)); end()
})
test('a mood starts its sounds together and queues its music', () => {
  const { rm, add, on, op, end } = table(), m1 = add('music', { dur: 100 }), m2 = add('music', { dur: 100 }), old = add('music'), a1 = add('amb'), a2 = add('amb'), mood = newId('d')
  rm.put({ id: mood, type: 'mood', name: 'M', items: [{ id: m1, vol: 0.2 }, { id: m2 }, { id: a1 }, { id: 'd_gone' }] })
  op('play', old); op('play', a1); op('play', a2); const at = rm.docs.get(a1).play.at
  op('mood', mood)
  assert.ok(on(m1) && !on(m2) && on(a1) && !on(a2) && !on(old)); assert.equal(rm.docs.get(m1).vol, 0.2); assert.equal(rm.docs.get(a1).play.at, at); assert.equal(rm.data.mood, mood)
  assert.ok(!loops(rm.docs.get(m1))); assert.ok(rm.timers.has(m1))
  rm.trackEnd(m1); assert.ok(!on(m1) && on(m2)); rm.trackEnd(m2); assert.ok(on(m1) && on(a1))
  op('stop', m1); op('play', m1, { pos: 0, solo: true }); rm.trackEnd(m1); assert.ok(on(m2), 'stopped and started again, the scene goes on')
  op('stopAll'); assert.ok(!on(m1) && !on(a1)); assert.equal(rm.data.mood, null)
  assert.equal(rm.view(rm.docs.get(mood), { uid: 'p' }), null); assert.equal(kindOf({}), 'music'); end()
})
test('German search words become English, English ones stay', () => {
  for (const [a, b] of [['Knarrende Tür', 'creaking door'], ['Kellertür', 'basement door'], ['sword clash', 'sword clash'], ['Schwert', 'sword'], ['Regen im Wald', 'rain forest'], ['rain on the roof', 'rain on the roof'], ['', '']]) assert.equal(toEnglish(a), b)
})
const wav = (rate, secs, bits = 24, amp = 0.1) => { const n = Math.round(rate * secs), w = bits / 8, b = Buffer.alloc(44 + n * 2 * w); b.write('RIFF'); b.writeUInt32LE(b.length - 8, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2 * w, 28); b.writeUInt16LE(2 * w, 32); b.writeUInt16LE(bits, 34); b.write('data', 36); b.writeUInt32LE(n * 2 * w, 40); for (let i = 0; i < n * 2; i++) b.writeIntLE(Math.round(Math.sin(((i >> 1) / rate) * 2 * Math.PI * 440) * amp * (2 ** (bits - 1) - 1)), 44 + i * w, w); return b }
test('studio files become small MP3s; loops carry their beginning at the end', () => {
  const b = wav(96000, 10), r = readWav(b); assert.equal(r.ch.length, 2); assert.equal(r.ch[0].length, 960000); assert.ok(Math.abs(Math.max(...r.ch[0].subarray(0, 9000)) - 0.1) < 0.001)
  const x = convert(b, { gain: 6, loop: 'make' }); assert.equal(x.ext, 'mp3'); assert.ok(x.tail && Math.abs(x.dur - 8) < 0.01); assert.ok(x.data.length < b.length / 10 && Math.abs(x.data.length / 24000 - x.dur - TAIL) < 0.2)
  assert.equal(convert(wav(44100, 1, 16)).tail, false); assert.equal(convert(Buffer.from('ID3 not a wav file, but something else entirely')), null)
})
test('long recordings are cut, slow ones answered in steps, failures explained', async () => {
  const { kvSet } = await import('../server/db.js'), { importSoon } = await import('../server/sounds.js'), real = globalThis.fetch; let mode = 'long', files = 0
  kvSet('keys', { soundza: 'k' })
  const long = () => { const b = wav(16000, 1); b.writeUInt32LE(4e7, 40); const h = b.subarray(0, 44), sec = b.subarray(44); let n = 0; return new Response(new ReadableStream({ pull(c) { if (!n++) c.enqueue(new Uint8Array(h)); else if (n > 402) c.close(); else c.enqueue(new Uint8Array(sec)) } })) }
  globalThis.fetch = async (u) => { if (!/\/file$/.test(u)) return Response.json({ id: 'x', title: 'Rain', duration: 400, file_extension: 'wav', url: 'https://soundza.com/sound/rain' }); files++; if (mode === 'bad') return new Response('', { status: 503 }); if (mode === 'slow') await new Promise(ok => setTimeout(ok, 150)); return long() }
  try {
    const a = await importSoon('rain00001', 'amb', 'u_x', null); assert.ok(a.dur > 290 && a.dur <= 300, String(a.dur))
    mode = 'slow'; assert.deepEqual(await importSoon('rain00002', 'amb', 'u_x', null, undefined, 20), { pending: true }); assert.match((await importSoon('rain00002', 'amb', 'u_x', null)).src, /^a_/); assert.equal(files, 2)
    mode = 'bad'; await assert.rejects(importSoon('rain00003', 'amb', 'u_x', null), /Fehler 503/); assert.equal(files, 4)
  } finally { globalThis.fetch = real; kvSet('keys', {}) }
})
test('a library sound is fetched once, kept as a file and played from here', async () => {
  const { kvSet, get, assetPath } = await import('../server/db.js'), real = globalThis.fetch, seen = []
  kvSet('keys', { soundza: 'k' })
  globalThis.fetch = async (u, o) => { seen.push(u); assert.equal(o.headers.authorization, 'Bearer k'); return /\/file$/.test(u) ? new Response(wav(44100, 3)) : /search/.test(u) ? Response.json({ sounds: [{ id: 'abc12345', title: 'Door', duration: 3 }, { id: '../x' }], next_page: 'x' }) : Response.json({ id: 'abc12345', title: 'Door', duration: 3, url: 'https://soundza.com/sound/door', file_extension: 'wav', loop_seamless: true, delivered: { basis: 'integrated', lufs: -40, momentary_max_lufs: -38, true_peak_db: -20 } }) }
  try {
    const f = await searchSounds('Tür', 'sfx'); assert.match(seen[0], /q=door&type=sound_effect/); assert.deepEqual([f.own.length, f.online.map(x => x.src), f.more], [0, ['sz:abc12345'], true]); assert.ok((await searchSounds('', 'amb', { own: true })).own.length > 20)
    const [a, b] = await Promise.all([importSound('abc12345', 'amb', 'u_x', null), importSound('abc12345', 'amb', 'u_x', null)]); assert.equal(a.src, b.src); assert.match(a.src, /^a_/); assert.ok(a.seam && a.dur === 3)
    const n = seen.length; assert.equal((await importSound('abc12345', 'amb', 'u_x', null)).src, a.src); assert.equal(seen.length, n)
    assert.equal(fs.statSync(assetPath(a.src)).size, get('SELECT size FROM assets WHERE id=?', a.src).size)
    await assert.rejects(importSound('abc12345', 'sfx', 'u_x', null, () => { throw new Error('voll') }), /voll/)
  } finally { globalThis.fetch = real; kvSet('keys', {}) }
})
