import type { UserSubmission } from '../api'

export type Tone = 'pass' | 'fail' | 'warn' | 'wait'

export interface Outcome {
  status: string
  passed_count: number | null
  total_test_cases: number | null
}

export function toneOf(status: string): Tone {
  if (status === 'accepted') return 'pass'
  if (status === 'time_limit_exceeded') return 'warn'
  if (status === 'pending' || status === 'running') return 'wait'
  return 'fail'
}

// The verdict in one short line. The judge stops at the first failing case,
// so passed_count + 1 is the test that broke.
export function outcomeText({ status, passed_count, total_test_cases }: Outcome): string {
  const known = passed_count !== null && total_test_cases !== null
  const at = known ? `teste ${passed_count + 1} de ${total_test_cases}` : ''
  switch (status) {
    case 'accepted':
      return total_test_cases === null ? 'Passou' : total_test_cases === 1 ? 'Passou no teste' : `Passou nos ${total_test_cases} testes`
    case 'wrong_answer':
      return known ? `Diferente no ${at}` : 'Resposta diferente'
    case 'runtime_error':
      return known ? `Erro ao executar, ${at}` : 'Erro ao executar'
    case 'time_limit_exceeded':
      return known ? `Tempo esgotado, ${at}` : 'Tempo esgotado'
    case 'compile_error':
      return 'Não compilou'
    case 'pending':
    case 'running':
      return 'Na fila'
    default:
      return 'Não avaliado'
  }
}

export interface ChallengeHistory {
  challengeId: string
  title: string
  // Oldest first.
  attempts: UserSubmission[]
}

// Submissions arrive newest first; the challenges keep the order of their
// latest attempt and each one's attempts read from first to last.
export function groupAttempts(items: UserSubmission[]): ChallengeHistory[] {
  const byId = new Map<string, ChallengeHistory>()
  for (const item of items) {
    const group = byId.get(item.challenge_id)
    if (group) group.attempts.unshift(item)
    else byId.set(item.challenge_id, { challengeId: item.challenge_id, title: item.challenge_title, attempts: [item] })
  }
  return [...byId.values()]
}

export type DiffLine = { sign: ' ' | '+' | '-'; text: string }

function linesOf(code: string): string[] {
  return code.replace(/\r\n/g, '\n').replace(/\n+$/, '').split('\n')
}

// Line diff by longest common subsequence. Student files are short; past
// the cap the table would be too big, so the new version is shown whole.
export function diffLines(before: string | null, after: string): DiffLine[] {
  const b = linesOf(after)
  const same = () => b.map((text): DiffLine => ({ sign: ' ', text }))
  if (before === null) return same()
  const a = linesOf(before)
  if (a.length * b.length > 1_000_000) return same()

  const table = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1))
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      table[i][j] = a[i] === b[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1])
    }
  }
  const out: DiffLine[] = []
  let i = 0
  let j = 0
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      out.push({ sign: ' ', text: b[j] })
      i++
      j++
    } else if (i < a.length && (j >= b.length || table[i + 1][j] >= table[i][j + 1])) {
      out.push({ sign: '-', text: a[i++] })
    } else {
      out.push({ sign: '+', text: b[j++] })
    }
  }
  return out
}

const dayMonth = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short' })
const hourMinute = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' })

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
}

export function daysAgo(iso: string, now: Date = new Date()): number {
  return Math.round((startOfDay(now) - startOfDay(new Date(iso))) / 86_400_000)
}

export function shortDate(iso: string): string {
  return dayMonth.format(new Date(iso)).replace(' de ', ' ').replace('.', '')
}

export function whenText(iso: string, now: Date = new Date()): string {
  const days = daysAgo(iso, now)
  const day = days <= 0 ? 'hoje' : days === 1 ? 'ontem' : shortDate(iso)
  return `${day}, ${hourMinute.format(new Date(iso))}`
}

export function agoText(iso: string, now: Date = new Date()): string {
  const days = daysAgo(iso, now)
  return days <= 0 ? 'hoje' : days === 1 ? 'ontem' : `há ${days} dias`
}
