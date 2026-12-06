import type {
  ActaAgendaItem,
  ActaAttendanceDetailStatus,
  ActaClosingChecklist,
  ActaIntervention,
  ActaManualAttendee,
  ActaOriginalFormatBackup,
  ActaPropositionItem,
  ActaSignature,
  ActaSignatureStatus,
  ActaStructuredData,
  AttendanceRecord,
  Commission,
  Commitment,
  CouncilSession,
  CouncilVote,
  MajorityType,
  PortalActa,
  PublicCouncilor,
  RoleTerm,
} from '../types/cmj.ts';
import { getEffectiveAttendanceMap } from './attendanceUtils.ts';

export type InstitutionalSlotKey =
  | 'presidente'
  | 'vicepresidente'
  | 'secretario'
  | 'coordinador'
  | 'representante_legal';

export interface InstitutionalSignatureSlot {
  key: InstitutionalSlotKey;
  roleLabel: string;
  signatureTitle: string;
  assignedHolderName: string;
  holderAssigned: boolean;
  status: ActaSignatureStatus;
  signedByName: string;
  signedByRole: string;
  signedAt: string;
  hash: string;
  observation?: string;
}

export interface SignatureCompletionSummary {
  slots: InstitutionalSignatureSlot[];
  unmatchedSignatures: ActaSignature[];
  completedCount: number;
  rejectedCount: number;
  requiredCount: number;
  percent: number;
  isFullySigned: boolean;
}

