import React, { useMemo, useState } from 'react';
import { CheckCircle2, FileArchive, Users } from 'lucide-react';
import {
  buildLetterDocxBlob,
  buildLetterPdfBlob,
} from '../../../lib/actaDocxExport';
import { ApiRequestError, apiRequest } from '../../../lib/apiClient';
import { buildZipBlob } from '../../../lib/export/zipExport';
import { triggerBlobDownload } from '../../../lib/export/docxBase';
import type {
  Commission,
  CouncilorPrivate,
  LetterTemplate,
  PublicCouncilor,
  RoleTerm,
  SpreadsheetDoc,
} from '../../../types/cmj';
import { useToast } from '../../ToastProvider';
import { ResponsiveModal } from '../../ui/DataTableUI';
import { renderLetterTemplate } from './lettersShared';

interface MergeRecipient {
  name: string;
  role: string;
  entity: string;
  email: string;
  commissionName: string;
  commissionId?: string;
}

export function BulkMailMergeModal({
  open,
  actorName,
  templates,
  commissions,
  publicCouncilors,
  privateCouncilors,
  spreadsheets,
  roleTerms,
  onClose,
}: {
  open: boolean;
  actorName: string;
  templates: LetterTemplate[];
  commissions: Commission[];
  publicCouncilors: PublicCouncilor[];
  privateCouncilors: CouncilorPrivate[];
  spreadsheets: SpreadsheetDoc[];
  roleTerms: RoleTerm[];
  onClose: () => void;
}) {
  const { showToast } = useToast();
  const [templateId, setTemplateId] = useState(templates[0]?.id || '');
  const [audience, setAudience] = useState<string>('todos'); // todos | mesa | comision:<id> | sheet:<id>
  const [subject, setSubject] = useState('Convocatoria e información institucional CMJ Flandes');
  const [bodyExtra, setBodyExtra] = useState('');
  const [zipFormat, setZipFormat] = useState<'pdf' | 'docx'>('pdf');
  const [busyMode, setBusyMode] = useState<'zip' | 'emit' | null>(null);

  const selectedTpl = templates.find((t) => t.id === templateId) || templates[0] || null;

  const recipients = useMemo<MergeRecipient[]>(() => {
    const active = publicCouncilors.filter((c) => c.active);
    if (audience === 'todos') {
      return active.map((c) => ({
        name: c.fullName,
        role: c.roleLabel,
        entity: 'CMJ Flandes',
        email: privateCouncilors.find((p) => p.uid === c.uid)?.email || c.email || '',
        commissionName: c.commissionName || 'Plenaria General',
        commissionId: c.commissionId,
      }));
    }
    if (audience === 'mesa') {
      return active
        .filter(
          (c) =>
            c.roleLabel === 'Presidente' ||
            c.roleLabel === 'Vicepresidente' ||
            c.roleLabel === 'Secretario'
        )
        .map((c) => ({
          name: c.fullName,
          role: c.roleLabel,
          entity: 'Mesa Directiva CMJ Flandes',
          email: privateCouncilors.find((p) => p.uid === c.uid)?.email || c.email || '',
          commissionName: c.commissionName || 'Mesa Directiva',
          commissionId: c.commissionId,
        }));
    }
    if (audience.startsWith('comision:')) {
      const cid = audience.slice('comision:'.length);
      return active
        .filter((c) => c.commissionId === cid)
        .map((c) => ({
          name: c.fullName,
          role: c.roleLabel,
          entity: 'CMJ Flandes',
          email: privateCouncilors.find((p) => p.uid === c.uid)?.email || c.email || '',
          commissionName: c.commissionName || '',
          commissionId: c.commissionId,
        }));
    }
    if (audience.startsWith('sheet:')) {
      const sid = audience.slice('sheet:'.length);
      const sheet = spreadsheets.find((s) => s.id === sid);
      if (!sheet) return [];
      const cols = sheet.columnsJson || [];
      const nameCol = cols.find((c) => /nombre|destinatario|consejero|entidad/i.test(c.label)) || cols[0];
      const emailCol = cols.find((c) => /correo|email|mail/i.test(c.label));
      const roleCol = cols.find((c) => /cargo|rol/i.test(c.label));
      const entityCol = cols.find((c) => /entidad|organizacion|comision/i.test(c.label));
      return (sheet.rowsJson || [])
        .map((r) => ({
          name: String((nameCol ? r[nameCol.key] : '') || '').trim(),
          role: String((roleCol ? r[roleCol.key] : '') || 'Integrante').trim(),
          entity: String((entityCol ? r[entityCol.key] : '') || 'Flandes, Tolima').trim(),
          email: String((emailCol ? r[emailCol.key] : '') || '').trim(),
          commissionName: 'Plenaria General',
        }))
        .filter((x) => Boolean(x.name));
    }
    return [];
  }, [audience, publicCouncilors, privateCouncilors, spreadsheets]);

  const renderForRecipient = (rec: MergeRecipient, consecutivoPlaceholder = 'OF-LOTE') => {
    if (!selectedTpl) return '';
    return renderLetterTemplate(selectedTpl.bodyTemplate, {
      consecutivo: consecutivoPlaceholder,
      ciudad: 'Flandes, Tolima',
      fecha: new Date().toLocaleDateString('es-CO', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      }),
      destinatario: rec.name,
      cargo_destinatario: rec.role,
      entidad: rec.entity,
      comision: rec.commissionName,
      asunto: subject,
      contenido: bodyExtra || '...',
      firmante: actorName,
      cargo_firmante: selectedTpl.signatoryRole || 'Secretario',
    });
  };

  const handleBulkZip = async () => {
    if (!selectedTpl || recipients.length === 0) return;
    setBusyMode('zip');
    try {
      const entries: Array<{ name: string; content: Blob }> = [];
      for (const rec of recipients.slice(0, 40)) {
        const bodyText = renderForRecipient(rec, 'CONSECUTIVO-PENDIENTE');
        const blob =
          zipFormat === 'pdf'
            ? await buildLetterPdfBlob({
                title: `${subject} — ${rec.name}`,
                category: selectedTpl.category,
                headerText: selectedTpl.headerText,
                footerText: selectedTpl.footerText,
                stampText: selectedTpl.stampText,
                bodyText,
                commissionId: rec.commissionId,
                roleTerms,
                publicCouncilors,
                commissions,
              })
            : await buildLetterDocxBlob({
                title: `${subject} — ${rec.name}`,
                category: selectedTpl.category,
                headerText: selectedTpl.headerText,
                footerText: selectedTpl.footerText,
                stampText: selectedTpl.stampText,
                bodyText,
                commissionId: rec.commissionId,
                roleTerms,
                publicCouncilors,
                commissions,
              });
        const cleanName = rec.name.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40);
        entries.push({
          name: `Oficio_${cleanName}.${zipFormat}`,
          content: blob,
        });
      }
      const zip = await buildZipBlob(entries);
      triggerBlobDownload(
        zip,
        `CMJ-Flandes-Correspondencia-${new Date().toISOString().slice(0, 10)}.zip`
      );
      showToast(`Paquete ZIP generado con ${entries.length} oficios`, 'success');
      onClose();
    } catch {
      showToast('No fue posible generar el paquete ZIP.', 'error');
    } finally {
      setBusyMode(null);
    }
  };

  const handleBulkEmit = async () => {
    if (!selectedTpl || recipients.length === 0) return;
    setBusyMode('emit');
    try {
      const items = recipients.slice(0, 80).map((rec) => ({
        subject: `${subject} (${rec.name})`.slice(0, 220),
        recipientName: rec.name,
        recipientRole: rec.role,
        recipientEntity: rec.entity,
        recipientEmail: rec.email,
        commissionId: rec.commissionId || '',
        bodyRendered: renderForRecipient(rec, '{{consecutivo}}'),
      }));
      const res = await apiRequest<{ ok: boolean; created: unknown[] }>(
        '/api/issued-letters/bulk-emit',
        {
          method: 'POST',
          body: {
            templateId: selectedTpl.id,
            templateTitle: selectedTpl.title,
            category: selectedTpl.category,
            items,
          },
        }
      );
      showToast(
        `${res.created.length} oficios emitidos con consecutivo oficial en el Registro`,
        'success'
      );
      onClose();
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'Error al emitir lote de oficios',
        'error'
      );
    } finally {
      setBusyMode(null);
    }
  };

  return (
    <ResponsiveModal
      open={open}
      title="Emisión Masiva y Combinación de Correspondencia"
      subtitle="Genera oficios personalizados por lote para consejeros, comisiones o planillas guardadas"
      maxWidthClass="sm:max-w-xl"
      onClose={onClose}
    >
      <div className="space-y-4 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Plantilla</label>
            <select
              value={selectedTpl?.id || ''}
              onChange={(e) => setTemplateId(e.target.value)}
              className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3"
            >
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Grupo de destinatarios
            </label>
            <select
              value={audience}
              onChange={(e) => setAudience(e.target.value)}
              className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3"
            >
              <option value="todos">Todos los consejeros activos</option>
              <option value="mesa">Solo Mesa Directiva</option>
              {commissions.map((c) => (
                <option key={c.id} value={`comision:${c.id}`}>
                  Comisión: {c.name}
                </option>
              ))}
              {spreadsheets.map((s) => (
                <option key={s.id} value={`sheet:${s.id}`}>
                  Planilla: {s.title}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">Asunto común</label>
          <input
            type="text"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3"
          />
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">
            Contenido / Mensaje ({'{{contenido}}'})
          </label>
          <textarea
            rows={4}
            value={bodyExtra}
            onChange={(e) => setBodyExtra(e.target.value)}
            placeholder="Detalles comunes para todos los oficios generados..."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2"
          />
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
            <Users className="h-4 w-4 text-emerald-700" /> Destinatarios detectados:
          </span>
          <span className="font-mono-num font-bold text-emerald-700 dark:text-emerald-400">
            {recipients.length}
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <select
              value={zipFormat}
              onChange={(e) => setZipFormat(e.target.value as 'pdf' | 'docx')}
              className="min-h-[36px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5"
            >
              <option value="pdf">Paquete .zip (PDF)</option>
              <option value="docx">Paquete .zip (Word .docx)</option>
            </select>
            <button
              type="button"
              disabled={busyMode !== null || recipients.length === 0}
              onClick={() => void handleBulkZip()}
              className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-1.5 font-semibold cursor-pointer disabled:opacity-50"
            >
              <FileArchive className="h-3.5 w-3.5 text-emerald-600" />
              {busyMode === 'zip' ? 'Generando ZIP...' : 'Descargar .zip'}
            </button>
          </div>

          <button
            type="button"
            disabled={busyMode !== null || recipients.length === 0}
            onClick={() => void handleBulkEmit()}
            className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white px-4 py-1.5 font-semibold cursor-pointer disabled:opacity-50"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            {busyMode === 'emit' ? 'Emitiendo...' : 'Emitir consecutivos en lote'}
          </button>
        </div>
      </div>
    </ResponsiveModal>
  );
}
