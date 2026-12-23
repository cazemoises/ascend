import assert from 'node:assert/strict'
import test from 'node:test'

const store = new Map()
globalThis.localStorage = {
  getItem: (k) => store.get(k) ?? null,
  setItem: (k, v) => store.set(k, v),
  removeItem: (k) => store.delete(k),
}
const { clearDraft, isNewer, readDraft, writeDraft } = await import('../src/lib/drafts.ts')
const { templateFor } = await import('../src/lib/starter.ts')

test('a draft belongs to one person and one challenge', () => {
  writeDraft('ana', 'c1', { language: 'go', code: { go: 'x' } })
  assert.equal(readDraft('ana', 'c1').code.go, 'x')
  assert.equal(readDraft('bia', 'c1'), null)
  assert.equal(readDraft('ana', 'c2'), null)
  clearDraft('ana', 'c1')
  assert.equal(readDraft('ana', 'c1'), null)
})

test('what was sent later wins over an old draft', () => {
  const draft = { language: 'go', code: {}, at: Date.parse('2026-12-22T10:00:00Z') }
  assert.equal(isNewer(draft, undefined), true)
  assert.equal(isNewer(draft, '2026-12-22T09:00:00Z'), true)
  assert.equal(isNewer(draft, '2026-12-22T11:00:00Z'), false)
})

test('a broken draft is ignored', () => {
  store.set('ascend:rascunho:ana:c1', '{oops')
  assert.equal(readDraft('ana', 'c1'), null)
})

test('the student sees the stub, never the hidden runner', () => {
  const own = { starter_code: null, starter_code_by_language: { python: 'def f():\n    pass\n\n# [[ASCEND::RUNNER]]\nprint(f())' } }
  assert.equal(templateFor(own, 'python'), 'def f():\n    pass\n')
  assert.match(templateFor(own, 'go'), /package main/)
  assert.equal(templateFor({ starter_code: 'x = 1', starter_code_by_language: null }, 'python'), 'x = 1')
})
