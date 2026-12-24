import type { Challenge, CourseSummary, DesignCaseSummary, UserSubmission } from '../api'
import { stepsDone } from './design.ts'
import { buildTracks, defaultTrack, firstUnsolved, trackProgress } from './tracks.ts'

// One thing the student can pick up again, with how far along it is.
export interface Resume {
  key: string
  // What it belongs to: "Trilha de Evolução", "Curso".
  where: string
  title: string
  to: string
  action: string
  done: number
  total: number
  unit: string
}

export function resumeChallenge(challenges: Challenge[]): Resume | null {
  const track = defaultTrack(buildTracks(challenges))
  const next = track && firstUnsolved(track)
  if (!track || !next) return null
  const { solved, total } = trackProgress(track)
  return {
    key: 'desafio',
    where: track.title,
    title: next.title,
    to: `/desafios/${next.slug}`,
    action: solved > 0 ? 'Resolver' : 'Começar',
    done: solved,
    total,
    unit: 'desafios',
  }
}

export function resumeDesign(cases: DesignCaseSummary[]): Resume | null {
  const steps = (c: DesignCaseSummary) => Object.values(stepsDone(c.progress)).filter(Boolean).length
  // One already started comes first; finishing beats opening another.
  const next = cases.find((c) => steps(c) > 0 && steps(c) < 4) ?? cases.find((c) => steps(c) === 0)
  if (!next) return null
  return {
    key: 'design',
    where: 'Design de domínio',
    title: next.title,
    to: `/design/${next.slug}`,
    action: steps(next) > 0 ? 'Continuar' : 'Começar',
    done: steps(next),
    total: 4,
    unit: 'etapas',
  }
}

// The course to go on with: one open and unfinished, started first.
export function currentCourse(courses: CourseSummary[]): CourseSummary | null {
  const open = courses.filter((c) => c.published && c.open && c.lessons_done < c.lessons)
  return open.find((c) => c.lessons_done > 0) ?? open[0] ?? null
}

export interface Day {
  // Local calendar day, "2026-12-22".
  key: string
  label: string
  attempts: number
  solved: number
}

const weekday = new Intl.DateTimeFormat('pt-BR', { weekday: 'short' })
const dayKey = (d: Date) => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-')

// The last seven days, today last. A challenge solved twice counts once, on
// the first day it was solved.
export function lastWeek(submissions: UserSubmission[], now: Date): Day[] {
  const days: Day[] = []
  for (let back = 6; back >= 0; back--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - back)
    days.push({ key: dayKey(d), label: back === 0 ? 'hoje' : weekday.format(d).replace('.', ''), attempts: 0, solved: 0 })
  }
  const byKey = new Map(days.map((d) => [d.key, d]))
  const seen = new Set<string>()
  const oldestFirst = submissions.filter((s) => !s.is_test_run).sort((a, b) => a.created_at.localeCompare(b.created_at))
  for (const s of oldestFirst) {
    const day = byKey.get(dayKey(new Date(s.created_at)))
    const first = s.status === 'accepted' && !seen.has(s.challenge_id)
    if (first) seen.add(s.challenge_id)
    if (!day) continue
    day.attempts++
    if (first) day.solved++
  }
  return days
}

export function weekSentence(days: Day[]): string {
  const solved = days.reduce((n, d) => n + d.solved, 0)
  const active = days.filter((d) => d.attempts > 0).length
  if (active === 0) return 'Nenhum envio nos últimos 7 dias.'
  const inDays = active === 1 ? 'em 1 dia' : `em ${active} dias`
  if (solved === 0) return `Você praticou ${inDays} e ainda não fechou nenhum desafio.`
  return `Você resolveu ${solved === 1 ? '1 desafio' : `${solved} desafios`} e praticou ${inDays}.`
}
