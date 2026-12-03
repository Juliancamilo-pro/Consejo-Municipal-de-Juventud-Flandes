import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRightCircle } from 'lucide-react';
import { ApiRequestError, apiRequest } from '../../../lib/apiClient';
import type { Commission, CouncilSession, IdeaItem, MajorityType, VoteMode } from '../../../types/cmj';
import { useToast } from '../../ToastProvider';
import { ResponsiveModal } from '../../ui/DataTableUI';

type ConvertTargetType = 'work_plan' | 'vote' | 'agenda_proposal';

export function IdeaConvertModal({
  idea,
  commissions,
  sessions,
  onClose,
}: {
  idea: IdeaItem | null;
  commissions: Commission[];
  sessions: CouncilSession[];
  onClose: () => void;
}) {
  const { showToast } = useToast();
  const [targetType, setTargetType] = useState<ConvertTargetType>('work_plan');
  const [commissionId, setCommissionId] = useState('');
  const [axis, setAxis] = useState('');
  const [quarter, setQuarter] = useState('Q2-2026');
  const [dueDate, setDueDate] = useState('');

  const [voteOptionsText, setVoteOptionsText] = useState('A favor\nEn contra\nAbstención');
  const [voteMode, setVoteMode] = useState<VoteMode>('nominal');
  const [majorityType, setMajorityType] = useState<MajorityType>('simple');
  const [quorumRequired, setQuorumRequired] = useState(5);

  const [sessionId, setSessionId] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const openSessions = useMemo(
    () => sessions.filter((s) => s.status !== 'finalizada'),
    [sessions]
  );

  useEffect(() => {
    if (!idea) return;
    setTargetType('work_plan');
    setCommissionId(idea.commissionId || '');
    setAxis(idea.category || 'Participación Juvenil');
    setQuarter('Q2-2026');
    setDueDate('');
    setSessionId(openSessions[0]?.id || '');
  }, [idea, openSessions]);

  const handleConvert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!idea) return;
    if (targetType === 'agenda_proposal' && !sessionId) {
      showToast('Selecciona una sesión programada o en curso para proponer el punto', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const options = voteOptionsText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);

      await apiRequest(`/api/ideas/${encodeURIComponent(idea.id)}/convert`, {
        method: 'POST',
        body: {
          targetType,
          commissionId,
          axis: axis.trim() || idea.category || 'Participación',
          quarter: quarter.trim() || 'Q2-2026',
          dueDate,
          options,
          voteMode,
          majorityType,
          quorumRequired,
          sessionId,
        },
      });
      const destLabel =
        targetType === 'work_plan'
          ? 'Meta de Plan de Trabajo'
          : targetType === 'vote'
          ? 'Votación abierta'
          : 'Propuesta en Orden del Día';
      showToast(`Iniciativa convertida en ${destLabel}`, 'success');
      onClose();
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'No fue posible convertir la iniciativa',
        'error'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ResponsiveModal
      open={Boolean(idea)}
      title="Convertir iniciativa en acción oficial"
      subtitle={idea?.title}
      maxWidthClass="sm:max-w-xl"
      onClose={onClose}
    >
      {idea && (
        <form onSubmit={handleConvert} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {(
              [
                { id: 'work_plan', label: 'Meta de Plan de Trabajo' },
                { id: 'vote', label: 'Abrir Votación' },
                { id: 'agenda_proposal', label: 'Punto de Agenda' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTargetType(opt.id)}
                className={`min-h-[42px] rounded-xl border px-3 py-2 text-xs font-semibold cursor-pointer transition-colors ${
                  targetType === opt.id
                    ? 'border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200'
                    : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {targetType !== 'agenda_proposal' && (
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                Comisión responsable
              </label>
              <select
                value={commissionId}
                onChange={(e) => setCommissionId(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
              >
                <option value="">Plenaria / General</option>
                {commissions.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {targetType === 'work_plan' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="block text-xs font-semibold">Eje estratégico</label>
                <input
                  type="text"
                  value={axis}
                  onChange={(e) => setAxis(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold">Trimestre</label>
                <input
                  type="text"
                  value={quarter}
                  onChange={(e) => setQuarter(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold">Fecha límite</label>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
                />
              </div>
            </div>
          )}

          {targetType === 'vote' && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-semibold">Modalidad</label>
                  <select
                    value={voteMode}
                    onChange={(e) => setVoteMode(e.target.value as VoteMode)}
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
                  >
                    <option value="nominal">Nominal</option>
                    <option value="mano_alzada">Mano alzada</option>
                    <option value="secreto">Voto secreto</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-semibold">Mayoría</label>
                  <select
                    value={majorityType}
                    onChange={(e) => setMajorityType(e.target.value as MajorityType)}
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
                  >
                    <option value="simple">Simple</option>
                    <option value="absoluta">Absoluta</option>
                    <option value="dos_tercios">2/3</option>
                    <option value="unanimidad">Unanimidad</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-semibold">Quórum mínimo</label>
                  <input
                    type="number"
                    min={1}
                    max={40}
                    value={quorumRequired}
                    onChange={(e) => setQuorumRequired(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono-num"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold">Opciones de voto (una por línea)</label>
                <textarea
                  rows={3}
                  value={voteOptionsText}
                  onChange={(e) => setVoteOptionsText(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
                />
              </div>
            </div>
          )}

          {targetType === 'agenda_proposal' && (
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold">
                Sesión de destino (programada o en curso) *
              </label>
              {openSessions.length === 0 ? (
                <p className="text-xs text-amber-700 dark:text-amber-300">
                  No hay sesiones abiertas o programadas en este momento.
                </p>
              ) : (
                <select
                  value={sessionId}
                  onChange={(e) => setSessionId(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
                >
                  {openSessions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title} ({s.dateIso})
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting || (targetType === 'agenda_proposal' && !sessionId)}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 px-4 py-2 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
            >
              <ArrowRightCircle className="h-3.5 w-3.5" />
              {submitting ? 'Convirtiendo...' : 'Confirmar conversión'}
            </button>
          </div>
        </form>
      )}
    </ResponsiveModal>
  );
}
