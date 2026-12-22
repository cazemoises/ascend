import assert from 'node:assert/strict'
import test from 'node:test'

import { commitUrl, versionLabel } from '../src/lib/version.ts'

const A = '573a986'.padEnd(40, '0')
const B = 'c525fa3'.padEnd(40, '0')

test('one short commit when the site and the API match', () => {
  assert.equal(versionLabel(A, A), '573a986')
  assert.equal(versionLabel(A, null), '573a986')
})

test('says which is which when they differ or the API is silent', () => {
  assert.equal(versionLabel(A, B), 'tela 573a986, API c525fa3')
  assert.equal(versionLabel(A, ''), 'tela 573a986, API sem resposta')
})

test('only a real commit gets a link', () => {
  assert.equal(commitUrl(A), `https://github.com/cazemoises/ascend/commit/${A}`)
  assert.equal(commitUrl('dev'), null)
})
