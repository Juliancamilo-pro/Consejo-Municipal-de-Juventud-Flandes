// ============================================================================
// EDITAR AQUÍ: SISTEMA CENTRALIZADO DE SONIDO UI/UX — CMJ FLANDES 3.0.0
// ============================================================================
// - Reproduce efectos de sonido sutiles mediante Web Audio API (sin archivos
//   externos obligatorios) Y/O archivos de audio personalizados (.mp3, .wav,
//   .ogg, .oga, .opus, .aac, .m4a, .flac, .weba, .webm, .aiff, .amr, .3gp).
// - Respeta automáticamente las políticas de autoplay del navegador (nunca suena
//   al cargar la página; se desbloquea tras el primer clic, toque o tecla).
// - Incluye control global de volumen (0%–100%), silenciado general persistido en
//   localStorage y protección antirrebote (cooldown) para hover y clics rápidos.
// ============================================================================

import { useEffect, useState } from 'react';

export type SoundEventName =
  | 'click'
  | 'hover'
  | 'themeSwitch'
  | 'modalOpen'
  | 'modalClose'
  | 'chatSend'
  | 'chatReceive'
  | 'notifySuccess'
  | 'notifyError'
  | 'notifyInfo'
  | 'uploadSuccess'
  | 'uploadError'
  | 'tabSwitch'
  | 'assistantOpen'
  | 'assistantReply'
  | 'festiveCue';

export interface AudioFormatDescriptor {
  ext: string;
  mimeTypes: string[];
  label: string;
}

/**
 * EDITAR AQUÍ: Lista completa de formatos de audio soportados por el portal
 * (usada tanto en el reproductor de interfaz como en diagnósticos de compatibilidad).
 */
export const SUPPORTED_AUDIO_FORMATS: AudioFormatDescriptor[] = [
  { ext: 'mp3', mimeTypes: ['audio/mpeg', 'audio/mp3'], label: 'MP3' },
  { ext: 'wav', mimeTypes: ['audio/wav', 'audio/wave', 'audio/x-wav'], label: 'WAV' },
  { ext: 'ogg', mimeTypes: ['audio/ogg', 'application/ogg'], label: 'OGG Vorbis' },
  { ext: 'oga', mimeTypes: ['audio/ogg', 'audio/oga'], label: 'OGA' },
  { ext: 'opus', mimeTypes: ['audio/opus', 'audio/ogg; codecs="opus"', 'audio/webm; codecs="opus"'], label: 'OPUS' },
  { ext: 'aac', mimeTypes: ['audio/aac', 'audio/x-aac'], label: 'AAC' },
  { ext: 'm4a', mimeTypes: ['audio/mp4', 'audio/x-m4a', 'audio/m4a'], label: 'M4A' },
  { ext: 'flac', mimeTypes: ['audio/flac', 'audio/x-flac'], label: 'FLAC' },
  { ext: 'weba', mimeTypes: ['audio/webm', 'audio/weba'], label: 'WEBA' },
  { ext: 'webm', mimeTypes: ['audio/webm', 'audio/webm; codecs="opus"'], label: 'WebM Audio' },
  { ext: 'aiff', mimeTypes: ['audio/aiff', 'audio/x-aiff'], label: 'AIFF' },
  { ext: 'amr', mimeTypes: ['audio/amr'], label: 'AMR' },
  { ext: '3gp', mimeTypes: ['audio/3gpp', 'audio/3gpp2'], label: '3GP Audio' },
];

/**
 * EDITAR AQUÍ: Si deseas usar archivos de audio propios en lugar de los tonos
 * sintetizados integrados, agrega aquí una URL o un arreglo de URLs con fallback
 * por formato (el sistema elegirá automáticamente el mejor formato compatible).
 *
 * Ejemplo:
 *   click: ['/sounds/click.opus', '/sounds/click.ogg', '/sounds/click.mp3', '/sounds/click.wav'],
 *   chatSend: '/sounds/enviar.mp3',
 */
export const CUSTOM_SOUND_ASSETS: Partial<Record<SoundEventName, string | string[]>> = {
  // click: ['/sounds/click.ogg', '/sounds/click.mp3'],
  // chatSend: ['/sounds/chat-send.opus', '/sounds/chat-send.mp3'],
  // chatReceive: ['/sounds/chat-receive.ogg', '/sounds/chat-receive.mp3'],
};

const STORAGE_KEYS = {
  enabled: 'cmj_sound_enabled',
  volume: 'cmj_sound_volume',
  hoverEnabled: 'cmj_sound_hover_enabled',
  festiveEnabled: 'cmj_festive_sound',
};

