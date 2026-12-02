import React, { useMemo, useState } from 'react';
import {
  CheckCheck,
  FileDown,
  FileSpreadsheet,
  History,
  LayoutGrid,
  List,
  Lock,
  Paperclip,
  Save,
  Search,
} from 'lucide-react';
import { downloadSessionAttendanceDocx } from '../../../lib/actaDocxExport';
import { ATTENDANCE_STATUS_META, computeSessionQuorum } from '../../../lib/attendanceUtils';
import { exportStyledWorkbook } from '../../../lib/excelExport';
import { buildCleanExportFileName } from '../../../lib/exportSignatures';
import type {
  AttendanceHistoryEntry,
  AttendanceRecord,
  AttendanceStatus,
  Commission,
  CouncilSession,
  PublicCouncilor,
  RoleTerm,
} from '../../../types/cmj';
import { AvatarBadge } from '../../public/AvatarBadge';
import { useToast } from '../../ToastProvider';
import { ResponsiveModal } from '../../ui/DataTableUI';
import { ATT_LABELS } from './sessionShared';

const STATUS_KEYS: AttendanceStatus[] = ['presente', 'tarde', 'excusa', 'ausente'];

export function SessionAttendancePanel({
  session,
  actorName,
  activeCouncilors,
  commissions,
  roleTerms = [],
  effectiveMap,
  sessionRecords,
  sessionHistory,
  draftMap,
  hasDirtyDrafts,
  savingBulk,
  canManageAttendance,
  onMarkOne,
  onMarkAllPresent,
  onMarkRemainingAbsent,
  onSaveBulkDraft,
  onOpenExcuseForCouncilor,
}: {
  session: CouncilSession;
  actorName: string;
  activeCouncilors: PublicCouncilor[];
  commissions: Commission[];
  roleTerms?: RoleTerm[];
  effectiveMap: Record<string, AttendanceStatus>;
  sessionRecords: AttendanceRecord[];
  sessionHistory: AttendanceHistoryEntry[];
  draftMap: Record<string, AttendanceStatus>;
  hasDirtyDrafts: boolean;
  savingBulk: boolean;
  canManageAttendance: boolean;
  onMarkOne: (targetUid: string, status: AttendanceStatus, reason?: string) => Promise<void>;
  onMarkAllPresent: () => void;
  onMarkRemainingAbsent: () => void;
  onSaveBulkDraft: (reason?: string) => Promise<void>;
  onOpenExcuseForCouncilor: (targetUid: string) => void;
}) {
  const { showToast } = useToast();
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [searchText, setSearchText] = useState('');
  const [commissionFilter, setCommissionFilter] = useState('todas');
  const [roleFilter, setRoleFilter] = useState('todos');
  const [showHistory, setShowHistory] = useState(false);

  // Motivo obligatorio cuando la sesión ya finalizó
  const [postClosePrompt, setPostClosePrompt] = useState<{
    mode: 'single' | 'bulk';
    targetUid?: string;
    status?: AttendanceStatus;
  } | null>(null);
  const [postCloseReason, setPostCloseReason] = useState('');
  const [submittingPostClose, setSubmittingPostClose] = useState(false);

  const isClosed = session.status === 'finalizada';

  const recordByUid = useMemo(() => {
    const map = new Map<string, AttendanceRecord>();
    for (const r of sessionRecords) {
      map.set(r.uid, r);
    }
    return map;
  }, [sessionRecords]);

  const uniqueRoles = useMemo(
    () => Array.from(new Set(activeCouncilors.map((c) => c.roleLabel))),
    [activeCouncilors]
  );

  const filteredCouncilors = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return activeCouncilors.filter((c) => {
      if (commissionFilter !== 'todas' && c.commissionId !== commissionFilter) return false;
      if (roleFilter !== 'todos' && c.roleLabel !== roleFilter) return false;
      if (!q) return true;
      return (
        c.fullName.toLowerCase().includes(q) ||
        c.roleLabel.toLowerCase().includes(q) ||
        (c.commissionName || '').toLowerCase().includes(q)
      );
    });
  }, [activeCouncilors, searchText, commissionFilter, roleFilter]);

  const currentMap = useMemo(() => {
    const merged: Record<string, AttendanceStatus> = { ...effectiveMap, ...draftMap };
    return merged;
  }, [effectiveMap, draftMap]);

  const quorum = useMemo(
    () => computeSessionQuorum({ ...session, attendance: currentMap }, activeCouncilors),
    [session, currentMap, activeCouncilors]
  );

  const handleTapStatus = async (targetUid: string, status: AttendanceStatus) => {
    if (!canManageAttendance) return;
    if (isClosed) {
      setPostCloseReason('');
      setPostClosePrompt({ mode: 'single', targetUid, status });
      return;
    }
    await onMarkOne(targetUid, status);
  };

  const handleBulkSaveClick = async () => {
    if (isClosed) {
      setPostCloseReason('');
      setPostClosePrompt({ mode: 'bulk' });
      return;
    }
    await onSaveBulkDraft();
  };

  const confirmPostCloseEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!postClosePrompt) return;
    if (postCloseReason.trim().length < 5) {
      showToast('Indica un motivo de corrección (mínimo 5 caracteres).', 'error');
      return;
    }
    setSubmittingPostClose(true);
    try {
      if (postClosePrompt.mode === 'single' && postClosePrompt.targetUid && postClosePrompt.status) {
        await onMarkOne(postClosePrompt.targetUid, postClosePrompt.status, postCloseReason.trim());
      } else {
        await onSaveBulkDraft(postCloseReason.trim());
      }
      setPostClosePrompt(null);
      setPostCloseReason('');
    } finally {
      setSubmittingPostClose(false);
    }
  };

  const [exportingExcel, setExportingExcel] = useState(false);
  const [exportingDocx, setExportingDocx] = useState(false);

  const handleExportSessionExcel = async () => {
    setExportingExcel(true);
    try {
      const rows = activeCouncilors.map((c, idx) => {
        const st = currentMap[c.uid];
        const rec = recordByUid.get(c.uid);
        const exc = session.excuses?.[c.uid];
        return {
          num: idx + 1,
          consejero: c.fullName,
          cargo: c.roleLabel,
          comision: c.commissionName || 'Sin comisión',
          estado: st ? ATTENDANCE_STATUS_META[st].label : 'Sin registro',
          canal: rec?.channel || 'manual',
          observacion: exc?.reason || rec?.reason || '—',
        };
      });

      await exportStyledWorkbook({
        fileName: buildCleanExportFileName('Asistencia', 'xlsx', session.dateIso),
        reportTitle: `Asistencia — ${session.title}`,
        moduleName: 'Sesiones y Asistencia',
        generatedBy: actorName,
        signatures: {
          scope: session.commissionId ? 'commission' : 'cmj',
          commissionId: session.commissionId,
          roleTerms,
          publicCouncilors: activeCouncilors,
          commissions,
        },
        sheets: [
          {
            name: 'Listado Oficial',
            title: `${session.title} (${session.dateIso})`,
            kpis: [
              { label: 'Presentes', value: quorum.presente },
              { label: 'Tarde', value: quorum.tarde },
              { label: 'Excusas', value: quorum.excusa },
              { label: 'Ausentes', value: quorum.ausente },
              { label: 'Quórum', value: `${quorum.presentForQuorum}/${quorum.quorumRequired}` },
            ],
            columns: [
              { key: 'num', header: '#', type: 'integer', minWidth: 6 },
              { key: 'consejero', header: 'Consejero(a)', type: 'text', minWidth: 24 },
              { key: 'cargo', header: 'Cargo', type: 'text', minWidth: 16 },
              { key: 'comision', header: 'Comisión', type: 'text', minWidth: 22 },
              { key: 'estado', header: 'Estado', type: 'text', minWidth: 14, statusBadgeStyle: true },
              { key: 'canal', header: 'Canal', type: 'text', minWidth: 12 },
              { key: 'observacion', header: 'Observación / Excusa', type: 'text', minWidth: 32 },
            ],
            rows,
            totalsRow: {
              num: rows.length,
              consejero: 'TOTAL QUÓRUM VÁLIDO',
              estado: `${quorum.presentForQuorum}/${quorum.quorumRequired}`,
            },
          },
        ],
      });
      showToast('Excel de la sesión descargado', 'success');
    } catch {
      showToast('No fue posible generar el archivo Excel', 'error');
    } finally {
      setExportingExcel(false);
    }
  };

  const handleExportSessionDocx = async () => {
    setExportingDocx(true);
    try {
      const commName = session.commissionId
        ? commissions.find((c) => c.id === session.commissionId)?.name
        : undefined;
      await downloadSessionAttendanceDocx({
        session: { ...session, attendance: currentMap },
        councilors: activeCouncilors,
        commissionName: commName,
        attendanceRecords: sessionRecords,
        roleTerms,
        commissions,
      });
      showToast('Planilla oficial en Word (.docx) descargada', 'success');
    } catch {
      showToast('No fue posible generar la planilla Word (.docx)', 'error');
    } finally {
      setExportingDocx(false);
    }
  };

  return (
    <div className="space-y-4">
      {isClosed && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/20 px-3.5 py-2.5 flex items-center gap-2 text-xs text-amber-800 dark:text-amber-300">
          <Lock className="h-4 w-4 shrink-0" />
          <span>
            Sesión finalizada: cualquier corrección posterior exige permiso de gestión y deja registro auditado con motivo obligatorio.
          </span>
        </div>
      )}

      {/* Resumen de contadores + Acciones rápidas */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-bold text-slate-800 dark:text-slate-100">
            Llamado a Lista ({filteredCouncilors.length}/{activeCouncilors.length})
          </span>
          <span className="font-mono-num text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
            {quorum.presente} Pres · {quorum.tarde} Tarde · {quorum.excusa} Exc · {quorum.ausente} Aus
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-50 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`min-h-[36px] inline-flex items-center gap-1 rounded-lg px-2.5 text-xs font-semibold cursor-pointer ${
                viewMode === 'list' ? 'bg-white dark:bg-slate-800 shadow-sm text-emerald-700 dark:text-emerald-300' : 'text-slate-500'
              }`}
            >
              <List className="h-3.5 w-3.5" /> Lista
            </button>
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`min-h-[36px] inline-flex items-center gap-1 rounded-lg px-2.5 text-xs font-semibold cursor-pointer ${
                viewMode === 'grid' ? 'bg-white dark:bg-slate-800 shadow-sm text-emerald-700 dark:text-emerald-300' : 'text-slate-500'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" /> Tarjetas
            </button>
          </div>

          <button
            type="button"
            disabled={exportingExcel}
            onClick={handleExportSessionExcel}
            className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-60"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
            {exportingExcel ? 'Generando...' : 'Excel'}
          </button>
          <button
            type="button"
            disabled={exportingDocx}
            onClick={handleExportSessionDocx}
            className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-60"
          >
            <FileDown className="h-3.5 w-3.5 text-blue-700" />
            {exportingDocx ? 'Generando...' : 'Word (.docx)'}
          </button>
          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <History className="h-3.5 w-3.5" /> Historial ({sessionHistory.length})
          </button>
        </div>
      </div>

      {/* Buscador y filtros por comisión/cargo */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
        <div className="sm:col-span-5 relative">
          <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Filtrar consejero por nombre o cargo..."
            className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 py-2 text-xs"
          />
        </div>
        <select
          aria-label="Filtrar lista por comisión"
          value={commissionFilter}
          onChange={(e) => setCommissionFilter(e.target.value)}
          className="sm:col-span-4 min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
        >
          <option value="todas">Todas las comisiones</option>
          {commissions.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Filtrar lista por cargo"
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          className="sm:col-span-3 min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
        >
          <option value="todos">Todos los cargos</option>
          {uniqueRoles.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
      </div>

      {/* Acciones masivas */}
      {canManageAttendance && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-2.5">
          <button
            type="button"
            onClick={onMarkAllPresent}
            className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 cursor-pointer"
          >
            <CheckCheck className="h-3.5 w-3.5" /> Todos presentes
          </button>
          <button
            type="button"
            onClick={onMarkRemainingAbsent}
            className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer"
          >
            Restantes ausentes
          </button>
          {hasDirtyDrafts && (
            <button
              type="button"
              disabled={savingBulk}
              onClick={handleBulkSaveClick}
              className="ml-auto min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-1.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60 cursor-pointer"
            >
              <Save className="h-3.5 w-3.5" />
              {savingBulk ? 'Guardando...' : 'Guardar borrador de lista'}
            </button>
          )}
        </div>
      )}

      {/* Listado o Tarjetas */}
      <div className={viewMode === 'grid' ? 'grid grid-cols-1 md:grid-cols-2 gap-3' : 'space-y-2'}>
        {filteredCouncilors.map((c) => {
          const st = currentMap[c.uid];
          const rec = recordByUid.get(c.uid);
          const exc = session.excuses?.[c.uid];
          return (
            <div
              key={c.uid}
              className={`rounded-2xl border p-3.5 flex flex-col gap-3 transition-colors ${
                draftMap[c.uid] && draftMap[c.uid] !== effectiveMap[c.uid]
                  ? 'border-amber-300 dark:border-amber-800 bg-amber-50/30 dark:bg-amber-950/10'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/50'
              } ${viewMode === 'list' ? 'sm:flex-row sm:items-center sm:justify-between' : ''}`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <AvatarBadge
                  name={c.fullName}
                  photoUrl={c.photoUrl}
                  thumbUrl={c.photoThumbUrl}
                  size="sm"
                />
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    {c.fullName}
                  </p>
                  <p className="text-[11px] text-slate-500 truncate">
                    {c.roleLabel} {c.commissionName ? `· ${c.commissionName}` : ''}
                  </p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[10px] text-slate-500">
                    {rec?.channel && (
                      <span className="font-mono-num uppercase">
                        Vía: {rec.channel === 'qr' ? 'QR' : rec.channel === 'excuse' ? 'Excusa' : rec.channel}
                      </span>
                    )}
                    {rec?.checkInAt && (
                      <span className="font-mono-num text-emerald-700 dark:text-emerald-400">
                        {new Date(rec.checkInAt).toLocaleTimeString('es-CO', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    )}
                    {exc && (
                      <span className="text-blue-700 dark:text-cyan-400 font-semibold">
                        Excusa ({exc.status || 'radicada'})
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                {STATUS_KEYS.map((key) => {
                  const meta = ATT_LABELS[key];
                  const active = st === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      disabled={!canManageAttendance}
                      onClick={() => handleTapStatus(c.uid, key)}
                      className={`min-h-[44px] sm:min-h-[36px] min-w-[44px] px-3 rounded-xl border text-xs font-bold transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                        active
                          ? meta.cls
                          : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100'
                      }`}
                    >
                      <span className="sm:hidden">{meta.short}</span>
                      <span className="hidden sm:inline">{meta.label}</span>
                    </button>
                  );
                })}
                {canManageAttendance && (
                  <button
                    type="button"
                    title="Radicar o actualizar excusa con soporte"
                    onClick={() => onOpenExcuseForCouncilor(c.uid)}
                    className="min-h-[44px] sm:min-h-[36px] min-w-[40px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 cursor-pointer"
                  >
                    <Paperclip className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Historial de cambios de asistencia */}
      {showHistory && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 space-y-2.5">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
            <History className="h-3.5 w-3.5 text-emerald-700" />
            Trazabilidad de Asistencias ({sessionHistory.length})
          </p>
          {sessionHistory.length === 0 ? (
            <p className="text-xs text-slate-500">Sin cambios registrados en esta sesión todavía.</p>
          ) : (
            <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
              {sessionHistory.map((h) => {
                const cName = activeCouncilors.find((c) => c.uid === h.uid)?.fullName || h.uid;
                return (
                  <div
                    key={h.id}
                    className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2"
                  >
                    <div>
                      <span className="font-bold text-slate-900 dark:text-white">{cName}</span>{' '}
                      <span className="text-slate-500">
                        {h.previousStatus ? `${h.previousStatus} → ` : '→ '}
                        <strong className="text-emerald-700 dark:text-emerald-400">{h.newStatus}</strong>
                      </span>
                      {h.reason && <p className="text-[11px] text-slate-500">{h.reason}</p>}
                    </div>
                    <div className="text-right text-[10px] text-slate-400 font-mono-num">
                      <p>{h.actorName}</p>
                      <p>{new Date(h.createdAt).toLocaleString('es-CO')}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Modal de motivo obligatorio al editar sesión finalizada */}
      <ResponsiveModal
        open={Boolean(postClosePrompt)}
        onClose={() => setPostClosePrompt(null)}
        title="Corrección en Sesión Finalizada"
        subtitle="La sesión ya cerró. Registra el motivo oficial para el historial auditado."
        maxWidthClass="sm:max-w-md"
      >
        <form onSubmit={confirmPostCloseEdit} className="space-y-4">
          <textarea
            rows={3}
            required
            minLength={5}
            value={postCloseReason}
            onChange={(e) => setPostCloseReason(e.target.value)}
            placeholder="Ej: Soporte médico allegado posterior al cierre de plenaria..."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-xs"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setPostClosePrompt(null)}
              className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submittingPostClose}
              className="min-h-[40px] rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60 cursor-pointer"
            >
              {submittingPostClose ? 'Registrando...' : 'Guardar corrección'}
            </button>
          </div>
        </form>
      </ResponsiveModal>
    </div>
  );
}