export function normalizeRoleSlotKey(rawRole?: string): InstitutionalSlotKey | null {
  const r = String(rawRole || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (!r) return null;
  if (r.includes('vicepresident')) return 'vicepresidente';
  if (r.includes('representante legal')) return 'representante_legal';
  if (r.includes('president')) return 'presidente';
  if (r.includes('secretari')) return 'secretario';
  if (r.includes('coordinador')) return 'coordinador';
  return null;
}

const KNOWN_FEMALE_NAMES = new Set([
  'adriana', 'alejandra', 'amparo', 'ana', 'andrea', 'angela', 'angie', 'antonia',
  'aracelly', 'beatriz', 'betsy', 'camila', 'carolina', 'carmen', 'catalina', 'clara',
  'claudia', 'consuelo', 'daniela', 'danna', 'dayana', 'diana', 'elena', 'erika',
  'estefania', 'evelyn', 'fernanda', 'gabriela', 'gina', 'gloria', 'ingrid', 'isabela',
  'isabella', 'jenny', 'jessica', 'johana', 'johanna', 'juana', 'juliana', 'karen',
  'karol', 'katerin', 'katherine', 'kelly', 'lady', 'laura', 'leidy', 'lina', 'lizeth',
  'lorena', 'lucia', 'luisa', 'manuela', 'maria', 'mariana', 'marisol', 'martha',
  'michelle', 'milena', 'monica', 'natalia', 'nicol', 'nicolle', 'olga', 'paola',
  'patricia', 'paula', 'pilar', 'rocio', 'rosa', 'salome', 'sandra', 'sara', 'sharick',
  'silvia', 'sofia', 'tatiana', 'valentina', 'valeria', 'vanesa', 'vanessa', 'victoria',
  'viviana', 'wendy', 'ximena', 'yesenia', 'yesica', 'yuliana', 'yulieth', 'yuri', 'zulma',
]);

function isLikelyFeminine(fullName?: string, cargoDeclarado?: string): boolean {
  const cargo = String(cargoDeclarado || '').toLowerCase();
  if (/presidenta|vicepresidenta|secretaria|coordinadora/.test(cargo)) return true;
  if (/presidente|vicepresidente|secretario|coordinador/.test(cargo)) return false;
  const first = String(fullName || '')
    .trim()
    .split(/\s+/)[0]
    ?.toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (!first) return false;
  if (KNOWN_FEMALE_NAMES.has(first)) return true;
  return first.endsWith('a') && first.length >= 3 && !['joshua', 'luca', 'nicola', 'noah'].includes(first);
}

function findRoleHolder(
  slotKey: InstitutionalSlotKey,
  opts: {
    commissionId?: string;
    roleTerms?: RoleTerm[];
    publicCouncilors?: PublicCouncilor[];
    commissions?: Commission[];
  }
): { fullName: string; cargoDeclarado?: string } {
  const terms = opts.roleTerms || [];
  const councilors = opts.publicCouncilors || [];
  const commissions = opts.commissions || [];

  if (slotKey === 'coordinador') {
    const comm = opts.commissionId
      ? commissions.find((c) => c.id === opts.commissionId)
      : undefined;
    if (comm?.coordinatorUid) {
      const c = councilors.find((x) => x.uid === comm.coordinatorUid && x.active);
      if (c) return { fullName: c.fullName, cargoDeclarado: c.cargoDeclarado };
    }
    const term = terms.find(
      (t) =>
        t.status === 'vigente' &&
        t.roleLabel === 'Coordinador de Comisión' &&
        (!opts.commissionId || t.commissionId === opts.commissionId)
    );
    if (term?.councilorName) {
      const c = councilors.find((x) => x.uid === term.councilorUid);
      return { fullName: term.councilorName, cargoDeclarado: c?.cargoDeclarado };
    }
    if (comm?.coordinatorName && !/por asignar/i.test(comm.coordinatorName)) {
      const c = councilors.find(
        (x) => x.fullName.trim().toLowerCase() === comm.coordinatorName.trim().toLowerCase()
      );
      return { fullName: comm.coordinatorName, cargoDeclarado: c?.cargoDeclarado };
    }
    return { fullName: '' };
  }

  const targetRole =
    slotKey === 'vicepresidente'
      ? 'Vicepresidente'
      : slotKey === 'secretario'
      ? 'Secretario'
      : 'Presidente';

  const activeTerm = terms.find((t) => t.status === 'vigente' && t.roleLabel === targetRole);
  if (activeTerm?.councilorName) {
    const c = councilors.find((x) => x.uid === activeTerm.councilorUid);
    return { fullName: activeTerm.councilorName, cargoDeclarado: c?.cargoDeclarado };
  }

  const activeCouncilor = councilors.find((c) => c.active && c.roleLabel === targetRole);
  if (activeCouncilor?.fullName) {
    return { fullName: activeCouncilor.fullName, cargoDeclarado: activeCouncilor.cargoDeclarado };
  }

  return { fullName: '' };
}

function getSlotTitle(
  slotKey: InstitutionalSlotKey,
  holderName?: string,
  cargoDeclarado?: string
): { roleLabel: string; signatureTitle: string } {
  const fem = isLikelyFeminine(holderName, cargoDeclarado);
  switch (slotKey) {
    case 'presidente':
      return {
        roleLabel: fem ? 'Presidenta' : 'Presidente',
        signatureTitle: fem ? 'Firma de la Presidenta' : 'Firma del Presidente',
      };
    case 'vicepresidente':
      return {
        roleLabel: fem ? 'Vicepresidenta' : 'Vicepresidente',
        signatureTitle: fem ? 'Firma de la Vicepresidenta' : 'Firma del Vicepresidente',
      };
    case 'secretario':
      return {
        roleLabel: fem ? 'Secretaria General' : 'Secretario General',
        signatureTitle: fem ? 'Firma de la Secretaria' : 'Firma del Secretario',
      };
    case 'coordinador':
      return {
        roleLabel: fem ? 'Coordinadora de Comisión' : 'Coordinador de Comisión',
        signatureTitle: fem ? 'Firma de la Coordinadora' : 'Firma del Coordinador',
      };
    case 'representante_legal':
      return {
        roleLabel: 'Representante Legal (Presidencia)',
        signatureTitle: 'Firma del Representante Legal',
      };
  }
}

/**
 * Mapea firmas digitales por CARGO institucional (Presidente, Vicepresidente, Secretario,
 * Coordinador de Comisión, etc.), nunca por orden de llegada.
 */
export function mapSignaturesToInstitutionalSlots(params: {
  scope?: 'cmj' | 'commission';
  commissionId?: string;
  requiredSignatoryRoles?: string[];
  signatures?: ActaSignature[];
  roleTerms?: RoleTerm[];
  publicCouncilors?: PublicCouncilor[];
  commissions?: Commission[];
}): SignatureCompletionSummary {
  const scope = params.scope || (params.commissionId ? 'commission' : 'cmj');
  const signatures = params.signatures || [];

  let slotKeys: InstitutionalSlotKey[];
  if (scope === 'commission') {
    slotKeys = ['coordinador', 'representante_legal'];
  } else {
    const fromRequired = (params.requiredSignatoryRoles || [])
      .map((r) => normalizeRoleSlotKey(r))
      .filter((k): k is InstitutionalSlotKey => Boolean(k));
    if (fromRequired.length > 0) {
      // Siempre mostrar la terna institucional si hay Presidente/Secretario, o respetar lista deduplicada
      const unique = Array.from(new Set(fromRequired));
      slotKeys =
        unique.length <= 2 &&
        unique.includes('presidente') &&
        unique.includes('secretario') &&
        !unique.includes('vicepresidente')
          ? ['presidente', 'vicepresidente', 'secretario']
          : unique;
    } else {
      slotKeys = ['presidente', 'vicepresidente', 'secretario'];
    }
  }

  // Indexar firmas digitales por slotKey normalizado (si hay más de una por el mismo cargo, priorizar firmada más reciente)
  const signatureBySlot = new Map<InstitutionalSlotKey, ActaSignature>();
  const unmatchedSignatures: ActaSignature[] = [];

  for (const sig of signatures) {
    let slotKey = normalizeRoleSlotKey(sig.roleLabel);
    if (scope === 'commission' && slotKey === 'presidente') {
      slotKey = 'representante_legal';
    }
    if (!slotKey || !slotKeys.includes(slotKey)) {
      unmatchedSignatures.push(sig);
      continue;
    }
    const existing = signatureBySlot.get(slotKey);
    if (!existing) {
      signatureBySlot.set(slotKey, sig);
    } else {
      const existingStatus = existing.status || 'firmado';
      const nextStatus = sig.status || 'firmado';
      if (existingStatus !== 'firmado' && nextStatus === 'firmado') {
        signatureBySlot.set(slotKey, sig);
      } else if (
        existingStatus === nextStatus &&
        String(sig.signedAt || '').localeCompare(String(existing.signedAt || '')) > 0
      ) {
        signatureBySlot.set(slotKey, sig);
      }
    }
  }

  const slots: InstitutionalSignatureSlot[] = slotKeys.map((slotKey) => {
    const sig = signatureBySlot.get(slotKey);
    const holder = findRoleHolder(slotKey, {
      commissionId: params.commissionId,
      roleTerms: params.roleTerms,
      publicCouncilors: params.publicCouncilors,
      commissions: params.commissions,
    });
    const displayName = sig?.name || holder.fullName;
    const titles = getSlotTitle(slotKey, displayName, holder.cargoDeclarado);
    const status: ActaSignatureStatus = sig
      ? sig.status === 'rechazado'
        ? 'rechazado'
        : 'firmado'
      : 'pendiente';

    return {
      key: slotKey,
      roleLabel: titles.roleLabel,
      signatureTitle: titles.signatureTitle,
      assignedHolderName: holder.fullName,
      holderAssigned: Boolean(sig?.name || holder.fullName),
      status,
      signedByName: sig?.name || '',
      signedByRole: sig?.roleLabel || '',
      signedAt: sig?.signedAt || '',
      hash: sig?.hash || '',
      observation: sig?.observation,
    };
  });

  const completedCount = slots.filter((s) => s.status === 'firmado').length;
  const rejectedCount = slots.filter((s) => s.status === 'rechazado').length;
  const requiredCount = slots.length;
  const percent = requiredCount > 0 ? Math.round((completedCount / requiredCount) * 100) : 0;

  return {
    slots,
    unmatchedSignatures,
    completedCount,
    rejectedCount,
    requiredCount,
    percent,
    isFullySigned: requiredCount > 0 && completedCount === requiredCount,
  };
}

export interface ActaQuorumSnapshot {
  validAttendees: number;
  totalMembers: number;
  quorumRequired: number;
  attendancePct: number;
  deliberativeMet: boolean;
  decisoryMet: boolean;
  presenteCount: number;
  tardeCount: number;
  salioAntesCount: number;
  excusedCount: number;
  unexcusedCount: number;
  unmarkedCount: number;
  guestCount: number;
  summaryText: string;
}

export function computeActaQuorumSnapshot(params: {
  session?: CouncilSession | null;
  attendanceRecords?: AttendanceRecord[];
  activeCouncilors: PublicCouncilor[];
  manualQuorumCount?: number;
  manualQuorumRequired?: number;
  attendanceNotes?: Record<string, { status?: ActaAttendanceDetailStatus }>;
  manualAttendees?: ActaManualAttendee[];
  excludedCouncilorUids?: string[];
}): ActaQuorumSnapshot {
  const {
    activeCouncilors,
    session,
    attendanceRecords,
    attendanceNotes,
    manualAttendees = [],
    excludedCouncilorUids = [],
  } = params;

  const excludedSet = new Set(excludedCouncilorUids);
  const includedCouncilors = activeCouncilors.filter((c) => !excludedSet.has(c.uid));
  const quorumManualAttendees = manualAttendees.filter((m) => m.countsForQuorum !== false);
  const guestAttendees = manualAttendees.filter((m) => m.countsForQuorum === false);

  const totalMembers = includedCouncilors.length + quorumManualAttendees.length;
  const fallbackRequired =
    totalMembers > 0 ? Math.floor(totalMembers / 2) + 1 : 0;
  const quorumRequired = Math.max(
    0,
    Number.isFinite(params.manualQuorumRequired) && (params.manualQuorumRequired ?? 0) > 0
      ? Math.round(params.manualQuorumRequired!)
      : session?.quorumRequired || fallbackRequired
  );

  let presenteCount = 0;
  let tardeCount = 0;
  let salioAntesCount = 0;
  let excusedCount = 0;
  let unexcusedCount = 0;
  let unmarkedCount = 0;

  const tallyStatus = (st?: ActaAttendanceDetailStatus | string) => {
    if (st === 'presente') presenteCount += 1;
    else if (st === 'tarde') tardeCount += 1;
    else if (st === 'salio_antes') salioAntesCount += 1;
    else if (st === 'excusa') excusedCount += 1;
    else if (st === 'ausente') unexcusedCount += 1;
    else unmarkedCount += 1;
  };

  if (session) {
    const attMap = getEffectiveAttendanceMap(session, attendanceRecords);
    for (const c of includedCouncilors) {
      const override = attendanceNotes?.[c.uid]?.status;
      tallyStatus(override || attMap[c.uid]);
    }
  } else if (attendanceNotes && Object.keys(attendanceNotes).length > 0) {
    for (const c of includedCouncilors) {
      tallyStatus(attendanceNotes[c.uid]?.status);
    }
  } else {
    unmarkedCount = includedCouncilors.length;
  }

  for (const m of quorumManualAttendees) {
    tallyStatus(m.status);
  }

  const computedFromList = presenteCount + tardeCount + salioAntesCount;
  const hasExplicitAttendance =
    Boolean(session) ||
    (attendanceNotes && Object.keys(attendanceNotes).length > 0) ||
    quorumManualAttendees.length > 0;
  const validAttendees = hasExplicitAttendance
    ? computedFromList
    : Math.max(0, Math.round(params.manualQuorumCount ?? 0));

  const denominator = totalMembers > 0 ? totalMembers : Math.max(quorumRequired, validAttendees);
  const attendancePct =
    denominator > 0 ? Math.min(100, Math.round((validAttendees / denominator) * 100)) : 0;

  // Ley 1622 / 1885: quórum deliberatorio >= 1/3 de integrantes (mínimo 1 cuando hay miembros);
  // quórum decisorio >= quorumRequired (mitad + 1)
  const deliberativeThreshold =
    totalMembers > 0
      ? Math.max(1, Math.ceil(totalMembers / 3))
      : Math.max(1, Math.ceil(quorumRequired / 2));
  const deliberativeMet = validAttendees > 0 && validAttendees >= deliberativeThreshold;
  const decisoryMet = quorumRequired > 0 ? validAttendees >= quorumRequired : validAttendees > 0;

  const summaryText = `Asistentes válidos: ${validAttendees} de ${quorumRequired || totalMembers || 0}`;

  return {
    validAttendees,
    totalMembers,
    quorumRequired,
    attendancePct,
    deliberativeMet,
    decisoryMet,
    presenteCount,
    tardeCount,
    salioAntesCount,
    excusedCount,
    unexcusedCount,
    unmarkedCount,
    guestCount: guestAttendees.length,
    summaryText,
  };
}

export interface MajorityEvaluation {
  yesCount: number;
  noCount: number;
  abstentionCount: number;
  blankCount: number;
  otherCount: number;
  totalVotes: number;
  quorumRequired: number;
  quorumMet: boolean;
  approved: boolean;
  unanimous: boolean;
  label: string;
  majorityType: MajorityType;
}

export function computeMajorityOutcome(params: {
  tallies?: Record<string, number>;
  options?: string[];
  totalVotesCast?: number;
  quorumRequired?: number;
  majorityType?: MajorityType;
  totalMembers?: number;
}): MajorityEvaluation {
  const tallies = params.tallies || {};
  const majorityType: MajorityType = params.majorityType || 'simple';
  let yesCount = 0;
  let noCount = 0;
  let abstentionCount = 0;
  let blankCount = 0;
  let otherCount = 0;

  const normalizeKey = (k: string) =>
    k
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

  const entries = Object.entries(tallies);
  for (const [opt, rawCount] of entries) {
    const count = Math.max(0, Number(rawCount || 0));
    const norm = normalizeKey(opt);
    if (norm === 'si' || norm === 'a favor' || norm.startsWith('aprob')) {
      yesCount += count;
    } else if (norm === 'no' || norm === 'en contra' || norm.startsWith('neg')) {
      noCount += count;
    } else if (norm.includes('absten')) {
      abstentionCount += count;
    } else if (norm.includes('blanco')) {
      blankCount += count;
    } else {
      otherCount += count;
    }
  }

  const countedSum = yesCount + noCount + abstentionCount + blankCount + otherCount;
  const totalVotes = Math.max(countedSum, Number(params.totalVotesCast || 0));
  const quorumRequired = Math.max(1, Number(params.quorumRequired || 1));
  const quorumMet = totalVotes >= quorumRequired;

  // Unanimidad sobre votos emitidos cuando todos votan Sí (o la opción ganadora exclusiva sin oposición ni abstención)
  const unanimous =
    quorumMet && yesCount > 0 && noCount === 0 && abstentionCount === 0 && blankCount === 0 && otherCount === 0;

  let approved = false;
  if (quorumMet && totalVotes > 0) {
    if (majorityType === 'unanimidad') {
      approved = unanimous;
    } else if (majorityType === 'dos_tercios') {
      const base = Math.max(totalVotes, params.totalMembers || 0);
      approved = yesCount >= Math.ceil((base * 2) / 3);
    } else if (majorityType === 'absoluta') {
      const base = Math.max(totalVotes, params.totalMembers || quorumRequired);
      approved = yesCount >= Math.floor(base / 2) + 1;
    } else {
      // simple: más Sí que No (cuando son opciones binarias); si no hay clave Sí/No se evalúa mayoría relativa
      approved = yesCount > 0 ? yesCount > noCount : false;
    }
  }

  let label = 'En curso / Sin quórum decisorio';
  if (!quorumMet) {
    label = `Sin quórum decisorio (${totalVotes}/${quorumRequired})`;
  } else if (unanimous) {
    label = 'Aprobada por unanimidad';
  } else if (approved) {
    const tag =
      majorityType === 'dos_tercios'
        ? 'mayoría calificada (2/3)'
        : majorityType === 'absoluta'
        ? 'mayoría absoluta'
        : 'mayoría simple';
    label = `Aprobada por ${tag}`;
  } else if (totalVotes > 0) {
    label = noCount >= yesCount ? 'Negada en votación' : 'Sin mayoría requerida';
  }

  return {
    yesCount,
    noCount,
    abstentionCount,
    blankCount,
    otherCount,
    totalVotes,
    quorumRequired,
    quorumMet,
    approved,
    unanimous,
    label,
    majorityType,
  };
}

export function serializeAgendaItemsToText(items: ActaAgendaItem[]): string {
  if (!items || items.length === 0) return '';
  const statusMap: Record<ActaAgendaItem['status'], string> = {
    pendiente: 'Pendiente',
    en_discusion: 'En discusión',
    aprobado: 'Aprobado',
    aplazado: 'Aplazado',
  };
  return items
    .slice()
    .sort((a, b) => a.order - b.order)
    .map((item, idx) => {
      const num = idx + 1;
      const metaParts = [
        item.responsible ? `Responsable: ${item.responsible}` : '',
        item.durationMinutes ? `${item.durationMinutes} min` : '',
        item.status ? statusMap[item.status] : '',
      ].filter(Boolean);
      return `${num}. ${item.topic.trim()}${metaParts.length > 0 ? ` (${metaParts.join(' · ')})` : ''}`;
    })
    .join('\n');
}

export function parseLegacyAgendaToItems(agendaText: string): ActaAgendaItem[] {
  const lines = String(agendaText || '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];
  return lines.map((line, idx) => {
    const cleaned = line.replace(/^\d+[\.)]\s*/, '');
    return {
      id: `ag_${idx + 1}`,
      order: idx + 1,
      topic: cleaned,
      responsible: 'Mesa Directiva',
      durationMinutes: 15,
      status: 'pendiente',
    };
  });
}

export function getAgendaStatusLabel(status?: ActaAgendaItem['status']): string {
  switch (status) {
    case 'aprobado':
      return 'Aprobado';
    case 'en_discusion':
      return 'En discusión';
    case 'aplazado':
      return 'Aplazado';
    case 'pendiente':
    default:
      return 'Pendiente';
  }
}

export function resolveAgendaItemsForDisplay(
  agendaItems?: ActaAgendaItem[],
  agendaText?: string
): ActaAgendaItem[] {
  if (Array.isArray(agendaItems) && agendaItems.length > 0) {
    return agendaItems
      .slice()
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
      .map((item, idx) => ({
        id: item.id || `ag_${idx + 1}`,
        order: idx + 1,
        topic: String(item.topic || '').trim(),
        responsible: String(item.responsible || '').trim(),
        durationMinutes:
          typeof item.durationMinutes === 'number' && Number.isFinite(item.durationMinutes)
            ? Math.max(0, Math.round(item.durationMinutes))
            : 0,
        status: item.status || 'pendiente',
      }))
      .filter((item) => item.topic.length > 0);
  }

  const normalized = String(agendaText || '').trim();
  if (
    !normalized ||
    /^(sin registrar\.?|sin orden del d[ií]a detallado\.?|por definir\.?)$/i.test(normalized)
  ) {
    return [];
  }

  const lines = normalized
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  return lines.map((line, idx) => {
    const cleaned = line.replace(/^\d+[\.)]\s*/, '').replace(/^[-•*]\s*/, '').trim();
    let topic = cleaned;
    let responsible = '';
    let durationMinutes = 0;
    let status: ActaAgendaItem['status'] = 'pendiente';

    const metaMatch = cleaned.match(/\(([^()]+)\)\s*$/);
    if (metaMatch) {
      const tokens = metaMatch[1]
        .split(/\s*[·|]\s*/)
        .map((token) => token.trim())
        .filter(Boolean);
      let recognizedMeta = false;
      for (const token of tokens) {
        if (/^responsable\s*:/i.test(token)) {
          responsible = token.replace(/^responsable\s*:\s*/i, '').trim();
          recognizedMeta = true;
        } else if (/^\d+\s*min(utos)?$/i.test(token)) {
          const parsedMin = parseInt(token, 10);
          if (Number.isFinite(parsedMin) && parsedMin >= 0) {
            durationMinutes = parsedMin;
            recognizedMeta = true;
          }
        } else if (/^aprobado$/i.test(token)) {
          status = 'aprobado';
          recognizedMeta = true;
        } else if (/^en\s*discusi[oó]n$/i.test(token)) {
          status = 'en_discusion';
          recognizedMeta = true;
        } else if (/^aplazado$/i.test(token)) {
          status = 'aplazado';
          recognizedMeta = true;
        } else if (/^pendiente$/i.test(token)) {
          status = 'pendiente';
          recognizedMeta = true;
        }
      }
      if (recognizedMeta) {
        topic = cleaned.slice(0, metaMatch.index).trim();
      }
    }

    return {
      id: `ag_${idx + 1}`,
      order: idx + 1,
      topic: topic || cleaned,
      responsible,
      durationMinutes,
      status,
    };
  });
}

