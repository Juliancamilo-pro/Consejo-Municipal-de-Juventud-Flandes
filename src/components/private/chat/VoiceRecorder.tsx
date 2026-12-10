import React, { useEffect, useRef, useState } from 'react';
import { Mic, Pause, Play, Send, Trash2 } from 'lucide-react';
import { formatDurationSec } from '../../../lib/formatters';
import { useAuthorizedMediaUrl } from './chatMediaCache';

function pickSupportedAudioMime(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];
  return candidates.find((c) => MediaRecorder.isTypeSupported(c)) || '';
}

export function VoiceRecorder({
  onRecorded,
  onCancel,
  onError,
}: {
  onRecorded: (payload: { blob: Blob; mimeType: string; fileName: string; durationSec: number }) => void;
  onCancel: () => void;
  onError: (msg: string) => void;
}) {
  const [elapsedSec, setElapsedSec] = useState(0);
  const [bars, setBars] = useState<number[]>(() => Array(18).fill(0.18));
  const [recordingReady, setRecordingReady] = useState(false);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startMsRef = useRef<number>(Date.now());
  const cancelledRef = useRef(false);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);

  const onRecordedRef = useRef(onRecorded);
  onRecordedRef.current = onRecorded;
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  useEffect(() => {
    let active = true;

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
        onErrorRef.current('Tu navegador no admite grabación de notas de voz.');
        onCancelRef.current();
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;

        const mime = pickSupportedAudioMime();
        const recorder = mime
          ? new MediaRecorder(stream, { mimeType: mime })
          : new MediaRecorder(stream);

        recorderRef.current = recorder;
        chunksRef.current = [];
        startMsRef.current = Date.now();
        cancelledRef.current = false;

        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) {
            chunksRef.current.push(ev.data);
          }
        };

        recorder.onstop = () => {
          stream.getTracks().forEach((t) => t.stop());
          if (cancelledRef.current) return;
          const outMime = (recorder.mimeType || mime || 'audio/webm').split(';')[0];
          const ext = outMime.includes('mp4') ? 'm4a' : outMime.includes('ogg') ? 'ogg' : 'webm';
          const blob = new Blob(chunksRef.current, { type: outMime });
          const durationSec = Math.max(1, Math.round((Date.now() - startMsRef.current) / 1000));
          if (blob.size < 200) {
            onErrorRef.current('La nota de voz fue demasiado corta.');
            onCancelRef.current();
            return;
          }
          onRecordedRef.current({
            blob,
            mimeType: outMime,
            fileName: `nota_voz_${Date.now()}.${ext}`,
            durationSec,
          });
        };

        recorder.start(200);
        setRecordingReady(true);

        // Visualizador de nivel con AnalyserNode
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          audioCtxRef.current = ctx;
          const src = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 64;
          src.connect(analyser);
          const dataArray = new Uint8Array(analyser.frequencyBinCount);

          const tick = () => {
            if (!active) return;
            analyser.getByteFrequencyData(dataArray);
            const next: number[] = [];
            for (let i = 0; i < 18; i++) {
              const v = dataArray[i % dataArray.length] || 0;
              next.push(Math.max(0.15, Math.min(1, v / 180)));
            }
            setBars(next);
            rafRef.current = requestAnimationFrame(tick);
          };
          rafRef.current = requestAnimationFrame(tick);
        }
      } catch {
        onErrorRef.current('No se concedió permiso al micrófono para grabar nota de voz.');
        onCancelRef.current();
      }
    }

    start();

    const timer = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - startMsRef.current) / 1000));
    }, 250);

    return () => {
      active = false;
      window.clearInterval(timer);
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      audioCtxRef.current?.close().catch(() => undefined);
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const handleCancel = () => {
    cancelledRef.current = true;
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    onCancelRef.current();
  };

  const handleSend = () => {
    cancelledRef.current = false;
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
  };

  return (
    <div className="flex items-center gap-3 w-full rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 px-3 py-2">
      <button
        type="button"
        onClick={handleCancel}
        aria-label="Cancelar nota de voz"
        title="Cancelar grabación"
        className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-rose-600 hover:bg-rose-100 dark:hover:bg-rose-900/50 cursor-pointer shrink-0"
      >
        <Trash2 className="h-4 w-4" />
      </button>

      <div className="flex items-center gap-2 min-w-0 flex-1">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400 shrink-0">
          <Mic className="h-3.5 w-3.5 animate-pulse" />
          <span className="font-mono-num">{formatDurationSec(elapsedSec)}</span>
        </span>
        <div className="flex items-center gap-0.5 h-7 flex-1 overflow-hidden" aria-hidden="true">
          {bars.map((heightRatio, idx) => (
            <span
              key={idx}
              className="flex-1 rounded-full bg-rose-500/80 dark:bg-rose-400/80 transition-transform duration-75"
              style={{ height: `${Math.round(heightRatio * 24)}px` }}
            />
          ))}
        </div>
      </div>

      <button
        type="button"
        disabled={!recordingReady}
        onClick={handleSend}
        aria-label="Enviar nota de voz"
        className="min-h-[40px] px-3.5 rounded-xl bg-[var(--cmj-accent)] hover:bg-[var(--cmj-accent-strong)] text-[var(--cmj-accent-contrast)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0 whitespace-nowrap"
      >
        <Send className="h-3.5 w-3.5" />
        Enviar
      </button>
    </div>
  );
}

const RATES: Array<1 | 1.5 | 2> = [1, 1.5, 2];

