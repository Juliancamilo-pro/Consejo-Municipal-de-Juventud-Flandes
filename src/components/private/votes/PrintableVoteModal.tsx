import React from 'react';
import { X } from 'lucide-react';
import { BLANK_VOTE_OPTION, formatBogotaDate } from '../../../lib/roleTerms';
import {
  BOARD_ELECTION_ROLES,
  type Commission,
  type CouncilVote,
  type PublicCouncilor,
  type RoleTerm,
} from '../../../types/cmj';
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
  const isBoard = vote.kind === 'eleccion_mesa_directiva';
  const resolvedScope =
    vote.voteScope ||
    (isBoard ? 'mesa_directiva' : vote.kind === 'eleccion_cargo' ? 'eleccion_cargo' : 'plenaria');
  const scopeLabel = VOTE_SCOPE_LABELS[resolvedScope];
  const commName = vote.commissionId
    ? commissions.find((c) => c.id === vote.commissionId)?.name
    : undefined;
  const quorumReq = Math.max(1, vote.quorumRequired || 1);
  const quorumMet = vote.voterUids.length >= quorumReq;
  const termPeriodLabel =
    isBoard && vote.termStartDate && vote.termEndDate
      ? `${formatBogotaDate(vote.termStartDate)} – ${formatBogotaDate(vote.termEndDate)}`
      : isBoard
        ? '1 ene 2027 – 31 dic 2027'
        : '';

  const pdfRows = isBoard
    ? (vote.boardPositions || []).flatMap((pos) => {
        const opts = [...pos.candidates.map((c) => c.fullName), BLANK_VOTE_OPTION];
        return opts.map((opt) => {
          const cnt = vote.boardTallies?.[pos.role]?.[opt] || 0;
          const pct = vote.voterUids.length ? Math.round((cnt / vote.voterUids.length) * 100) : 0;
          return { cargo: pos.role, opcion: opt, votos: cnt, porcentaje: `${pct}%` };
        });
      })
    : vote.options.map((opt) => {
        const cnt = vote.tallies?.[opt] || 0;
        const pct = vote.voterUids.length ? Math.round((cnt / vote.voterUids.length) * 100) : 0;
        return { opcion: opt, votos: cnt, porcentaje: `${pct}%` };
      });

  return (
    <div className="fixed inset-0 z-[85] bg-slate-950/80 p-0 sm:p-4 overflow-y-auto flex items-stretch sm:items-center justify-center print:static print:bg-white print:p-0 print:block">
      <div className="w-full max-w-2xl bg-white text-slate-900 rounded-none sm:rounded-2xl max-h-[100dvh] sm:max-h-[90dvh] overflow-y-auto p-4 sm:p-8 pb-safe-bottom space-y-5 shadow-2xl my-0 sm:my-auto print:shadow-none print:max-w-none print:max-h-none print:p-2">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-300 pb-4">
          <div className="flex items-center gap-3">
            <BrandLogo variant="portal" size="md" className="cmj-print-logo shrink-0" />
            <div>
              <p className="text-xs font-bold uppercase text-emerald-700">
                Acta de Escrutinio Oficial · CMJ Flandes, Tolima
              </p>
              <h2 className="mt-1 text-xl font-extrabold">{vote.title}</h2>
              <p className="text-xs text-slate-600">
                Ámbito: {scopeLabel}
                {commName ? ` (${commName})` : ''} · Estado: {statusMeta.label} · Modalidad:{' '}
                {MODE_LABELS[vote.voteMode || 'nominal']} · Regla:{' '}
                {MAJORITY_LABELS[vote.majorityType || 'simple']} · Quórum:{' '}
                {vote.voterUids.length}/{quorumReq} ({quorumMet ? 'Cumplido' : 'Insuficiente'})
              </p>
              {isBoard && termPeriodLabel && (
                <p className="text-xs font-semibold text-emerald-800 mt-0.5">
                  Periodo institucional de Mesa Directiva (1 año): {termPeriodLabel}
                </p>
              )}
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
                subtitle: `${scopeLabel}${commName ? ` (${commName})` : ''} · ${statusMeta.label}${termPeriodLabel ? ` · Periodo ${termPeriodLabel}` : ''}`,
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
                  { label: 'Quórum', value: `${vote.voterUids.length}/${quorumReq} (${quorumMet ? 'OK' : 'Pend.'})` },
                  { label: 'Participantes', value: vote.voterUids.length },
                ],
                columns: isBoard
                  ? [
                      { key: 'cargo', header: 'Cargo', type: 'text', minWidth: 16 },
                      { key: 'opcion', header: 'Opción / Candidatura', type: 'text', minWidth: 24 },
                      { key: 'votos', header: 'Votos', type: 'integer', minWidth: 10 },
                      { key: 'porcentaje', header: '%', type: 'text', minWidth: 10 },
                    ]
                  : [
                      { key: 'opcion', header: 'Opción / Candidatura', type: 'text', minWidth: 28 },
                      { key: 'votos', header: 'Votos', type: 'integer', minWidth: 10 },
                      { key: 'porcentaje', header: '%', type: 'text', minWidth: 10 },
                    ],
                rows: pdfRows,
                sections: [
                  ...(termPeriodLabel
                    ? [{ heading: 'Mandato de Mesa Directiva (1 año)', body: `Vigencia automática: ${termPeriodLabel}` }]
                    : []),
                  ...(vote.resultSummary
                    ? [{ heading: 'Dictamen Oficial', body: vote.resultSummary }]
                    : []),
                  ...(isBoard &&
                  vote.voteMode !== 'secreto' &&
                  vote.boardNominalBallots &&
                  Object.keys(vote.boardNominalBallots).length > 0
                    ? [
                        {
                          heading: 'Tarjetones Nominales Individuales',
                          body: Object.entries(vote.boardNominalBallots)
                            .map(([vUid, sel]) => {
                              const c = publicCouncilors.find((u) => u.uid === vUid);
                              const picks = BOARD_ELECTION_ROLES.map(
                                (r) => `${r}: ${sel?.[r] || '—'}`
                              ).join(' · ');
                              return `• ${c?.fullName || 'Consejero'}: ${picks}`;
                            })
                            .join('\n'),
                        },
                      ]
                    : !isBoard &&
                        vote.voteMode !== 'secreto' &&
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

        {isBoard ? (
          <div className="space-y-3">
            {(vote.boardPositions || []).map((pos) => {
              const opts = [...pos.candidates.map((c) => c.fullName), BLANK_VOTE_OPTION];
              return (
                <div key={pos.role} className="space-y-1">
                  <h3 className="text-xs font-extrabold uppercase text-emerald-800">
                    {pos.role} {pos.winnerName ? `— Electo(a): ${pos.winnerName}` : ''}
                  </h3>
                  <div className="cmj-table-wrap">
                    <table className="cmj-table min-w-[360px] text-xs border border-slate-300">
                      <thead>
                        <tr className="bg-slate-100">
                          <th className="border border-slate-300 text-left">Candidatura / Opción</th>
                          <th className="border border-slate-300 text-right">Votos</th>
                          <th className="border border-slate-300 text-right">%</th>
                        </tr>
                      </thead>
                      <tbody>
                        {opts.map((opt) => {
                          const cnt = vote.boardTallies?.[pos.role]?.[opt] || 0;
                          const pct = vote.voterUids.length
                            ? Math.round((cnt / vote.voterUids.length) * 100)
                            : 0;
                          return (
                            <tr key={opt}>
                              <td className="border border-slate-300 font-semibold">{opt}</td>
                              <td className="border border-slate-300 text-right font-mono-num">
                                {cnt}
                              </td>
                              <td className="border border-slate-300 text-right font-mono-num">
                                {pct}%
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="cmj-table-wrap">
            <table className="cmj-table min-w-[360px] text-xs border border-slate-300">
              <thead>
                <tr className="bg-slate-100">
                  <th className="border border-slate-300 text-left">Opción</th>
                  <th className="border border-slate-300 text-right">Votos</th>
                  <th className="border border-slate-300 text-right">%</th>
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
                      <td className="border border-slate-300 font-semibold">{opt}</td>
                      <td className="border border-slate-300 text-right font-mono-num">{cnt}</td>
                      <td className="border border-slate-300 text-right font-mono-num">{pct}%</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {isBoard &&
          vote.voteMode !== 'secreto' &&
          vote.boardNominalBallots &&
          Object.keys(vote.boardNominalBallots).length > 0 && (
            <div>
              <h3 className="text-xs font-bold uppercase mb-1.5">Tarjetones Nominales</h3>
              <div className="cmj-table-wrap">
                <table className="cmj-table min-w-[460px] text-xs border border-slate-300">
                  <thead>
                    <tr className="bg-slate-100">
                      <th className="border border-slate-300 text-left">Consejero(a)</th>
                      <th className="border border-slate-300 text-left">Presidente</th>
                      <th className="border border-slate-300 text-left">Vicepresidente</th>
                      <th className="border border-slate-300 text-left">Secretario</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(vote.boardNominalBallots).map(([vUid, sel]) => {
                      const c = publicCouncilors.find((u) => u.uid === vUid);
                      return (
                        <tr key={vUid}>
                          <td className="border border-slate-300">
                            {c?.fullName || 'Consejero'}
                          </td>
                          <td className="border border-slate-300 font-semibold">
                            {sel?.Presidente || '—'}
                          </td>
                          <td className="border border-slate-300 font-semibold">
                            {sel?.Vicepresidente || '—'}
                          </td>
                          <td className="border border-slate-300 font-semibold">
                            {sel?.Secretario || '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

        {!isBoard &&
          vote.voteMode !== 'secreto' &&
          vote.nominalBallots &&
          Object.keys(vote.nominalBallots).length > 0 && (
            <div>
              <h3 className="text-xs font-bold uppercase mb-1.5">Voto Nominal Individual</h3>
              <div className="cmj-table-wrap">
                <table className="cmj-table min-w-[420px] text-xs border border-slate-300">
                  <thead>
                    <tr className="bg-slate-100">
                      <th className="border border-slate-300 text-left">Consejero(a)</th>
                      <th className="border border-slate-300 text-left">Cargo</th>
                      <th className="border border-slate-300 text-left">Decisión</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(vote.nominalBallots).map(([vUid, choice]) => {
                      const c = publicCouncilors.find((u) => u.uid === vUid);
                      return (
                        <tr key={vUid}>
                          <td className="border border-slate-300">
                            {c?.fullName || 'Consejero'}
                          </td>
                          <td className="border border-slate-300">
                            {c?.roleLabel || 'Consejero'}
                          </td>
                          <td className="border border-slate-300 font-semibold">{choice}</td>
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
