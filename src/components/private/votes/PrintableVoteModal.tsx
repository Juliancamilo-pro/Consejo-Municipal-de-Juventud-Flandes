import React from 'react';
import { X } from 'lucide-react';
import type { Commission, CouncilVote, PublicCouncilor, RoleTerm } from '../../../types/cmj';
import { BrandLogo } from '../../BrandLogo';
import { ExportSignatureBlock } from '../../ExportSignatureBlock';
import { ExportMenu } from '../../export/ExportMenu';
import { MAJORITY_LABELS, MODE_LABELS, VOTE_SCOPE_LABELS, VOTE_STATUS_META } from './voteShared';

export function PrintableVoteModal({
  vote,
  publicCouncilors,
  commissions = [],
  roleTerms = [],
  onClose,
}: {
  vote: CouncilVote | null;
  publicCouncilors: PublicCouncilor[];
  commissions?: Commission[];
  roleTerms?: RoleTerm[];
  onClose: () => void;
}) {
  if (!vote) return null;
  const statusMeta = VOTE_STATUS_META[vote.status] || VOTE_STATUS_META.cerrada;
  const resolvedScope =
    vote.voteScope || (vote.kind === 'eleccion_cargo' ? 'eleccion_cargo' : 'plenaria');
  const scopeLabel = VOTE_SCOPE_LABELS[resolvedScope];
  const commName = vote.commissionId
    ? commissions.find((c) => c.id === vote.commissionId)?.name
    : undefined;

  return (
    <div className="fixed inset-0 z-[85] bg-slate-950/80 p-0 sm:p-4 overflow-y-auto flex items-stretch sm:items-center justify-center print:static print:bg-white print:p-0 print:block">
      <div className="w-full max-w-2xl bg-white text-slate-900 rounded-none sm:rounded-2xl max-h-[100dvh] sm:max-h-[90dvh] overflow-y-auto p-4 sm:p-8 pb-safe-bottom space-y-5 shadow-2xl my-0 sm:my-auto print:shadow-none print:max-w-none print:max-h-none print:p-2">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-300 pb-4">
          <div className="flex items-center gap-3">
            <BrandLogo size="md" />
            <div>
              <p className="text-xs font-bold uppercase text-emerald-700">
                Acta de Escrutinio Oficial · CMJ Flandes, Tolima
              </p>
              <h2 className="mt-1 text-xl font-extrabold">{vote.title}</h2>
              <p className="text-xs text-slate-600">
                Ámbito: {scopeLabel}
                {commName ? ` (${commName})` : ''} · Estado: {statusMeta.label} · Modalidad:{' '}
                {MODE_LABELS[vote.voteMode || 'nominal']} · Regla:{' '}
                {MAJORITY_LABELS[vote.majorityType || 'simple']} · Participantes:{' '}
                {vote.voterUids.length}
              </p>
              {vote.kind === 'eleccion_cargo' && vote.targetRole && (
                <p className="text-xs font-semibold text-emerald-800 mt-0.5">
                  Elección de cargo: {vote.targetRole}
                  {vote.winnerName ? ` · Electo(a): ${vote.winnerName}` : ''}
                </p>
              )}
            </div>
          </div>
          <div className="flex gap-2 no-print">
            <ExportMenu
              compact
              label="PDF / Imprimir"
              formats={['pdf', 'print']}
              allowColumnPicker={false}
              getOptions={() => ({
                fileType: 'Escrutinio',
                fileDetail: vote.title.slice(0, 24),
                reportTitle: `Acta de Escrutinio — ${vote.title}`,
                subtitle: `${scopeLabel}${commName ? ` (${commName})` : ''} · ${statusMeta.label}`,
                moduleName: 'Votaciones de Plenaria',
                signatures: {
                  scope: vote.commissionId ? 'commission' : 'cmj',
                  commissionId: vote.commissionId,
                  roleTerms,
                  publicCouncilors,
                  commissions,
                },
                kpis: [
                  { label: 'Ámbito', value: scopeLabel },
                  { label: 'Modalidad', value: MODE_LABELS[vote.voteMode || 'nominal'] },
                  { label: 'Mayoría', value: MAJORITY_LABELS[vote.majorityType || 'simple'] },
                  { label: 'Participantes', value: vote.voterUids.length },
                ],
                columns: [
                  { key: 'opcion', header: 'Opción / Candidatura', type: 'text', minWidth: 28 },
                  { key: 'votos', header: 'Votos', type: 'integer', minWidth: 10 },
                  { key: 'porcentaje', header: '%', type: 'text', minWidth: 10 },
                ],
                rows: vote.options.map((opt) => {
                  const cnt = vote.tallies?.[opt] || 0;
                  const pct = vote.voterUids.length
                    ? Math.round((cnt / vote.voterUids.length) * 100)
                    : 0;
                  return { opcion: opt, votos: cnt, porcentaje: `${pct}%` };
                }),
                sections: [
                  ...(vote.resultSummary
                    ? [{ heading: 'Dictamen Oficial', body: vote.resultSummary }]
                    : []),
                  ...(vote.voteMode !== 'secreto' &&
                  vote.nominalBallots &&
                  Object.keys(vote.nominalBallots).length > 0
                    ? [
                        {
                          heading: 'Voto Nominal Individual',
                          body: Object.entries(vote.nominalBallots)
                            .map(([vUid, ch]) => {
                              const c = publicCouncilors.find((u) => u.uid === vUid);
                              return `• ${c?.fullName || 'Consejero'} (${c?.roleLabel || 'Consejero'}): ${ch}`;
                            })
                            .join('\n'),
                        },
                      ]
                    : []),
                ],
              })}
            />
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar acta de escrutinio"
              className="min-h-[44px] min-w-[44px] sm:min-h-[38px] sm:min-w-[38px] flex items-center justify-center rounded-xl bg-slate-200 p-2 text-slate-700 cursor-pointer shrink-0"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {vote.resultSummary && (
          <div className="rounded-xl border border-slate-300 bg-slate-50 p-3 text-xs font-bold">
            Dictamen: {vote.resultSummary}
          </div>
        )}

        <div className="overflow-x-auto -mx-1 px-1 sm:mx-0 sm:px-0">
          <table className="w-full min-w-[360px] text-xs border border-slate-300">
            <thead>
              <tr className="bg-slate-100">
                <th className="border border-slate-300 p-2 text-left">Opción</th>
                <th className="border border-slate-300 p-2 text-right">Votos</th>
                <th className="border border-slate-300 p-2 text-right">%</th>
              </tr>
            </thead>
            <tbody>
              {vote.options.map((opt) => {
                const cnt = vote.tallies?.[opt] || 0;
                const pct = vote.voterUids.length
                  ? Math.round((cnt / vote.voterUids.length) * 100)
                  : 0;
                return (
                  <tr key={opt}>
                    <td className="border border-slate-300 p-2 font-semibold">{opt}</td>
                    <td className="border border-slate-300 p-2 text-right font-mono-num">{cnt}</td>
                    <td className="border border-slate-300 p-2 text-right font-mono-num">{pct}%</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {vote.voteMode !== 'secreto' &&
          vote.nominalBallots &&
          Object.keys(vote.nominalBallots).length > 0 && (
            <div>
              <h3 className="text-xs font-bold uppercase mb-1.5">Voto Nominal Individual</h3>
              <div className="overflow-x-auto -mx-1 px-1 sm:mx-0 sm:px-0">
                <table className="w-full min-w-[420px] text-xs border border-slate-300">
                  <thead>
                    <tr className="bg-slate-100">
                      <th className="border border-slate-300 p-2 text-left">Consejero(a)</th>
                      <th className="border border-slate-300 p-2 text-left">Cargo</th>
                      <th className="border border-slate-300 p-2 text-left">Decisión</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(vote.nominalBallots).map(([vUid, choice]) => {
                      const c = publicCouncilors.find((u) => u.uid === vUid);
                      return (
                        <tr key={vUid}>
                          <td className="border border-slate-300 p-2">
                            {c?.fullName || 'Consejero'}
                          </td>
                          <td className="border border-slate-300 p-2">
                            {c?.roleLabel || 'Consejero'}
                          </td>
                          <td className="border border-slate-300 p-2 font-semibold">{choice}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        <ExportSignatureBlock
          scope={vote.commissionId ? 'commission' : 'cmj'}
          commissionId={vote.commissionId}
          roleTerms={roleTerms}
          publicCouncilors={publicCouncilors}
          commissions={commissions}
        />
      </div>
    </div>
  );
}
