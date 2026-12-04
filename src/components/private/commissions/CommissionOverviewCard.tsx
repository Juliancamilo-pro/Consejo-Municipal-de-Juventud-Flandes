import React from 'react';
import {
  CalendarPlus,
  FolderKanban,
  MessageCircle,
  Save,
  Trash2,
} from 'lucide-react';
import type { Commission, PublicCouncilor } from '../../../types/cmj';
import { MediaUploader, type UploadedFileInfo } from '../../MediaUploader';
import { PermissionDeniedBanner } from '../PermissionGate';

export function CommissionOverviewCard({
  commission,
  membersCount,
  isCoord,
  canEditThisComm,
  isGlobalCommAdmin,
  canAssignCoord,
  canScheduleMeeting,
  canUseChat,
  progressPct,
  tasksDone,
  tasksTotal,
  attendancePct,
  attendanceRecorded,
  attendanceAttended,
  attendanceMembers,
  publicCouncilors,
  editingComm,
  editName,
  editDesc,
  editWorkPlan,
  editCoordUid,
  editAccentColor,
  editIconName,
  onSetEditName,
  onSetEditDesc,
  onSetEditWorkPlan,
  onSetEditCoordUid,
  onSetEditAccentColor,
  onSetEditIconName,
  onOpenEdit,
  onCancelEdit,
  onSaveEdit,
  onCoverUploaded,
  onRemoveCover,
  onOpenChat,
  onScheduleMeeting,
}: {
  commission: Commission;
  membersCount: number;
  isCoord: boolean;
  canEditThisComm: boolean;
  isGlobalCommAdmin: boolean;
  canAssignCoord: boolean;
  canScheduleMeeting: boolean;
  canUseChat: boolean;
  progressPct: number;
  tasksDone: number;
  tasksTotal: number;
  attendancePct: number;
  attendanceRecorded: number;
  attendanceAttended: number;
  attendanceMembers: number;
  publicCouncilors: PublicCouncilor[];
  editingComm: boolean;
  editName: string;
  editDesc: string;
  editWorkPlan: string;
  editCoordUid: string;
  editAccentColor: string;
  editIconName: string;
  onSetEditName: (v: string) => void;
  onSetEditDesc: (v: string) => void;
  onSetEditWorkPlan: (v: string) => void;
  onSetEditCoordUid: (v: string) => void;
  onSetEditAccentColor: (v: string) => void;
  onSetEditIconName: (v: string) => void;
  onOpenEdit: () => void;
  onCancelEdit: () => void;
  onSaveEdit: (e: React.FormEvent) => void;
  onCoverUploaded: (files: UploadedFileInfo[]) => void;
  onRemoveCover: () => void;
  onOpenChat?: () => void;
  onScheduleMeeting?: () => void;
}) {
  return (
    <div className="cmj-card overflow-hidden">
      {commission.coverUrl && (
        <div className="h-44 w-full bg-slate-900 overflow-hidden">
          <img
            src={commission.coverUrl}
            alt={commission.name}
            className="h-full w-full object-cover"
          />
        </div>
      )}

      <div className="p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase text-emerald-700 dark:text-emerald-400">
              <FolderKanban className="h-3.5 w-3.5" /> Comisión {commission.number}
            </span>
            <h2 className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
              {commission.name}
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
              {commission.description}
            </p>
            <p className="mt-2 text-xs text-slate-500 flex flex-wrap items-center gap-2">
              <span>
                Coordinación:{' '}
                <strong className="text-slate-800 dark:text-slate-100">
                  {commission.coordinatorName || 'Por asignar'}
                </strong>{' '}
                · {membersCount} consejero(s)
              </span>
              {isCoord && (
                <span className="rounded-md bg-teal-50 dark:bg-teal-950/50 px-2 py-0.5 text-[10px] font-bold text-teal-700 dark:text-teal-300">
                  Eres coordinador(a) de esta comisión
                </span>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {canUseChat && onOpenChat && (
              <button
                type="button"
                onClick={onOpenChat}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
              >
                <MessageCircle className="h-3.5 w-3.5" /> Abrir chat de comisión
              </button>
            )}
            {canScheduleMeeting && onScheduleMeeting && (
              <button
                type="button"
                onClick={onScheduleMeeting}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 px-3.5 py-2 text-xs font-semibold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 cursor-pointer whitespace-nowrap"
              >
                <CalendarPlus className="h-3.5 w-3.5" /> Programar reunión
              </button>
            )}
            {canEditThisComm ? (
              <button
                type="button"
                onClick={onOpenEdit}
                className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                Editar comisión y plan
              </button>
            ) : (
              <PermissionDeniedBanner
                permission="comision.editar_propia"
                commissionId={commission.id}
                compact
                customText="Solo lectura en esta comisión."
              />
            )}
          </div>
        </div>

        {/* Avance automático y asistencia de la comisión */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="md:col-span-2 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 p-4 space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span className="text-slate-700 dark:text-slate-200">
                Avance automático de tareas ({tasksDone}/{tasksTotal})
              </span>
              <span className="font-mono-num text-emerald-700 dark:text-emerald-400">{progressPct}%</span>
            </div>
            <div className="h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{
                  width: `${progressPct}%`,
                  backgroundColor: commission.accentColor || '#047857',
                }}
              />
            </div>
            {commission.workPlanSummary && (
              <p className="pt-2 text-xs text-slate-600 dark:text-slate-300">
                <strong>Plan de trabajo:</strong> {commission.workPlanSummary}
              </p>
            )}
          </div>

          <div className="rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 p-4 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span className="text-slate-700 dark:text-slate-200">Asistencia de la comisión</span>
              <span
                className={`font-mono-num font-extrabold ${
                  attendancePct >= 80
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : attendancePct >= 60
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {attendanceRecorded > 0 ? `${attendancePct}%` : 'Sin datos'}
              </span>
            </div>
            <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-emerald-600 transition-all duration-500"
                style={{ width: `${attendancePct}%` }}
              />
            </div>
            <p className="text-[11px] text-slate-500 font-mono-num">
              {attendanceAttended} de {attendanceRecorded} asistencias · {attendanceMembers} integrantes
            </p>
          </div>
        </div>

        {editingComm && (
          <form
            onSubmit={onSaveEdit}
            className="rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/30 dark:bg-slate-950 p-5 space-y-4"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {isGlobalCommAdmin && (
                <div>
                  <label className="block text-xs font-semibold mb-1">Nombre de la comisión</label>
                  <input
                    type="text"
                    required
                    value={editName}
                    onChange={(e) => onSetEditName(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
                  />
                </div>
              )}
              {canAssignCoord && (
                <div>
                  <label className="block text-xs font-semibold mb-1">Coordinador(a)</label>
                  <select
                    value={editCoordUid}
                    onChange={(e) => onSetEditCoordUid(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
                  >
                    <option value="">Por asignar</option>
                    {publicCouncilors
                      .filter((c) => c.active)
                      .map((c) => (
                        <option key={c.uid} value={c.uid}>
                          {c.fullName} ({c.roleLabel})
                        </option>
                      ))}
                  </select>
                </div>
              )}
              {isGlobalCommAdmin && (
                <>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Ícono institucional</label>
                    <select
                      value={editIconName}
                      onChange={(e) => onSetEditIconName(e.target.value)}
                      className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
                    >
                      <option value="BookOpen">Educación / Libro</option>
                      <option value="Briefcase">Empleo / Emprendimiento</option>
                      <option value="HeartPulse">Salud y Bienestar</option>
                      <option value="Leaf">Ambiente y Territorio</option>
                      <option value="Scale">Derechos y Control Social</option>
                      <option value="Users">Juventudes y Comunidad</option>
                      <option value="Sparkles">Cultura y Creatividad</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Color distintivo</label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={editAccentColor}
                        onChange={(e) => onSetEditAccentColor(e.target.value)}
                        className="h-9 w-12 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
                      />
                      <span className="font-mono-num text-xs text-slate-500">{editAccentColor}</span>
                    </div>
                  </div>
                </>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Descripción temática</label>
              <textarea
                rows={2}
                required
                value={editDesc}
                onChange={(e) => onSetEditDesc(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Resumen del plan de trabajo</label>
              <textarea
                rows={2}
                value={editWorkPlan}
                onChange={(e) => onSetEditWorkPlan(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
              />
            </div>

            <div className="space-y-2">
              <MediaUploader
                storageFolder={`commissions/${commission.id}`}
                imagePreset="cover"
                label="Cambiar portada de la comisión"
                onUploaded={onCoverUploaded}
              />
              {commission.coverUrl && (
                <button
                  type="button"
                  onClick={onRemoveCover}
                  className="inline-flex items-center gap-1 rounded-xl border border-rose-300 dark:border-rose-800 px-3 py-1.5 text-xs font-semibold text-rose-600 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Quitar imagen de portada
                </button>
              )}
            </div>

            <div className="flex gap-2">
              <button
                type="submit"
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" /> Guardar cambios
              </button>
              <button
                type="button"
                onClick={onCancelEdit}
                className="min-h-[38px] rounded-xl bg-slate-200 dark:bg-slate-800 px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
