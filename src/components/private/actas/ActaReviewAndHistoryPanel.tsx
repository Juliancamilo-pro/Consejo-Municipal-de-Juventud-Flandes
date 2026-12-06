import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  BellRing,
  CheckCircle2,
  Clock,
  FileSignature,
  History,
  MessageSquare,
  Send,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { mapSignaturesToInstitutionalSlots } from '../../../lib/actasLogic';
import { formatBogotaDateTime } from '../../../lib/formatters';
import type {
  ActaSectionKey,
  ActaStatus,
  Commission,
  PortalActa,
  PublicCouncilor,
  RoleTerm,
} from '../../../types/cmj';
import { AgendaItemReadonly } from '../../actas/OrdenDelDia';
import { ACTA_SECTION_LABELS, STATUS_STEPS } from './actasShared';

export function ActaReviewAndHistoryPanel({
  acta,
  uid,
  activeCouncilors,
  commissions = [],
  roleTerms = [],
  canEditActa,
  canApproveActa,
  canSignActa,
  canCommentActa,
  onTransitionStatus,
  onSignActa,
  onSendSignReminder,
  onAddComment,
}: {
  acta: PortalActa;
  uid: string;
  activeCouncilors: PublicCouncilor[];
  commissions?: Commission[];
  roleTerms?: RoleTerm[];
  canEditActa: boolean;
  canApproveActa: boolean;
  canSignActa: boolean;
  canCommentActa: boolean;
  onTransitionStatus: (status: ActaStatus) => Promise<void>;
  onSignActa: (opts?: { decision?: 'firmado' | 'rechazado'; observation?: string }) => Promise<void>;
  onSendSignReminder: () => Promise<void>;
  onAddComment: (payload: {
    body: string;
    section: ActaSectionKey;
    mentions: Array<{ uid: string; name: string }>;
  }) => Promise<void>;
}) {
  const [commentSection, setCommentSection] = useState<ActaSectionKey>('general');
  const [filterCommentSection, setFilterCommentSection] = useState<'todas' | ActaSectionKey>('todas');
  const [commentBody, setCommentBody] = useState('');
  const [mentionUid, setMentionUid] = useState('');
  const [selectedMentions, setSelectedMentions] = useState<Array<{ uid: string; name: string }>>([]);
  const [sendingComment, setSendingComment] = useState(false);
  const [signing, setSigning] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [reminding, setReminding] = useState(false);
  const [expandedHistIdx, setExpandedHistIdx] = useState<number | null>(0);

  const signatureCompletion = useMemo(
    () =>
      mapSignaturesToInstitutionalSlots({
        scope: acta.commissionId ? 'commission' : 'cmj',
        commissionId: acta.commissionId,
        requiredSignatoryRoles: acta.requiredSignatoryRoles,
        signatures: acta.signatures || [],
        roleTerms,
        publicCouncilors: activeCouncilors,
        commissions,
      }),
    [acta, activeCouncilors, commissions, roleTerms]
  );

  const requiredRoles =
    acta.requiredSignatoryRoles && acta.requiredSignatoryRoles.length > 0
      ? acta.requiredSignatoryRoles
      : ['Presidente', 'Vicepresidente', 'Secretario'];

  const missingSignatories = useMemo(() => {
    const signedUids = new Set(
      (acta.signatures || [])
        .filter((s) => (s.status || 'firmado') === 'firmado')
        .map((s) => s.uid)
    );
    return activeCouncilors.filter(
      (c) => requiredRoles.includes(c.roleLabel) && !signedUids.has(c.uid)
    );
  }, [activeCouncilors, requiredRoles, acta.signatures]);

  const alreadySignedByMe = (acta.signatures || []).some(
    (s) => s.uid === uid && (s.status || 'firmado') === 'firmado'
  );

  const filteredComments = useMemo(
    () =>
      (acta.comments || []).filter(
        (c) => filterCommentSection === 'todas' || (c.section || 'general') === filterCommentSection
      ),
    [acta.comments, filterCommentSection]
  );

  const handleAddMention = (mUid: string) => {
    if (!mUid) return;
    const c = activeCouncilors.find((x) => x.uid === mUid);
    if (!c) return;
    if (!selectedMentions.some((m) => m.uid === c.uid)) {
      setSelectedMentions((prev) => [...prev, { uid: c.uid, name: c.fullName }]);
    }
    setMentionUid('');
  };

  const handleSubmitComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (commentBody.trim().length < 2) return;
    setSendingComment(true);
    try {
      await onAddComment({
        body: commentBody.trim(),
        section: commentSection,
        mentions: selectedMentions,
      });
      setCommentBody('');
      setSelectedMentions([]);
    } finally {
      setSendingComment(false);
    }
  };

  const handleSubmitReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (rejectReason.trim().length < 5) return;
    setSigning(true);
    try {
      await onSignActa({ decision: 'rechazado', observation: rejectReason.trim() });
      setRejectOpen(false);
      setRejectReason('');
    } finally {
      setSigning(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Flujo de aprobación y firmas */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 text-emerald-700" />
            Flujo Oficial de Revisión, Aprobación y Firma Digital
          </p>
          <span
            className={`font-mono-num text-[11px] font-bold ${
              signatureCompletion.isFullySigned
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-slate-700 dark:text-slate-300'
            }`}
          >
            {signatureCompletion.isFullySigned
              ? `Firmada completamente (${signatureCompletion.completedCount}/${signatureCompletion.requiredCount})`
              : `${signatureCompletion.completedCount} de ${signatureCompletion.requiredCount} firmas completadas`}
          </span>
        </div>

        {/* Barra de progreso de firmas */}
        <div className="space-y-1">
          <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                signatureCompletion.isFullySigned ? 'bg-emerald-600' : 'bg-sky-600'
              }`}
              style={{ width: `${signatureCompletion.percent}%` }}
            />
          </div>
          {signatureCompletion.unmatchedSignatures.length > 0 && (
            <p className="text-[11px] text-amber-700 dark:text-amber-300 flex items-center gap-1.5 pt-0.5">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <span>
                Firma(s) sin cargo asignado en Mesa Directiva:{' '}
                {signatureCompletion.unmatchedSignatures
                  .map((u) => `${u.name} (${u.roleLabel})`)
                  .join(', ')}
              </span>
            </p>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {STATUS_STEPS.map((st) => {
            const isCurrent = acta.status === st.id;
            const displayLabel =
              st.id === 'firmada' && signatureCompletion.isFullySigned
                ? 'Firmada completamente'
                : st.label;
            return (
              <div
                key={st.id}
                className={`rounded-xl border px-3 py-2 text-center text-xs font-bold ${
                  isCurrent
                    ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 shadow-sm'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-400'
                }`}
              >
                {displayLabel}
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap gap-2">
          {acta.status === 'borrador' && (canEditActa || acta.authorUid === uid) && (
            <button
              type="button"
              onClick={() => onTransitionStatus('revision')}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-amber-700 cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" /> Enviar a revisión
            </button>
          )}
          {(acta.status === 'borrador' || acta.status === 'revision') && canApproveActa && (
            <button
              type="button"
              onClick={() => onTransitionStatus('aprobada')}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-800 cursor-pointer"
            >
              <CheckCircle2 className="h-3.5 w-3.5" /> Aprobar acta
            </button>
          )}
          {canSignActa && !alreadySignedByMe && acta.status !== 'archivada' && (
            <>
              <button
                type="button"
                disabled={signing}
                onClick={async () => {
                  setSigning(true);
                  try {
                    await onSignActa({ decision: 'firmado' });
                  } finally {
                    setSigning(false);
                  }
                }}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-bold text-white hover:bg-blue-800 cursor-pointer disabled:opacity-60"
              >
                <FileSignature className="h-3.5 w-3.5" />
                {signing ? 'Firmando SHA-256...' : 'Firmar digitalmente'}
              </button>
              <button
                type="button"
                disabled={signing}
                onClick={() => setRejectOpen((v) => !v)}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 px-3.5 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-100 cursor-pointer disabled:opacity-60"
              >
                <XCircle className="h-3.5 w-3.5" />
                Observar / Rechazar firma
              </button>
            </>
          )}
          {acta.status === 'firmada' && canApproveActa && (
            <button
              type="button"
              onClick={() => onTransitionStatus('archivada')}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-indigo-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-indigo-800 cursor-pointer"
            >
              <Archive className="h-3.5 w-3.5" /> Archivar definitivamente
            </button>
          )}
          {(canEditActa || canApproveActa) &&
            missingSignatories.length > 0 &&
            acta.status !== 'archivada' && (
              <button
                type="button"
                disabled={reminding}
                onClick={async () => {
                  setReminding(true);
                  try {
                    await onSendSignReminder();
                  } finally {
                    setReminding(false);
                  }
                }}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 px-3.5 py-2 text-xs font-semibold text-amber-800 dark:text-amber-300 cursor-pointer disabled:opacity-60"
              >
                <BellRing className="h-3.5 w-3.5" />
                {reminding
                  ? 'Enviando...'
                  : `Solicitar firma (${missingSignatories.length} pendiente)`}
              </button>
            )}
        </div>

        {rejectOpen && (
          <form
            onSubmit={handleSubmitReject}
            className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50/70 dark:bg-rose-950/30 p-3 space-y-2"
          >
            <label className="block text-xs font-bold text-rose-800 dark:text-rose-200">
              Motivo de observación o rechazo de firma
            </label>
            <input
              type="text"
              required
              minLength={5}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Ej: Falta corregir el número de quórum o la proposición #2..."
              className="w-full min-h-[38px] rounded-xl border border-rose-200 dark:border-rose-800 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectOpen(false)}
                className="min-h-[34px] rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1 text-xs font-semibold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={signing || rejectReason.trim().length < 5}
                className="min-h-[34px] rounded-lg bg-rose-700 text-white px-3 py-1 text-xs font-bold hover:bg-rose-800 disabled:opacity-60 cursor-pointer"
              >
                Registrar observación
              </button>
            </div>
          </form>
        )}

        {/* Casillas institucionales mapeadas por cargo */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2">
          {signatureCompletion.slots.map((slot) => (
            <div
              key={slot.key}
              className={`rounded-xl border p-3.5 text-xs space-y-1.5 ${
                slot.status === 'firmado'
                  ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/25'
                  : slot.status === 'rechazado'
                    ? 'border-rose-300 dark:border-rose-800 bg-rose-50/50 dark:bg-rose-950/25'
                    : 'border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-slate-900 dark:text-white">{slot.roleLabel}</span>
                {slot.status === 'firmado' ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Firmado
                  </span>
                ) : slot.status === 'rechazado' ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-700 dark:text-rose-400">
                    <XCircle className="h-3.5 w-3.5" /> Observado
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                    <Clock className="h-3 w-3" /> Pendiente
                  </span>
                )}
              </div>
              {slot.status === 'firmado' ? (
                <>
                  <p className="font-semibold text-slate-800 dark:text-slate-100 break-words">
                    {slot.signedByName}
                  </p>
                  <p className="font-mono-num text-[10px] text-slate-500">
                    Sello: {slot.hash} · {formatBogotaDateTime(slot.signedAt)}
                  </p>
                </>
              ) : slot.status === 'rechazado' ? (
                <>
                  <p className="font-semibold text-rose-800 dark:text-rose-300 break-words">
                    {slot.signedByName}
                  </p>
                  <p className="text-[11px] text-rose-700 dark:text-rose-300">
                    {slot.observation || 'Sin detalle registrado'}
                  </p>
                </>
              ) : (
                <p className="text-[11px] text-slate-500 break-words">
                  {slot.assignedHolderName
                    ? `Titular: ${slot.assignedHolderName}`
                    : 'Cargo sin titular asignado aún'}
                </p>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Comentarios por sección y menciones */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60 p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
            <MessageSquare className="h-4 w-4 text-emerald-700" />
            Observaciones por Sección ({filteredComments.length})
          </p>
          <select
            aria-label="Filtrar comentarios por sección"
            value={filterCommentSection}
            onChange={(e) => setFilterCommentSection(e.target.value as 'todas' | ActaSectionKey)}
            className="cmj-input sm:w-56"
          >
            <option value="todas">Todas las secciones</option>
            {Object.entries(ACTA_SECTION_LABELS).map(([k, lbl]) => (
              <option key={k} value={k}>
                {lbl}
              </option>
            ))}
          </select>
        </div>

        {canCommentActa && (
          <form onSubmit={handleSubmitComment} className="space-y-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="cmj-label">Sección del acta</label>
                <select
                  aria-label="Sección del comentario"
                  value={commentSection}
                  onChange={(e) => setCommentSection(e.target.value as ActaSectionKey)}
                  className="cmj-input"
                >
                  {Object.entries(ACTA_SECTION_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      Sección: {lbl}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="cmj-label">Mencionar consejero</label>
                <select
                  aria-label="Mencionar consejero"
                  value={mentionUid}
                  onChange={(e) => handleAddMention(e.target.value)}
                  className="cmj-input"
                >
                  <option value="">@ Mencionar a un consejero...</option>
                  {activeCouncilors.map((c) => (
                    <option key={c.uid} value={c.uid}>
                      {c.fullName} ({c.roleLabel})
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {selectedMentions.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {selectedMentions.map((m) => (
                  <button
                    key={m.uid}
                    type="button"
                    onClick={() =>
                      setSelectedMentions((prev) => prev.filter((x) => x.uid !== m.uid))
                    }
                    className="rounded-lg bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 px-2.5 py-1 text-xs font-semibold cursor-pointer"
                  >
                    @{m.name} ×
                  </button>
                ))}
              </div>
            )}
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                type="text"
                value={commentBody}
                onChange={(e) => setCommentBody(e.target.value)}
                placeholder="Escribe observación o solicitud de ajuste..."
                className="cmj-input flex-1"
              />
              <button
                type="submit"
                disabled={sendingComment}
                className="cmj-btn-primary shrink-0"
              >
                {sendingComment ? 'Enviando...' : 'Publicar observación'}
              </button>
            </div>
          </form>
        )}

        <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
          {filteredComments.length === 0 ? (
            <p className="text-xs text-slate-500">Sin observaciones registradas en esta sección.</p>
          ) : (
            filteredComments.map((cmt) => (
              <div
                key={cmt.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 p-3 text-xs space-y-1"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-slate-900 dark:text-white">
                    {cmt.authorName}{' '}
                    <span className="font-normal text-slate-500">({cmt.authorRoleLabel})</span>
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-400">
                      {ACTA_SECTION_LABELS[cmt.section || 'general']}
                    </span>
                    <span className="font-mono-num text-[10px] text-slate-400">
                      {new Date(cmt.createdAt).toLocaleString('es-CO')}
                    </span>
                  </div>
                </div>
                <p className="text-slate-700 dark:text-slate-200">{cmt.body}</p>
                {cmt.mentions && cmt.mentions.length > 0 && (
                  <p className="text-[11px] font-semibold text-blue-700 dark:text-cyan-400">
                    Mencionados: {cmt.mentions.map((m) => `@${m.name}`).join(', ')}
                  </p>
                )}
              </div>
            ))
          )}
        </div>
      </div>

      {/* Historial de versiones con snapshot / diff */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60 p-4 space-y-3">
        <p className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
          <History className="h-4 w-4 text-emerald-700" />
          Historial de Versiones y Trazabilidad ({(acta.history || []).length})
        </p>
        <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
          {(acta.history || []).map((h, idx) => (
            <div
              key={`${h.at}-${idx}`}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 p-3 text-xs space-y-1.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold text-slate-900 dark:text-white">{h.action}</p>
                <span className="font-mono-num text-[10px] text-slate-400 flex items-center gap-1">
                  <Clock className="h-3 w-3" /> {new Date(h.at).toLocaleString('es-CO')} · {h.actorName}
                </span>
              </div>
              {h.changedFields && h.changedFields.length > 0 && (
                <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                  Campos modificados: {h.changedFields.join(', ')}
                </p>
              )}
              {h.snapshot && Object.keys(h.snapshot).length > 0 && (
                <div>
                  <button
                    type="button"
                    onClick={() => setExpandedHistIdx(expandedHistIdx === idx ? null : idx)}
                    className="text-[11px] font-semibold text-blue-700 dark:text-cyan-400 hover:underline cursor-pointer"
                  >
                    {expandedHistIdx === idx ? 'Ocultar instantánea' : 'Ver instantánea de cambios'}
                  </button>
                  {expandedHistIdx === idx && (
                    <div className="mt-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 p-2.5 text-[11px] space-y-2 text-slate-600 dark:text-slate-300">
                      {Object.entries(h.snapshot).map(([k, v]) =>
                        k === 'agenda' ? (
                          <div key={k} className="space-y-1.5">
                            <p className="font-bold uppercase text-[10px]">Orden del día:</p>
                            <AgendaItemReadonly agendaText={String(v ?? '')} compact />
                          </div>
                        ) : (
                          <p key={k}>
                            <strong className="uppercase text-[10px]">{k}:</strong> {v}
                          </p>
                        )
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
