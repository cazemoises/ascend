import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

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

// Route guard: identity comes from Pangolin (or DEV_FAKE_EMAIL locally),
// never from a login form, so there is nowhere to redirect an unidentified
// visitor to — show an inline message instead.
export function RequireAuth({ children }: { children: ReactNode }) {
  const { isAuthenticated, loading } = useAuth()

  if (loading) {
    return null
  }
  if (!isAuthenticated) {
    return <Closed title="Não sei quem é você" text="Seu login não chegou até aqui. Recarregue a página e, se continuar, saia e entre de novo." />
  }
  return <>{children}</>
}

// Teacher-only guard for administrative surfaces. UI gating only — the API
// must still enforce authorization server-side.
export function RequireTeacher({ children }: { children: ReactNode }) {
  const { isAuthenticated, isTeacher, loading } = useAuth()

  if (loading) {
    return null
  }
  if (!isAuthenticated || !isTeacher) {
    return <Closed title="Só para professores" text="Esta tela é de quem dá aula. Seus desafios e cursos estão no painel." />
  }
  return <>{children}</>
}
