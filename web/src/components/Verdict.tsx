import type { ReactNode } from 'react'

import type { Challenge, Submission } from '../api'
import { IconCheck, IconCross } from './icons'

// The verdict in words: which test broke and what that means, so the
// student knows where to look before reading any output.
function verdictText(s: Submission): { title: string; explain: string } {
  const total = s.total_test_cases
  const known = s.passed_count !== null && total !== null
  const n = known ? s.passed_count! + 1 : 0
  const rest = known && total! > n ? (total! - n === 1 ? ` O teste ${total} não rodou.` : ` Os testes ${n + 1} a ${total} não rodaram.`) : ''
  switch (s.status) {
    case 'accepted':
      return { title: total === null ? 'Solução aceita' : total === 1 ? 'Passou no teste' : `Passou nos ${total} testes`, explain: '' }
    case 'wrong_answer':
      return {
        title: known ? `O teste ${n} deu diferente` : 'A saída deu diferente',
        explain:
          s.failed_input === null && s.failed_is_sample === false
            ? `Este teste é oculto, então a entrada não aparece.${rest} Releia o enunciado e pense nos casos de borda.`
            : `Compare o que seu código imprimiu com o que era esperado.${rest}`,
      }
    case 'runtime_error':
      return { title: known ? `O programa quebrou no teste ${n}` : 'O programa quebrou', explain: `A última linha do log diz qual foi o erro.${rest}` }
    case 'compile_error':
      return { title: 'Não compilou', explain: 'Corrija o erro do compilador e envie de novo.' }
    case 'time_limit_exceeded':
      return {
        title: known ? `O teste ${n} passou do tempo` : 'Passou do tempo',
        explain: `O limite é ${s.time_limit_ms} ms. Procure um laço que não termina ou trabalho repetido.${rest}`,
      }
    default:
      return { title: 'O juiz não conseguiu avaliar', explain: 'Envie de novo. Se continuar, avise o professor.' }
  }
}

// One cell per test, in the order the judge ran them. They light up one by
// one; only passed_count and the total exist, and the judge stops at the
// first failure, so those two numbers say everything about every test.
function TestStrip({ passed, total, accepted }: { passed: number; total: number; accepted: boolean }) {
  const step = Math.min(90, 900 / total)
  return (
    <ol className="tests" aria-label="Testes, na ordem em que o juiz rodou">
      {Array.from({ length: total }, (_, i) => {
        const state = i < passed ? 'pass' : i === passed && !accepted ? 'fail' : 'idle'
        const label = state === 'pass' ? 'passou' : state === 'fail' ? 'falhou' : 'não rodou'
        return (
          <li key={i} className={`tests__cell tests__cell--${state}`} style={{ animationDelay: `${i * step}ms` }} aria-label={`Teste ${i + 1}, ${label}`}>
            {i + 1}
            {state === 'pass' ? <IconCheck size={14} /> : state === 'fail' ? <IconCross size={14} /> : null}
          </li>
        )
      })}
    </ol>
  )
}

function Output({ label, tone, children }: { label: string; tone?: 'fail' | 'pass'; children: string }) {
  return (
    <div className={tone ? `compare__cell compare__cell--${tone}` : 'compare__cell'}>
      <span>{label}</span>
      <pre>{children === '' ? '(vazio)' : children}</pre>
    </div>
  )
}

export function Verdict({ submission: s, heading: Heading = 'h2', children }: { submission: Submission; heading?: 'h1' | 'h2'; children?: ReactNode }) {
  const text = verdictText(s)
  const usage = [
    s.exec_time_ms !== null ? `${s.exec_time_ms} ms` : null,
    s.memory_peak_mb !== null ? `${s.memory_peak_mb} MB de memória` : null,
  ].filter(Boolean)
  const failedOnOutput = s.status === 'wrong_answer' && s.stdout !== null
  return (
    <div className="verdict-panel">
      {s.passed_count !== null && s.total_test_cases ? (
        <TestStrip passed={s.passed_count} total={s.total_test_cases} accepted={s.status === 'accepted'} />
      ) : null}
      <div>
        <Heading className="verdict-panel__title">{text.title}</Heading>
        {text.explain ? <p className="verdict-panel__explain">{text.explain}</p> : null}
        {s.status === 'accepted' && usage.length > 0 ? <p className="verdict-panel__explain">Usou {usage.join(' e ')}.</p> : null}
      </div>
      {failedOnOutput ? (
        <div className="compare">
          {s.failed_input !== null ? <Output label="Entrou">{s.failed_input}</Output> : null}
          <Output label="Seu código imprimiu" tone="fail">{s.stdout ?? ''}</Output>
          {s.expected_output !== null ? <Output label="Era esperado" tone="pass">{s.expected_output}</Output> : null}
        </div>
      ) : null}
      {s.stderr && s.status !== 'accepted' && s.status !== 'wrong_answer' ? (
        <pre className="code-well code-well--error" aria-label="Log de erro">{s.stderr}</pre>
      ) : null}
      {children}
    </div>
  )
}

// After passing: the trilha walks from this challenge to the next one.
export function TrailAdvance({ prev, current, next }: { prev: Challenge | null; current: string; next: Challenge }) {
  return (
    <ol className="advance" aria-label="Sua trilha">
      {prev ? (
        <li className="advance__stop advance__stop--done">
          <span className="advance__line" aria-hidden="true" />
          <span className="advance__node" aria-hidden="true">{prev.solved ? <IconCheck size={14} /> : null}</span>
          {prev.title}
        </li>
      ) : null}
      <li className="advance__stop advance__stop--now">
        <span className="advance__line" aria-hidden="true" />
        <span className="advance__node" aria-hidden="true"><IconCheck size={14} /></span>
        {current}
      </li>
      <li className="advance__stop advance__stop--next">
        <span className="advance__node" aria-hidden="true" />
        {next.title}
      </li>
    </ol>
  )
}