export function serializeInterventionsToText(items: ActaIntervention[]): string {
  if (!items || items.length === 0) return '';
  const typeLabels: Record<ActaIntervention['type'], string> = {
    intervencion: 'Intervención',
    mocion: 'Moción',
    replica: 'Réplica',
    decision: 'Decisión',
    receso: 'Receso',
  };
  return items
    .map((item) => {
      const header = `[${item.timestamp || '--:--'}] ${typeLabels[item.type] || 'Intervención'} — ${
        item.speakerName || 'Consejero(a)'
      }${item.speakerRole ? ` (${item.speakerRole})` : ''}${
        item.agendaLabel ? ` · Punto: ${item.agendaLabel}` : ''
      }`;
      return `${header}\n${item.content.trim()}`;
    })
    .join('\n\n');
}

export function serializePropositionsToText(
  items: ActaPropositionItem[],
  votes: CouncilVote[] = []
): string {
  if (!items || items.length === 0) return '';
  const statusMap: Record<ActaPropositionItem['status'], string> = {
    aprobada: 'APROBADA',
    negada: 'NEGADA',
    aplazada: 'APLAZADA',
    retirada: 'RETIRADA',
  };
  return items
    .map((p) => {
      const linkedVote = p.linkedVoteId ? votes.find((v) => v.id === p.linkedVoteId) : undefined;
      const voteDetail = linkedVote
        ? ` | Votación vinculada: "${linkedVote.title}" (${linkedVote.resultSummary || `${linkedVote.voterUids.length} votos`})`
        : '';
      return `${p.number || 'Prop.'} [${statusMap[p.status]}] (Autor: ${p.authorName || 'Plenaria'}): ${p.text.trim()}${voteDetail}`;
    })
    .join('\n\n');
}

