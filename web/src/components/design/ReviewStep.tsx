import { useEffect, useState } from 'react'

import { ApiError, listDesignPeers, reviewDesignModel, type DesignCaseDetail, type StoredDesignModel } from '../../api'
import { normalizeModel } from '../../lib/design'
import { ModelView } from './ModelView'

interface Props {
  designCase: DesignCaseDetail
  isTeacher: boolean
  onGoToModel: () => void
  onReviewed: () => void
}

// Step 4: read colleagues' models and leave a comment. Students only see
// them after submitting their own, so nobody copies before thinking.
export function ReviewStep({ designCase, isTeacher, onGoToModel, onReviewed }: Props) {
  const [peers, setPeers] = useState<StoredDesignModel[]>([])
  const [locked, setLocked] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    listDesignPeers(designCase.slug)
      .then((data) => active && setPeers(data))
      .catch((err) => {
        if (!active) return
        if (err instanceof ApiError && err.status === 403) setLocked(true)
        else setError(err instanceof Error ? err.message : 'Falha ao carregar os modelos')
      })
      .finally(() => active && setLoading(false))
    return () => {
      active = false
    }
  }, [designCase.slug])

  if (loading) return <p className="design-muted">Carregando os modelos da turma…</p>
  if (locked) {
    return (
      <div className="design-empty">
        <p>Os modelos dos colegas aparecem depois que você envia o seu na etapa 2.</p>
        <button type="button" className="design-btn design-btn--primary" onClick={onGoToModel}>
          Ir para a modelagem
        </button>
      </div>
    )
  }
  if (error) return <p className="design-error">{error}</p>

  return (
    <div className="review-step">
      <div className="design-lead">
        <p>Ao comentar, procure por:</p>
        <ul className="review-step__prompts">
          <li>uma regra do caso que ficou sem lugar;</li>
          <li>estado que qualquer um consegue alterar de fora;</li>
          <li>algo que vale pelo valor tratado como entidade, ou o contrário.</li>
        </ul>
      </div>
      {peers.length === 0 ? (
        <p className="design-empty">{isTeacher ? 'Nenhum aluno enviou modelo ainda.' : 'Ninguém mais enviou o modelo deste caso ainda. Volte depois.'}</p>
      ) : null}
      {peers.map((peer) => (
        <PeerModel key={peer.id} peer={peer} rules={designCase.rules} onReviewed={onReviewed} />
      ))}
    </div>
  )
}

function PeerModel({ peer, rules, onReviewed }: { peer: StoredDesignModel; rules: { key: string; text: string }[]; onReviewed: () => void }) {
  const [reviews, setReviews] = useState(peer.reviews)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function send() {
    setSending(true)
    setError(null)
    try {
      const review = await reviewDesignModel(peer.id, draft)
      setReviews((current) => [...current, review])
      setDraft('')
      onReviewed()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível publicar o comentário.')
    } finally {
      setSending(false)
    }
  }

  return (
    <article className="peer">
      <h3 className="peer__author">Modelo de {peer.author_email.split('@')[0]}</h3>
      <ModelView model={normalizeModel(peer.model)} rules={rules} />
      {reviews.length > 0 ? (
        <ul className="reviews">
          {reviews.map((r) => (
            <li key={r.id}>
              <p className="reviews__who">{r.reviewer_email.split('@')[0]}</p>
              <p>{r.body}</p>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="peer__comment">
        <label htmlFor={`comment-${peer.id}`}>Seu comentário</label>
        <textarea id={`comment-${peer.id}`} rows={3} value={draft} maxLength={4000} onChange={(e) => setDraft(e.target.value)} />
        <button type="button" className="design-btn" disabled={draft.trim() === '' || sending} onClick={() => void send()}>
          {sending ? 'Publicando…' : 'Publicar comentário'}
        </button>
        {error ? <p className="design-error">{error}</p> : null}
      </div>
    </article>
  )
}
