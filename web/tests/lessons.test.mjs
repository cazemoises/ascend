import assert from 'node:assert/strict'
import test from 'node:test'

import { formatSize, groupByMonth, matchesLessonSearch } from '../src/lib/lessons.ts'

const lesson = (id, recorded_at, extra = {}) => ({ id, title: 'Encontro', recorded_at, visible: true, ...extra })

test('groups newest-first lessons into month buckets in arrival order', () => {
  const groups = groupByMonth([
    lesson('a', '2026-12-04T23:01:00Z'),
    lesson('b', '2026-11-13T23:02:00Z'),
    lesson('c', '2026-11-06T23:03:00Z'),
  ])
  assert.deepEqual(groups.map((g) => g.lessons.map((l) => l.id)), [['a'], ['b', 'c']])
  assert.match(groups[0].label, /^Dezembro de 2026$/)
})

test('formats recording sizes in MB and GB', () => {
  assert.equal(formatSize(undefined), null)
  assert.equal(formatSize(471996255), '450 MB')
  assert.equal(formatSize(1308494521), '1,2 GB')
})

test('search matches title, summary and topics, ignoring case', () => {
  const l = lesson('a', '2026-12-04T23:01:00Z', {
    title: 'Documentação e Regras de Negócio',
    summary: 'transição para programação orientada a objetos',
    topics: ['Conceitos de Domain-Driven Design'],
  })
  assert.ok(matchesLessonSearch(l, 'ORIENTADA a objetos'))
  assert.ok(matchesLessonSearch(l, 'domain-driven'))
  assert.ok(matchesLessonSearch(l, ''))
  assert.ok(!matchesLessonSearch(l, 'pydantic'))
})
