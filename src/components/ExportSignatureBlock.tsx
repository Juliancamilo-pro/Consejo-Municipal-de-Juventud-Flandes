import React from 'react';
import { AlertTriangle, CheckCircle2, Clock, ShieldAlert, ShieldCheck } from 'lucide-react';
import { mapSignaturesToInstitutionalSlots } from '../lib/actasLogic';
import type { ExportSignatureScope } from '../lib/exportSignatures';
import { formatBogotaDateTime } from '../lib/formatters';
import type {
  ActaSignature,
  Commission,
  PublicCouncilor,
  RoleTerm,
} from '../types/cmj';

function HandwrittenSignatureFlourish({
  seedName,
  forceLightPaper,
}: {
  seedName: string;
  forceLightPaper?: boolean;
}) {
  // Trazo SVG elegante determinista según el nombre del firmante
  let seed = 7;
  for (let i = 0; i < seedName.length; i++) {
    seed = (seed * 31 + seedName.charCodeAt(i)) % 997;
  }
  const y1 = 16 + (seed % 7);
  const y2 = 9 + ((seed * 3) % 8);
  const y3 = 18 + ((seed * 5) % 6);
  const strokeColor = forceLightPaper ? '#065F46' : 'currentColor';

  return (
    <div className="flex flex-col items-center justify-end w-full pb-1">
      <svg
        viewBox="0 0 180 28"
        className={`w-36 h-7 ${forceLightPaper ? 'text-emerald-900' : 'text-emerald-800 dark:text-emerald-300'}`}
        aria-hidden="true"
      >
        <path
          d={`M 10 ${y1} C 32 4, 48 ${y2}, 68 18 C 84 26, 98 6, 118 ${y3} C 134 22, 152 8, 170 15`}
          fill="none"
          stroke={strokeColor}
          strokeWidth="1.7"
          strokeLinecap="round"
        />
        <path
          d="M 16 24 Q 90 20 166 23"
          fill="none"
          stroke={strokeColor}
          strokeWidth="0.9"
          strokeOpacity="0.45"
          strokeLinecap="round"
        />
      </svg>
      <p
        className={`font-serif italic font-semibold text-base leading-tight tracking-tight text-center break-words max-w-full ${
          forceLightPaper ? 'text-slate-900' : 'text-slate-900 dark:text-white'
        }`}
      >
        {seedName}
      </p>
    </div>
  );
}

