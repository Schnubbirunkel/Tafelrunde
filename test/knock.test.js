import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { THROWS, pickThrow } from '../client/src/dice/knock.js'

test('throws take turns unless one is chosen, and every recording is there with its source', () => {
  const keys = Object.keys(THROWS); assert.deepEqual([pickThrow(), pickThrow(''), pickThrow('gone')], [keys[0], keys[1], keys[0]]); assert.equal(pickThrow('schuetteln'), 'schuetteln')
  for (const k of keys) { assert.ok(fs.statSync(new URL(`../client/public/dice/${k}.mp3`, import.meta.url)).size > 5000); assert.ok(THROWS[k].by && THROWS[k].lic && THROWS[k].url) }
})
