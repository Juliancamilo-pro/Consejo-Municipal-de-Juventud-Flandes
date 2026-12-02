import React, { useMemo, useState } from 'react';
import {
  Archive,
  BellRing,
  CheckCircle2,
  Clock,
  FileSignature,
  History,
  MessageSquare,
  Send,
  ShieldCheck,
} from 'lucide-react';
import type {
  ActaSectionKey,
  ActaStatus,
  PortalActa,
  PublicCouncilor,
} from '../../../types/cmj';
import { ACTA_SECTION_LABELS, STATUS_STEPS } from './actasShared';

export function ActaReviewAndHistoryPanel({
  acta,
  uid,
  activeCouncilors,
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
  canEditActa: boolean;
  canApproveActa: boolean;
  canSignActa: boolean;
  canCommentActa: boolean;
  onTransitionStatus: (status: ActaStatus) => Promise<void>;
  onSignActa: () => Promise<void>;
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
  const [reminding, setReminding] = useState(false);
  const [expandedHistIdx, setExpandedHistIdx] = useState<number | null>(0);

  const requiredRoles =
    acta.requiredSignatoryRoles && acta.requiredSignatoryRoles.length > 0
      ? acta.requiredSignatoryRoles
      : ['Presidente', 'Secretario'];

  const missingSignatories = useMemo(() => {
    const signedUids = new Set((acta.signatures || []).map((s) => s.uid));
    return activeCouncilors.filter(
      (c) => requiredRoles.includes(c.roleLabel) && !signedUids.has(c.uid)
    );
  }, [activeCouncilors, requiredRoles, acta.signatures]);

  const alreadySignedByMe = (acta.signatures || []).some((s) => s.uid === uid);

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

  return (
    <div className="space-y-5">
      {/* Flujo de aprobación y firmas */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 text-emerald-700" />
            Flujo Oficial de Revisión, Aprobación y Firma Digital
          </p>
          <span className="font-mono-num text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
            {acta.signatures.length} firma(s) registrada(s)
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {STATUS_STEPS.map((st) => {
            const isCurrent = acta.status === st.id;
            return (
              <div
                key={st.id}
                className={`rounded-xl border px-3 py-2 text-center text-xs font-bold ${
                  isCurrent
                    ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 shadow-sm'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-400'
                }`}
              >
                {st.label}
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
            <button
              type="button"
              disabled={signing}
              onClick={async () => {
                setSigning(true);
                try {
                  await onSignActa();
                } finally {
                  setSigning(false);
                }
              }}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-bold text-white hover:bg-blue-800 cursor-pointer disabled:opacity-60"
            >
              <FileSignature className="h-3.5 w-3.5" />
              {signing ? 'Firmando SHA-256...' : 'Firmar digitalmente'}
            </button>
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

        {/* Checklist de firmas y pendientes */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-1.5">
            <p className="text-[11px] font-bold uppercase text-emerald-700 dark:text-emerald-400">
              Firmas Registradas ({acta.signatures.length})
            </p>
            {acta.signatures.length === 0 ? (
              <p className="text-xs text-slate-500">Aún sin firmas digitales.</p>
            ) : (
              acta.signatures.map((s) => (
                <div key={s.uid} className="text-xs flex items-center justify-between gap-2">
                  <span className="font-semibold truncate">
                    {s.name} ({s.roleLabel})
                  </span>
                  <span className="font-mono-num text-[10px] text-emerald-700 dark:text-emerald-400">
                    {s.hash}
                  </span>
                </div>
              ))
            )}
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-1.5">
            <p className="text-[11px] font-bold uppercase text-amber-700 dark:text-amber-400">
              Firmantes Requeridos Pendientes ({missingSignatories.length})
            </p>
            {missingSignatories.length === 0 ? (
              <p className="text-xs text-emerald-700 dark:text-emerald-400 font-semibold">
                Todos los cargos requeridos han firmado.
              </p>
            ) : (
              missingSignatories.map((m) => (
                <div key={m.uid} className="text-xs flex items-center justify-between gap-2">
                  <span className="truncate text-slate-700 dark:text-slate-200">{m.fullName}</span>
                  <span className="text-[10px] font-semibold text-amber-700 dark:text-amber-400">
                    {m.roleLabel}
                  </span>
                </div>
              ))
            )}
          </div>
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
            className="min-h-[34px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1 text-xs"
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
          <form onSubmit={handleSubmitComment} className="space-y-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <select
                aria-label="Sección del comentario"
                value={commentSection}
                onChange={(e) => setCommentSection(e.target.value as ActaSectionKey)}
                className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
              >
                {Object.entries(ACTA_SECTION_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    Sección: {lbl}
                  </option>
                ))}
              </select>
              <select
                aria-label="Mencionar consejero"
                value={mentionUid}
                onChange={(e) => handleAddMention(e.target.value)}
                className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
              >
                <option value="">@ Mencionar a un consejero...</option>
                {activeCouncilors.map((c) => (
                  <option key={c.uid} value={c.uid}>
                    {c.fullName} ({c.roleLabel})
                  </option>
                ))}
              </select>
            </div>
            {selectedMentions.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {selectedMentions.map((m) => (
                  <button
                    key={m.uid}
                    type="button"
                    onClick={() =>
                      setSelectedMentions((prev) => prev.filter((x) => x.uid !== m.uid))
                    }
                    className="rounded-lg bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 px-2 py-0.5 text-[11px] font-semibold cursor-pointer"
                  >
                    @{m.name} ×
                  </button>
                ))}
              </div>
            )}
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={commentBody}
                onChange={(e) => setCommentBody(e.target.value)}
                placeholder="Escribe observación o solicitud de ajuste..."
                className="flex-1 min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              />
              <button
                type="submit"
                disabled={sendingComment}
                className="min-h-[40px] rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60 cursor-pointer"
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
                    <div className="mt-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 p-2.5 text-[11px] space-y-1 text-slate-600 dark:text-slate-300">
                      {Object.entries(h.snapshot).map(([k, v]) => (
                        <p key={k}>
                          <strong className="uppercase text-[10px]">{k}:</strong> {v}
                        </p>
                      ))}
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
