import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Mail,
  Save,
  Send,
  Sparkles,
} from 'lucide-react';
import {
  buildLetterPdfBlob,
  downloadLetterDocx,
  downloadLetterPdf,
} from '../../../lib/actaDocxExport';
import { ApiRequestError, apiRequest } from '../../../lib/apiClient';
import type {
  Commission,
  IssuedLetter,
  LetterComposerPrefill,
  LetterTemplate,
  PublicCouncilor,
  RoleLabel,
  RoleTerm,
} from '../../../types/cmj';
import { BrandLogo } from '../../BrandLogo';
import { ExportMenu } from '../../export/ExportMenu';
import { ExportSignatureBlock } from '../../ExportSignatureBlock';
import { useToast } from '../../ToastProvider';
import { recordAudit } from '../auditHelper';
import { blobToBase64, renderLetterTemplate } from './lettersShared';

export function LetterComposer({
  uid,
  actorName,
  actorRoleLabel,
  templates,
  selectedId,
  onSelectTemplateId,
  commissions,
  publicCouncilors,
  roleTerms,
  prefill,
  onClearPrefill,
}: {
  uid: string;
  actorName: string;
  actorRoleLabel: RoleLabel;
  templates: LetterTemplate[];
  selectedId: string;
  onSelectTemplateId: (id: string) => void;
  commissions: Commission[];
  publicCouncilors: PublicCouncilor[];
  roleTerms: RoleTerm[];
  prefill?: LetterComposerPrefill | null;
  onClearPrefill?: () => void;
}) {
  const { showToast } = useToast();
  const selected = templates.find((t) => t.id === selectedId) || templates[0] || null;

  const [destinatario, setDestinatario] = useState('Secretaría de Gobierno');
  const [cargoDestinatario, setCargoDestinatario] = useState('Secretario(a) de Despacho');
  const [entidad, setEntidad] = useState('Alcaldía Municipal de Flandes');
  const [recipientEmail, setRecipientEmail] = useState('');
  const [asunto, setAsunto] = useState('Articulación y gestión juvenil');
  const [contenido, setContenido] = useState('');
  const [selectedCommissionId, setSelectedCommissionId] = useState('');
  const [linkedEntityType, setLinkedEntityType] = useState('');
  const [linkedEntityId, setLinkedEntityId] = useState('');
  const [manualBodyMode, setManualBodyMode] = useState(false);
  const [manualBodyText, setManualBodyText] = useState('');

  const [lastSavedLetter, setLastSavedLetter] = useState<IssuedLetter | null>(null);
  const [submitting, setSubmitting] = useState<'emit' | 'draft' | 'archive' | 'email' | null>(null);
  const [emailPromptOpen, setEmailPromptOpen] = useState(false);

  useEffect(() => {
    if (!prefill) return;
    if (prefill.templateId) {
      const match = templates.find((t) => t.id === prefill.templateId);
      if (match) onSelectTemplateId(match.id);
    } else if (prefill.templateCategory) {
      const match = templates.find(
        (t) => t.category.toLowerCase() === prefill.templateCategory!.toLowerCase()
      );
      if (match) onSelectTemplateId(match.id);
    }
    if (prefill.recipientName) setDestinatario(prefill.recipientName);
    if (prefill.recipientRole) setCargoDestinatario(prefill.recipientRole);
    if (prefill.recipientEntity) setEntidad(prefill.recipientEntity);
    if (prefill.recipientEmail) setRecipientEmail(prefill.recipientEmail);
    if (prefill.subject) setAsunto(prefill.subject);
    if (prefill.commissionId !== undefined) setSelectedCommissionId(prefill.commissionId || '');
    if (prefill.linkedEntityType) setLinkedEntityType(prefill.linkedEntityType);
    if (prefill.linkedEntityId) setLinkedEntityId(prefill.linkedEntityId);
    if (prefill.variables?.asunto) setAsunto(prefill.variables.asunto);
    if (prefill.variables?.contenido) setContenido(prefill.variables.contenido);
    if (prefill.bodyOverride) {
      setManualBodyMode(true);
      setManualBodyText(prefill.bodyOverride);
    } else {
      setManualBodyMode(false);
    }
    setLastSavedLetter(null);
    onClearPrefill?.();
  }, [prefill, templates, onSelectTemplateId, onClearPrefill]);

  const commissionName =
    commissions.find((c) => c.id === selectedCommissionId)?.name || 'Plenaria General CMJ';

  const currentConsecutive = lastSavedLetter?.consecutive || 'POR ASIGNAR';

  const variablesMap = useMemo(
    () => ({
      consecutivo: currentConsecutive,
      ciudad: 'Flandes, Tolima',
      fecha: new Date().toLocaleDateString('es-CO', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      }),
      destinatario: destinatario || 'Destinatario',
      cargo_destinatario: cargoDestinatario || 'Cargo',
      entidad: entidad || 'Entidad',
      comision: commissionName,
      asunto: asunto || 'Asunto institucional',
      contenido: contenido || '...',
      firmante: actorName,
      cargo_firmante: selected?.signatoryRole || actorRoleLabel,
    }),
    [
      currentConsecutive,
      destinatario,
      cargoDestinatario,
      entidad,
      commissionName,
      asunto,
      contenido,
      actorName,
      selected?.signatoryRole,
      actorRoleLabel,
    ]
  );

  const renderedLetter = useMemo(() => {
    if (manualBodyMode) return manualBodyText;
    if (!selected) return '';
    return renderLetterTemplate(selected.bodyTemplate, variablesMap);
  }, [manualBodyMode, manualBodyText, selected, variablesMap]);

  const ensureLetterRecord = async (asDraft: boolean): Promise<IssuedLetter> => {
    if (lastSavedLetter && (!asDraft ? lastSavedLetter.status !== 'borrador' : true)) {
      return lastSavedLetter;
    }
    const res = await apiRequest<{
      ok: boolean;
      id: string;
      consecutive: string;
      letter: IssuedLetter;
    }>('/api/issued-letters', {
      method: 'POST',
      body: {
        templateId: selected?.id || '',
        templateTitle: selected?.title || '',
        subject: asunto.trim() || selected?.title || 'Oficio CMJ Flandes',
        category: selected?.category || 'Oficio',
        recipientName: destinatario.trim(),
        recipientRole: cargoDestinatario.trim(),
        recipientEntity: entidad.trim(),
        recipientEmail: recipientEmail.trim(),
        commissionId: selectedCommissionId,
        linkedEntityType,
        linkedEntityId,
        senderRole: selected?.signatoryRole || actorRoleLabel,
        bodyRendered: renderedLetter,
        variablesUsed: variablesMap,
        status: asDraft ? 'borrador' : 'emitido',
      },
    });
    setLastSavedLetter(res.letter);
    await recordAudit({
      uid,
      actorName,
      actorRoleLabel,
      action: asDraft ? 'Guardó borrador de oficio' : `Emitió oficio ${res.consecutive}`,
      module: 'Plantillas',
      targetTitle: res.letter.subject,
    });
    return res.letter;
  };

  const handleEmitOrDraft = async (asDraft: boolean) => {
    if (!asunto.trim() || !renderedLetter.trim()) {
      showToast('Completa asunto y cuerpo del oficio.', 'error');
      return;
    }
    setSubmitting(asDraft ? 'draft' : 'emit');
    try {
      const letter = await ensureLetterRecord(asDraft);
      showToast(
        asDraft
          ? `Borrador guardado (${letter.consecutive})`
          : `Oficio emitido con consecutivo ${letter.consecutive}`,
        'success'
      );
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'No fue posible registrar el oficio',
        'error'
      );
    } finally {
      setSubmitting(null);
    }
  };

  const handleArchiveInDocuments = async () => {
    if (!renderedLetter.trim()) return;
    setSubmitting('archive');
    try {
      const letter = await ensureLetterRecord(false);
      const pdfBlob = await buildLetterPdfBlob({
        title: letter.subject,
        consecutive: letter.consecutive,
        category: letter.category,
        headerText: selected?.headerText,
        footerText: selected?.footerText,
        stampText: selected?.stampText,
        bodyText: letter.bodyRendered,
        commissionId: selectedCommissionId || undefined,
        roleTerms,
        publicCouncilors,
        commissions,
        includeQr: true,
      });
      const pdfBase64 = await blobToBase64(pdfBlob);
      await apiRequest(`/api/issued-letters/${encodeURIComponent(letter.id)}/save-to-documents`, {
        method: 'POST',
        body: {
          pdfBase64,
          fileName: `${letter.consecutive}_Oficio_CMJ.pdf`,
          folder: 'Oficios',
        },
      });
      showToast(`Oficio ${letter.consecutive} archivado en Documentos`, 'success');
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'No fue posible archivar el PDF',
        'error'
      );
    } finally {
      setSubmitting(null);
    }
  };

  const handleSendByEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recipientEmail.trim()) {
      showToast('Ingresa el correo del destinatario.', 'error');
      return;
    }
    setSubmitting('email');
    try {
      const letter = await ensureLetterRecord(false);
      const pdfBlob = await buildLetterPdfBlob({
        title: letter.subject,
        consecutive: letter.consecutive,
        category: letter.category,
        headerText: selected?.headerText,
        footerText: selected?.footerText,
        stampText: selected?.stampText,
        bodyText: letter.bodyRendered,
        commissionId: selectedCommissionId || undefined,
        roleTerms,
        publicCouncilors,
        commissions,
        includeQr: true,
      });
      const pdfBase64 = await blobToBase64(pdfBlob);
      await apiRequest(`/api/issued-letters/${encodeURIComponent(letter.id)}/send-email`, {
        method: 'POST',
        body: {
          toEmail: recipientEmail.trim(),
          pdfBase64,
          fileName: `${letter.consecutive}_CMJ_Flandes.pdf`,
        },
      });
      setEmailPromptOpen(false);
      showToast(`Oficio ${letter.consecutive} enviado a ${recipientEmail.trim()}`, 'success');
    } catch (err) {
      showToast(
        err instanceof ApiRequestError
          ? err.message
          : 'No fue posible enviar el correo institucional',
        'error'
      );
    } finally {
      setSubmitting(null);
    }
  };

  if (!selected) {
    return (
      <div className="cmj-card p-8 text-center text-xs text-slate-500">
        No hay plantillas disponibles todavía. Crea una en la pestaña &ldquo;Estudio de Plantillas&rdquo;.
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Panel izquierdo: Selector y variables */}
      <div className="lg:col-span-5 cmj-card p-5 space-y-4 no-print">
        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
            Plantilla base
          </label>
          <select
            value={selected.id}
            onChange={(e) => {
              onSelectTemplateId(e.target.value);
              setManualBodyMode(false);
              setLastSavedLetter(null);
            }}
            className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-semibold"
          >
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                [{t.category}] {t.title}
              </option>
            ))}
          </select>
          {selected.description && (
            <p className="text-[11px] text-slate-500 mt-1">{selected.description}</p>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Destinatario</label>
            <input
              type="text"
              value={destinatario}
              onChange={(e) => setDestinatario(e.target.value)}
              className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Cargo</label>
            <input
              type="text"
              value={cargoDestinatario}
              onChange={(e) => setCargoDestinatario(e.target.value)}
              className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Entidad</label>
            <input
              type="text"
              value={entidad}
              onChange={(e) => setEntidad(e.target.value)}
              className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Correo (para envío)
            </label>
            <input
              type="email"
              value={recipientEmail}
              onChange={(e) => setRecipientEmail(e.target.value)}
              placeholder="correo@entidad.gov.co"
              className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs"
            />
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">Asunto</label>
          <input
            type="text"
            value={asunto}
            onChange={(e) => setAsunto(e.target.value)}
            className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs font-medium"
          />
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">
            Ámbito de firmas
          </label>
          <select
            value={selectedCommissionId}
            onChange={(e) => setSelectedCommissionId(e.target.value)}
            className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs"
          >
            <option value="">Mesa Directiva CMJ (Presidente, Vicepresidente, Secretario)</option>
            {commissions.map((c) => (
              <option key={c.id} value={c.id}>
                Comisión: {c.name}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="text-[11px] font-semibold text-slate-500">
              {manualBodyMode ? 'Texto libre completo' : 'Contenido / Solicitud'}
            </label>
            <button
              type="button"
              onClick={() => {
                if (!manualBodyMode) setManualBodyText(renderedLetter);
                setManualBodyMode((v) => !v);
              }}
              className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
            >
              {manualBodyMode ? 'Volver a variables' : 'Editar texto completo'}
            </button>
          </div>
          {manualBodyMode ? (
            <textarea
              rows={9}
              value={manualBodyText}
              onChange={(e) => setManualBodyText(e.target.value)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono"
            />
          ) : (
            <textarea
              rows={5}
              value={contenido}
              onChange={(e) => setContenido(e.target.value)}
              placeholder="Redacta los puntos, fechas, compromisos o solicitudes específicas..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
            />
          )}
        </div>

        <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            disabled={submitting !== null}
            onClick={() => void handleEmitOrDraft(false)}
            className="min-h-[38px] flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            {submitting === 'emit' ? 'Emitiendo...' : 'Emitir con Consecutivo'}
          </button>
          <button
            type="button"
            disabled={submitting !== null}
            onClick={() => void handleEmitOrDraft(true)}
            className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-semibold cursor-pointer disabled:opacity-60"
          >
            <Save className="h-3.5 w-3.5" /> Borrador
          </button>
        </div>

        {lastSavedLetter && (
          <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/50 dark:bg-emerald-950/20 p-3 space-y-2 text-xs">
            <p className="font-bold text-emerald-800 dark:text-emerald-300 font-mono-num">
              Registrado: {lastSavedLetter.consecutive} ({lastSavedLetter.status})
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={submitting !== null}
                onClick={() => void handleArchiveInDocuments()}
                className="min-h-[32px] inline-flex items-center gap-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2.5 py-1 font-semibold cursor-pointer"
              >
                <Archive className="h-3.5 w-3.5 text-emerald-700" />
                {submitting === 'archive' ? 'Archivando...' : 'Archivar PDF en Documentos'}
              </button>
              <button
                type="button"
                disabled={submitting !== null}
                onClick={() => setEmailPromptOpen((v) => !v)}
                className="min-h-[32px] inline-flex items-center gap-1 rounded-lg bg-blue-600 text-white px-2.5 py-1 font-semibold cursor-pointer"
              >
                <Mail className="h-3.5 w-3.5" /> Enviar por correo
              </button>
            </div>
          </div>
        )}

        {emailPromptOpen && (
          <form
            onSubmit={handleSendByEmail}
            className="rounded-xl border border-blue-200 dark:border-blue-900 p-3 space-y-2 text-xs"
          >
            <label className="block font-semibold text-slate-700 dark:text-slate-200">
              Confirmar envío por correo con PDF adjunto:
            </label>
            <div className="flex gap-2">
              <input
                type="email"
                required
                value={recipientEmail}
                onChange={(e) => setRecipientEmail(e.target.value)}
                placeholder="destinatario@entidad.gov.co"
                className="flex-1 min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5"
              />
              <button
                type="submit"
                disabled={submitting === 'email'}
                className="min-h-[36px] inline-flex items-center gap-1 rounded-lg bg-blue-600 text-white px-3 font-semibold cursor-pointer"
              >
                <Send className="h-3.5 w-3.5" /> {submitting === 'email' ? 'Enviando...' : 'Enviar'}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Panel derecho: Vista previa institucional */}
      <div className="lg:col-span-7 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 no-print">
          <span className="text-xs font-semibold text-slate-500 inline-flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
            Vista previa institucional del oficio
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {!lastSavedLetter && (
              <>
                <button
                  type="button"
                  disabled={submitting !== null}
                  onClick={() => void handleArchiveInDocuments()}
                  className="min-h-[36px] inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold cursor-pointer"
                >
                  <Archive className="h-3.5 w-3.5 text-emerald-600" />
                  {submitting === 'archive' ? 'Archivando...' : 'A Documentos'}
                </button>
                <button
                  type="button"
                  disabled={submitting !== null}
                  onClick={() => setEmailPromptOpen((v) => !v)}
                  className="min-h-[36px] inline-flex items-center gap-1 rounded-xl border border-blue-200 dark:border-blue-900 bg-white dark:bg-slate-900 text-blue-700 dark:text-cyan-300 px-3 py-1.5 text-xs font-semibold cursor-pointer"
                >
                  <Mail className="h-3.5 w-3.5" /> Enviar Correo
                </button>
              </>
            )}

            <ExportMenu
              formats={['pdf', 'docx', 'print']}
              allowColumnPicker={false}
              defaultIncludeQr={Boolean(lastSavedLetter)}
              label="Descargar Oficio"
              options={{
                fileType: 'Oficio',
                fileDetail: lastSavedLetter?.consecutive || asunto.slice(0, 22),
                reportTitle: asunto || selected.title,
                moduleName: 'Plantillas de Oficios',
                generatedBy: actorName,
                rows: [{ consecutive: currentConsecutive }],
              }}
              customHandlers={{
                pdf: ({ watermark, includeQr }) =>
                  downloadLetterPdf({
                    title: asunto || selected.title,
                    consecutive: lastSavedLetter?.consecutive,
                    category: selected.category,
                    headerText: selected.headerText,
                    footerText: selected.footerText,
                    stampText: selected.stampText,
                    bodyText: renderedLetter,
                    commissionId: selectedCommissionId || undefined,
                    roleTerms,
                    publicCouncilors,
                    commissions,
                    watermark,
                    includeQr,
                  }),
                docx: ({ watermark, includeQr }) =>
                  downloadLetterDocx({
                    title: asunto || selected.title,
                    consecutive: lastSavedLetter?.consecutive,
                    category: selected.category,
                    headerText: selected.headerText,
                    footerText: selected.footerText,
                    stampText: selected.stampText,
                    bodyText: renderedLetter,
                    commissionId: selectedCommissionId || undefined,
                    roleTerms,
                    publicCouncilors,
                    commissions,
                    watermark,
                    includeQr,
                  }),
              }}
            />
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white text-slate-900 p-6 sm:p-9 space-y-5 shadow-sm print:border-0 print:shadow-none print:p-0">
          <div className="h-1 w-full rounded-full cmj-tricolor-hairline" />
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-300 pb-4">
            <div className="flex items-center gap-3">
              {selected.letterheadConfig?.showEmblem !== false && <BrandLogo size="sm" />}
              <div>
                <p className="text-xs font-extrabold uppercase text-emerald-800">
                  {selected.letterheadConfig?.orgTitle ||
                    'CONSEJO MUNICIPAL DE JUVENTUDES DE FLANDES – TOLIMA'}
                </p>
                <p className="text-[11px] text-slate-600">
                  {selected.headerText || 'Ley Estatutaria 1622 de 2013 y Ley 1885 de 2018'}
                </p>
              </div>
            </div>
            <div className="text-right">
              <span className="font-mono-num text-xs font-bold text-emerald-800">
                {lastSavedLetter?.consecutive || 'SIN RADICADO'}
              </span>
              {selected.stampText && (
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  {selected.stampText}
                </p>
              )}
            </div>
          </div>

          <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-slate-900">
            {renderedLetter}
          </pre>

          <ExportSignatureBlock
            scope={selectedCommissionId ? 'commission' : 'cmj'}
            commissionId={selectedCommissionId || undefined}
            roleTerms={roleTerms}
            publicCouncilors={publicCouncilors}
            commissions={commissions}
          />

          <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500">
            <span>
              {selected.footerText || 'Consejo Municipal de Juventudes de Flandes, Tolima'}
            </span>
            <span className="font-mono-num">
              {new Date().toLocaleDateString('es-CO')}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
