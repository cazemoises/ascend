import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

import { listDesignCases, type DesignCaseSummary } from '../api'
import { STEP_LABELS, stepsDone, type StepKey } from '../lib/design'
import '../components/design/design.css'
import { ErrorState } from '../components/ErrorState'
import { usePageTitle } from '../lib/usePageTitle'

export function DesignListPage() {
  usePageTitle('Design de domínio')
  const [cases, setCases] = useState<DesignCaseSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    listDesignCases()
      .then((data) => active && setCases(data))
      .catch((err) => active && setError(err instanceof Error ? err.message : 'Falha ao carregar os casos'))
      .finally(() => active && setLoading(false))
    return () => {
      active = false
    }
  }, [])

  return (
    <main className="page-shell design-page">
      <header className="page-head">
        <h1>Design de domínio</h1>
        <p className="page-head__lead">
          Casos de negócio para aprender a pensar em classes. Você lê a história, decide o que cada classe guarda e faz,
          escolhe como proteger as regras e escreve o código. Toda resposta é conferida na hora.
        </p>
      </header>

      {loading ? <p className="muted">Carregando casos…</p> : null}
      {error ? <ErrorState title="Não consegui carregar os casos" message={error} /> : null}

      <ol className="case-list">
        {cases.map((c) => {
          const done = stepsDone(c.progress)
          const count = Object.values(done).filter(Boolean).length
          return (
            <li key={c.slug} className="case-row">
              <div className="case-row__body">
                <h2>
                  <Link to={`/design/${c.slug}`}>{c.title}</Link>
                </h2>
                <p>{c.summary}</p>
              </div>
              <ol className="case-row__steps" aria-label={`${count} de 4 etapas concluídas`}>
                {(Object.keys(STEP_LABELS) as StepKey[]).map((step) => (
                  <li key={step} className={done[step] ? 'is-done' : ''} title={STEP_LABELS[step]}>
                    <span className="sr-only">
                      {STEP_LABELS[step]}: {done[step] ? 'feito' : 'pendente'}
                    </span>
                  </li>
                ))}
              </ol>
              <Link className="btn" to={`/design/${c.slug}`}>
                {count === 0 ? 'Começar' : count === 4 ? 'Rever' : 'Continuar'}
              </Link>
            </li>
          )
        })}
      </ol>
    </main>
  )
}
