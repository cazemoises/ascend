import { Suspense } from 'react'
import { Outlet, useLocation } from 'react-router-dom'

import { useAuth } from '../auth/useAuth'
import { usePageStart } from '../lib/usePageStart'
import { useSharedTheme } from '../lib/sharedTheme'
import { ErrorBoundary } from './ErrorBoundary'
import { SoundToggle } from './SoundToggle'
import { StagingBar } from './StagingBar'
import { useAscendShellNav } from './useAscendShellNav'
import { VersionTag } from './VersionTag'

// Sidebar própria removida — navegação e identidade agora vivem só na
// sidebar do Portal (ver useAscendShellNav.ts e PORTAL_SHELL_PROTOCOL.md
// no repo do portal). "Ver como aluno" e o toggle de som continuam: são
// funcionalidade/preferência do app, não shell nem identidade de conta
// (mesma distinção já aplicada ao badge do Queryzão e à cor de acento do
// Yamabiko) — relocados pra um toolbar flutuante já que a sidebar que os
// hospedava não existe mais.
export function AppLayout() {
  const { isRealTeacher, viewingAsStudent, setViewingAsStudent } = useAuth()
  const { pathname } = useLocation()
  const page = usePageStart()
  useAscendShellNav()
  useSharedTheme()

  return (
    <div className="app-shell">
      <div className="app-main">
        <StagingBar />
        <div ref={page} tabIndex={-1} className="app-page">
          <ErrorBoundary key={pathname}>
            <Suspense fallback={<p className="status-message page-shell" role="status">Abrindo…</p>}>
              <Outlet />
            </Suspense>
          </ErrorBoundary>
        </div>
      </div>
      <div className="app-toolbar">
        {isRealTeacher ? <VersionTag /> : null}
        {isRealTeacher ? (
          <button
            type="button"
            className="app-toolbar__view-as"
            onClick={() => setViewingAsStudent(!viewingAsStudent)}
          >
            {viewingAsStudent ? 'Ver como professor' : 'Ver como aluno'}
          </button>
        ) : null}
        <SoundToggle />
      </div>
    </div>
  )
}
