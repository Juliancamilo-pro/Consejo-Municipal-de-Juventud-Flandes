import type {
  ActaAgendaItem,
  ActaAttendanceDetailStatus,
  ActaClosingChecklist,
  ActaIntervention,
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
  summaryText: string;
}

export function computeActaQuorumSnapshot(params: {
  session?: CouncilSession | null;
  attendanceRecords?: AttendanceRecord[];
  activeCouncilors: PublicCouncilor[];
  manualQuorumCount?: number;
  manualQuorumRequired?: number;
  attendanceNotes?: Record<string, { status?: ActaAttendanceDetailStatus }>;
}): ActaQuorumSnapshot {
  const { activeCouncilors, session, attendanceRecords, attendanceNotes } = params;
  const totalMembers = activeCouncilors.length;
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

  if (session) {
    const attMap = getEffectiveAttendanceMap(session, attendanceRecords);
    for (const c of activeCouncilors) {
      const override = attendanceNotes?.[c.uid]?.status;
      const st = override || attMap[c.uid];
      if (st === 'presente') presenteCount += 1;
      else if (st === 'tarde') tardeCount += 1;
      else if (st === 'salio_antes') salioAntesCount += 1;
      else if (st === 'excusa') excusedCount += 1;
      else if (st === 'ausente') unexcusedCount += 1;
      else unmarkedCount += 1;
    }
  } else if (attendanceNotes && Object.keys(attendanceNotes).length > 0) {
    for (const c of activeCouncilors) {
      const st = attendanceNotes[c.uid]?.status;
      if (st === 'presente') presenteCount += 1;
      else if (st === 'tarde') tardeCount += 1;
      else if (st === 'salio_antes') salioAntesCount += 1;
      else if (st === 'excusa') excusedCount += 1;
      else if (st === 'ausente') unexcusedCount += 1;
      else unmarkedCount += 1;
    }
  } else {
    unmarkedCount = totalMembers;
  }

  const computedFromList = presenteCount + tardeCount + salioAntesCount;
  const validAttendees =
    session || (attendanceNotes && Object.keys(attendanceNotes).length > 0)
      ? computedFromList
      : Math.max(0, Math.round(params.manualQuorumCount ?? 0));

  const denominator = totalMembers > 0 ? totalMembers : Math.max(quorumRequired, validAttendees);
  const attendancePct = denominator > 0 ? Math.min(100, Math.round((validAttendees / denominator) * 100)) : 0;

  // Ley 1622 / 1885: quórum deliberatorio >= 1/3 de integrantes (mínimo 1 cuando hay miembros);
  // quórum decisorio >= quorumRequired (mitad + 1)
  const deliberativeThreshold =
    totalMembers > 0 ? Math.max(1, Math.ceil(totalMembers / 3)) : Math.max(1, Math.ceil(quorumRequired / 2));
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
