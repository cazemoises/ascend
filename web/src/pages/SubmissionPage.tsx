import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'

import { getSubmission, type Submission } from '../api'
import { BackLink } from '../components/BackLink'
import { ErrorState } from '../components/ErrorState'
import { Verdict } from '../components/Verdict'
import { playAcceptedChime } from '../lib/sound'
import { usePageTitle } from '../lib/usePageTitle'

const POLLING_DELAY_MS = 2000

export function SubmissionPage() {
  usePageTitle('Resultado')
  const { id, subId } = useParams<{ id: string; subId: string }>()
  const timeoutRef = useRef<number | null>(null)

  const [submission, setSubmission] = useState<Submission | null>(null)
  const [loading, setLoading] = useState<boolean>(true)
  const [error, setError] = useState<string | null>(null)
  // Tracks which submission id we've already chimed for, so the sound
  // plays once per accepted result — not on every re-render — even under
  // React StrictMode's double-invoked effects in dev.
  const chimedForRef = useRef<string | null>(null)

  useEffect(() => {
    if (submission?.status === 'accepted' && chimedForRef.current !== submission.id) {
      chimedForRef.current = submission.id
      playAcceptedChime()
    }
  }, [submission])

  useEffect(() => {
    let active = true

    function clearPollingTimer() {
      if (timeoutRef.current !== null) {
        window.clearTimeout(timeoutRef.current)
        timeoutRef.current = null
      }
    }

    async function fetchSubmission() {
      if (!subId) {
        if (active) {
          setError('Este link não tem o número do envio.')
          setLoading(false)
        }
        return
      }

      try {
        if (active) {
          setError(null)
        }

        const data = await getSubmission(subId)

        if (!active) {
          return
        }

        setSubmission(data)
        setLoading(false)

        if (data.status === 'pending') {
          clearPollingTimer()
          timeoutRef.current = window.setTimeout(() => {
            void fetchSubmission()
          }, POLLING_DELAY_MS)
          return
        }

        clearPollingTimer()
      } catch (err) {
        if (!active) {
          return
        }

        setError(err instanceof Error ? err.message : 'Falha ao carregar o resultado')
        setLoading(false)
        clearPollingTimer()
      }
    }

    void fetchSubmission()

    return () => {
      active = false
      if (timeoutRef.current !== null) {
        window.clearTimeout(timeoutRef.current)
        timeoutRef.current = null
      }
    }
  }, [subId])

  if (!id || !subId) {
    return <Navigate to="/desafios" replace />
  }

  if (error && !submission) {
    return (
      <main className="page-shell">
        <BackLink to="/submissions">Histórico</BackLink>
        <ErrorState title="Não consegui abrir este envio" message={error} />
      </main>
    )
  }

  return (
    <main className="page-shell page-shell--submission">
      <BackLink to={`/challenges/${id}`}>Voltar ao desafio</BackLink>
      {loading ? <p className="status-message" role="status">Carregando resultado…</p> : null}

      {submission && submission.status === 'pending' ? (
        <div className="running" role="status">
          <span className="running__bar" aria-hidden="true" />
          <p>Rodando os testes, um por vez.</p>
        </div>
      ) : null}

      {submission && submission.status !== 'pending' ? (
        <>
          <Verdict submission={submission} heading="h1" />
          <section className="sent-code">
            <h2>Código enviado</h2>
            <pre className="code-well">
              <code>{submission.source_code}</code>
            </pre>
          </section>
          <Link className="btn" to={`/challenges/${id}`}>
            Abrir o desafio
          </Link>
        </>
      ) : null}
    </main>
  )
}
