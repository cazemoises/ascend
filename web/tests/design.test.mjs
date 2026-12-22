import assert from 'node:assert/strict'
import test from 'node:test'

import { conceptTexts, newClass, parseStory, placeRule, removeClass, ruleHome, ruleTargets, stepsDone, unplaceRule } from '../src/lib/design.ts'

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

test('new classes get unique ids and value objects start immutable', () => {
  const a = newClass([])
  const b = newClass([a], 'objeto_de_valor')
  assert.notEqual(a.id, b.id)
  assert.equal(b.immutable, true)
  assert.equal(a.immutable, false)
})

test('removing a class drops relations and rule links that pointed to it', () => {
  const conta = { ...newClass([]), id: 'c1', name: 'Conta', relations: [{ to: 'c2', kind: 'composicao' }], methods: [{ name: 'sacar' }], invariants: ['saldo >= 0'] }
  const dinheiro = { ...newClass([conta]), id: 'c2', name: 'Dinheiro' }
  const model = { classes: [conta, dinheiro], rule_links: { r1: { class: 'c1', member: 'sacar' }, r2: { class: 'c2', member: 'x' } } }
  const after = removeClass(model, 'c2')
  assert.deepEqual(after.classes.map((c) => c.id), ['c1'])
  assert.deepEqual(after.classes[0].relations, [])
  assert.deepEqual(Object.keys(after.rule_links), ['r1'])
  assert.deepEqual(ruleTargets(conta), ['sacar', 'saldo >= 0'])
})

test('progress maps to the four steps', () => {
  assert.deepEqual(stepsDone({ marked: true, model_status: 'draft', solved: false, reviews_given: 2 }), {
    ler: true, modelar: false, provar: false, revisar: true,
  })
})

test('placing a rule makes it an invariant of one class at a time', () => {
  const rule = { key: 'saldo', text: 'O saldo nunca fica negativo' }
  const a = { ...newClass([]), name: 'Conta' }
  const b = { ...newClass([a]), name: 'Dinheiro', invariants: ['centavos inteiros'] }
  const base = { classes: [a, b], rule_links: {} }
  const inB = placeRule(base, rule, b.id)
  assert.equal(ruleHome(inB, 'saldo'), b.id)
  assert.deepEqual(inB.classes[1].invariants, ['centavos inteiros', rule.text])
  const inA = placeRule(inB, rule, a.id)
  assert.equal(ruleHome(inA, 'saldo'), a.id)
  assert.deepEqual(inA.classes[1].invariants, ['centavos inteiros'])
  const out = unplaceRule(inA, rule)
  assert.equal(ruleHome(out, 'saldo'), null)
  assert.deepEqual(out.classes[0].invariants, [])
})
