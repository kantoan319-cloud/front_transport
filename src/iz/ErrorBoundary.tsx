import { Component } from 'react'
import type { ErrorInfo, ReactNode } from 'react'
import { Alert, useApp } from './components'

function ErrorFallback() {
  const { t } = useApp()
  return (
    <div className="iz-card" style={{ maxWidth: 560, margin: '40px auto' }}>
      <h2 style={{ fontSize: '1.1rem', marginBottom: 12 }}>{t('error.title')}</h2>
      <Alert type="error">{t('error.text')}</Alert>
      <button
        type="button"
        className="iz-btn iz-btn-primary"
        style={{ marginTop: 16 }}
        onClick={() => window.location.reload()}
      >
        {t('error.reload')}
      </button>
    </div>
  )
}

/** Une page qui plante ne doit pas emporter l'en-tête ni la navigation. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Erreur d’affichage', error, info.componentStack)
  }

  render() {
    return this.state.failed ? <ErrorFallback /> : this.props.children
  }
}
