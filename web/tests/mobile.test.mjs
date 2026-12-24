import assert from 'node:assert/strict'
import test from 'node:test'

import { worksAlone } from '../src/lib/tabs.ts'
import { keysFor } from '../src/lib/touchKeys.ts'

test('the tabs leave when the screen is for the work', () => {
  for (const p of ['/desafios/soma', '/desafios/novo', '/desafios/soma/editar', '/design/conta', '/cursos/x/editar', '/cursos/x/aulas/nova']) assert.ok(worksAlone(p), p)
  for (const p of ['/', '/desafios', '/design', '/cursos', '/cursos/x', '/cursos/x/aulas/y', '/historico', '/turmas']) assert.ok(!worksAlone(p), p)
})

test('no symbol key repeats', () => {
  for (const l of ['python', 'sql', 'javascript', 'go', 'csharp', 'cpp']) assert.equal(new Set(keysFor(l)).size, keysFor(l).length, l)
})
