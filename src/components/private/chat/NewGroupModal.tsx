import React, { useEffect, useMemo, useState } from 'react';
import { Check, Clock, KeyRound, Loader2, Search, Users } from 'lucide-react';
import { apiRequest } from '../../../lib/apiClient';
import type { ChatCouncilorItem } from '../../../types/cmj';
import { AvatarBadge } from '../../public/AvatarBadge';
import { ResponsiveModal } from '../../ui/DataTableUI';
import { VerifiedBadge } from '../../VerifiedBadge';

type GroupModalMode = 'create' | 'join';

const DISAPPEARING_OPTIONS = [
  { value: 0, label: 'Desactivados' },
  { value: 86400, label: '24 horas' },
  { value: 604800, label: '7 días' },
  { value: 2592000, label: '30 días' },
] as const;

export function NewGroupModal({
  open,
  myUid,
  onCreateGroup,
  onJoinByCode,
  onClose,
}: {
  open: boolean;
  myUid: string;
  onCreateGroup: (payload: {
    name: string;
    description: string;
    memberUids: string[];
    disappearingSec: number;
  }) => Promise<void>;
  onJoinByCode: (code: string) => Promise<void>;
  onClose: () => void;
}) {
  const [mode, setMode] = useState<GroupModalMode>('create');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [disappearingSec, setDisappearingSec] = useState<number>(0);
  const [query, setQuery] = useState('');
  const [selectedUids, setSelectedUids] = useState<string[]>([]);
  const [councilors, setCouncilors] = useState<ChatCouncilorItem[]>([]);
  const [loadingList, setLoadingList] = useState(false);

  const [inviteCode, setInviteCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!open) return;
    setErrorMsg('');
    setName('');
    setDescription('');
    setDisappearingSec(0);
    setSelectedUids([]);
    setInviteCode('');
    setQuery('');

    let active = true;
    setLoadingList(true);
    apiRequest<{ councilors: ChatCouncilorItem[] }>('/api/chat/councilors', { skipRefresh: true })
      .then((res) => {
        if (active) setCouncilors((res.councilors || []).filter((c) => c.uid !== myUid));
      })
      .catch(() => {
        if (active) setCouncilors([]);
      })
      .finally(() => {
        if (active) setLoadingList(false);
      });
    return () => {
      active = false;
    };
  }, [open, myUid]);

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

  const toggleMember = (uid: string) => {
    setSelectedUids((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const handleSubmitCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (cleanName.length < 2) {
      setErrorMsg('Escribe un nombre de al menos 2 caracteres para el grupo.');
      return;
    }
    setErrorMsg('');
    setSubmitting(true);
    try {
      await onCreateGroup({
        name: cleanName,
        description: description.trim(),
        memberUids: selectedUids,
        disappearingSec,
      });
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No fue posible crear el grupo.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = inviteCode.trim().toUpperCase();
    if (cleanCode.length < 4) {
      setErrorMsg('Ingresa un código de invitación válido.');
      return;
    }
    setErrorMsg('');
    setSubmitting(true);
    try {
      await onJoinByCode(cleanCode);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo unir al grupo con ese código.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ResponsiveModal
      open={open}
      onClose={onClose}
      title="Grupos de trabajo CMJ"
      subtitle="Crea un grupo personalizado o únete mediante código de invitación"
      maxWidthClass="sm:max-w-lg"
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[var(--cmj-surface-muted)]">
          <button
            type="button"
            onClick={() => {
              setMode('create');
              setErrorMsg('');
            }}
            className={`py-2 px-3 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              mode === 'create'
                ? 'bg-[var(--cmj-surface)] text-[var(--cmj-text)] shadow-sm'
                : 'text-[var(--cmj-text-muted)]'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            Crear grupo
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('join');
              setErrorMsg('');
            }}
            className={`py-2 px-3 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              mode === 'join'
                ? 'bg-[var(--cmj-surface)] text-[var(--cmj-text)] shadow-sm'
                : 'text-[var(--cmj-text-muted)]'
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" />
            Unirse con código
          </button>
        </div>

        {errorMsg && (
          <div className="rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300">
            {errorMsg}
          </div>
        )}

        {mode === 'create' ? (
          <form onSubmit={handleSubmitCreate} className="space-y-3.5">
            <div>
              <label className="block text-xs font-bold mb-1">Nombre del grupo *</label>
              <input
                type="text"
                required
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ej: Mesa Logística Semana de la Juventud"
                className="w-full rounded-xl border border-[var(--cmj-border)] bg-[var(--cmj-surface-muted)] px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold mb-1">Descripción (opcional)</label>
                <input
                  type="text"
                  maxLength={300}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Objetivo del grupo..."
                  className="w-full rounded-xl border border-[var(--cmj-border)] bg-[var(--cmj-surface-muted)] px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
              <div>
                <label className="flex items-center gap-1 text-xs font-bold mb-1">
                  <Clock className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                  Mensajes temporales
                </label>
                <select
                  value={disappearingSec}
                  onChange={(e) => setDisappearingSec(Number(e.target.value))}
                  className="w-full rounded-xl border border-[var(--cmj-border)] bg-[var(--cmj-surface-muted)] px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-600"
                >
                  {DISAPPEARING_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold">
                  Integrantes ({selectedUids.length} seleccionados)
                </span>
                {selectedUids.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedUids([])}
                    className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                  >
                    Limpiar selección
                  </button>
                )}
              </div>
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-[var(--cmj-text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Filtrar consejeros..."
                  className="w-full rounded-xl border border-[var(--cmj-border)] bg-[var(--cmj-surface-muted)] pl-8 pr-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>

              <div className="max-h-52 overflow-y-auto rounded-xl border border-[var(--cmj-border)] divide-y divide-[var(--cmj-border)]">
                {loadingList ? (
                  <div className="py-8 flex justify-center">
                    <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
                  </div>
                ) : filtered.length === 0 ? (
                  <p className="py-6 text-center text-xs text-[var(--cmj-text-muted)]">
                    No hay consejeros que coincidan.
                  </p>
                ) : (
                  filtered.map((c) => {
                    const checked = selectedUids.includes(c.uid);
                    return (
                      <button
                        key={c.uid}
                        type="button"
                        onClick={() => toggleMember(c.uid)}
                        className={`w-full flex items-center gap-2.5 px-3 py-2 text-left transition-colors cursor-pointer ${
                          checked
                            ? 'bg-emerald-50/70 dark:bg-emerald-950/30'
                            : 'hover:bg-[var(--cmj-surface-muted)]'
                        }`}
                      >
                        <AvatarBadge
                          name={c.fullName}
                          photoUrl={c.photoUrl}
                          thumbUrl={c.thumbUrl}
                          accentColor={c.accentColor}
                          size="xs"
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
                        <span
                          className={`h-5 w-5 rounded-md border flex items-center justify-center shrink-0 ${
                            checked
                              ? 'bg-emerald-700 border-emerald-700 text-white'
                              : 'border-[var(--cmj-border)] bg-[var(--cmj-surface)]'
                          }`}
                        >
                          {checked && <Check className="h-3.5 w-3.5" />}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[40px] px-4 rounded-xl border border-[var(--cmj-border)] text-xs font-semibold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[40px] px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Crear grupo
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleSubmitJoin} className="space-y-4">
            <div className="rounded-xl border border-[var(--cmj-border)] bg-[var(--cmj-surface-muted)] p-3.5 text-xs text-[var(--cmj-text-muted)] leading-relaxed">
              Pide el código alfanumérico de invitación al administrador del grupo personalizado para
              incorporarte de inmediato.
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">Código de invitación *</label>
              <input
                type="text"
                required
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                placeholder="Ej: A1B2C3D4E5"
                className="w-full rounded-xl border border-[var(--cmj-border)] bg-[var(--cmj-surface-muted)] px-3 py-2.5 text-sm font-mono-num uppercase tracking-widest focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[40px] px-4 rounded-xl border border-[var(--cmj-border)] text-xs font-semibold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[40px] px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Unirme al grupo
              </button>
            </div>
          </form>
        )}
      </div>
    </ResponsiveModal>
  );
}
