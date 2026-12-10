import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Music, Pause, Play, Volume2, VolumeX } from 'lucide-react';
import { formatDurationSec } from '../lib/formatters';

const SPEED_RATES = [1, 1.25, 1.5, 2] as const;

export function AudioPlayer({
  src,
  title,
  mimeType,
  durationSec,
  variant = 'surface',
  className = '',
}: {
  src: string;
  title?: string;
  mimeType?: string;
  durationSec?: number;
  variant?: 'surface' | 'dark' | 'own';
  className?: string;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [currentSec, setCurrentSec] = useState(0);
  const [totalSec, setTotalSec] = useState(durationSec || 0);
  const [rateIdx, setRateIdx] = useState(0);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    setPlaying(false);
    setCurrentSec(0);
    setLoadError(false);
    setTotalSec(durationSec || 0);
  }, [src, durationSec]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = SPEED_RATES[rateIdx];
    }
  }, [rateIdx]);

  const bars = useMemo(() => {
    const count = 32;
    const key = title || src || 'audio';
    let seed = 37;
    for (let i = 0; i < key.length; i++) {
      seed = (seed * 31 + key.charCodeAt(i)) % 9973;
    }
    return Array.from({ length: count }, (_, idx) => {
      const n = ((seed + idx * 6133) % 100) / 100;
      const env = Math.sin(((idx + 1) / (count + 1)) * Math.PI);
      return Math.max(0.2, Math.min(1, 0.24 + n * 0.54 + env * 0.26));
    });
  }, [title, src]);

  const progressPct = totalSec > 0 ? Math.min(100, (currentSec / totalSec) * 100) : 0;

  const togglePlay = async () => {
    const el = audioRef.current;
    if (!el || !src) return;
    if (playing) {
      el.pause();
      setPlaying(false);
    } else {
      try {
        await el.play();
        setPlaying(true);
      } catch {
        setPlaying(false);
      }
    }
  };

  const toggleMute = () => {
    const el = audioRef.current;
    if (!el) return;
    el.muted = !el.muted;
    setMuted(el.muted);
  };

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = audioRef.current;
    if (!el || !totalSec) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    el.currentTime = ratio * totalSec;
    setCurrentSec(el.currentTime);
  };

  const shellCls =
    variant === 'own'
      ? 'bg-[var(--cmj-accent-contrast)]/12 text-[var(--cmj-accent-contrast)] border border-[var(--cmj-accent-contrast)]/20'
      : variant === 'dark'
      ? 'bg-slate-900/95 text-white border border-white/15'
      : 'bg-[var(--cmj-surface-muted)] text-[var(--cmj-text)] border border-[var(--cmj-border)]';

  return (
    <div className={`rounded-2xl p-3 space-y-2 ${shellCls} ${className}`}>
      {src && (
        <audio
          ref={audioRef}
          preload="metadata"
          onLoadedMetadata={(e) => {
            const dur = e.currentTarget.duration;
            if (Number.isFinite(dur) && dur > 0) setTotalSec(dur);
          }}
          onTimeUpdate={(e) => setCurrentSec(e.currentTarget.currentTime)}
          onEnded={() => {
            setPlaying(false);
            setCurrentSec(0);
          }}
          onError={() => {
            setLoadError(true);
            setPlaying(false);
          }}
        >
          {mimeType ? <source src={src} type={mimeType} /> : null}
          <source src={src} />
        </audio>
      )}

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={togglePlay}
          disabled={!src || loadError}
          aria-label={playing ? 'Pausar audio' : 'Reproducir audio'}
          className={`h-10 w-10 rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-transform active:scale-95 disabled:opacity-50 ${
            variant === 'own'
              ? 'bg-[var(--cmj-accent-contrast)] text-[var(--cmj-accent)] hover:opacity-90'
              : 'bg-[var(--cmj-accent)] text-[var(--cmj-accent-contrast)] hover:bg-[var(--cmj-accent-strong)]'
          }`}
        >
          {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 ml-0.5" />}
        </button>

        <div className="min-w-0 flex-1 space-y-1">
          {title && (
            <div className="flex items-center gap-1.5 text-xs font-bold truncate">
              <Music className="h-3.5 w-3.5 shrink-0 opacity-75" />
              <span className="truncate">{title}</span>
            </div>
          )}

          {loadError ? (
            <div className="flex items-center gap-1.5 text-[11px] text-amber-500">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              <span>Formato no reproducible directo en este navegador; usa Descargar.</span>
            </div>
          ) : (
            <div
              role="slider"
              aria-label="Progreso de reproducción de audio"
              aria-valuemin={0}
              aria-valuemax={Math.round(totalSec)}
              aria-valuenow={Math.round(currentSec)}
              tabIndex={0}
              onClick={handleSeek}
              onKeyDown={(e) => {
                const el = audioRef.current;
                if (!el || !totalSec) return;
                if (e.key === 'ArrowRight') {
                  el.currentTime = Math.min(totalSec, el.currentTime + 5);
                  setCurrentSec(el.currentTime);
                } else if (e.key === 'ArrowLeft') {
                  el.currentTime = Math.max(0, el.currentTime - 5);
                  setCurrentSec(el.currentTime);
                }
              }}
              className="h-7 w-full flex items-center gap-[2px] cursor-pointer select-none"
            >
              {bars.map((ratio, idx) => {
                const barPct = ((idx + 1) / bars.length) * 100;
                const active = progressPct >= barPct - 2;
                return (
                  <span
                    key={idx}
                    className={`flex-1 rounded-full transition-colors ${
                      active
                        ? variant === 'own'
                          ? 'bg-[var(--cmj-accent-contrast)]'
                          : 'bg-[var(--cmj-accent)]'
                        : variant === 'own'
                        ? 'bg-[var(--cmj-accent-contrast)]/30'
                        : variant === 'dark'
                        ? 'bg-white/25'
                        : 'bg-slate-300 dark:bg-slate-600'
                    }`}
                    style={{ height: `${Math.round(ratio * 24)}px` }}
                  />
                );
              })}
            </div>
          )}
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 text-[11px] font-mono-num opacity-85 pt-0.5">
        <span>
          {formatDurationSec(currentSec)} / {formatDurationSec(totalSec)}
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={toggleMute}
            aria-label={muted ? 'Activar audio' : 'Silenciar audio'}
            className="h-7 w-7 rounded-lg bg-black/10 dark:bg-white/10 hover:bg-black/20 dark:hover:bg-white/20 flex items-center justify-center cursor-pointer"
          >
            {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => setRateIdx((i) => (i + 1) % SPEED_RATES.length)}
            title="Cambiar velocidad de reproducción"
            className="h-7 px-2 rounded-lg bg-black/10 dark:bg-white/10 hover:bg-black/20 dark:hover:bg-white/20 font-bold cursor-pointer"
          >
            {SPEED_RATES[rateIdx]}x
          </button>
        </div>
      </div>
    </div>
  );
}