export function ExportSignatureBlock({
  scope,
  commissionId,
  roleTerms = [],
  publicCouncilors = [],
  commissions = [],
  signatures,
  requiredSignatoryRoles,
  title = 'Firmas Institucionales',
  forceLightPaper = false,
  className = '',
}: {
  scope?: ExportSignatureScope;
  commissionId?: string;
  roleTerms?: RoleTerm[];
  publicCouncilors?: PublicCouncilor[];
  commissions?: Commission[];
  signatures?: ActaSignature[];
  requiredSignatoryRoles?: string[];
  title?: string;
  forceLightPaper?: boolean;
  className?: string;
}) {
  const resolvedScope: ExportSignatureScope = scope || (commissionId ? 'commission' : 'cmj');
  const summary = mapSignaturesToInstitutionalSlots({
    scope: resolvedScope,
    commissionId,
    requiredSignatoryRoles,
    signatures: signatures || [],
    roleTerms,
    publicCouncilors,
    commissions,
  });

  const gridColsCls =
    summary.slots.length <= 2
      ? 'grid-cols-1 sm:grid-cols-2 print:grid-cols-2'
      : 'grid-cols-1 sm:grid-cols-3 print:grid-cols-3';

  const containerBorder = forceLightPaper
    ? 'border-slate-200'
    : 'border-slate-200 dark:border-slate-800';
  const headerText = forceLightPaper
    ? 'text-emerald-900'
    : 'text-emerald-800 dark:text-emerald-400';
  const titleText = forceLightPaper
    ? 'text-slate-900'
    : 'text-slate-900 dark:text-slate-100';
  const subText = forceLightPaper
    ? 'text-slate-700'
    : 'text-slate-700 dark:text-slate-300';
  const mutedText = forceLightPaper
    ? 'text-slate-600'
    : 'text-slate-600 dark:text-slate-400';

  const hasSignaturesContext = Array.isArray(signatures);

  return (
    <section
      className={`cmj-signature-block pt-6 border-t ${containerBorder} print:border-slate-300 space-y-4 ${className}`}
    >
      <div className="flex flex-col items-center text-center gap-2.5">
        <div className="space-y-0.5">
          <p className={`text-xs font-extrabold uppercase tracking-wider ${headerText}`}>
            {title}
          </p>
          {hasSignaturesContext && (
            <p className={`text-xs font-semibold tabular-nums ${mutedText}`}>
              {summary.completedCount} de {summary.requiredCount} firmas completadas
            </p>
          )}
        </div>

        {hasSignaturesContext && (
          <div className="flex items-center justify-center gap-2.5">
            {summary.isFullySigned ? (
              <span
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1 text-xs font-bold ${
                  forceLightPaper
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                    : 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                }`}
              >
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                Firmada completamente
              </span>
            ) : (
              <div className="flex items-center gap-2 min-w-[180px]">
                <div
                  className={`h-2 flex-1 rounded-full overflow-hidden ${
                    forceLightPaper ? 'bg-slate-200' : 'bg-slate-200 dark:bg-slate-800'
                  }`}
                >
                  <div
                    className="h-full rounded-full bg-emerald-600 transition-all duration-300"
                    style={{ width: `${summary.percent}%` }}
                  />
                </div>
                <span className={`font-mono-num text-[11px] font-bold ${headerText}`}>
                  {summary.percent}%
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      <div className={`grid ${gridColsCls} gap-4 sm:gap-6 print:gap-5 text-center`}>
        {summary.slots.map((slot) => {
          const isSigned = slot.status === 'firmado';
          const isRejected = slot.status === 'rechazado';
          const cardCls = isSigned
            ? forceLightPaper
              ? 'border-emerald-300 bg-emerald-50/40'
              : 'border-emerald-300 dark:border-emerald-800/70 bg-emerald-50/40 dark:bg-emerald-950/20'
            : isRejected
              ? forceLightPaper
                ? 'border-rose-300 bg-rose-50/50'
                : 'border-rose-300 dark:border-rose-800/70 bg-rose-50/50 dark:bg-rose-950/20'
              : forceLightPaper
                ? 'border-slate-200 bg-slate-50/60'
                : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/50';

          return (
            <div
              key={slot.key}
              className={`rounded-2xl border p-4 flex flex-col items-center justify-between min-h-[168px] ${cardCls}`}
            >
              {/* Estado superior */}
              <div className="w-full flex items-center justify-between gap-2 text-[10px] font-bold">
                {isSigned ? (
                  <span
                    className={`inline-flex items-center gap-1 ${
                      forceLightPaper ? 'text-emerald-800' : 'text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                    Firmado digitalmente
                  </span>
                ) : isRejected ? (
                  <span
                    className={`inline-flex items-center gap-1 ${
                      forceLightPaper ? 'text-rose-800' : 'text-rose-700 dark:text-rose-400'
                    }`}
                  >
                    <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                    Rechazado / Observado
                  </span>
                ) : (
                  <span
                    className={`inline-flex items-center gap-1.5 ${
                      forceLightPaper ? 'text-slate-700' : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Clock className="h-3 w-3 shrink-0" />
                    Pendiente
                  </span>
                )}

                {isSigned && slot.hash && (
                  <span className={`font-mono-num ${mutedText}`}>
                    Sello: {slot.hash.slice(0, 8)}
                  </span>
                )}
              </div>

              {/* Zona de firma visual */}
              <div className="w-full flex-1 flex flex-col items-center justify-end py-2">
                {isSigned ? (
                  <HandwrittenSignatureFlourish
                    seedName={slot.signedByName}
                    forceLightPaper={forceLightPaper}
                  />
                ) : isRejected ? (
                  <div className="px-2 py-2 text-center space-y-1">
                    <p
                      className={`text-xs font-bold ${
                        forceLightPaper ? 'text-rose-900' : 'text-rose-800 dark:text-rose-300'
                      }`}
                    >
                      {slot.signedByName}
                    </p>
                    {slot.observation && (
                      <p
                        className={`text-[11px] leading-snug line-clamp-2 ${
                          forceLightPaper ? 'text-rose-800' : 'text-rose-700 dark:text-rose-300'
                        }`}
                      >
                        “{slot.observation}”
                      </p>
                    )}
                  </div>
                ) : (
                  <p className={`text-[11px] italic pb-2 ${mutedText}`}>
                    {slot.holderAssigned
                      ? 'Esperando firma digital del titular'
                      : 'Cargo sin titular activo asignado'}
                  </p>
                )}
              </div>

              {/* Línea e identificación del cargo */}
              <div
                className={`w-full pt-2 ${
                  isSigned
                    ? 'border-t-2 border-emerald-700'
                    : isRejected
                      ? 'border-t-2 border-rose-500'
                      : forceLightPaper
                        ? 'border-t-2 border-dashed border-slate-400'
                        : 'border-t-2 border-dashed border-slate-400 dark:border-slate-600'
                }`}
              >
                <p className={`text-xs font-extrabold ${titleText}`}>{slot.signatureTitle}</p>
                {isSigned ? (
                  <>
                    <p className={`mt-0.5 text-[11px] font-semibold ${subText}`}>
                      {slot.signedByName}
                    </p>
                    <p className={`font-mono-num text-[10px] ${mutedText}`}>
                      {formatBogotaDateTime(slot.signedAt)}
                    </p>
                  </>
                ) : slot.holderAssigned ? (
                  <p className={`mt-0.5 text-[11px] font-medium ${subText}`}>
                    {slot.assignedHolderName}
                  </p>
                ) : (
                  <p
                    className={`mt-0.5 text-[10px] font-semibold inline-flex items-center gap-1 ${
                      forceLightPaper ? 'text-amber-800' : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    <AlertTriangle className="h-3 w-3 shrink-0" />
                    Sin cargo asignado en Mesa
                  </p>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {summary.unmatchedSignatures.length > 0 && (
        <div
          className={`rounded-xl border px-3.5 py-2.5 text-xs flex items-start gap-2 ${
            forceLightPaper
              ? 'border-amber-300 bg-amber-50 text-amber-900'
              : 'border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200'
          }`}
        >
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
          <div className="space-y-1">
            <p className="font-bold">
              Firmas registradas de usuarios sin cargo directivo en esta plantilla:
            </p>
            <div className="flex flex-wrap gap-2">
              {summary.unmatchedSignatures.map((sig, idx) => (
                <span key={`${sig.uid}-${idx}`} className="font-mono-num text-[11px]">
                  {sig.name} ({sig.roleLabel || 'Sin cargo asignado'}) · Sello {sig.hash}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

export default ExportSignatureBlock;
