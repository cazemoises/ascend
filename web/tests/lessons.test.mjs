import assert from 'node:assert/strict'
import test from 'node:test'

import { formatClock, formatSize, matchesLessonSearch, playbackLabel } from '../src/lib/lessons.ts'

const lesson = (id, recorded_at, extra = {}) => ({ id, title: 'Encontro', recorded_at, visible: true, ...extra })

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

test('playback says where the student stopped', () => {
  assert.equal(formatClock(2047), '34:07')
  assert.equal(formatClock(3729), '1:02:09')
  assert.equal(playbackLabel(null), '')
  assert.equal(playbackLabel({ at: 4, duration: 3000 }), '')
  assert.equal(playbackLabel({ at: 2040, duration: 3480 }), 'Faltam 24 min')
  assert.equal(playbackLabel({ at: 3400, duration: 3480 }), 'Vista')
})
