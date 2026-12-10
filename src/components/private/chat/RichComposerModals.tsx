import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  CalendarPlus,
  Compass,
  Contact,
  FileText,
  Loader2,
  MapPin,
  Music2,
  Plus,
  Search,
  Send,
  Trash2,
} from 'lucide-react';
import { apiRequest } from '../../../lib/apiClient';
import { formatBytes } from '../../../lib/formatters';
import { classifyFile } from '../../../lib/mediaProcessor';
import type { ChatCouncilorItem } from '../../../types/cmj';
import { AudioPlayer } from '../../AudioPlayer';
import { AvatarBadge } from '../../public/AvatarBadge';
import { ResponsiveModal } from '../../ui/DataTableUI';
import { VerifiedBadge } from '../../VerifiedBadge';

export function PollComposerModal({
  open,
  onSubmit,
  onClose,
}: {
  open: boolean;
  onSubmit: (payload: {
    question: string;
    options: string[];
    allowMultiple: boolean;
  }) => Promise<void>;
  onClose: () => void;
}) {
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState<string[]>(['', '']);
  const [allowMultiple, setAllowMultiple] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!open) return;
    setQuestion('');
    setOptions(['', '']);
    setAllowMultiple(false);
    setErr('');
  }, [open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = question.trim();
    const cleanOpts = options.map((o) => o.trim()).filter(Boolean);
    if (!q) {
      setErr('Escribe la pregunta de la encuesta.');
      return;
    }
    if (cleanOpts.length < 2) {
      setErr('Agrega al menos 2 opciones válidas.');
      return;
    }
    setErr('');
    setSubmitting(true);
    try {
      await onSubmit({ question: q, options: cleanOpts, allowMultiple });
      onClose();
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'No fue posible crear la encuesta.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ResponsiveModal
      open={open}
      onClose={onClose}
      title="Crear encuesta en el chat"
      subtitle="Los consejeros de la sala podrán votar en tiempo real"
      maxWidthClass="sm:max-w-md"
    >
      <form onSubmit={handleSubmit} className="space-y-3.5">
        {err && (
          <div className="rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300">
            {err}
          </div>
        )}
        <div>
          <label className="cmj-label flex items-center gap-1.5">
            <BarChart3 className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
            Pregunta *
          </label>
          <input
            type="text"
            required
            maxLength={220}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ej: ¿Qué día realizamos la mesa juvenil?"
            className="cmj-input text-xs"
          />
        </div>

        <div className="space-y-2.5">
          <label className="cmj-label mb-0">Opciones (mín. 2, máx. 8)</label>
          {options.map((opt, idx) => (
            <div key={idx} className="flex items-center gap-2">
              <input
                type="text"
                maxLength={120}
                value={opt}
                onChange={(e) => {
                  const next = [...options];
                  next[idx] = e.target.value;
                  setOptions(next);
                }}
                placeholder={`Opción ${idx + 1}`}
                className="cmj-input flex-1 text-xs"
              />
              {options.length > 2 && (
                <button
                  type="button"
                  onClick={() => setOptions((prev) => prev.filter((_, i) => i !== idx))}
                  aria-label="Eliminar opción"
                  className="h-11 w-11 shrink-0 rounded-xl border border-[var(--cmj-border)] hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-500 flex items-center justify-center cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          ))}
          {options.length < 8 && (
            <button
              type="button"
              onClick={() => setOptions((prev) => [...prev, ''])}
              className="text-xs font-bold text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1 hover:underline cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Agregar otra opción
            </button>
          )}
        </div>

        <label className="flex items-center gap-2 rounded-xl border border-[var(--cmj-border)] bg-[var(--cmj-surface-muted)] px-3 py-2.5 text-xs font-semibold cursor-pointer">
          <input
            type="checkbox"
            checked={allowMultiple}
            onChange={(e) => setAllowMultiple(e.target.checked)}
            className="h-4 w-4 rounded text-emerald-700 focus:ring-emerald-600"
          />
          Permitir elegir varias opciones
        </label>

        <div className="flex justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="cmj-btn-secondary"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="cmj-btn-primary"
          >
            {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Publicar encuesta
          </button>
        </div>
      </form>
    </ResponsiveModal>
  );
}

export function LocationComposerModal({
  open,
  onSubmit,
  onClose,
}: {
  open: boolean;
  onSubmit: (payload: {
    lat: number;
    lng: number;
    label: string;
    address?: string;
  }) => Promise<void>;
  onClose: () => void;
}) {
  // Default coordinates center of Flandes, Tolima
  const [lat, setLat] = useState('4.2875');
  const [lng, setLng] = useState('-74.8158');
  const [label, setLabel] = useState('Parque Principal · Flandes, Tolima');
  const [address, setAddress] = useState('');
  const [locating, setLocating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!open) return;
    setErr('');
  }, [open]);

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      setErr('Tu navegador no admite geolocalización.');
      return;
    }
    setErr('');
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(pos.coords.latitude.toFixed(6));
        setLng(pos.coords.longitude.toFixed(6));
        if (label === 'Parque Principal · Flandes, Tolima') {
          setLabel('Mi ubicación actual');
        }
        setLocating(false);
      },
      () => {
        setErr('No fue posible obtener la ubicación GPS. Puedes ingresar las coordenadas manualmente.');
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numLat = Number(lat);
    const numLng = Number(lng);
    if (!Number.isFinite(numLat) || !Number.isFinite(numLng) || numLat < -90 || numLat > 90 || numLng < -180 || numLng > 180) {
      setErr('Ingresa coordenadas válidas (latitud y longitud).');
      return;
    }
    setErr('');
    setSubmitting(true);
    try {
      await onSubmit({
        lat: numLat,
        lng: numLng,
        label: label.trim() || 'Ubicación compartida',
        address: address.trim() || undefined,
      });
      onClose();
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'No fue posible compartir la ubicación.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ResponsiveModal
      open={open}
      onClose={onClose}
      title="Compartir ubicación"
      subtitle="Envía un punto de encuentro o ubicación GPS al chat"
      maxWidthClass="sm:max-w-md"
    >
      <form onSubmit={handleSubmit} className="space-y-3.5">
        {err && (
          <div className="rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300">
            {err}
          </div>
        )}

        <button
          type="button"
          onClick={handleUseGps}
          disabled={locating}
          className="w-full min-h-[42px] rounded-xl border border-emerald-600/40 bg-emerald-50 dark:bg-emerald-950/35 text-emerald-800 dark:text-emerald-300 text-xs font-bold inline-flex items-center justify-center gap-2 hover:bg-emerald-100 dark:hover:bg-emerald-950/55 cursor-pointer disabled:opacity-60"
        >
          {locating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Compass className="h-4 w-4" />}
          Detectar mi ubicación actual (GPS)
        </button>

        <div>
          <label className="cmj-label flex items-center gap-1.5">
            <MapPin className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
            Nombre del lugar *
          </label>
          <input
            type="text"
            required
            maxLength={140}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Ej: Casa de la Juventud / Alcaldía"
            className="cmj-input text-xs"
          />
        </div>

        <div>
          <label className="cmj-label">Dirección o referencia (opcional)</label>
          <input
            type="text"
            maxLength={220}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Ej: Cra. 8 # 10-24, Flandes"
            className="cmj-input text-xs"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="cmj-label">Latitud</label>
            <input
              type="number"
              step="any"
              required
              value={lat}
              onChange={(e) => setLat(e.target.value)}
              className="cmj-input text-xs font-mono-num"
            />
          </div>
          <div>
            <label className="cmj-label">Longitud</label>
            <input
              type="number"
              step="any"
              required
              value={lng}
              onChange={(e) => setLng(e.target.value)}
              className="cmj-input text-xs font-mono-num"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="cmj-btn-secondary"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="cmj-btn-primary"
          >
            {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Enviar ubicación
          </button>
        </div>
      </form>
    </ResponsiveModal>
  );
}

export function ContactComposerModal({
  open,
  onSelectCouncilor,
  onClose,
}: {
  open: boolean;
  onSelectCouncilor: (councilorUid: string) => Promise<void>;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const [councilors, setCouncilors] = useState<ChatCouncilorItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [sendingUid, setSendingUid] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    let active = true;
    setLoading(true);
    apiRequest<{ councilors: ChatCouncilorItem[] }>('/api/chat/councilors', { skipRefresh: true })
      .then((res) => {
        if (active) setCouncilors(res.councilors || []);
      })
      .catch(() => {
        if (active) setCouncilors([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return councilors;
    return councilors.filter(
      (c) =>
        c.fullName.toLowerCase().includes(q) ||
        c.roleLabel.toLowerCase().includes(q) ||
        c.commissionName.toLowerCase().includes(q)
    );
  }, [councilors, query]);

  return (
    <ResponsiveModal
      open={open}
      onClose={onClose}
      title="Compartir contacto de consejero"
      subtitle="Envía una tarjeta de contacto directo al chat"
      maxWidthClass="sm:max-w-md"
    >
      <div className="space-y-3">
        <div className="relative">
          <Search className="h-4 w-4 text-[var(--cmj-text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar consejero..."
            className="cmj-input cmj-input-with-icon text-xs"
          />
        </div>
        <div className="max-h-[52vh] overflow-y-auto space-y-1">
          {loading ? (
            <div className="py-10 flex justify-center">
              <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
            </div>
          ) : filtered.length === 0 ? (
            <p className="py-8 text-center text-xs text-[var(--cmj-text-muted)]">
              No se encontraron consejeros.
            </p>
          ) : (
            filtered.map((c) => (
              <button
                key={c.uid}
                type="button"
                disabled={sendingUid === c.uid}
                onClick={async () => {
                  setSendingUid(c.uid);
                  try {
                    await onSelectCouncilor(c.uid);
                    onClose();
                  } finally {
                    setSendingUid(null);
                  }
                }}
                className="w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-[var(--cmj-surface-muted)] cursor-pointer disabled:opacity-60"
              >
                <AvatarBadge
                  name={c.fullName}
                  photoUrl={c.photoUrl}
                  thumbUrl={c.thumbUrl}
                  accentColor={c.accentColor}
                  size="sm"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold flex items-center gap-1 truncate">
                    <span className="truncate">{c.fullName}</span>
                    {c.verificado && <VerifiedBadge size="xs" />}
                  </p>
                  <p className="text-[11px] text-[var(--cmj-text-muted)] truncate">
                    {c.roleLabel} · {c.commissionName}
                  </p>
                </div>
                {sendingUid === c.uid ? (
                  <Loader2 className="h-4 w-4 animate-spin text-emerald-600 shrink-0" />
                ) : (
                  <Contact className="h-4 w-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                )}
              </button>
            ))
          )}
        </div>
      </div>
    </ResponsiveModal>
  );
}

export interface StagedPreviewFile {
  id: string;
  file: File;
  objectUrl?: string;
  isImage: boolean;
  isVideo: boolean;
  isAudio: boolean;
}

export function ComposerMediaPreviewModal({
  files,
  initialCaption,
  allowViewOnce,
  initialViewOnce,
  onConfirmAttach,
  onClose,
}: {
  files: File[] | null;
  initialCaption: string;
  allowViewOnce: boolean;
  initialViewOnce: boolean;
  onConfirmAttach: (payload: {
    files: File[];
    caption: string;
    viewOnce: boolean;
  }) => void;
  onClose: () => void;
}) {
  const [staged, setStaged] = useState<StagedPreviewFile[]>([]);
  const [caption, setCaption] = useState(initialCaption);
  const [viewOnce, setViewOnce] = useState(initialViewOnce);

  useEffect(() => {
    if (!files || files.length === 0) {
      setStaged([]);
      return;
    }
    setCaption(initialCaption);
    setViewOnce(initialViewOnce);
    const next: StagedPreviewFile[] = files.map((f, idx) => {
      const cat = classifyFile(f);
      const isImage = cat === 'image' || f.type.startsWith('image/');
      const isVideo = cat === 'video' || f.type.startsWith('video/');
      const isAudio = cat === 'audio' || f.type.startsWith('audio/');
      return {
        id: `stg-${idx}-${f.name}`,
        file: f,
        objectUrl: isImage || isVideo || isAudio ? URL.createObjectURL(f) : undefined,
        isImage,
        isVideo,
        isAudio,
      };
    });
    setStaged(next);

    return () => {
      next.forEach((s) => {
        if (s.objectUrl) URL.revokeObjectURL(s.objectUrl);
      });
    };
  }, [files, initialCaption, initialViewOnce]);

  if (!files || files.length === 0) return null;

  return (
    <ResponsiveModal
      open={Boolean(files && files.length > 0)}
      onClose={onClose}
      title={`Vista previa de adjuntos (${staged.length})`}
      subtitle="Verifica y escucha los archivos antes de subirlos al chat"
      maxWidthClass="sm:max-w-lg"
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[45vh] overflow-y-auto">
          {staged.map((item) => (
            <div
              key={item.id}
              className={`relative rounded-xl border border-[var(--cmj-border)] bg-[var(--cmj-surface-muted)] overflow-hidden ${
                item.isAudio ? 'sm:col-span-2' : ''
              }`}
            >
              {item.isImage && item.objectUrl ? (
                <img
                  src={item.objectUrl}
                  alt={item.file.name}
                  className="w-full h-36 object-cover"
                />
              ) : item.isVideo && item.objectUrl ? (
                <video
                  src={item.objectUrl}
                  controls
                  className="w-full h-36 object-cover bg-black"
                />
              ) : item.isAudio && item.objectUrl ? (
                <div className="p-2.5">
                  <AudioPlayer
                    src={item.objectUrl}
                    mimeType={item.file.type}
                    title={item.file.name}
                    variant="surface"
                  />
                </div>
              ) : (
                <div className="h-24 flex flex-col items-center justify-center p-3 text-center gap-1">
                  <FileText className="h-6 w-6 text-[var(--cmj-accent)]" />
                  <p className="text-[11px] font-semibold truncate w-full">{item.file.name}</p>
                </div>
              )}
              <div className="px-2.5 py-1.5 flex items-center justify-between gap-2 border-t border-[var(--cmj-border)] text-[11px]">
                <span className="inline-flex items-center gap-1 truncate font-medium">
                  {item.isAudio && <Music2 className="h-3 w-3 shrink-0 text-[var(--cmj-accent)]" />}
                  <span className="truncate">{item.file.name}</span>
                </span>
                <span className="font-mono-num text-[var(--cmj-text-muted)] shrink-0">
                  {formatBytes(item.file.size)}
                </span>
              </div>
              {staged.length > 1 && (
                <button
                  type="button"
                  onClick={() => setStaged((prev) => prev.filter((p) => p.id !== item.id))}
                  aria-label="Quitar archivo"
                  className="absolute top-1.5 right-1.5 h-7 w-7 rounded-full bg-slate-950/75 text-white hover:bg-rose-600 flex items-center justify-center cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>

        <div>
          <label className="cmj-label">Comentario o pie de archivo (opcional)</label>
          <textarea
            rows={2}
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            placeholder="Añade una nota descriptiva..."
            className="cmj-textarea min-h-[88px] text-xs"
          />
        </div>

        {allowViewOnce && (
          <label className="flex items-center gap-2 rounded-xl border border-amber-400/40 bg-amber-50/70 dark:bg-amber-950/30 px-3 py-2 text-xs font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={viewOnce}
              onChange={(e) => setViewOnce(e.target.checked)}
              className="h-4 w-4 rounded text-amber-600 focus:ring-amber-600"
            />
            <span>Activar modo «Ver una vez» (expira al cerrarse)</span>
          </label>
        )}

        <div className="flex justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="cmj-btn-secondary"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={staged.length === 0}
            onClick={() => {
              onConfirmAttach({
                files: staged.map((s) => s.file),
                caption,
                viewOnce,
              });
              onClose();
            }}
            className="cmj-btn-primary"
          >
            <Send className="h-3.5 w-3.5" />
            Subir y adjuntar
          </button>
        </div>
      </div>
    </ResponsiveModal>
  );
}

export function MeetingComposerModal({
  open,
  onSubmit,
  onClose,
}: {
  open: boolean;
  onSubmit: (payload: {
    title: string;
    dateIso: string;
    startTime: string;
    endTime?: string;
    location: string;
    description?: string;
  }) => Promise<void>;
  onClose: () => void;
}) {
  const defaultDate = useMemo(
    () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' }),
    []
  );
  const [title, setTitle] = useState('');
  const [dateIso, setDateIso] = useState(defaultDate);
  const [startTime, setStartTime] = useState('16:00');
  const [endTime, setEndTime] = useState('18:00');
  const [location, setLocation] = useState('Casa de la Juventud · Flandes, Tolima');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!open) return;
    setTitle('');
    setDateIso(new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' }));
    setStartTime('16:00');
    setEndTime('18:00');
    setLocation('Casa de la Juventud · Flandes, Tolima');
    setDescription('');
    setErr('');
  }, [open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    const cleanLocation = location.trim();
    if (!cleanTitle) {
      setErr('Escribe el título de la reunión o sesión.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) {
      setErr('Selecciona una fecha válida.');
      return;
    }
    if (!startTime) {
      setErr('Indica la hora de inicio.');
      return;
    }
    if (!cleanLocation) {
      setErr('Indica el lugar o enlace de la reunión.');
      return;
    }
    setErr('');
    setSubmitting(true);
    try {
      await onSubmit({
        title: cleanTitle,
        dateIso,
        startTime,
        endTime: endTime.trim() || undefined,
        location: cleanLocation,
        description: description.trim() || undefined,
      });
      onClose();
    } catch (error) {
      setErr(
        error instanceof Error ? error.message : 'No fue posible enviar la convocatoria.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ResponsiveModal
      open={open}
      onClose={onClose}
      title="Convocar reunión o sesión"
      subtitle="Los consejeros podrán confirmar asistencia y guardarla en su calendario (.ics)"
      maxWidthClass="sm:max-w-lg"
    >
      <form onSubmit={handleSubmit} className="space-y-3.5">
        {err && (
          <div className="rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300">
            {err}
          </div>
        )}

        <div>
          <label className="cmj-label flex items-center gap-1.5">
            <CalendarPlus className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
            Título de la reunión o sesión *
          </label>
          <input
            type="text"
            required
            maxLength={160}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ej: Mesa de trabajo · Festival Juvenil Puerta de Oro"
            className="cmj-input text-xs"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="cmj-label">Fecha *</label>
            <input
              type="date"
              required
              value={dateIso}
              onChange={(e) => setDateIso(e.target.value)}
              className="cmj-input text-xs font-mono-num"
            />
          </div>
          <div>
            <label className="cmj-label">Hora inicio *</label>
            <input
              type="time"
              required
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="cmj-input text-xs font-mono-num"
            />
          </div>
          <div>
            <label className="cmj-label">Hora cierre</label>
            <input
              type="time"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              className="cmj-input text-xs font-mono-num"
            />
          </div>
        </div>

        <div>
          <label className="cmj-label flex items-center gap-1.5">
            <MapPin className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
            Lugar o enlace de conexión *
          </label>
          <input
            type="text"
            required
            maxLength={180}
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="Ej: Casa de la Juventud / Enlace Meet"
            className="cmj-input text-xs"
          />
        </div>

        <div>
          <label className="cmj-label">Orden del día o descripción (opcional)</label>
          <textarea
            rows={3}
            maxLength={600}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Temas principales a tratar, documentos sugeridos o notas..."
            className="cmj-textarea min-h-[92px] text-xs"
          />
        </div>

        <div className="flex justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="cmj-btn-secondary"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="cmj-btn-primary"
          >
            {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Publicar convocatoria
          </button>
        </div>
      </form>
    </ResponsiveModal>
  );
}
