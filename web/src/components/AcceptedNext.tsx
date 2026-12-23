import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

import { listChallenges } from '../api'
import { neighboursOf, type Neighbours } from '../lib/tracks'
import { TrailAdvance } from './Verdict'

// What comes after an accepted solution, in the order of the trilha.
export function AcceptedNext({ challengeId, title }: { challengeId: string; title: string }) {
  const [around, setAround] = useState<Neighbours | null>(null)

  useEffect(() => {
    let active = true
    listChallenges()
      .then((all) => active && setAround(neighboursOf(all, challengeId)))
      .catch(() => active && setAround({ prev: null, next: null }))
    return () => {
      active = false
    }
  }, [challengeId])

  if (!around) return null
  if (!around.next) {
    return (
      <div className="verdict-panel__next">
        <p className="muted">Este era o último desafio da trilha.</p>
        <Link className="btn" to="/desafios">Ver a trilha</Link>
      </div>
    )
  }
  return (
    <>
      <TrailAdvance prev={around.prev} current={title} next={around.next} />
      <div className="verdict-panel__next">
        <Link className="btn btn--primary" to={`/challenges/${around.next.id}`}>
          Resolver {around.next.title}
        </Link>
      </div>
    </>
  )
}
