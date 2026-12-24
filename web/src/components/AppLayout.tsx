import { Suspense } from 'react'
import { Outlet, useLocation } from 'react-router-dom'

import { useAuth } from '../auth/useAuth'
import { usePageStart } from '../lib/usePageStart'
import { ErrorBoundary } from './ErrorBoundary'
import { PublicLayout } from './PublicLayout'
import { Sidebar } from './Sidebar'
import { TabBar } from './TabBar'

export function AppLayout() {
  const { pathname } = useLocation()
  const page = usePageStart()
  const { isAuthenticated, loading } = useAuth()

  const content = (
    <div ref={page} tabIndex={-1} className="app-page">
      <ErrorBoundary key={pathname}>
        <Suspense fallback={<p className="status-message page-shell" role="status">Abrindo…</p>}>
          <Outlet />
        </Suspense>
      </ErrorBoundary>
    </div>
  )

  // Which of the two layouts depends on who it is.
  if (loading) return null
  if (!isAuthenticated) return <PublicLayout>{content}</PublicLayout>
  return (
    <div className="app-shell">
      <Sidebar />
      <div className="app-main">{content}</div>
      <TabBar />
    </div>
  )
}