export function generateClosingTextFromTemplate(params: {
  consecutive: string;
  meetingDate: string;
  closingTime?: string;
  location: string;
  quorumCount: number;
  quorumRequired: number;
  nextSessionDate?: string;
  nextSessionLocation?: string;
}): string {
  const datePart = params.meetingDate || 'la fecha indicada';
  const timePart = params.closingTime || 'la hora de cierre registrada';
  const nextPart =
    params.nextSessionDate || params.nextSessionLocation
      ? ` Se convoca próxima sesión para el ${params.nextSessionDate || 'por confirmar'}${
          params.nextSessionLocation ? ` en ${params.nextSessionLocation}` : ''
        }.`
      : '';
  return `Agotado el orden del día de ${params.consecutive || 'la presente sesión'}, realizada el ${datePart} en ${
    params.location || 'el recinto oficial del CMJ Flandes'
  } con quórum verificado de ${params.quorumCount} de ${params.quorumRequired} consejeros requeridos, se da por clausurada la sesión siendo las ${timePart}.${nextPart} En constancia suscriben digitalmente los integrantes de la Mesa Directiva del Consejo Municipal de Juventudes de Flandes, Tolima.`;
}

export function computeCommitmentDisplayStatus(
  commitment: Pick<Commitment, 'status' | 'dueDate'>,
  todayIso = new Date().toISOString().slice(0, 10)
): 'cumplido' | 'vencido' | 'en_progreso' | 'pendiente' {
  if (commitment.status === 'cumplido') return 'cumplido';
  if (commitment.dueDate && commitment.dueDate < todayIso) return 'vencido';
  return commitment.status === 'en_progreso' ? 'en_progreso' : 'pendiente';
}

