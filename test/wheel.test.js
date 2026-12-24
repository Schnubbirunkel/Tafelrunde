import test from 'node:test'
import assert from 'node:assert/strict'
import { isWheel, wheelZoom, pinchZoom } from '../client/src/board/wheel.js'
const ev = (deltaY, deltaX = 0, deltaMode = 0) => ({ deltaY, deltaX, deltaMode })
test('mouse wheels zoom', () => { for (const e of [ev(100), ev(-120), ev(3, 0, 1), ev(4.000244140625), ev(-66.67)]) assert.ok(isWheel(e, undefined, 1e9)) })
test('trackpad swipes pan', () => { for (const e of [ev(1), ev(-7), ev(2.5), ev(0, 12), ev(90, 3)]) assert.ok(!isWheel(e, undefined, 1e9)) })
test('a swipe stays a swipe when it gets fast, a new gesture decides anew', () => { assert.ok(!isWheel(ev(140), false, 16)); assert.ok(isWheel(ev(100), false, 900)); assert.ok(isWheel(ev(12), true, 30)) })
test('zoom steps are bounded', () => { assert.ok(wheelZoom(-100) > 1 && wheelZoom(100) < 1); assert.ok(wheelZoom(-9999) < 1.6); assert.ok(pinchZoom(-9999) < 1.5) })