const EVENT_COOLDOWNS_MS: Partial<Record<SoundEventName, number>> = {
  hover: 95,
  click: 40,
  tabSwitch: 80,
  modalOpen: 140,
  modalClose: 140,
  chatSend: 120,
  chatReceive: 240,
  notifySuccess: 220,
  notifyError: 220,
  notifyInfo: 220,
  uploadSuccess: 220,
  uploadError: 220,
  themeSwitch: 180,
  assistantOpen: 180,
  assistantReply: 250,
  festiveCue: 300,
};

export interface SoundSystemSettings {
  enabled: boolean;
  volume: number; // 0..1
  hoverEnabled: boolean;
  festiveEnabled: boolean;
  unlocked: boolean;
}

function readBool(key: string, fallback: boolean): boolean {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return fallback;
    return raw === 'true' || raw === '1';
  } catch {
    return fallback;
  }
}

function readVolume(): number {
  if (typeof window === 'undefined') return 0.45;
  try {
    const raw = Number(window.localStorage.getItem(STORAGE_KEYS.volume));
    if (Number.isFinite(raw) && raw >= 0 && raw <= 1) return raw;
    return 0.45;
  } catch {
    return 0.45;
  }
}

function isReducedMotionPreferred(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (document.documentElement.classList.contains('cmj-no-motion')) return true;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

function guessMimeFromUrl(url: string): string {
  const clean = url.split('?')[0].split('#')[0].toLowerCase();
  const dot = clean.lastIndexOf('.');
  const ext = dot >= 0 ? clean.slice(dot + 1) : '';
  const match = SUPPORTED_AUDIO_FORMATS.find((f) => f.ext === ext);
  return match?.mimeTypes[0] || 'audio/mpeg';
}

export function getAudioFormatSupportMap(): Record<string, boolean> {
  const result: Record<string, boolean> = {};
  if (typeof document === 'undefined') {
    for (const fmt of SUPPORTED_AUDIO_FORMATS) result[fmt.ext] = true;
    return result;
  }
  const probe = document.createElement('audio');
  for (const fmt of SUPPORTED_AUDIO_FORMATS) {
    result[fmt.ext] = fmt.mimeTypes.some((m) => {
      try {
        return probe.canPlayType(m) !== '';
      } catch {
        return false;
      }
    });
  }
  return result;
}

export function pickPlayableAudioUrl(candidates: string[]): string | null {
  if (typeof document === 'undefined' || candidates.length === 0) return candidates[0] || null;
  const probe = document.createElement('audio');
  let best = candidates[0];
  for (const url of candidates) {
    const mime = guessMimeFromUrl(url);
    const support = probe.canPlayType(mime);
    if (support === 'probably') return url;
    if (support === 'maybe') best = url;
  }
  return best;
}

class PortalSoundManager {
  private audioCtx: AudioContext | null = null;
  private settings: SoundSystemSettings = {
    enabled: readBool(STORAGE_KEYS.enabled, true),
    volume: readVolume(),
    hoverEnabled: readBool(STORAGE_KEYS.hoverEnabled, false),
    festiveEnabled: readBool(STORAGE_KEYS.festiveEnabled, false),
    unlocked: false,
  };
  private listeners = new Set<() => void>();
  private lastPlayedAt = new Map<SoundEventName, number>();
  private unlockBound = false;

  constructor() {
    this.bindUserUnlock();
  }

  private bindUserUnlock() {
    if (typeof window === 'undefined' || this.unlockBound) return;
    this.unlockBound = true;
    const unlock = () => {
      if (!this.settings.unlocked) {
        this.settings = { ...this.settings, unlocked: true };
        this.notify();
      }
      if (this.audioCtx && this.audioCtx.state === 'suspended') {
        void this.audioCtx.resume().catch(() => {});
      }
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    window.addEventListener('touchstart', unlock, { passive: true });
  }

  private getAudioContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.audioCtx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      try {
        this.audioCtx = new Ctx();
      } catch {
        return null;
      }
    }
    if (this.audioCtx.state === 'suspended') {
      void this.audioCtx.resume().catch(() => {});
    }
    return this.audioCtx;
  }

  public getSettings(): SoundSystemSettings {
    return this.settings;
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify() {
    for (const listener of this.listeners) listener();
  }

  public setEnabled(enabled: boolean) {
    this.settings = { ...this.settings, enabled, unlocked: true };
    try {
      window.localStorage.setItem(STORAGE_KEYS.enabled, String(enabled));
    } catch {
      // ignore storage quota errors
    }
    this.notify();
    if (enabled) {
      this.play('click', { force: true });
    }
  }

  public setVolume(volume: number) {
    const clamped = Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : 0.45));
    this.settings = { ...this.settings, volume: clamped, unlocked: true };
    try {
      window.localStorage.setItem(STORAGE_KEYS.volume, clamped.toFixed(2));
    } catch {
      // ignore
    }
    this.notify();
  }

  public setHoverEnabled(hoverEnabled: boolean) {
    this.settings = { ...this.settings, hoverEnabled, unlocked: true };
    try {
      window.localStorage.setItem(STORAGE_KEYS.hoverEnabled, String(hoverEnabled));
    } catch {
      // ignore
    }
    this.notify();
  }

  public setFestiveEnabled(festiveEnabled: boolean) {
    this.settings = { ...this.settings, festiveEnabled, unlocked: true };
    try {
      window.localStorage.setItem(STORAGE_KEYS.festiveEnabled, String(festiveEnabled));
    } catch {
      // ignore
    }
    this.notify();
  }

  /**
   * Reproduce una URL o lista de URLs en orden de compatibilidad usando HTMLAudioElement
   * con soporte multi-formato (.mp3, .wav, .ogg, .oga, .opus, .aac, .m4a, .flac, .weba, .webm, .aiff, .amr, .3gp).
   */
  public async playAudioUrls(urls: string | string[], volumeScale = 1): Promise<boolean> {
    if (typeof window === 'undefined' || !this.settings.enabled || this.settings.volume <= 0) {
      return false;
    }
    const list = Array.isArray(urls) ? urls.filter(Boolean) : [urls].filter(Boolean);
    if (list.length === 0) return false;
    const picked = pickPlayableAudioUrl(list);
    if (!picked) return false;

    try {
      const audio = new Audio();
      audio.volume = Math.max(0, Math.min(1, this.settings.volume * volumeScale));
      audio.preload = 'auto';

      // Intentar cargar con <source> fallback múltiple si hay varios formatos
      if (list.length > 1) {
        for (const u of list) {
          const source = document.createElement('source');
          source.src = u;
          source.type = guessMimeFromUrl(u);
          audio.appendChild(source);
        }
      } else {
        audio.src = picked;
      }

      await audio.play();
      return true;
    } catch {
      return false;
    }
  }

  public play(event: SoundEventName, options?: { force?: boolean; preset?: string }) {
    if (typeof window === 'undefined') return;
    if (!this.settings.enabled && !options?.force) return;
    if (this.settings.volume <= 0.005) return;
    if (event === 'hover' && !this.settings.hoverEnabled && !options?.force) return;
    if (event === 'festiveCue' && !this.settings.festiveEnabled && !options?.force) return;

    // Respetar autoplay: no emitir tonos automáticos (p. ej. toast o chatReceive) antes de interacción humana
    const passiveEvents: SoundEventName[] = ['chatReceive', 'notifyInfo', 'notifySuccess', 'notifyError'];
    if (!this.settings.unlocked && !options?.force && passiveEvents.includes(event)) {
      return;
    }

    if (isReducedMotionPreferred() && event === 'hover') return;

    const now = Date.now();
    const cooldown = EVENT_COOLDOWNS_MS[event] ?? 60;
    const prev = this.lastPlayedAt.get(event) ?? 0;
    if (!options?.force && now - prev < cooldown) return;
    this.lastPlayedAt.set(event, now);

    // Si existe un archivo personalizado configurado en CUSTOM_SOUND_ASSETS, usarlo con fallback al sintetizador
    const customAsset = CUSTOM_SOUND_ASSETS[event];
    if (customAsset) {
      void this.playAudioUrls(customAsset).then((played) => {
        if (!played) this.playSynthCue(event, options?.preset);
      });
      return;
    }

    this.playSynthCue(event, options?.preset);
  }

  private playSynthCue(event: SoundEventName, festivePreset?: string) {
    const ctx = this.getAudioContext();
    if (!ctx) return;

    const masterVol = this.settings.volume;
    const playToneSequence = (
      notes: Array<{
        freq: number;
        endFreq?: number;
        delay: number;
        dur: number;
        type?: OscillatorType;
        gain: number;
      }>
    ) => {
      const baseTime = ctx.currentTime + 0.01;
      for (const n of notes) {
        const osc = ctx.createOscillator();
        const gainNode = ctx.createGain();
        osc.type = n.type || 'sine';
        const start = baseTime + n.delay;
        osc.frequency.setValueAtTime(n.freq, start);
        if (n.endFreq) {
          osc.frequency.exponentialRampToValueAtTime(n.endFreq, start + n.dur);
        }
        const peakGain = Math.max(0.001, Math.min(0.18, n.gain * masterVol));
        gainNode.gain.setValueAtTime(0.0001, start);
        gainNode.gain.exponentialRampToValueAtTime(peakGain, start + 0.014);
        gainNode.gain.exponentialRampToValueAtTime(0.0001, start + n.dur);
        osc.connect(gainNode);
        gainNode.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + n.dur + 0.02);
      }
    };

    switch (event) {
      case 'click':
        playToneSequence([{ freq: 620, endFreq: 480, delay: 0, dur: 0.055, type: 'triangle', gain: 0.075 }]);
        break;
      case 'hover':
        playToneSequence([{ freq: 880, delay: 0, dur: 0.035, type: 'sine', gain: 0.028 }]);
        break;
      case 'tabSwitch':
        playToneSequence([{ freq: 520, endFreq: 690, delay: 0, dur: 0.075, type: 'sine', gain: 0.06 }]);
        break;
      case 'modalOpen':
        playToneSequence([
          { freq: 440, delay: 0, dur: 0.09, type: 'sine', gain: 0.055 },
          { freq: 659.25, delay: 0.045, dur: 0.12, type: 'sine', gain: 0.065 },
        ]);
        break;
      case 'modalClose':
        playToneSequence([
          { freq: 587.33, delay: 0, dur: 0.075, type: 'sine', gain: 0.05 },
          { freq: 415.3, delay: 0.035, dur: 0.09, type: 'sine', gain: 0.045 },
        ]);
        break;
      case 'themeSwitch':
        playToneSequence([
          { freq: 523.25, delay: 0, dur: 0.11, type: 'triangle', gain: 0.065 },
          { freq: 659.25, delay: 0.06, dur: 0.12, type: 'triangle', gain: 0.07 },
          { freq: 783.99, delay: 0.12, dur: 0.18, type: 'sine', gain: 0.075 },
        ]);
        break;
      case 'chatSend':
        playToneSequence([
          { freq: 580, endFreq: 860, delay: 0, dur: 0.085, type: 'sine', gain: 0.075 },
        ]);
        break;
      case 'chatReceive':
        playToneSequence([
          { freq: 659.25, delay: 0, dur: 0.1, type: 'sine', gain: 0.075 },
          { freq: 880, delay: 0.08, dur: 0.15, type: 'sine', gain: 0.07 },
        ]);
        break;
      case 'notifySuccess':
      case 'uploadSuccess':
        playToneSequence([
          { freq: 523.25, delay: 0, dur: 0.11, type: 'triangle', gain: 0.07 },
          { freq: 659.25, delay: 0.07, dur: 0.12, type: 'triangle', gain: 0.075 },
          { freq: 1046.5, delay: 0.14, dur: 0.2, type: 'sine', gain: 0.08 },
        ]);
        break;
      case 'notifyError':
      case 'uploadError':
        playToneSequence([
          { freq: 311.13, delay: 0, dur: 0.12, type: 'triangle', gain: 0.075 },
          { freq: 246.94, delay: 0.09, dur: 0.18, type: 'triangle', gain: 0.07 },
        ]);
        break;
      case 'notifyInfo':
        playToneSequence([
          { freq: 587.33, delay: 0, dur: 0.1, type: 'sine', gain: 0.06 },
          { freq: 739.99, delay: 0.06, dur: 0.13, type: 'sine', gain: 0.055 },
        ]);
        break;
      case 'assistantOpen':
        playToneSequence([
          { freq: 493.88, delay: 0, dur: 0.09, type: 'sine', gain: 0.06 },
          { freq: 739.99, delay: 0.05, dur: 0.15, type: 'sine', gain: 0.07 },
        ]);
        break;
      case 'assistantReply':
        playToneSequence([
          { freq: 659.25, delay: 0, dur: 0.08, type: 'sine', gain: 0.055 },
          { freq: 987.77, delay: 0.06, dur: 0.14, type: 'sine', gain: 0.05 },
        ]);
        break;
      case 'festiveCue': {
        const chordMap: Record<string, number[]> = {
          chime: [523.25, 659.25, 783.99],
          drum: [196, 293.66, 392],
          acoustic: [440, 554.37, 659.25],
          ambient: [392, 493.88, 587.33],
        };
        const freqs = chordMap[festivePreset || 'chime'] || chordMap.chime;
        playToneSequence(
          freqs.map((freq, idx) => ({
            freq,
            delay: idx * 0.075,
            dur: 0.24,
            type: 'sine' as OscillatorType,
            gain: 0.07,
          }))
        );
        break;
      }
    }
  }
}

export const soundSystem = new PortalSoundManager();

export function useSoundSettings(): SoundSystemSettings {
  const [state, setState] = useState<SoundSystemSettings>(() => soundSystem.getSettings());
  useEffect(() => soundSystem.subscribe(() => setState(soundSystem.getSettings())), []);
  return state;
}
