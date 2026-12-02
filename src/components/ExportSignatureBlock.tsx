import React from 'react';
import {
  resolveExportSignatories,
  type ExportSignatureScope,
} from '../lib/exportSignatures';
import type { Commission, PublicCouncilor, RoleTerm } from '../types/cmj';

export function ExportSignatureBlock({
  scope,
  commissionId,
  roleTerms = [],
  publicCouncilors = [],
  commissions = [],
  title = 'Firmas Institucionales',
  className = '',
}: {
  scope?: ExportSignatureScope;
  commissionId?: string;
  roleTerms?: RoleTerm[];
  publicCouncilors?: PublicCouncilor[];
  commissions?: Commission[];
  title?: string;
  className?: string;
}) {
  const resolvedScope: ExportSignatureScope = scope || (commissionId ? 'commission' : 'cmj');
  const signatories = resolveExportSignatories({
    scope: resolvedScope,
    commissionId,
    roleTerms,
    publicCouncilors,
    commissions,
    title,
  });

  const gridColsCls =
    resolvedScope === 'commission'
      ? 'grid-cols-1 sm:grid-cols-2 print:grid-cols-2'
      : 'grid-cols-1 sm:grid-cols-3 print:grid-cols-3';

  return (
    <section
      className={`cmj-signature-block pt-6 border-t border-slate-200 dark:border-slate-800 print:border-slate-300 space-y-4 ${className}`}
    >
      <p className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-800 dark:text-emerald-400 print:text-emerald-900">
        {title}
      </p>
      <div className={`grid ${gridColsCls} gap-6 sm:gap-8 print:gap-6 text-center`}>
        {signatories.map((sig) => (
          <div key={sig.key} className="pt-12 flex flex-col items-center justify-end">
            <div className="w-full border-t border-slate-700 dark:border-slate-500 print:border-slate-800 pt-2">
              <p className="text-xs font-bold text-slate-900 dark:text-slate-100 print:text-slate-950">
                {sig.signatureLabel}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400 print:text-slate-700 min-h-[1rem]">
                {sig.fullName || '\u00A0'}
              </p>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

export default ExportSignatureBlock;
