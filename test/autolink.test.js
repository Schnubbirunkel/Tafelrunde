import test from 'node:test'
import assert from 'node:assert/strict'
import { linker } from '../shared/autolink.js'

const docs = [{ id: 'me', name: 'Die verborgene Bibliothek' }, { id: 'tb', name: 'Tagebuch des Küsters' }, { id: 't', name: 'Das Tagebuch' }, { id: 'li', name: 'Licht' }, { id: 'dia', name: 'The sexton’s diary' }, { id: 'neu', name: 'Neues Handout' }, { id: 'x', name: 'Karte (alt)' }, { id: 'nr', name: '1924' }]
const ids = (s) => linker(docs, 'me')(s).filter(p => p.id).map(p => p.id + ':' + p.text)

test('names of existing documents are found, the longest one first', () => {
  assert.deepEqual(linker(docs, 'me')(': das Tagebuch des Küsters.'), [': das ', { id: 'tb', text: 'Tagebuch des Küsters' }, '.'])
  assert.deepEqual(ids('Im Tagebuch steht nichts.'), ['t:Tagebuch'])
  assert.deepEqual(ids("the Sexton's diary, die Karte (alt)"), ["dia:Sexton's diary", 'x:Karte (alt)'])
})
test('no links to itself, inside words, for ordinary small words or fresh names', () => {
  assert.deepEqual(ids('Die verborgene Bibliothek, Lichtung, licht, Neues Handout, 1924'), [])
  assert.deepEqual(ids('Das Ende des Lichts'), ['li:Lichts'])
  assert.deepEqual(linker([], 'me')('Text'), ['Text'])
})
test('the demo game holds the finds its library note names', async () => {
  const fs = await import('node:fs'), os = await import('node:os'), path = await import('node:path'); process.env.DATA_DIR ??= fs.mkdtempSync(path.join(os.tmpdir(), 'tr-'))
  const { createGame, all, run, newId } = await import('../server/db.js'), { seedDemo } = await import('../server/demo.js')
  const uid = newId('u'); run('INSERT INTO users(id,name,created) VALUES(?,?,?)', uid, 'Demo', 0)
  for (const en of [0, 1]) {
    const g = createGame(uid, 'Demo'), gid = g.id ?? g; seedDemo(gid, uid, en)
    const hs = all("SELECT data FROM docs WHERE type='handout' AND game_id=?", gid).map(r => JSON.parse(r.data)), lib = hs.find(h => /Bibliothek|library/.test(h.name))
    const got = linker(hs, lib.id)(lib.text).filter(p => p.id).map(p => hs.find(h => h.id === p.id))
    assert.equal(got.length, 2); assert.ok(got.every(h => !h.view.length && h.text))
  }
})
