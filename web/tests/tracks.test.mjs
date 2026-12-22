import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
  buildTracks,
  defaultTrack,
  neighboursOf,
  parseLevelLabel,
  railSteps,
  summaryLine,
  trackProgress,
} from '../src/lib/tracks.ts'

function ch(id, title, opts = {}) {
  return {
    id,
    title,
    solved: false,
    collection_id: null,
    collection_title: null,
    group_id: null,
    group_title: null,
    ...opts,
  }
}

const logica = { group_id: 'g1', group_title: 'Lógica de programação' }
const python = { group_id: 'g2', group_title: 'Python: estruturas e memória' }

test('parseLevelLabel splits "Nível N — nome"', () => {
  assert.deepEqual(parseLevelLabel('Nível 2 — Mutabilidade e referências', 1), { number: 2, name: 'Mutabilidade e referências' })
  assert.deepEqual(parseLevelLabel('nivel 3 - Avançado', 1), { number: 3, name: 'Avançado' })
  assert.deepEqual(parseLevelLabel('Condicionais', 4), { number: 4, name: 'Condicionais' })
})

test('buildTracks groups by trilha and level, ordering titles numerically', () => {
  const tracks = buildTracks([
    ch('a', 'Soma 10', { ...logica, collection_id: 'c1', collection_title: 'Nível 1 — Básico' }),
    ch('b', 'Soma 2', { ...logica, collection_id: 'c1', collection_title: 'Nível 1 — Básico' }),
    ch('c', 'Laços', { ...logica, collection_id: 'c2', collection_title: 'Nível 2 — Laços' }),
    ch('d', 'Transposta', { ...python, collection_id: 'c3', collection_title: 'Nível 1 — Listas' }),
    ch('e', 'Solto'),
  ])
  assert.deepEqual(tracks.map((t) => t.title), ['Lógica de programação', 'Python: estruturas e memória', 'Outros desafios'])
  assert.deepEqual(tracks[0].levels.map((l) => [l.number, l.name]), [[1, 'Básico'], [2, 'Laços']])
  assert.deepEqual(tracks[0].levels[0].challenges.map((c) => c.title), ['Soma 2', 'Soma 10'])
})

test('neighboursOf walks levels and trilhas in order', () => {
  const list = [
    ch('a', 'A', { ...logica, collection_id: 'c1', collection_title: 'Nível 1 — X' }),
    ch('b', 'B', { ...logica, collection_id: 'c2', collection_title: 'Nível 2 — Y' }),
    ch('c', 'C', { ...python, collection_id: 'c3', collection_title: 'Nível 1 — Z' }),
  ]
  const ids = (id) => { const n = neighboursOf(list, id); return [n.prev?.id, n.next?.id] }
  assert.deepEqual(ids('a'), [undefined, 'b'])
  assert.deepEqual(ids('b'), ['a', 'c'])
  assert.deepEqual(ids('c'), ['b', undefined])
  assert.deepEqual(neighboursOf(list, 'x'), { prev: null, next: null })
})

test('defaultTrack prefers a trilha in progress', () => {
  const tracks = buildTracks([
    ch('a', 'A', { ...logica, collection_id: 'c1', collection_title: 'Nível 1 — X' }),
    ch('b', 'B', { ...python, collection_id: 'c3', collection_title: 'Nível 1 — Z', solved: true }),
    ch('c', 'C', { ...python, collection_id: 'c3', collection_title: 'Nível 1 — Z' }),
  ])
  assert.equal(defaultTrack(tracks)?.title, 'Python: estruturas e memória')
  assert.deepEqual(trackProgress(tracks[1]), { solved: 1, total: 2 })
})

test('summaryLine strips markdown and cuts at a word', () => {
  assert.equal(summaryLine('Implemente a classe `Conta` do **caso**.\n\n```py\nx\n```'), 'Implemente a classe Conta do caso.')
  assert.equal(summaryLine('um dois três quatro', 12), 'um dois…')
})

test('railSteps draws green only up to the first open challenge', () => {
  const steps = railSteps([{ solved: true }, { solved: true }, { solved: false }, { solved: false }])
  assert.deepEqual(steps.map((s) => [s.railIn, s.railOut]), [[false, true], [true, true], [true, false], [false, false]])
  assert.deepEqual(steps.map((s) => s.nodeSeg), [0, 2, 4, 4])
})
