import { useEffect, useState } from 'react'
import { Navigate, useSearchParams } from 'react-router-dom'

import { getLoginOptions } from '../api'
import { useAuth } from '../auth/useAuth'
import { googleURL, wayBack } from '../lib/entry'
import { usePageTitle } from '../lib/usePageTitle'
import './entry.css'

export function EntryPage() {
  usePageTitle('Entrar')
  const { isAuthenticated, loading } = useAuth()
  const [params] = useSearchParams()
  const [google, setGoogle] = useState<boolean | null>(null)
  const to = wayBack(params.get('ir'))

  useEffect(() => {
    let active = true
    getLoginOptions()
      .then((o) => active && setGoogle(o.google))
      .catch(() => active && setGoogle(false))
    return () => {
      active = false
    }
  }, [])

  if (isAuthenticated) return <Navigate to={to} replace />
  if (loading || google === null) return null

  return (
    <main className="page-shell entry">
      <h1>Entrar no Ascend</h1>
      {google ? (
        <>
          <p>Use sua conta Google. Se for a primeira vez, sua conta é criada na hora, sem senha.</p>
          {params.has('erro') ? (
            <p className="status-error" role="alert">
              O Google não confirmou seu login. Tente de novo.
            </p>
          ) : null}
          <a className="btn entry__google" href={googleURL(to)}>
            <GoogleMark />
            Continuar com o Google
          </a>
          <p className="field-hint">O Ascend recebe só o seu e-mail. Ele identifica seu progresso e suas compras.</p>
        </>
      ) : (
        <p>Seu login não chegou até aqui. Recarregue a página e, se continuar, saia e entre de novo.</p>
      )}
    </main>
  )
}

// Google asks for its own mark, in its own colors, on this button.
function GoogleMark() {
  return (
    <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59A14.5 14.5 0 0 1 9.77 24c0-1.6.28-3.14.76-4.59l-7.98-6.19A23.9 23.9 0 0 0 0 24c0 3.87.92 7.53 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  )
}
