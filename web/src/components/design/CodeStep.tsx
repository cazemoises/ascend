import { Link } from 'react-router-dom'

import type { DesignCaseDetail } from '../../api'
import { ClassBoard } from './ClassBoard'

interface Props {
  designCase: DesignCaseDetail
  onGoToBuild: () => void
}

// Step 4: write the classes, checked by the judge. Our own solution shows up
// once the student's is accepted.
export function CodeStep({ designCase, onGoToBuild }: Props) {
  const { exercise, progress, reference_code: reference, challenge_id: challengeId } = designCase
  if (!challengeId) return <p className="design-empty">Este caso ainda não tem desafio de código.</p>

  return (
    <div className="guided">
      <div className="guided__done">
        <h2>{progress.solved ? 'Seu código passou em todos os testes' : 'Escreva estas classes em Python'}</h2>
        <p>
          {progress.solved
            ? 'Compare com a nossa solução. A sua pode ser diferente e estar igualmente certa: o que vale é proteger as regras.'
            : 'O desafio já traz o esqueleto pronto. Você preenche os métodos, e os testes tentam quebrar cada regra.'}
        </p>
        <div className="guided__actions">
          <Link className={progress.solved ? 'btn' : 'btn btn--primary'} to={`/challenges/${challengeId}`}>
            {progress.solved ? 'Abrir o desafio de novo' : 'Abrir o desafio'}
          </Link>
        </div>
      </div>

      {reference ? (
        <section>
          <h3>Nossa solução</h3>
          <pre className="reference">{reference}</pre>
        </section>
      ) : null}

      <section>
        <h3>O que cada classe tem</h3>
        {progress.built ? (
          <>
            <ClassBoard exercise={exercise} />
            {exercise.code_note ? <p className="muted guided__note">{exercise.code_note}</p> : null}
          </>
        ) : (
          <p className="muted">
            O diagrama aparece aqui quando você terminar de{' '}
            <button type="button" className="link-btn" onClick={onGoToBuild}>
              montar as classes
            </button>
            .
          </p>
        )}
      </section>

      <section>
        <h3>As regras que os testes tentam quebrar</h3>
        <ul className="rule-list">
          {designCase.rules.map((r) => (
            <li key={r.key}>{r.text}</li>
          ))}
        </ul>
      </section>
    </div>
  )
}
