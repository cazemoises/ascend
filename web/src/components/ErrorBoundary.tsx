import { Component, type ErrorInfo, type ReactNode } from 'react'

import { ErrorState } from './ErrorState'

// A page that breaks says so and leaves the rest of the site working. Keyed
// by address where it's used, so going somewhere else clears it.
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(error, info.componentStack)
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <main className="page-shell">
        <ErrorState title="Esta tela quebrou" message="O que você já enviou está salvo. Recarregue; se acontecer de novo, avise o professor e diga em que tela estava." />
      </main>
    )
  }
}
