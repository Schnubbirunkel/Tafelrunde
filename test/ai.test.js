import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import fs from 'node:fs'
import { SYSTEMS, attr } from '../shared/systems.js'

// a stand-in for OpenAI that behaves like an older model without some options
const seen = []; let reply = () => ({})
const srv = http.createServer((q, r) => {
  let b = ''; q.on('data', d => (b += d)); q.on('end', () => {
    const send = (c, j) => { r.writeHead(c, { 'content-type': 'application/json' }); r.end(JSON.stringify(j)) }
    if (q.headers.authorization !== 'Bearer sk-test-12345') return send(401, { error: { message: 'Incorrect API key provided: sk-wrong' } })
    if (q.url.endsWith('/models')) return send(200, { data: ['gpt-5.6-luna', 'gpt-6-luna', 'gpt-6.3-astra', 'gpt-image-2.6-flare', 'whisper-1', 'gpt-6-luna-healthcare'].map(id => ({ id })) })
    const body = JSON.parse(b); seen.push(body)
    if (body.reasoning_effort) return send(400, { error: { param: 'reasoning_effort', message: 'Unsupported parameter' } })
    if (body.response_format?.type === 'json_schema') return send(400, { error: { param: 'response_format', message: 'Unsupported' } })
    send(200, { choices: [{ message: { content: '```json\n' + JSON.stringify(reply(body)) + '\n```' } }] })
  })
})
await new Promise(ok => srv.listen(0, '127.0.0.1', ok))
test.after(() => srv.close())
process.env.OPENAI_BASE_URL = `http://127.0.0.1:${srv.address().port}/v1`
process.env.DATA_DIR = fs.mkdtempSync('/tmp/tafelrunde-test-')
const ai = await import('../server/ai.js'), { rankPages } = await import('../server/books.js'), { fields, formula, toCharacter, makeNpc } = await import('../server/npc.js')

