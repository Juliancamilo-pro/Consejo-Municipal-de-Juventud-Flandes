import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { flushAllDrafts } from '../lib/unsavedChanges';

interface State {
  hasError: boolean;
  message: string;
}

function isChunkLoadMessage(msg: string): boolean {
  return /ChunkLoadError|Loading (?:CSS )?chunk [\d]+ failed|Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Failed to load module script|Unable to preload CSS|MIME type/i.test(
    msg
  );
}

async function clearStaleCachesAndReload(): Promise<void> {
  flushAllDrafts();
  try {
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister().catch(() => false)));
    }
    if ('caches' in window) {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((name) => name.includes('workbox') || name.includes('precache'))
          .map((name) => caches.delete(name).catch(() => false))
      );
    }
  } catch {
    // ignore cleanup failures
  }
  window.location.reload();
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'Ocurrió un error inesperado en la interfaz.',
    };
  }

  override render() {
    if (this.state.hasError) {
      const isChunk = isChunkLoadMessage(this.state.message);
      let friendly = isChunk
        ? 'Se publicó una nueva versión del portal mientras navegabas. Recarga para cargar los módulos actualizados.'
        : this.state.message;
      if (!isChunk && friendly.startsWith('{')) {
        try {
          const parsed = JSON.parse(friendly);
          if (parsed.error) {
            friendly = `Error de permisos o conexión (${parsed.operationType || 'operación'}): ${parsed.error}`;
          }
        } catch {
          // conservar mensaje original
        }
      }

      return (
        <div className="min-h-screen flex items-center justify-center bg-[var(--cmj-bg)] p-6">
          <div className="max-w-md w-full rounded-3xl border border-[var(--cmj-border)] bg-[var(--cmj-surface)] p-8 text-center">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <h2 className="text-xl font-bold text-[var(--cmj-text)]">
              {isChunk ? 'Actualización del portal disponible' : 'Algo salió fuera de lo previsto'}
            </h2>
            <p className="mt-2 text-sm text-[var(--cmj-text-muted)] leading-relaxed">
              {friendly}
            </p>
            <button
              type="button"
              onClick={() => {
                if (isChunk) {
                  void clearStaleCachesAndReload();
                } else {
                  flushAllDrafts();
                  window.location.reload();
                }
              }}
              className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[var(--cmj-accent)] hover:bg-[var(--cmj-accent-strong)] px-5 py-2.5 text-sm font-semibold text-[var(--cmj-accent-contrast)] transition-colors cursor-pointer"
            >
              <RefreshCw className="h-4 w-4" />
              {isChunk ? 'Actualizar y recargar' : 'Recargar portal'}
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export class ModuleErrorBoundary extends React.Component<
  { children: React.ReactNode; moduleName?: string },
  State
> {
  constructor(props: { children: React.ReactNode; moduleName?: string }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'Error al cargar este módulo.',
    };
  }

  override render() {
    if (this.state.hasError) {
      const isChunk = isChunkLoadMessage(this.state.message);
      return (
        <div className="rounded-3xl border border-rose-200 dark:border-rose-900/60 bg-[var(--cmj-surface)] p-8 text-center">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-rose-100 text-rose-600 dark:bg-rose-950/50 dark:text-rose-400">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <h3 className="text-base font-bold text-[var(--cmj-text)]">
            {isChunk
              ? 'Este módulo requiere actualizar la página'
              : `No se pudo renderizar ${this.props.moduleName || 'este módulo'}`}
          </h3>
          <p className="mt-1.5 text-xs text-[var(--cmj-text-muted)] max-w-md mx-auto">
            {isChunk
              ? 'Hay una versión más reciente disponible en el servidor.'
              : this.state.message}
          </p>
          <button
            type="button"
            onClick={() => {
              if (isChunk) {
                void clearStaleCachesAndReload();
              } else {
                this.setState({ hasError: false, message: '' });
              }
            }}
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[var(--cmj-accent)] hover:bg-[var(--cmj-accent-strong)] px-4 py-2 text-xs font-semibold text-[var(--cmj-accent-contrast)] cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            {isChunk ? 'Actualizar y recargar' : 'Reintentar'}
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

