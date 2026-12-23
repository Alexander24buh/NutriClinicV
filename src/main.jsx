import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import './index.css'

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error('ErrorBoundary capturó un error:', error, errorInfo);
  }

  handleReset = () => {
    try {
      localStorage.removeItem('nutriclinica.v1');
    } catch (e) {
      console.warn('No se pudo limpiar la caché local:', e);
    }
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      let isDark = false;
      try {
        const savedTheme = localStorage.getItem('nutriclinica_theme');
        isDark = savedTheme === 'dark' || (
          savedTheme !== 'light' &&
          Boolean(window.matchMedia?.('(prefers-color-scheme: dark)')?.matches)
        );
      } catch {
        isDark = false;
      }
      const fallbackBg = isDark ? '#0B1410' : '#F0FDF4';
      const fallbackSurface = isDark ? '#122019' : '#FFFFFF';
      const fallbackInk = isDark ? '#E8F3EC' : '#131E19';
      const fallbackMuted = isDark ? '#9CB2A5' : '#3E4943';
      const fallbackLine = isDark ? '#243A2F' : '#D9E6DD';
      const fallbackBrand = isDark ? '#34D399' : '#15803D';
      const fallbackBrandInk = isDark ? '#042F1A' : '#FFFFFF';
      const fallbackCritBg = isDark ? '#3B151B' : '#FFF1F2';
      const fallbackCrit = isDark ? '#FDA4AF' : '#BA1A1A';
      const fallbackCodeBg = isDark ? '#16261E' : '#F6FFF2';

      return (
        <div style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '1.5rem',
          fontFamily: "'Commissioner', system-ui, -apple-system, sans-serif",
          background: `var(--bg, ${fallbackBg})`,
          color: `var(--ink, ${fallbackInk})`
        }}>
          <div style={{
            maxWidth: '32rem',
            width: '100%',
            background: `var(--surface, ${fallbackSurface})`,
            padding: '2rem',
            borderRadius: '1rem',
            boxShadow: isDark ? '0 10px 25px -5px rgba(0, 0, 0, 0.45)' : '0 10px 25px -5px rgba(19, 30, 25, 0.08)',
            border: `1px solid var(--line, ${fallbackLine})`,
            textAlign: 'center'
          }}>
            <div style={{
              width: '3.5rem',
              height: '3.5rem',
              borderRadius: '50%',
              background: `var(--crit-soft, ${fallbackCritBg})`,
              color: `var(--crit, ${fallbackCrit})`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 1rem'
            }} aria-hidden="true">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                <line x1="12" y1="9" x2="12" y2="13" />
                <line x1="12" y1="17" x2="12.01" y2="17" />
              </svg>
            </div>
            <h1 style={{ fontSize: '1.25rem', fontWeight: 700, marginBottom: '0.5rem', color: `var(--ink, ${fallbackInk})` }}>
              V encontró una dificultad al cargar
            </h1>
            <p style={{ fontSize: '0.875rem', color: `var(--muted, ${fallbackMuted})`, marginBottom: '1.25rem', lineHeight: '1.5' }}>
              Se ha prevenido la pantalla en blanco. Puedes intentar recargar la aplicación o restaurar los datos iniciales de forma segura.
            </p>
            {this.state.error && (
              <pre style={{
                textAlign: 'left',
                background: `var(--sunken, ${fallbackCodeBg})`,
                border: `1px solid var(--line, ${fallbackLine})`,
                padding: '0.75rem',
                borderRadius: '0.75rem',
                fontSize: '0.75rem',
                color: `var(--crit, ${fallbackCrit})`,
                overflowX: 'auto',
                marginBottom: '1.25rem',
                maxHeight: '7rem'
              }}>
                {String(this.state.error.message || this.state.error)}
              </pre>
            )}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', justifyContent: 'center' }}>
              <button
                type="button"
                onClick={() => window.location.reload()}
                style={{
                  minHeight: '44px',
                  padding: '0.625rem 1.125rem',
                  borderRadius: '0.75rem',
                  background: `var(--brand, ${fallbackBrand})`,
                  color: `var(--brand-ink, ${fallbackBrandInk})`,
                  border: 'none',
                  fontWeight: 600,
                  cursor: 'pointer',
                  fontSize: '0.875rem'
                }}
              >
                Recargar página
              </button>
              <button
                type="button"
                onClick={this.handleReset}
                style={{
                  minHeight: '44px',
                  padding: '0.625rem 1.125rem',
                  borderRadius: '0.75rem',
                  background: `var(--sunken, ${fallbackCodeBg})`,
                  color: `var(--muted, ${fallbackMuted})`,
                  border: `1px solid var(--line, ${fallbackLine})`,
                  fontWeight: 500,
                  cursor: 'pointer',
                  fontSize: '0.875rem'
                }}
              >
                Restablecer datos
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
)
