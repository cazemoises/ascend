import assert from 'node:assert/strict'
import test from 'node:test'

import { languageLabel } from '../src/lib/languages.ts'
import { csharpMembersOf } from '../src/lib/monacoSnippets.ts'

const has = (source, name, member) => Boolean(csharpMembersOf(source, name)?.some((m) => m.label === member))

test('guesses the type of a C# variable from how it was declared', () => {
  assert.ok(has('List<int> notas = new List<int>();', 'notas', 'Add'))
  assert.ok(has('Dictionary<string, List<int>> mapa;', 'mapa', 'ContainsKey'))
  assert.ok(has('var fila = new Queue<string>();', 'fila', 'Dequeue'))
  assert.ok(has('static int f(string texto, int n)', 'texto', 'Length'))
  assert.ok(has('int[] valores = { 1, 2 };', 'valores', 'Length'))
  assert.ok(!has('int[] valores = { 1, 2 };', 'valores', 'Add'))
  assert.equal(csharpMembersOf('int n = 1;', 'n'), undefined)
})

test('old submissions keep a readable language name', () => {
  assert.equal(languageLabel('csharp'), 'C#')
  assert.equal(languageLabel('java'), 'Java')
})
