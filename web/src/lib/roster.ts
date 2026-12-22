import type { StudentChallengeSummary, StudentOverview, SubmissionAttempt } from '../api'
import { daysAgo, outcomeText } from './attempts.ts'

const WEEKS = 8
const MISSING_AFTER_DAYS = 7
const STUCK_AFTER_ERRORS = 3

function mondayUTC(date: Date): Date {
  const day = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()))
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7))
  return day
}

// Submissions per week, oldest first, with the quiet weeks filled in as
// zero (the API only sends weeks that had activity).
export function weeklyBars(progress: StudentOverview['weekly_progress'], now: Date = new Date()): number[] {
  const attempts = new Map(progress.map((week) => [week.week_start, week.attempts]))
  const current = mondayUTC(now)
  return Array.from({ length: WEEKS }, (_, i) => {
    const week = new Date(current)
    week.setUTCDate(week.getUTCDate() - 7 * (WEEKS - 1 - i))
    return attempts.get(week.toISOString().slice(0, 10)) ?? 0
  })
}

// Open challenges with three or more errors, most errors first.
export function stuckChallenges(student: StudentOverview): StudentChallengeSummary[] {
  const errors = (c: StudentChallengeSummary) => c.wrong_answer_count + c.runtime_error_count + c.timeout_count
  return student.challenges
    .filter((c) => c.accepted_count === 0 && errors(c) >= STUCK_AFTER_ERRORS)
    .sort((a, b) => errors(b) - errors(a))
}

export interface LastAttempt {
  attempt: SubmissionAttempt
  challenge: StudentChallengeSummary
}

export function lastAttempt(student: StudentOverview): LastAttempt | null {
  let last: LastAttempt | null = null
  for (const challenge of student.challenges) {
    for (const attempt of challenge.attempts) {
      if (!last || attempt.created_at > last.attempt.created_at) last = { attempt, challenge }
    }
  }
  return last
}

export function isMissing(student: StudentOverview, now: Date = new Date()): boolean {
  const last = lastAttempt(student)
  return last !== null && daysAgo(last.attempt.created_at, now) > MISSING_AFTER_DAYS
}

// Where a stuck student keeps failing: the same outcome every time, or how
// the latest attempt ended.
export function stuckReason(challenge: StudentChallengeSummary): string {
  const texts = challenge.attempts
    .filter((a) => a.verdict !== 'pending' && a.verdict !== 'running')
    .map((a) => outcomeText({ ...a, status: a.verdict }))
  const last = texts[texts.length - 1]
  if (!last) return ''
  const line = last.charAt(0).toLowerCase() + last.slice(1)
  return texts.every((t) => t === last) ? `Sempre igual: ${line}.` : `Na última: ${line}.`
}

export function rosterHeadline(stuck: number, missing: number): string {
  const a = stuck === 1 ? '1 aluno travado' : `${stuck} alunos travados`
  const b = missing === 1 ? '1 sumido' : `${missing} sumidos`
  if (stuck > 0 && missing > 0) return `${a}, ${b}`
  if (stuck > 0) return a
  if (missing > 0) return missing === 1 ? '1 aluno sumido' : `${missing} alunos sumidos`
  return 'Ninguém travado'
}