test('key, access and model choice', async () => {
  const boss = { admin: true }, gm = {}, guest = { guest: true }
  assert.equal(ai.aiFor(boss), false)
  await assert.rejects(ai.saveAi({ key: 'sk-wrong-key' }), e => e.code === 424 && !/sk-wrong/.test(e.message))
  assert.equal(ai.aiSettings().hasKey, false)
  await ai.saveAi({ key: 'sk-test-12345' })
  assert.ok(!JSON.stringify(ai.aiSettings()).includes('sk-test'))
  assert.deepEqual([boss, gm, guest, null].map(ai.aiFor), [true, false, false, false])
  await ai.saveAi({ who: 'gms' }); assert.deepEqual([boss, gm, guest].map(ai.aiFor), [true, true, false])
  await ai.saveAi({ who: 'off' }); assert.equal(ai.aiFor(boss), false); await ai.saveAi({ who: 'admin' })
  const ls = await ai.models(); assert.ok(!ls.some(m => /image|whisper/.test(m)))
  assert.equal(ai.pickModel(ls), 'gpt-6-luna'); assert.equal(ai.pickModel(['gpt-4.1', 'gpt-4o']), 'gpt-4.1')
})
test('rule question: only matching pages are sent, answers cite real pages', async () => {
  seen.length = 0
  const books = [{ id: 'd_1', name: 'Grundregeln' }], pages = [{ book: 'd_1', name: 'Grundregeln', page: 7, text: 'Ringen: vergleichende Probe.' }]
  reply = (b) => (/search words/.test(b.messages[0].content) ? { terms: ['Ringen', 'Handgemenge'] } : { found: true, answer: 'Vergleichende Probe [1]. Mehr [9].' })
  let asked
  const r = await ai.askRules({ question: 'Wie funktioniert Ringen?', system: 'CoC', books, lang: 'German', find: async (b, terms) => { asked = terms; return pages } })
  assert.ok(asked.includes('Ringen') && asked.includes('funktioniert'))
  assert.deepEqual(r, { found: true, answer: 'Vergleichende Probe [1]. Mehr.', sources: [{ book: 'd_1', page: 7 }] })
  assert.equal(seen.at(-1).model, 'gpt-6-luna'); assert.equal(seen.at(-1).response_format.type, 'json_object')
  assert.equal(ai.cite({ found: true, answer: 'Ohne Beleg.' }, pages).found, false)
  const n = seen.length; assert.equal((await ai.askRules({ question: 'Nichts dergleichen', system: 'CoC', books, lang: 'German', find: async () => [] })).found, false)
  assert.ok(!seen.slice(n).some(b => /numbered excerpts/.test(b.messages[0].content)))
})
test('pages are ranked by the search words', () => {
  const P = (page, text) => ({ book: 'b', name: 'B', page, text, low: text.toLowerCase() }), fill = 'Allgemeiner Text über das Spiel und seine Welt. '.repeat(20)
  const idx = 'Ringen ..... 12, Ringen 14, 15, 16, 18, 19, 20, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32 '.repeat(8)
  const r = rankPages([P(1, idx), P(2, fill + 'bringen verringern bringen'), P(3, fill.repeat(6) + 'Beim Ringen wird der Gegner gepackt.' + fill.repeat(6)), P(4, fill)], ['Ringen', 'gepackt'])
  assert.equal(r[0].page, 3); assert.match(r[0].text, /Ringen wird der Gegner gepackt/); assert.ok(r[0].text.length < 3010); assert.ok(!r.some(x => x.page === 4))
})
test('formulas from the AI are repaired or dropped', () => {
  const g = k => ({ str_mod: 2 })[k]
  assert.deepEqual(['+5', '1W8+3', '2d6 Feuer', '1d8+@{str_mod}', '1d8+@{nix}', 'viel'].map(x => formula(x, g)), ['5', '1d8+3', '2d6', '1d8+@{str_mod}', '1d8', ''])
})
test('npc values are checked for every system', async () => {
  for (const def of Object.values(SYSTEMS)) {
    const F = fields(def), cols = Object.fromEntries(def.sections.filter(s => s.list).map(s => [s.list, s.cols]))
    const junk = { name: ' Ada  Marsh ', values: [...Object.keys(F).map(k => ({ k, v: '99999' })), { k: '__proto__', v: '1' }, { k: 'gibtsnicht', v: '1' }], ...Object.fromEntries(Object.entries(cols).map(([l, c]) => [l, [Object.fromEntries(c.map(x => [x.k, x.k === 'name' ? 'Ding' : '@{quatsch} oder so'])), { name: '' }]])) }
    const c = toCharacter(junk, def); assert.equal(c.name, 'Ada Marsh'); assert.ok(!('gibtsnicht' in c.attrs))
    for (const [k, v] of Object.entries(c.attrs)) { const f = Object.hasOwn(F, k) && F[k]; if (f?.kind === 'num') assert.ok(v <= f.max, k); if (f?.kind === 'opts') assert.ok(f.opts.includes(v), k) }
    for (const l of Object.keys(cols)) assert.ok((c.attrs[l] || []).length <= 1)
    assert.ok(Object.keys(F).length < 250)
  }
  const coc = toCharacter({ name: 'X', secret: 'Schmuggelt.', values: [['str', '70'], ['siz', '65'], ['con', '50'], ['pow', '45']].map(([k, v]) => ({ k, v })), attacks: [{ name: 'Revolver', skill: '@{sk_handgun}', dmg: '1W10' }] }, SYSTEMS.coc7)
  assert.deepEqual([coc.attrs.hp, coc.attrs.san, coc.attrs.mp, coc.attrs.db, coc.attrs.build], [11, 45, 9, '1d4', 1])
  assert.deepEqual([coc.attrs.attacks[0].skill, coc.attrs.attacks[0].dmg], ['@{sk_handgun}', '1d10']); assert.match(coc.gmNotes, /Geheimnis/)
  const br = toCharacter({ name: 'X', values: [{ k: 'agi', v: '9' }], attacks: [{ name: 'Pistole', pool: 'viel' }] }, SYSTEMS.bladerunner)
  assert.ok([8, 10].includes(br.attrs.agi)); assert.equal(br.attrs.attacks[0].pool, '@{agi} @{sk_firearms}'); assert.equal(br.attrs.hp, attr(SYSTEMS.bladerunner, br.attrs, 'hp_max'))
  reply = () => ({ name: 'Silas', values: [{ k: 'hp_max', v: '22' }] })
  const d = await makeNpc({ text: 'Wirt', system: 'dnd5e', def: SYSTEMS.dnd5e, game: 'Runde', lang: 'de' }); assert.deepEqual([d.system, d.attrs.hp], ['dnd5e', 22])
})
