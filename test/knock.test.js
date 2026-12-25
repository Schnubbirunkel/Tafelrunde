import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { TABLES, tableFor } from '../client/src/dice/knock.js'

test('every surface has a recording made of whole hits of 0.3 s', () => {
  for (const k of Object.keys(TABLES)) {
    const b = fs.readFileSync(new URL(`../client/public/dice/${k}.flac`, import.meta.url)); assert.equal(b.toString('latin1', 0, 4), 'fLaC')
    const rate = (b[18] << 12) | (b[19] << 4) | (b[20] >> 4), n = (b[21] & 15) * 2 ** 32 + b.readUInt32BE(22), hits = n / rate / 0.3
    assert.ok(hits >= 5 && Math.abs(hits - Math.round(hits)) < 0.001, `${k}: ${hits}`)
  }
  assert.equal(tableFor(undefined), 'tisch'); assert.equal(tableFor('toString'), 'tisch'); assert.equal(tableFor('brett'), 'brett')
})
