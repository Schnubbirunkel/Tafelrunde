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
  const boss = { admin: true }, gm = {}, guest = { guest: true }, all = () => [boss, gm, guest, null].map(ai.aiState)
  assert.deepEqual(all(), ['setup', 'locked', '', ''])
  let r = await ai.saveAi({ key: 'sk-wrong-key' })
  assert.equal(r.ok, false); assert.match(r.error, /API-Key/); assert.ok(!/sk-wrong/.test(r.error)); assert.equal(ai.aiState(boss), 'setup')
  assert.equal(ai.aiSettings().hasKey, true) // kept, so nothing has to be typed twice
  r = await ai.saveAi({ key: 'sk-test-12345' }); assert.deepEqual([r.ok, r.model], [true, 'gpt-6-luna'])
  assert.ok(!JSON.stringify(ai.aiSettings()).includes('sk-test'))
  assert.deepEqual(all(), ['ready', 'locked', '', ''])
  await ai.saveAi({ who: 'gms' }); assert.deepEqual(all(), ['ready', 'ready', '', ''])
  await ai.saveAi({ who: 'off' }); assert.deepEqual(all(), ['', '', '', '']); await ai.saveAi({ who: 'admin' })
  const ls = await ai.models(); assert.ok(!ls.some(m => /image|whisper/.test(m)))
  assert.equal(ai.pickModel(ls), 'gpt-6-luna'); assert.equal(ai.pickModel(['gpt-4.1', 'gpt-4o']), 'gpt-4.1')
})
test('base URLs are read the way people paste them', () => {
  for (const [a, b] of [['https://ki.example.de/v1/', 'https://ki.example.de/v1'], ['ki.example.de/v1/chat/completions', 'https://ki.example.de/v1'], ['192.168.1.5:11434/v1', 'http://192.168.1.5:11434/v1'], ['localhost:1234', 'http://localhost:1234'], ['ollama:11434/v1', 'http://ollama:11434/v1'], ['', '']]) assert.equal(ai.cleanUrl(a), b)
  for (const bad of ['ftp://x.de', 'https://', 'kein url']) assert.throws(() => ai.cleanUrl(bad), e => e.code === 400)
})
test('other services: own model names, missing options, readable errors', async () => {
  let mode = '', last; const got = []
  const other = http.createServer((q, r) => { let b = ''; q.on('data', d => (b += d)); q.on('end', () => {
    const send = (c, j) => { r.writeHead(c, { 'content-type': typeof j === 'string' ? 'text/html' : 'application/json' }); r.end(typeof j === 'string' ? j : JSON.stringify(j)) }
    if (mode === 'html') return send(200, '<html>Login</html>')
    if (q.url !== '/v1/chat/completions') return send(404, { detail: 'Not Found' })
    if (mode === 'down') return send(503, { error: 'overloaded sk-geheim-1' })
    last = JSON.parse(b); got.push(last)
    if (last.model !== 'mein-modell') return send(404, { error: { message: `The model ${last.model} does not exist` } })
    if (last.response_format && mode !== 'mute') return send(500, { detail: 'Internal Server Error' })
    if (last.max_completion_tokens) return send(422, { detail: [{ loc: ['body', 'max_completion_tokens'], msg: 'Extra inputs are not permitted' }] })
    send(200, { choices: [{ message: { content: mode === 'mute' && last.response_format ? '' : '<think>Hm, {vielleicht}</think>{"reply":"ready"}' } }] })
  }) })
  await new Promise(ok => other.listen(0, '127.0.0.1', ok)); const url = `http://127.0.0.1:${other.address().port}`
  try {
    let r = await ai.saveAi({ url, key: 'sk-geheim-1', model: '' }); assert.equal(r.ok, false); assert.match(r.error, /Modell selbst ein/)
    r = await ai.saveAi({ url: url + '/v1', model: 'falsch' }); assert.equal(r.ok, false); assert.match(r.error, /lehnt dieses Modell ab/)
    r = await ai.saveAi({ url, model: 'mein-modell' }); assert.deepEqual([r.ok, r.model, ai.aiSettings().url], [true, 'mein-modell', url + '/v1']) // /v1 was missing
    got.length = 0; assert.deepEqual(await ai.complete('s', 'u', 'x', {}), { reply: 'ready' }); assert.equal(got.length, 1) // what works is remembered
    mode = 'mute'; assert.equal((await ai.saveAi({})).ok, true)
    mode = 'html'; r = await ai.saveAi({}); assert.equal(r.ok, false); assert.match(r.error, /keine OpenAI-kompatible/); assert.equal(ai.aiState({ admin: true }), 'setup')
    mode = 'down'; r = await ai.saveAi({}); assert.match(r.error, /503/); assert.ok(!r.error.includes('geheim'))
    mode = ''; r = await ai.saveAi({ clear: true }); assert.equal(r.ok, true); assert.equal(ai.aiState({ admin: true }), 'ready') // a local service without a key
  } finally { other.closeAllConnections(); other.close() }
  const r = await ai.saveAi({ url: 'http://localhost:1/v1' }); assert.match(r.error, /Container/)
  assert.equal((await ai.saveAi({ url: '', model: '', key: 'sk-test-12345' })).ok, true)
})
test('rule question: only matching pages are sent, answers cite real pages', async () => {
  seen.length = 0
  const books = [{ id: 'd_1', name: 'Grundregeln' }], pages = [{ book: 'd_1', name: 'Grundregeln', page: 7, text: 'Ringen: vergleichende Probe.' }]
  reply = (b) => (/search words/.test(b.messages[0].content) ? { headings: [], de: ['Ringen', 'Handgemenge'], en: ['grapple'] } : { complete: true, found: true, answer: 'Vergleichende Probe [1]. Mehr [9].' })
  const asked = []
  const r = await ai.askRules({ question: 'Wie funktioniert Ringen?', system: 'CoC', books, lang: 'German', find: async (b, terms) => { asked.push(terms); return pages } })
  assert.equal(asked.length, 1); assert.ok(asked[0].de.includes('Ringen') && !asked[0].de.includes('funktioniert') && asked[0].en.includes('grapple') && !asked[0].de.includes('grapple'))
  assert.deepEqual(r, { found: true, answer: 'Vergleichende Probe [1]. Mehr.', sources: [{ book: 'd_1', page: 7 }] })
  assert.equal(seen.at(-1).model, 'gpt-6-luna'); assert.equal(seen.at(-1).response_format.type, 'json_object')
  assert.deepEqual(ai.cite({ found: true, answer: 'Ohne Beleg.' }, pages), { found: true, answer: 'Ohne Beleg.', sources: [], loose: true, near: [{ book: 'd_1', page: 7 }] }); assert.equal(ai.cite({ found: true, answer: '' }, pages).found, false)
  for (const c of ['[Auszug 1]', '【1】', '[Excerpt 1]']) assert.equal(ai.cite({ found: true, answer: 'Probe ' + c }, pages).sources.length, 1)
  assert.deepEqual(ai.cite({ found: true, answer: 'Ohne Beleg.' }, pages).near, [{ book: 'd_1', page: 7 }])
  reply = () => ({ found: true, answer: 'Allgemein bekannt.' })
  for (const p of [{ books: [] }, { books, free: true }]) assert.deepEqual(await ai.askRules({ question: 'Wie funktioniert Ringen?', system: 'CoC', lang: 'German', find: () => assert.fail(), ...p }), { free: true, found: true, answer: 'Allgemein bekannt.', sources: [] })
  const { findEntries, REFS } = await import('../server/reference.js'); assert.equal(REFS.length, 6)
  const entries = (w) => findEntries('coc7', w, 'de'); assert.match(entries(['Akademiker'])[0].text, /Finanzkraft: 20–70/); assert.deepEqual(findEntries('../x', ['a'], 'de'), [])
  reply = (b) => (assert.match(b.messages[1].content, /\[1\] Reference entry Akademiker/), { found: true, answer: 'Finanzkraft 20 bis 70 [1]. Rest.' })
  assert.deepEqual((await ai.askRules({ question: 'Was kann ein Akademiker?', system: 'CoC', lang: 'German', books: [], entries })).sources, [{ ref: 'coc7', name: 'Akademiker/in' }])
  reply = () => ({ headings: [], de: ['x'], en: [] })
  const n = seen.length; assert.equal((await ai.askRules({ question: 'Nichts dergleichen', system: 'CoC', books, lang: 'German', find: async () => [] })).found, false)
  assert.ok(!seen.slice(n).some(b => /numbered excerpts/.test(b.messages[0].content)))
})
test('questions find the page that explains the rule, in German and English books', async () => {
  const { saveText } = await import('../server/books.js'), { assetPath } = await import('../server/db.js'), path = await import('node:path')
  const put = (n, pages) => { const file = 'a_' + String(n).padStart(16, '0'); fs.mkdirSync(path.dirname(assetPath(file)), { recursive: true }); saveText(file, pages); return { id: 'b' + n, name: 'Buch ' + n, file } }
  const filler = 'Die Rolle in der Stadt ist nicht einfach und der Start am Stand mit der Santa Maria. '.repeat(12), spell = 'Der Zauber kostet 1W4 STA, das Ziel verliert Stabilitätspunkte und geistige Stabilität. '.repeat(14)
  const toc = Array.from({ length: 30 }, (_, i) => `Abschnitt ${i} ..... ${i + 10}`).join(' ') + ' Punkte und Proben der Stabilität ..... 41', rule = filler + 'Die Spielleitung verlangt Stabilitätswürfe. Gewürfelt wird 1W100 gegen den aktuellen Wert. ' + filler
  const de = put(1, [toc, ...Array(38).fill(filler), rule, 'Fortsetzung der Regel auf der nächsten Seite. ' + filler, ...Array(30).fill(spell)]), en = put(2, [...Array(20).fill('The party of the keeper is in the town and it rolls on with the loss of time. '.repeat(12)), 'A Sanity roll is made with percentile dice and compared to the current value. ' + 'The rest of the text is here. '.repeat(20)])
  const { findPages, contents, vocabulary } = await import('../server/books.js')
  assert.match(await contents([de]), /Punkte und Proben der Stabilität/); assert.ok((await vocabulary([de], ['Stabilität'])).includes('Stabilitätswürfe'))
  const T = { de: ['Stabilitätswurf', 'STA', 'Stabilitätspunkte'], en: ['Sanity roll', 'SAN', 'loss'] }, one = await findPages([de], T), both = await findPages([de, en], T)
  assert.match(one.slice(0, 2).find(p => p.page === 40).text, /1W100/); assert.ok(one.some(p => p.page === 41)); assert.ok(both.some(p => p.book === 'b1' && p.page === 40) && both.some(p => p.book === 'b2' && p.page === 21))
  assert.ok(!(await findPages([de], { de: ['STA'], en: [] })).some(p => p.page < 40)) // STA is not Stadt
  // poor first search words: the second round finds it with the words of the book
  let round = 0
  reply = (b) => {
    const [sys, user] = [b.messages[0].content, b.messages[1].content]
    if (/search words/.test(sys)) return ++round === 1 ? { headings: [], de: ['STA', 'Stabilitätspunkte'], en: ['SAN'] } : (assert.match(user, /Stabilitätswürfe/), { headings: [], de: ['Stabilitätswürfe'], en: [] })
    const n = /\[(\d+)\] Buch 1, page 40/.exec(user)?.[1]
    return n ? { found: true, complete: true, answer: `Gewürfelt wird 1W100 [${n}].`, missing: '', search: [] } : { found: true, complete: false, answer: 'Zauber kosten STA [1].', missing: 'der Wurf', search: ['Wurf'] }
  }
  const r = await ai.askRules({ question: 'Wie funktionieren Sanity Würfe?', system: 'CoC', books: [de], lang: 'German' })
  assert.deepEqual([round, r.sources, r.missing], [2, [{ book: 'b1', page: 40 }], undefined]); assert.match(seen.at(-1).messages[0].content, /language of the question/)
})
test('answers have the same layout with every model', () => {
  assert.equal(ai.layout({ short: '**Wurf mit 1W100** [1].', points: [{ label: 'Erfolg:', text: 'Wenig Verlust [1].' }, { label: '', text: '- Kein Bonuswürfel' }, 'Nur Text', {}] }), '**Wurf mit 1W100 [1].**\n\n- **Erfolg:** Wenig Verlust [1].\n- Kein Bonuswürfel\n- Nur Text')
  // one long paragraph instead of the parts
  assert.equal(ai.layout({ answer: 'Ein Wurf mit 1W100. [1] Bei Erfolg z. B. kein Verlust, sonst 1/1W4+1 STA [2]. Es gibt keine Bonuswürfel.' }), '**Ein Wurf mit 1W100. [1]**\n\n- Bei Erfolg z. B. kein Verlust, sonst 1/1W4+1 STA [2].\n- Es gibt keine Bonuswürfel.')
  assert.equal(ai.layout({ answer: 'Kurz.\n\n- a\n- b' }), 'Kurz.\n\n- a\n- b'); assert.equal(ai.layout({}), '')
})
test('stray Chinese words are translated or removed', async () => {
  let n = 0; reply = () => (n++ ? { a: 'Verluste und Zeiträume' } : { a: 'Verluste,以及 Zeiträume' }); assert.deepEqual(await ai.complete('s', 'u', 'x', {}), { a: 'Verluste und Zeiträume' })
  reply = () => ({ a: 'Verluste以及 Zeiträume', b: ['ok'] }); assert.deepEqual(await ai.complete('s', 'u', 'x', {}), { a: 'Verluste Zeiträume', b: ['ok'] })
  n = 0; reply = () => (n++, { a: '以及' }); await ai.complete('s', 'Was heißt 以及?', 'x', {}); assert.equal(n, 1)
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
