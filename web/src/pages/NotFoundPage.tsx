import { Link } from 'react-router-dom'

import { usePageTitle } from '../lib/usePageTitle'

export function NotFoundPage() {
  usePageTitle('Página não encontrada')
  return (
    <main className="page-shell">
      {/* The trilha with one stop missing. */}
      <svg className="lost-rail" width="396" height="28" viewBox="0 0 396 28" fill="none" aria-hidden="true">
        <path d="M14 14h200" stroke="var(--pass-fill)" strokeWidth="2" />
        <path d="M296 14h72" stroke="var(--line-strong)" strokeWidth="2" />
        <circle cx="14" cy="14" r="13" fill="var(--pass-fill)" />
        <circle cx="144" cy="14" r="13" fill="var(--pass-fill)" />
        <circle cx="254" cy="14" r="12" stroke="var(--accent-ink)" strokeWidth="2" strokeDasharray="5 4" />
        <circle cx="381" cy="14" r="12" stroke="var(--line-strong)" strokeWidth="2" />
      </svg>
      <header className="page-head">
        <h1>Esta página não existe</h1>
        <p className="page-head__lead">
          O desafio pode ter mudado de nome ou saído da trilha. O que você já resolveu continua guardado.
        </p>
      </header>
      <Link className="btn btn--primary" to="/">
        Ir para os desafios
      </Link>
    </main>
  )
}
