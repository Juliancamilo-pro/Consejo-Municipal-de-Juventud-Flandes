import React, { useEffect, useState } from 'react';
import { Download, Smartphone, Wifi, WifiOff, X, Zap } from 'lucide-react';
import {
  getLiteModePreference,
  setLiteModePreference,
  subscribeLiteMode,
} from '../lib/offlineLiteStore';
import { useAppUpdate } from '../lib/updateManager';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const onAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    install,
  };
}

export function useOnlineStatus() {
  const { isOnline } = useAppUpdate();
  return isOnline;
}

export function LiteModeToggleButton({ compact = false }: { compact?: boolean }) {
  const [liteMode, setLiteMode] = useState(() => getLiteModePreference());

  useEffect(() => {
    return subscribeLiteMode(setLiteMode);
  }, []);

  const toggle = () => {
    setLiteModePreference(!liteMode);
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={liteMode}
      title={
        liteMode
          ? 'Modo Lite activado: ahorro de datos y sin animaciones pesadas'
          : 'Activar Modo Lite (ideal con señal móvil baja o sin conexión)'
      }
      className={`inline-flex items-center gap-1.5 rounded-xl border font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
        compact ? 'min-h-[38px] px-2.5 py-1.5 text-[11px]' : 'min-h-[40px] px-3 py-2 text-xs'
      } ${
        liteMode
          ? 'border-[var(--cmj-accent)]/40 bg-[var(--cmj-surface-muted)] text-[var(--cmj-accent)]'
          : 'border-[var(--cmj-border)] bg-[var(--cmj-surface)] text-[var(--cmj-text-muted)] hover:text-[var(--cmj-text)]'
      }`}
    >
      <Zap className="h-3.5 w-3.5 shrink-0" />
      <span>{liteMode ? 'Modo Lite: Sí' : 'Modo Lite'}</span>
    </button>
  );
}

export function PWAInstallButton({
  compact = false,
  alwaysShowLabel = false,
}: {
  compact?: boolean;
  alwaysShowLabel?: boolean;
}) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  const handleClick = async () => {
    if (isInstallable) {
      const ok = await install();
      if (!ok) setShowGuide(true);
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        title="Instalar aplicación CMJ Flandes en tu celular o computador"
        className={`inline-flex items-center gap-1.5 rounded-xl border font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
          compact ? 'min-h-[38px] px-3 py-1.5 text-xs' : 'min-h-[40px] px-3.5 py-2 text-xs'
        } ${
          isInstallable
            ? 'border-[var(--cmj-accent)]/40 bg-[var(--cmj-surface-muted)] text-[var(--cmj-accent)] hover:border-[var(--cmj-accent)]'
            : 'border-[var(--cmj-border)] bg-[var(--cmj-surface)] text-[var(--cmj-text)] hover:bg-[var(--cmj-surface-muted)]'
        }`}
      >
        <Download className="h-3.5 w-3.5 text-[var(--cmj-accent)] shrink-0" />
        <span className={alwaysShowLabel ? 'inline' : 'hidden xl:inline'}>Instalar app</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl border border-[var(--cmj-border)] bg-[var(--cmj-surface)] p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="h-10 w-10 rounded-xl bg-[var(--cmj-surface-muted)] border border-[var(--cmj-border)] flex items-center justify-center text-[var(--cmj-accent)]">
                  <Smartphone className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="text-base font-bold text-[var(--cmj-text)]">
                    Instalar CMJ Flandes como app
                  </h3>
                  <p className="text-xs text-[var(--cmj-text-muted)]">
                    Acceso directo sin depender del navegador y lectura sin internet
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Cerrar guía de instalación"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[var(--cmj-text-muted)] hover:bg-[var(--cmj-surface-muted)] cursor-pointer shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-2.5 text-xs text-[var(--cmj-text-muted)] list-decimal pl-4 leading-relaxed">
                <li>
                  Toca el botón <strong>Compartir</strong> en la barra inferior de Safari.
                </li>
                <li>
                  Desliza hacia abajo y selecciona <strong>Agregar a inicio</strong>.
                </li>
                <li>
                  Confirma tocando <strong>Agregar</strong> en la esquina superior derecha.
                </li>
              </ol>
            ) : (
              <ol className="space-y-2.5 text-xs text-[var(--cmj-text-muted)] list-decimal pl-4 leading-relaxed">
                <li>
                  En <strong>Android (Chrome/Edge)</strong>: abre el menú (<strong>⋮</strong>) arriba
                  a la derecha y toca <strong>Instalar aplicación</strong> o{' '}
                  <strong>Agregar a la pantalla principal</strong>.
                </li>
                <li>
                  En <strong>Computador (Chrome/Edge)</strong>: haz clic en el ícono{' '}
                  <strong>Instalar</strong> en la barra de direcciones o abre el menú de Chrome →{' '}
                  <em>Guardar y compartir → Instalar página como app</em>.
                </li>
                <li>
                  Una vez instalada, podrás abrir actas, perfil de consejeros y salas guardadas
                  incluso sin conexión.
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full min-h-[44px] rounded-xl bg-[var(--cmj-accent)] hover:bg-[var(--cmj-accent-strong)] py-2.5 text-xs font-semibold text-[var(--cmj-accent-contrast)] cursor-pointer"
            >
              Entendido
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineIndicator() {
  const { isOnline, justReconnected, pendingOfflineQueueCount } = useAppUpdate();
  const [liteMode, setLiteMode] = useState(() => getLiteModePreference());

  useEffect(() => {
    return subscribeLiteMode(setLiteMode);
  }, []);

  if (!isOnline) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="fixed bottom-20 lg:bottom-4 left-3 sm:left-4 z-50 max-w-[calc(100vw-1.5rem)] flex items-center gap-2 rounded-xl bg-amber-700 px-3.5 py-2 text-xs font-semibold text-white shadow-lg no-print"
      >
        <WifiOff className="h-3.5 w-3.5 shrink-0" />
        <span>
          Sin conexión · Modo caché guardado
          {pendingOfflineQueueCount > 0
            ? ` · ${pendingOfflineQueueCount} envío(s) en cola`
            : ''}
        </span>
      </div>
    );
  }

  if (justReconnected) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="fixed bottom-20 lg:bottom-4 left-3 sm:left-4 z-50 max-w-[calc(100vw-1.5rem)] flex items-center gap-2 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white shadow-lg no-print"
      >
        <Wifi className="h-3.5 w-3.5 shrink-0" />
        <span>Conexión restablecida · Sincronizando datos</span>
      </div>
    );
  }

  if (liteMode) {
    return (
      <div
        role="status"
        className="fixed bottom-20 lg:bottom-4 left-3 sm:left-4 z-40 hidden sm:flex items-center gap-2 rounded-xl border border-[var(--cmj-border)] bg-[var(--cmj-surface)] px-3 py-1.5 text-[11px] font-semibold text-[var(--cmj-text-muted)] shadow-sm no-print"
      >
        <Zap className="h-3.5 w-3.5 text-[var(--cmj-accent)] shrink-0" />
        <span>Modo Lite activo</span>
      </div>
    );
  }

  return null;
}