export interface ActaReadinessResult {
  percent: number;
  completedSections: number;
  totalSections: number;
  checklist: ActaClosingChecklist;
  missingItems: string[];
  readyToSendForSignature: boolean;
}

export function evaluateActaReadiness(params: {
  title: string;
  meetingDate: string;
  location: string;
  quorumCount: number;
  quorumRequired: number;
  agenda: string;
  development: string;
  propositions: string;
  commitmentsSummary: string;
  closingNotes: string;
  linkedVoteIds: string[];
  commitments?: Commitment[];
  structuredData?: ActaStructuredData;
}): ActaReadinessResult {
  const sd = params.structuredData || {};
  const quorumVerified =
    sd.closingChecklist?.quorumVerified ??
    (params.quorumCount > 0 && params.quorumCount >= Math.max(1, params.quorumRequired));
  const agendaApproved =
    sd.closingChecklist?.agendaApproved ??
    (Boolean(sd.agendaApproved) ||
      Boolean(
        sd.agendaItems && sd.agendaItems.some((a) => a.status === 'aprobado')
      ) ||
      params.agenda.trim().length > 10);
  const votesLinkedOrConfirmed =
    sd.closingChecklist?.votesLinkedOrConfirmed ??
    (params.linkedVoteIds.length > 0 ||
      Boolean(sd.noVotesConfirmed) ||
      params.propositions.trim().length > 15);
  const commitmentsAssigned =
    sd.closingChecklist?.commitmentsAssigned ??
    ((params.commitments || []).every((c) => Boolean(c.responsibleUid)) &&
      ((params.commitments || []).length > 0 || params.commitmentsSummary.trim().length > 10));

  const sectionChecks = [
    Boolean(params.title.trim() && params.meetingDate.trim() && params.location.trim()),
    quorumVerified,
    params.agenda.trim().length > 5,
    params.development.trim().length > 10,
    votesLinkedOrConfirmed,
    params.commitmentsSummary.trim().length > 5 || (params.commitments || []).length > 0,
    params.closingNotes.trim().length > 10,
  ];

  const completedSections = sectionChecks.filter(Boolean).length;
  const totalSections = sectionChecks.length;
  const percent = Math.round((completedSections / totalSections) * 100);

  const missingItems: string[] = [];
  if (!quorumVerified) missingItems.push('Verificar quórum válido en la Sección 2');
  if (!agendaApproved) missingItems.push('Confirmar aprobación del orden del día (Sección 3)');
  if (!votesLinkedOrConfirmed) {
    missingItems.push('Vincular al menos una votación o confirmar que no hubo votaciones (Sección 5)');
  }
  if (!commitmentsAssigned) {
    missingItems.push('Confirmar responsables de compromisos o constancia en Sección 6');
  }
  if (!params.closingNotes.trim()) {
    missingItems.push('Redactar o generar las constancias de cierre (Sección 7)');
  }

  return {
    percent,
    completedSections,
    totalSections,
    checklist: {
      quorumVerified,
      agendaApproved,
      votesLinkedOrConfirmed,
      commitmentsAssigned,
    },
    missingItems,
    readyToSendForSignature: missingItems.length === 0,
  };
}

