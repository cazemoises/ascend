import assert from 'node:assert/strict'
import test from 'node:test'

import { agoText, diffLines, groupAttempts, outcomeText } from '../src/lib/attempts.ts'
import { isMissing, rosterHeadline, stuckChallenges, stuckReason, weeklyBars } from '../src/lib/roster.ts'

test('outcomeText names the test that broke', () => {
  assert.equal(outcomeText({ status: 'accepted', passed_count: 6, total_test_cases: 6 }), 'Passou nos 6 testes')
  assert.equal(outcomeText({ status: 'wrong_answer', passed_count: 2, total_test_cases: 6 }), 'Diferente no teste 3 de 6')
  assert.equal(outcomeText({ status: 'time_limit_exceeded', passed_count: null, total_test_cases: null }), 'Tempo esgotado')
})

test('groupAttempts keeps newest challenge first and attempts oldest first', () => {
  const s = (id, challenge_id) => ({ id, challenge_id, challenge_title: challenge_id.toUpperCase() })
  const groups = groupAttempts([s('4', 'a'), s('3', 'b'), s('2', 'a'), s('1', 'a')])
  assert.deepEqual(groups.map((g) => [g.title, g.attempts.map((x) => x.id)]), [['A', ['1', '2', '4']], ['B', ['3']]])
})

test('diffLines marks what changed between two versions', () => {
  const d = diffLines('a\nb\nc\n', 'a\nx\nc\nd')
  assert.deepEqual(d.map((l) => l.sign + l.text), [' a', '-b', '+x', ' c', '+d'])
  assert.deepEqual(diffLines(null, 'a\r\nb\n').map((l) => l.sign + l.text), [' a', ' b'])
})

const now = new Date('2026-12-21T15:00:00Z')
const attempt = (verdict, passed_count, created_at) => ({ submission_id: created_at, verdict, passed_count, total_test_cases: 8, created_at, language: 'python', exec_time_ms: 1 })
const challenge = (title, attempts, extra = {}) => ({ challenge_id: title, challenge_title: title, attempts, total_attempts: attempts.length, accepted_count: 0, wrong_answer_count: attempts.length, runtime_error_count: 0, timeout_count: 0, ...extra })

test('weeklyBars fills quiet weeks and ends in the current one', () => {
  const bars = weeklyBars([{ week_start: '2026-12-21', attempts: 3, newly_solved: 0 }, { week_start: '2026-12-07', attempts: 5, newly_solved: 1 }], now)
  assert.deepEqual(bars, [0, 0, 0, 0, 0, 5, 0, 3])
})

test('roster finds who is stuck, why, and who went quiet', () => {
  const same = challenge('Transposta', [1, 2, 3].map((d) => attempt('wrong_answer', 3, `2026-12-1${d}T12:00:00Z`)))
  const solved = challenge('Soma', same.attempts, { accepted_count: 1 })
  const student = { challenges: [solved, same], weekly_progress: [] }
  assert.deepEqual(stuckChallenges(student).map((c) => c.challenge_title), ['Transposta'])
  assert.equal(stuckReason(same), 'Sempre igual: diferente no teste 4 de 8.')
  assert.equal(isMissing(student, now), true)
  assert.equal(isMissing(student, new Date('2026-12-15T15:00:00Z')), false)
  assert.equal(rosterHeadline(2, 1), '2 alunos travados, 1 sumido')
  assert.equal(rosterHeadline(0, 0), 'Ninguém travado')
  assert.equal(agoText('2026-12-12T12:00:00Z', now), 'há 9 dias')
})
