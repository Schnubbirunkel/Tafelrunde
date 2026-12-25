import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
process.env.DATA_DIR = fs.mkdtempSync('/tmp/tafelrunde-test-')
const { kvSet } = await import('../server/db.js'), { bundled } = await import('../server/sounds.js'), { makeSoundscape, plan } = await import('../server/soundscape.js')
kvSet('ai', { key: 'sk-test-12345', model: 'gpt-6-luna', who: 'admin' })

// stand-ins for OpenAI, YouTube and Soundza
const calls = []; let answer, order, ytStatus = 200
globalThis.fetch = async (url, o) => {
  const u = new URL(url), ok = (j, status = 200) => new Response(JSON.stringify(j), { status })
  calls.push(u.hostname + u.pathname)
  if (u.hostname === 'api.openai.com') { const b = JSON.parse(o.body), n = b.response_format.json_schema.name; if (n === 'order' && !order) return ok({ error: { message: 'kaputt' } }, 500); return ok({ choices: [{ message: { content: JSON.stringify(n === 'order' ? order : answer) } }] }) }
  if (u.hostname === 'api.soundza.com') return ok({ sounds: [1, 2].map(i => ({ id: 'soundza00' + i, title: `${u.searchParams.get('q')} ${i}`, duration: 60, url: 'https://soundza.com/sound/' + i, preview_files: [{ link: `https://media.soundza.com/l/${i}.mp3` }] })) })
  if (u.pathname.endsWith('/search')) return ytStatus === 200 ? ok({ items: ['aaaaaaaaaaa', 'bbbbbbbbbbb'].map((id, i) => ({ id: { videoId: id }, snippet: { title: `Dark | ${i}`, channelTitle: 'C' } })) }) : ok({ error: { message: 'quota exceeded' } }, ytStatus)
  return ok({ items: [] })
}
const wind = 'b' + bundled.findIndex(s => s.id === 'wind'), mine = [{ name: 'Finstere Tiefe', src: 'a_0123456789abcdef', dur: 200 }]
answer = { name: 'Tropfsteinhöhle', slots: [
  { kind: 'sfx', label: 'Knacken', ids: [], search: ['rock crack'], volume: 80 }, { kind: 'amb', label: 'Wind', ids: [wind, 'b999', 'quatsch'], search: ['cave wind'], volume: 900 },
  { kind: 'music', label: 'Düster', ids: ['m0', wind], search: ['dark ambient', 'zweite Suche'], volume: 50 }, { kind: 'music', label: 'Zu viel', ids: [], search: [], volume: 50 }, { kind: 'video', label: 'x' }] }

test('without keys only own and bundled sounds, no request to the sources', async () => {
  calls.length = 0; const r = await makeSoundscape({ text: 'Höhle', lang: 'de', mine })
  assert.deepEqual(calls, ['api.openai.com/v1/chat/completions'])
  assert.deepEqual(r.slots.map(s => [s.kind, s.options.map(o => o.name)]), [['music', ['Finstere Tiefe']], ['amb', ['Eisiger Wind']], ['sfx', []]])
  assert.equal(r.slots[1].vol, 1); assert.deepEqual(r.missing, { youtube: true, soundza: true })
})
test('with keys the hits are added and sorted', async () => {
  kvSet('keys', { youtube: 'k', soundza: 'k' }); order = { slots: [{ slot: 0, hits: [2, 0, 77] }, { slot: 99, hits: [0] }] }; calls.length = 0
  const r = await makeSoundscape({ text: 'Höhle', lang: 'en', mine })
  assert.deepEqual(r.slots[0].options.map(o => o.src), ['sz:soundza002', 'a_0123456789abcdef', 'sz:soundza001', 'yt:aaaaaaaaaaa', 'yt:bbbbbbbbbbb'])
  assert.equal(r.slots[0].options[0].hear, 'https://media.soundza.com/l/2.mp3'); assert.equal(r.slots[1].options[0].name, 'cave wind 1')
  assert.equal(calls.filter(c => c.endsWith('v3/search')).length, 1); assert.equal(r.slots[2].options.length, 2)
})
test('a failing source or second look does not spoil the rest', async () => {
  kvSet('keys', { youtube: 'k2', soundza: 'k' }); order = null; ytStatus = 403; answer.slots[2].search = ['neu']
  const r = await makeSoundscape({ text: 'Höhle', lang: 'de', mine })
  assert.match(r.errors[0], /Kontingent bei YouTube/); assert.equal(r.slots[0].options.length, 3); assert.equal(r.slots[2].options.length, 2)
})
test('nonsense from the AI gives an empty plan', () => { assert.deepEqual(plan({ slots: 'x' }, new Map()), []); assert.deepEqual(plan({}, new Map()), []) })