export function buildActaVerificationUrl(hashOrCode?: string, origin?: string): string {
  const clean = String(hashOrCode || '').trim();
  if (!clean) return '';
  const base =
    origin ||
    (typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '');
  return base ? `${base}/verificar/${encodeURIComponent(clean)}` : `/verificar/${encodeURIComponent(clean)}`;
}

export interface ActaFormatAnalysis {
  isOfficialFormat: boolean;
  score: number;
  issues: string[];
  detectedSections: string[];
}

export function analyzeActaOfficialFormat(acta: Pick<
  PortalActa,
  | 'title'
  | 'meetingDate'
  | 'location'
  | 'quorumCount'
  | 'quorumRequired'
  | 'agenda'
  | 'development'
  | 'propositions'
  | 'commitmentsSummary'
  | 'closingNotes'
  | 'linkedVoteIds'
  | 'structuredData'
>): ActaFormatAnalysis {
  const sd = acta.structuredData || {};
  const issues: string[] = [];
  const detectedSections: string[] = [];

  const hasHeader = Boolean(
    acta.title?.trim() && acta.meetingDate?.trim() && acta.location?.trim()
  );
  if (hasHeader) detectedSections.push('1. Encabezado');
  else issues.push('Falta completar los datos institucionales del encabezado.');

  const hasQuorum =
    (acta.quorumCount ?? 0) > 0 ||
    Object.keys(sd.attendanceNotes || {}).length > 0 ||
    (sd.manualAttendees || []).length > 0 ||
    Boolean(sd.closingChecklist?.quorumVerified);
  if (hasQuorum) detectedSections.push('2. Quórum y asistencia');
  else issues.push('No se registra asistencia ni verificación de quórum.');

  const agendaLen = (acta.agenda || '').trim().length;
  const hasAgenda = agendaLen >= 8 || (sd.agendaItems || []).length > 0;
  if (hasAgenda) detectedSections.push('3. Orden del día');
  else issues.push('El orden del día está vacío o sin enumerar.');

  const devText = (acta.development || '').trim();
  const hasDev = devText.length >= 15 || (sd.interventions || []).length > 0;
  if (hasDev) detectedSections.push('4. Desarrollo');
  else issues.push('El desarrollo de la sesión requiere contenido estructurado.');

  const hasProps =
    (acta.propositions || '').trim().length >= 8 ||
    (sd.propositionsList || []).length > 0 ||
    (acta.linkedVoteIds || []).length > 0 ||
    Boolean(sd.noVotesConfirmed);
  if (hasProps) detectedSections.push('5. Proposiciones y votaciones');
  else issues.push('No hay sección de proposiciones, votaciones o constancia.');

  const hasCommitments =
    (acta.commitmentsSummary || '').trim().length >= 8 ||
    (sd.linkedCommitmentIds || []).length > 0;
  if (hasCommitments) detectedSections.push('6. Compromisos');
  else issues.push('Falta sección de compromisos y responsables.');

  const hasClosing = (acta.closingNotes || '').trim().length >= 12;
  if (hasClosing) detectedSections.push('7. Cierre y firmas');
  else issues.push('Falta la constancia formal de cierre.');

  // Detectar documentos pegados en bloque dentro de "Desarrollo" o "Orden del día"
  const mixedHeadersInDev =
    /(?:^|\n)\s*(?:\d+[\.\)]\s*)?(?:orden del d[ií]a|proposiciones|compromisos|clausura|cierre de la sesi[oó]n)\b/i.test(
      devText
    ) &&
    (!hasAgenda || !hasProps || !hasCommitments || !hasClosing);
  if (mixedHeadersInDev) {
    issues.push('El texto combina secciones distintas en un solo bloque narrativo.');
  }

  const score = Math.round((detectedSections.length / 7) * 100);
  const explicitlyAdapted = sd.publishedFormatMode === 'oficial' && issues.length === 0;
  const isOfficialFormat =
    (explicitlyAdapted || (detectedSections.length >= 6 && !mixedHeadersInDev)) &&
    issues.length <= 1;

  return {
    isOfficialFormat,
    score,
    issues,
    detectedSections,
  };
}

