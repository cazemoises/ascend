import { Suspense } from 'react'
import { Outlet, useLocation } from 'react-router-dom'

import { usePageStart } from '../lib/usePageStart'
import { ErrorBoundary } from './ErrorBoundary'
import { Sidebar } from './Sidebar'
import { StagingBar } from './StagingBar'

export function AppLayout() {
  const { pathname } = useLocation()
  const page = usePageStart()

  return (
    <div className="app-shell">
      <Sidebar />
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
    </div>
  )
}
