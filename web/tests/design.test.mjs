import assert from 'node:assert/strict'
import test from 'node:test'

import { conceptTexts, firstTry, OUT_OF_MODEL, parseStory, piecesIn, stepsDone } from '../src/lib/design.ts'

test('parses a story into paragraphs of text and concept spans', () => {
  const story = 'Cada [[conta|conta]] tem um [[numero|número]].\n\nA [[agencia|agência]] não importa.'
  const paragraphs = parseStory(story)
  assert.equal(paragraphs.length, 2)
  assert.deepEqual(paragraphs[0], [
    { type: 'text', text: 'Cada ' },
    { type: 'concept', key: 'conta', text: 'conta' },
    { type: 'text', text: ' tem um ' },
    { type: 'concept', key: 'numero', text: 'número' },
    { type: 'text', text: '.' },
  ])
  assert.deepEqual(conceptTexts(story), { conta: 'conta', numero: 'número', agencia: 'agência' })
})

test('keeps malformed markers as plain text', () => {
  assert.deepEqual(parseStory('um [[sem fim e [[X|y]]'), [[{ type: 'text', text: 'um [[sem fim e [[X|y]]' }]])
})

const exercise = {
  classes: [{ key: 'conta', name: 'Conta', kind: 'entidade', about: '' }],
  pieces: [
    { key: 'saldo', label: 'saldo', part: 'dado', class: 'conta', why: 'x', misses: 0 },
    { key: 'sacar', label: 'sacar()', part: 'acao', misses: 2 },
    { key: 'horario', label: 'horário', part: 'dado', class: 'fora', why: 'y', misses: 1 },
  ],
  decisions: [],
  code_note: '',
}

test('a class only shows the pieces already solved into it', () => {
  assert.deepEqual(piecesIn(exercise, 'conta').map((p) => p.key), ['saldo'])
  assert.deepEqual(piecesIn(exercise, OUT_OF_MODEL).map((p) => p.key), ['horario'])
})

test('first-try count ignores items with misses', () => {
  assert.equal(firstTry(exercise.pieces), 1)
})

test('progress maps to the four steps', () => {
  assert.deepEqual(stepsDone({ marked: true, built: false, guarded: true, solved: false }), {
    ler: true, montar: false, proteger: true, codar: false,
  })
})
