import type { ReactNode } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'

import { entryPath } from '../lib/entry'
import { usePageTitle } from '../lib/usePageTitle'
import { useAuth } from './useAuth'

function Closed({ title, text }: { title: string; text: string }) {
  usePageTitle(title)
  return (
    <main className="page-shell">
      <header className="page-head">
        <h1>{title}</h1>
        <p className="page-head__lead">{text}</p>
      </header>
      <Link className="btn" to="/">Ir para o painel</Link>
    </main>
  )
}

// Route guard: whoever isn't signed in goes to the door and comes back.
export function RequireAuth({ children }: { children: ReactNode }) {
  const { isAuthenticated, loading } = useAuth()
  const { pathname, search } = useLocation()

  if (loading) {
    return null
  }
  if (!isAuthenticated) {
    return <Navigate to={entryPath(pathname + search)} replace />
  }
  return <>{children}</>
}

// Teacher-only guard for administrative surfaces. UI gating only — the API
// must still enforce authorization server-side.
export function RequireTeacher({ children }: { children: ReactNode }) {
  return (
    <RequireAuth>
      <TeacherOnly>{children}</TeacherOnly>
    </RequireAuth>
  )
}

function TeacherOnly({ children }: { children: ReactNode }) {
  const { isTeacher } = useAuth()

  if (!isTeacher) {
    return <Closed title="Só para professores" text="Esta tela é de quem dá aula. Seus desafios e cursos estão no painel." />
  }
  return <>{children}</>
}
