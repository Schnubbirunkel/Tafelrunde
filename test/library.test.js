import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
process.env.DATA_DIR = fs.mkdtempSync('/tmp/tafelrunde-test-')
const { run, get, createGame, putDoc, newId, assetPath } = await import('../server/db.js'), { saveText, searchBooks } = await import('../server/books.js'), { listFiles, cleanUp } = await import('../server/storage.js')
const { addToLibrary, listLibrary, removeBook, handOver, inLibrary, setText, setSystem, syncBooks, syncAll } = await import('../server/library.js')
for (const [id, name] of [['u_1', 'Sven'], ['u_2', 'Mira'], ['u_3', 'Alt']]) run("INSERT INTO users(id,name,pass,guest,admin,settings,created) VALUES(?,?,NULL,0,1,'{}',0)", id, name)
const pdf = (name, user = 'u_1') => { const id = newId('a'); fs.writeFileSync(assetPath(id), 'x'); run('INSERT INTO assets VALUES(?,?,?,?,?,?,?,?,?,1,0)', id, user, null, name, 'pdf', 'application/pdf', 1, '', '{}'); return get('SELECT * FROM assets WHERE id=?', id) }

test('a shared book is one file for all games and is never offered as unused', async () => {
  const a = pdf('Mein_Regelwerk.pdf'); assert.deepEqual({ ...await addToLibrary(a) }, { id: a.id, name: 'Mein Regelwerk', pages: null, chars: null })
  setText(a.id, saveText(a.id, ['Der Nebelwurm lauert im Moor und wartet.', 'Noch eine Seite mit genug Text.']))
  assert.ok(!listFiles().files.some(x => x.id === a.id)); assert.equal(cleanUp({ ids: [a.id] }).kept, 1)
  for (const u of ['u_1', 'u_2']) putDoc(createGame(u, 'Runde'), { id: newId('d'), type: 'book', file: a.id })
  assert.equal(listLibrary()[0].pages, 2)
  assert.equal((await searchBooks([{ id: 'd_1', file: a.id }], 'nebelwurm')).length, 1)
  removeBook(a.id); assert.ok(!inLibrary(a.id) && fs.existsSync(assetPath(a.id))); assert.equal(cleanUp({ ids: [a.id] }).kept, 1) // still in two games
})
test('shared books are in every fitting game by themselves, for the GM only', async () => {
  const { room, rooms } = await import('../server/room.js'), { guessSystem, bookSystem } = await import('../shared/rulebooks.js')
  assert.deepEqual(['Cthulhu_Grundregelwerk.pdf', 'Keeper Rulebook', 'D&D 5e PHB', 'DSA5 Regelwerk', 'Delta Green Handler’s Guide', 'Wind und Dunkel', 'Hausregeln'].map(guessSystem), ['coc7', 'coc7', 'dnd5e', 'dsa5', 'deltagreen', '', ''])
  const add = async (n) => { const a = pdf(n); await addToLibrary(a); setText(a.id, { pages: 3, chars: 900 }); return a.id }
  assert.deepEqual([{ name: 'Hausregeln' }, { name: 'Hausregeln', system: 'all' }, { name: 'D&D 5e', system: 'coc7' }].map(bookSystem), ['', 'all', 'coc7'])
  const [coc, dnd, any] = [await add('Call of Cthulhu.pdf'), await add('D&D 5e.pdf'), await add('Hausregeln.pdf')]
  const make = (system) => { const r = room(createGame('u_1', 'Alt')); r.data.system = system; return r }, files = (r) => [...r.docs.values()].filter(d => d.type === 'book').map(d => d.file).sort()
  const r = make('coc7'), gm = { uid: 'u_1', gm: true }, pl = { uid: 'u_2', gm: false }; syncBooks(r); syncBooks(r)
  assert.deepEqual(files(r), [coc, any].sort()); const doc = () => [...r.docs.values()].find(d => d.file === coc); assert.ok(r.view(doc(), gm).chars === 900 && r.view(doc(), pl) === null)
  setText(coc, { pages: 3, chars: 1200 }); syncAll(); assert.equal(doc().chars, 1200)
  r.handle(gm, { t: 'del', id: doc().id }); syncBooks(r); assert.deepEqual(files(r), [any]) // taken out means out
  assert.ok(!JSON.stringify(r.data).includes(coc)); r.handle(gm, { t: 'new', d: { type: 'book', file: coc, lib: true, view: [] } }); syncBooks(r); assert.deepEqual(files(r), [coc, any].sort())
  setSystem(dnd, 'all'); syncAll(); assert.ok(files(r).includes(dnd)); setSystem(dnd, 'dsa5'); syncAll(); assert.ok(!files(r).includes(dnd))
  const closed = make('dnd5e'); syncBooks(closed); closed.flush(); rooms.delete(closed.id)
  const shared = [...r.docs.values()].find(d => d.file === any); r.update(gm, shared.id, { view: ['all'] }); removeBook(any); removeBook(coc)
  assert.deepEqual(files(r), [coc, any].sort()); assert.equal(get("SELECT count(*) c FROM docs WHERE game_id=? AND type='book'", closed.id).c, 0) // added by hand or shared: stays
  removeBook(dnd)
})
test('text read before is kept, scans count as not searchable', async () => {
  const a = pdf('A.pdf'), b = pdf('B.pdf'); saveText(a.id, ['Genug Text für eine ganze Seite.']); saveText(b.id, ['', '1', ''])
  assert.ok((await addToLibrary(a, 'Eigener Name')).chars > 20); const s = await addToLibrary(b); assert.deepEqual([s.pages, s.chars], [3, 0])
})
test('shared books survive their uploader and clearing out', async () => {
  const a = pdf('C.pdf', 'u_3'), own = pdf('D.pdf', 'u_3'); await addToLibrary(a); handOver('u_3', 'u_1'); run("DELETE FROM users WHERE id='u_3'")
  assert.ok(inLibrary(a.id)); assert.equal(get('SELECT 1 FROM assets WHERE id=?', own.id), undefined)
  assert.equal(cleanUp({ ids: [a.id], used: [a.id] }).kept, 1); assert.ok(inLibrary(a.id))
})