export interface ActaAdaptedDraft {
  agenda: string;
  development: string;
  propositions: string;
  commitmentsSummary: string;
  closingNotes: string;
  structuredData: ActaStructuredData;
  backup: ActaOriginalFormatBackup;
  summaryChanges: string[];
}

export function adaptActaToOfficialFormat(
  acta: Pick<
    PortalActa,
    | 'consecutive'
    | 'title'
    | 'meetingDate'
    | 'location'
    | 'quorumCount'
    | 'quorumRequired'
    | 'agenda'
    | 'development'
    | 'propositions'
    | 'commitmentsSummary'
    | 'closingNotes'
    | 'structuredData'
  >,
  actorName = 'Mesa Directiva'
): ActaAdaptedDraft {
  const sd: ActaStructuredData = { ...(acta.structuredData || {}) };
  const backup: ActaOriginalFormatBackup = sd.originalFormatBackup || {
    adaptedAt: new Date().toISOString(),
    adaptedByName: actorName,
    title: acta.title || '',
    agenda: acta.agenda || '',
    development: acta.development || '',
    propositions: acta.propositions || '',
    commitmentsSummary: acta.commitmentsSummary || '',
    closingNotes: acta.closingNotes || '',
  };

  const summaryChanges: string[] = [];
  const agendaBucket: string[] = acta.agenda?.trim() ? [acta.agenda.trim()] : [];
  const devBucket: string[] = [];
  const propBucket: string[] = acta.propositions?.trim() ? [acta.propositions.trim()] : [];
  const commBucket: string[] = acta.commitmentsSummary?.trim()
    ? [acta.commitmentsSummary.trim()]
    : [];
  const closeBucket: string[] = acta.closingNotes?.trim() ? [acta.closingNotes.trim()] : [];

  type AdaptTarget = 'agenda' | 'development' | 'propositions' | 'commitments' | 'closing';

  // Analizar líneas del desarrollo por encabezados temáticos sin perder ni un carácter
  const devLines = String(acta.development || '').split('\n');
  let activeTarget: AdaptTarget = 'development';

  const headingMatchers: Array<{
    target: AdaptTarget;
    re: RegExp;
  }> = [
    {
      target: 'agenda',
      re: /^\s*(?:\d+[\.\)]\s*)?(?:orden\s+del\s+d[ií]a|puntos\s+a\s+tratar)\s*[:.-]?\s*$/i,
    },
    {
      target: 'propositions',
      re: /^\s*(?:\d+[\.\)]\s*)?(?:proposiciones(?:\s+y\s+acuerdos)?|acuerdos|decisiones|votaciones)\s*[:.-]?\s*$/i,
    },
    {
      target: 'commitments',
      re: /^\s*(?:\d+[\.\)]\s*)?(?:compromisos(?:\s+y\s+tareas)?|tareas\s+asignadas|plan\s+de\s+acci[oó]n)\s*[:.-]?\s*$/i,
    },
    {
      target: 'closing',
      re: /^\s*(?:\d+[\.\)]\s*)?(?:cierre(?:\s+de\s+(?:la\s+)?sesi[oó]n)?|clausura|constancia\s+final)\s*[:.-]?\s*$/i,
    },
    {
      target: 'development',
      re: /^\s*(?:\d+[\.\)]\s*)?(?:desarrollo(?:\s+de\s+(?:la\s+)?sesi[oó]n)?|intervenciones|verificaci[oó]n\s+de\s+(?:qu[oó]rum|asistencia))\s*[:.-]?\s*$/i,
    },
  ];

  const extractedAgendaLines: string[] = [];
  const extractedDevLines: string[] = [];
  const extractedPropLines: string[] = [];
  const extractedCommLines: string[] = [];
  const extractedCloseLines: string[] = [];

  for (const rawLine of devLines) {
    const line = rawLine.trimEnd();
    const matchedHeading = headingMatchers.find((m) => m.re.test(line));
    if (matchedHeading) {
      activeTarget = matchedHeading.target;
      // Conservar encabezado contextual en desarrollo o saltar solo etiqueta redundante cuando cambia a otra sección vacía
      if (activeTarget === 'development') {
        extractedDevLines.push(line);
      } else {
        summaryChanges.push(`Se clasificó el bloque "${line.trim()}" en su sección oficial.`);
      }
      continue;
    }

    if (activeTarget === 'agenda') extractedAgendaLines.push(line);
    else if (activeTarget === 'propositions') extractedPropLines.push(line);
    else if (activeTarget === 'commitments') extractedCommLines.push(line);
    else if (activeTarget === 'closing') extractedCloseLines.push(line);
    else extractedDevLines.push(line);
  }

  if (extractedAgendaLines.join('\n').trim()) {
    agendaBucket.push(extractedAgendaLines.join('\n').trim());
  }
  if (extractedDevLines.join('\n').trim()) {
    devBucket.push(extractedDevLines.join('\n').trim());
  }
  if (extractedPropLines.join('\n').trim()) {
    propBucket.push(extractedPropLines.join('\n').trim());
  }
  if (extractedCommLines.join('\n').trim()) {
    commBucket.push(extractedCommLines.join('\n').trim());
  }
  if (extractedCloseLines.join('\n').trim()) {
    closeBucket.push(extractedCloseLines.join('\n').trim());
  }

  let nextAgenda = agendaBucket.join('\n\n').trim();
  if (!nextAgenda) {
    nextAgenda = [
      '1. Verificación de quórum y apertura de sesión.',
      `2. Desarrollo central: ${acta.title || 'Agenda institucional del CMJ Flandes'}.`,
      '3. Proposiciones, compromisos y cierre.',
    ].join('\n');
    summaryChanges.push('Se generó la estructura base de Orden del día (Sección 3).');
  } else {
    // Asegurar numeración ordenada si eran líneas sueltas sin numerar
    const agLines = nextAgenda.split('\n').filter((l) => l.trim());
    const alreadyNumbered = agLines.every((l) => /^\d+[\.\)]/.test(l.trim()));
    if (!alreadyNumbered && agLines.length > 1) {
      nextAgenda = agLines
        .map((l, idx) => (/^\d+[\.\)]/.test(l.trim()) ? l.trim() : `${idx + 1}. ${l.trim()}`))
        .join('\n');
      summaryChanges.push('Se numeraron los puntos del Orden del día.');
    }
  }

  let nextDevelopment = devBucket.join('\n\n').trim();
  if (!nextDevelopment) {
    nextDevelopment = `Sesión documentada el ${acta.meetingDate || 'fecha registrada'} en ${
      acta.location || 'Flandes, Tolima'
    } correspondiente a "${acta.title || acta.consecutive}".`;
    summaryChanges.push('Se incorporó encabezado narrativo en Desarrollo (Sección 4).');
  }

  let nextPropositions = propBucket.join('\n\n').trim();
  if (!nextPropositions) {
    nextPropositions =
      'Constancia secretarial: No se registraron proposiciones o votaciones adicionales separadas durante esta sesión.';
    sd.noVotesConfirmed = true;
    summaryChanges.push('Se añadió constancia formal en Proposiciones y Votaciones (Sección 5).');
  }

  let nextCommitments = commBucket.join('\n\n').trim();
  if (!nextCommitments) {
    nextCommitments =
      'Constancia secretarial: Sin compromisos adicionales pendientes asignados en esta sesión.';
    summaryChanges.push('Se añadió constancia formal en Compromisos (Sección 6).');
  }

  let nextClosing = closeBucket.join('\n\n').trim();
  if (!nextClosing) {
    nextClosing = generateClosingTextFromTemplate({
      consecutive: acta.consecutive,
      meetingDate: acta.meetingDate,
      closingTime: sd.closingTime,
      location: acta.location,
      quorumCount: acta.quorumCount,
      quorumRequired: acta.quorumRequired,
      nextSessionDate: sd.nextSessionDate,
      nextSessionLocation: sd.nextSessionLocation,
    });
    summaryChanges.push('Se redactó la constancia oficial de cierre respetando la fecha original (Sección 7).');
  }

  if (!sd.agendaItems || sd.agendaItems.length === 0) {
    sd.agendaItems = parseLegacyAgendaToItems(nextAgenda);
  }
  sd.originalFormatBackup = backup;
  sd.publishedFormatMode = 'oficial';

  return {
    agenda: nextAgenda,
    development: nextDevelopment,
    propositions: nextPropositions,
    commitmentsSummary: nextCommitments,
    closingNotes: nextClosing,
    structuredData: sd,
    backup,
    summaryChanges:
      summaryChanges.length > 0
        ? summaryChanges
        : ['Contenido verificado y organizado en las 7 secciones oficiales del CMJ Flandes.'],
  };
}
