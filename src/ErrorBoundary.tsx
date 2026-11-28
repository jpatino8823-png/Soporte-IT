import { Component, type ReactNode } from 'react';
import { signOut } from './local/auth';

type State = { error: Error | null };

/** Evita la pantalla en blanco: si algo falla al dibujar la app, muestra el error. */
export default class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error('Error en la app:', error);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <main>
        <div className="card">
          <h2 style={{ marginTop: 0 }}>Ocurrió un error en la app</h2>
          <p className="muted">Copia este mensaje y envíalo para poder corregirlo:</p>
          <pre style={{ whiteSpace: 'pre-wrap', background: '#f3f6fa', padding: 10, borderRadius: 8 }}>
            {this.state.error.message}
          </pre>
          <div className="row">
            <button onClick={() => window.location.reload()}>Recargar</button>
            <button
              className="ghost"
              onClick={() => signOut().finally(() => window.location.reload())}
            >
              Salir
            </button>
          </div>
        </div>
      </main>
    );
  }
}
