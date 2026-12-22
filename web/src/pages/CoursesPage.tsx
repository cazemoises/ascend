import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

import { listCourses, type CourseSummary } from '../api'
import { useAuth } from '../auth/useAuth'
import { ErrorState } from '../components/ErrorState'
import { brDay, progressLine } from '../lib/courses'
import { usePageTitle } from '../lib/usePageTitle'
import './courses.css'

export function CoursesPage() {
  usePageTitle('Cursos')
  const { isTeacher } = useAuth()
  const [courses, setCourses] = useState<CourseSummary[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    listCourses()
      .then((data) => active && setCourses(data))
      .catch((err) => active && setError(err instanceof Error ? err.message : 'Falha ao carregar os cursos'))
    return () => {
      active = false
    }
  }, [])

  return (
    <main className="page-shell">
      <header className="page-head page-head--bar">
        <h1>Cursos</h1>
        {isTeacher ? (
          <Link className="btn" to="/cursos/novo">
            Criar curso
          </Link>
        ) : null}
      </header>
      {error ? <ErrorState title="Não consegui carregar os cursos" message={error} /> : null}
      {!courses && !error ? <p className="status-message" role="status">Carregando cursos…</p> : null}
      {courses?.length === 0 ? (
        <p className="empty">{isTeacher ? 'Nenhum curso ainda. Crie o primeiro.' : 'Nenhum curso publicado ainda.'}</p>
      ) : null}
      {courses && courses.length > 0 ? (
        <ul className="course-list">
          {courses.map((c) => (
            <li key={c.slug}>
              <Link to={`/cursos/${c.slug}`}>
                <h2>{c.title}</h2>
                {c.tagline ? <p>{c.tagline}</p> : null}
              </Link>
              <p className="course-list__meta">
                {progressLine(c)}
                {!c.published ? <span className="tone--warn">Rascunho, só você vê</span> : null}
                {c.published && !c.open ? <span>Conheça a ementa</span> : null}
                {c.expires_on ? <span>Acesso até {brDay(c.expires_on)}</span> : null}
              </p>
            </li>
          ))}
        </ul>
      ) : null}
    </main>
  )
}
