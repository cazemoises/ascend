import assert from 'node:assert/strict'
import test from 'node:test'

import { currentCourse, lastWeek, resumeChallenge, resumeDesign, weekSentence } from '../src/lib/home.ts'

const now = new Date(2026, 11, 22, 21, 0)
const at = (day, hour = 10) => new Date(2026, 11, day, hour).toISOString()
const sub = (challenge_id, status, created_at, extra = {}) => ({ challenge_id, status, created_at, is_test_run: false, ...extra })

test('the week ends today and has seven days', () => {
  const days = lastWeek([], now)
  assert.equal(days.length, 7)
  assert.equal(days[0].key, '2026-12-16')
  assert.equal(days[6].label, 'hoje')
  assert.equal(weekSentence(days), 'Nenhum envio nos últimos 7 dias.')
})

test('a challenge counts as solved once, on the day it was first solved', () => {
  const days = lastWeek(
    [sub('a', 'accepted', at(22)), sub('a', 'accepted', at(20)), sub('a', 'wrong_answer', at(20, 9)), sub('b', 'accepted', at(20)), sub('c', 'accepted', at(20), { is_test_run: true })],
    now,
  )
  assert.deepEqual([days[4].solved, days[4].attempts, days[6].solved, days[6].attempts], [2, 3, 0, 1])
  assert.equal(weekSentence(days), 'Você resolveu 2 desafios e praticou em 2 dias.')
})

test('solving again something from before the week is practice, not a new one', () => {
  const days = lastWeek([sub('a', 'accepted', at(1)), sub('a', 'accepted', at(22))], now)
  assert.equal(weekSentence(days), 'Você praticou em 1 dia e ainda não fechou nenhum desafio.')
})

test('goes on with the course already started', () => {
  const c = (slug, open, lessons_done, extra = {}) => ({ slug, published: true, open, lessons: 5, lessons_done, ...extra })
  assert.equal(currentCourse([c('novo', true, 0), c('meio', true, 2), c('fechado', false, 1)]).slug, 'meio')
  assert.equal(currentCourse([c('pronto', true, 5), c('fechado', false, 0)]), null)
})

test('the design case started comes before a new one', () => {
  const p = (marked) => ({ marked, built: false, guarded: false, solved: false })
  const r = resumeDesign([{ slug: 'a', title: 'A', progress: p(false) }, { slug: 'b', title: 'B', progress: p(true) }])
  assert.deepEqual([r.to, r.action, r.done], ['/design/b', 'Continuar', 1])
})

test('nothing to resume when every challenge is solved', () => {
  const ch = (id, solved) => ({ id, title: id, solved, collection_id: 'c', collection_title: 'Nível 1 — X', group_id: 'g', group_title: 'Trilha' })
  assert.equal(resumeChallenge([ch('1', true)]), null)
  const r = resumeChallenge([ch('1', true), ch('2', false)])
  assert.deepEqual([r.where, r.title, r.done, r.total, r.action], ['Trilha', '2', 1, 2, 'Resolver'])
})
