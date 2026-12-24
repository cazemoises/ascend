import assert from 'node:assert/strict'
import test from 'node:test'

import { baseAt } from '../src/lib/baseAt.ts'

test('the site works under its path and at the root of its own domain', () => {
  assert.equal(baseAt('/ascend/', '/ascend/cursos/poo'), '/ascend/')
  assert.equal(baseAt('/ascend/', '/ascend'), '/ascend/')
  assert.equal(baseAt('/ascend/', '/cursos/poo'), '/')
  assert.equal(baseAt('/ascend/', '/ascend-hom/cursos'), '/')
  assert.equal(baseAt('/', '/cursos/poo'), '/')
})
