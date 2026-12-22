import assert from 'node:assert/strict'
import test from 'node:test'

import { readCollapsed, setAll, toggle } from '../src/lib/collapsed.ts'

test('toggling a level collapses it and brings it back', () => {
  assert.deepEqual(toggle(['a'], 'b'), ['a', 'b'])
  assert.deepEqual(toggle(['a', 'b'], 'a'), ['b'])
})

test('collapse all only touches the levels of the open trilha', () => {
  assert.deepEqual(setAll(['a', 'x'], ['a', 'b'], true), ['x', 'a', 'b'])
  assert.deepEqual(setAll(['a', 'x'], ['a', 'b'], false), ['x'])
})

test('a broken or missing saved choice means everything open', () => {
  assert.deepEqual(readCollapsed(), [])
  globalThis.localStorage = { getItem: () => '{oops' }
  assert.deepEqual(readCollapsed(), [])
  globalThis.localStorage = { getItem: () => '["a", 1]' }
  assert.deepEqual(readCollapsed(), ['a'])
  delete globalThis.localStorage
})