export function VoicePlayer({
  url,
  durationSec,
  title,
  isOwn = false,
}: {
  url: string;
  durationSec?: number;
  title?: string;
  isOwn?: boolean;
}) {
  const { src, loading, error } = useAuthorizedMediaUrl(url);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentSec, setCurrentSec] = useState(0);
  const [totalSec, setTotalSec] = useState(durationSec || 0);
  const [rateIdx, setRateIdx] = useState(0);

  useEffect(() => {
    if (durationSec && durationSec > 0) setTotalSec(durationSec);
  }, [durationSec]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.playbackRate = RATES[rateIdx];
  }, [rateIdx]);

  const togglePlay = async () => {
    const audio = audioRef.current;
    if (!audio || !src) return;
    if (playing) {
      audio.pause();
      setPlaying(false);
    } else {
      try {
        await audio.play();
        setPlaying(true);
      } catch {
        setPlaying(false);
      }
    }
  };

  const progressPct = totalSec > 0 ? Math.min(100, (currentSec / totalSec) * 100) : 0;

  // Deterministic organic waveform bars generated from audio url
  const waveformBars = React.useMemo(() => {
    const count = 28;
    let seed = 17;
    for (let i = 0; i < url.length; i++) {
      seed = (seed * 31 + url.charCodeAt(i)) % 9973;
    }
    const list: number[] = [];
    for (let i = 0; i < count; i++) {
      const n = ((seed + i * 7919) % 100) / 100;
      const env = Math.sin(((i + 1) / (count + 1)) * Math.PI);
      list.push(Math.max(0.22, Math.min(1, 0.25 + n * 0.55 + env * 0.25)));
    }
    return list;
  }, [url]);

  const handleSeekClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const audio = audioRef.current;
    if (!audio || !totalSec) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    audio.currentTime = ratio * totalSec;
    setCurrentSec(audio.currentTime);
  };

  return (
    <div
      className={`flex items-center gap-2.5 rounded-xl px-2.5 py-2 min-w-[235px] max-w-[315px] ${
        isOwn
          ? 'bg-[var(--cmj-accent-contrast)]/12 text-[var(--cmj-accent-contrast)] border border-[var(--cmj-accent-contrast)]/20'
          : 'bg-[var(--cmj-surface-muted)] text-[var(--cmj-text)] border border-[var(--cmj-border)]'
      }`}
    >
      {src && (
        <audio
          ref={audioRef}
          src={src}
          preload="metadata"
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) setTotalSec(d);
          }}
          onTimeUpdate={(e) => setCurrentSec(e.currentTarget.currentTime)}
          onEnded={() => {
            setPlaying(false);
            setCurrentSec(0);
          }}
        />
      )}

      <button
        type="button"
        disabled={loading || error || !src}
        onClick={togglePlay}
        aria-label={playing ? 'Pausar audio' : 'Reproducir audio'}
        className={`h-9 w-9 rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-colors disabled:opacity-50 ${
          isOwn
            ? 'bg-[var(--cmj-accent-contrast)] text-[var(--cmj-accent)] hover:opacity-90'
            : 'bg-[var(--cmj-accent)] text-[var(--cmj-accent-contrast)] hover:bg-[var(--cmj-accent-strong)]'
        }`}
      >
        {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 ml-0.5" />}
      </button>

      <div className="flex-1 min-w-0 space-y-1">
        {title && (
          <p className="text-[11px] font-semibold truncate">{title}</p>
        )}
        <div
          role="slider"
          aria-label="Progreso del audio"
          aria-valuemin={0}
          aria-valuemax={Math.round(totalSec)}
          aria-valuenow={Math.round(currentSec)}
          tabIndex={0}
          onClick={handleSeekClick}
          onKeyDown={(e) => {
            const audio = audioRef.current;
            if (!audio || !totalSec) return;
            if (e.key === 'ArrowRight') {
              audio.currentTime = Math.min(totalSec, audio.currentTime + 3);
              setCurrentSec(audio.currentTime);
            } else if (e.key === 'ArrowLeft') {
              audio.currentTime = Math.max(0, audio.currentTime - 3);
              setCurrentSec(audio.currentTime);
            }
          }}
          className="h-7 w-full flex items-center gap-[2px] cursor-pointer select-none"
        >
          {waveformBars.map((ratio, idx) => {
            const barPct = ((idx + 1) / waveformBars.length) * 100;
            const passed = progressPct >= barPct - 2;
            return (
              <span
                key={idx}
                className={`flex-1 rounded-full transition-colors ${
                  passed
                    ? isOwn
                      ? 'bg-[var(--cmj-accent-contrast)]'
                      : 'bg-[var(--cmj-accent)]'
                    : isOwn
                    ? 'bg-[var(--cmj-accent-contrast)]/35'
                    : 'bg-slate-300 dark:bg-slate-600'
                }`}
                style={{ height: `${Math.round(ratio * 24)}px` }}
              />
            );
          })}
        </div>
        <div className="flex items-center justify-between text-[10px] font-mono-num opacity-85">
          <span>
            {error
              ? 'Error'
              : loading
              ? 'Cargando...'
              : `${formatDurationSec(currentSec)} / ${formatDurationSec(totalSec)}`}
          </span>
          <button
            type="button"
            onClick={() => setRateIdx((i) => (i + 1) % RATES.length)}
            className={`px-1.5 py-0.5 rounded font-bold cursor-pointer ${
              isOwn
                ? 'bg-[var(--cmj-accent-contrast)]/18 hover:bg-[var(--cmj-accent-contrast)]/28'
                : 'bg-slate-200 dark:bg-slate-800 hover:bg-slate-300'
            }`}
            title="Velocidad de reproducción"
          >
            {RATES[rateIdx]}x
          </button>
        </div>
      </div>
    </div>
  );
}
