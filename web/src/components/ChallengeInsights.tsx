import { useState } from 'react'

import type { ChallengeStats, SubmissionSummary } from '../api'
import { useAuth } from '../auth/useAuth'
import { languageLabel } from '../lib/languages'
import { VerdictBadge } from './VerdictBadge'

// How long everybody's accepted runs took, with the reader's own marked.
function Histogram({ stats }: { stats: ChallengeStats }) {
  const tallest = Math.max(...stats.buckets.map((b) => b.count), 1)
  const best = stats.user_best_ms
  const mine = best === null ? -1 : stats.buckets.findIndex((b) => best <= b.up_to_ms)
  const last = stats.buckets[stats.buckets.length - 1]
  return (
    <>
      <div className="histogram" role="img" aria-label={`Distribuição do tempo de execução de ${stats.total_runs} submissões aceitas`}>
        {stats.buckets.map((b, i) => (
          <div className="histogram__slot" key={b.up_to_ms} title={`Até ${b.up_to_ms} ms: ${b.count} ${b.count === 1 ? 'submissão' : 'submissões'}`}>
            <div
              className={i === mine ? 'histogram__bar histogram__bar--you' : 'histogram__bar'}
              style={{ height: `${b.count > 0 ? Math.max((b.count / tallest) * 100, 6) : 2}%` }}
            />
            {i === mine ? <span className="histogram__you">você</span> : null}
          </div>
        ))}
      </div>
      <div className="histogram__axis">
        <span>0 ms</span>
        <span>{last ? `${last.up_to_ms} ms` : ''}</span>
      </div>
      <p className="histogram__caption">
        Tempo de execução de {stats.total_runs} {stats.total_runs === 1 ? 'submissão aceita' : 'submissões aceitas'} na plataforma
      </p>
    </>
  )
}

// Closed by default: it's reference, below the work.
export function ChallengeInsights({ stats, submissions }: { stats: ChallengeStats | null; submissions: SubmissionSummary[] }) {
  const { isTeacher } = useAuth()
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState<'metrics' | 'submissions'>('metrics')

  return (
    <div className="workspace__insights">
      <button
        type="button"
        className="workspace__insights-toggle"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
      >
        <span
          className={open ? 'audit-caret audit-caret--open' : 'audit-caret'}
          aria-hidden="true"
        >
          ▸
        </span>
        Métricas e submissões recentes
      </button>

      {open ? (
        <div className="workspace__insights-body disclose">
          <div className="studio__mode-tabs" role="tablist" aria-label="Painel de informações">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'metrics'}
              className={
                tab === 'metrics'
                  ? 'studio__mode-tab studio__mode-tab--active'
                  : 'studio__mode-tab'
              }
              onClick={() => setTab('metrics')}
            >
              Métricas
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'submissions'}
              className={
                tab === 'submissions'
                  ? 'studio__mode-tab studio__mode-tab--active'
                  : 'studio__mode-tab'
              }
              onClick={() => setTab('submissions')}
            >
              Submissões recentes
            </button>
          </div>

          <div className="workspace__insights-panel">
            {tab === 'metrics' ? (
              stats !== null && stats.total_runs > 0 ? (
                <div className="panel metrics-panel">
                  {stats.faster_than_pct !== null ? (
                    <p className="metrics-highlight">
                      Seu código foi mais rápido que{' '}
                      <strong>{stats.faster_than_pct}%</strong> das submissões para este
                      desafio.
                    </p>
                  ) : (
                    <p className="metrics-highlight metrics-highlight--muted">
                      Envie uma solução aceita para ver sua posição na distribuição.
                    </p>
                  )}
                  <Histogram stats={stats} />
                </div>
              ) : (
                <p className="status-message">
                  Ainda não há métricas para este desafio. Elas aparecem depois da primeira solução aceita.
                </p>
              )
            ) : (
              <div className="datagrid">
                <table>
                  <thead>
                    <tr>
                      <th>Veredito</th>
                      <th>Linguagem</th>
                      <th>Data</th>
                    </tr>
                  </thead>
                  <tbody>
                    {submissions.length > 0 ? (
                      submissions.map((sub) => (
                        <tr key={sub.id}>
                          <td>
                            <VerdictBadge status={sub.status} />
                            {isTeacher && sub.is_test_run ? (
                              <span className="verdict test-run-tag">Teste</span>
                            ) : null}
                          </td>
                          <td>{languageLabel(sub.language)}</td>
                          <td className="muted">
                            {new Date(sub.created_at).toLocaleString('pt-BR')}
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={3} className="datagrid__empty">
                          Nenhuma submissão ainda. Envie a primeira.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  )
}
