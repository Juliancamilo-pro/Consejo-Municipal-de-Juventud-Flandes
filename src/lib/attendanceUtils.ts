import type {
  AttendanceRecord,
  AttendanceStatus,
  Commission,
  CouncilSession,
  PublicCouncilor,
} from '../types/cmj.ts';

export interface AttendanceStatusMeta {
  status: AttendanceStatus;
  label: string;
  short: 'P' | 'T' | 'E' | 'A';
  cls: string;
  cellCls: string;
  textCls: string;
  excelFill: string;
  excelFont: string;
}

export const ATTENDANCE_STATUS_META: Record<AttendanceStatus, AttendanceStatusMeta> = {
  presente: {
    status: 'presente',
    label: 'Presente',
    short: 'P',
    cls: 'bg-emerald-700 text-white border-emerald-700 shadow-sm',
    cellCls: 'bg-emerald-600 text-white',
    textCls: 'text-emerald-700 dark:text-emerald-400',
    excelFill: 'FFDCFCE7',
    excelFont: 'FF166534',
  },
  tarde: {
    status: 'tarde',
    label: 'Tarde',
    short: 'T',
    cls: 'bg-amber-500 text-white border-amber-500 shadow-sm',
    cellCls: 'bg-amber-400 text-slate-950',
    textCls: 'text-amber-700 dark:text-amber-400',
    excelFill: 'FFFEF3C7',
    excelFont: 'FF92400E',
  },
  excusa: {
    status: 'excusa',
    label: 'Excusa',
    short: 'E',
    cls: 'bg-blue-600 text-white border-blue-600 shadow-sm',
    cellCls: 'bg-blue-500 text-white',
    textCls: 'text-sky-700 dark:text-sky-400',
    excelFill: 'FFDBEAFE',
    excelFont: 'FF1E40AF',
  },
  ausente: {
    status: 'ausente',
    label: 'Ausente',
    short: 'A',
    cls: 'bg-rose-600 text-white border-rose-600 shadow-sm',
    cellCls: 'bg-rose-500 text-white',
    textCls: 'text-rose-700 dark:text-rose-400',
    excelFill: 'FFFEE2E2',
    excelFont: 'FF991B1B',
  },
};

export function isAttendanceStatus(val: unknown): val is AttendanceStatus {
  return val === 'presente' || val === 'tarde' || val === 'excusa' || val === 'ausente';
}

export function getEffectiveAttendanceMap(
  session: Pick<CouncilSession, 'id' | 'attendance'>,
  records?: AttendanceRecord[]
): Record<string, AttendanceStatus> {
  const merged: Record<string, AttendanceStatus> = {};
  if (session.attendance) {
    for (const [uid, st] of Object.entries(session.attendance)) {
      if (isAttendanceStatus(st)) {
        merged[uid] = st;
      }
    }
  }
  if (records && records.length > 0) {
    for (const rec of records) {
      if (rec.sessionId === session.id && isAttendanceStatus(rec.status)) {
        merged[rec.uid] = rec.status;
      }
    }
  }
  return merged;
}

export interface SessionQuorumSummary {
  presente: number;
  tarde: number;
  excusa: number;
  ausente: number;
  sinMarcar: number;
  presentForQuorum: number;
  quorumRequired: number;
  hasQuorum: boolean;
  quorumPct: number;
  totalEvaluated: number;
}

export function computeSessionQuorum(
  session: Pick<CouncilSession, 'id' | 'attendance' | 'quorumRequired'>,
  activeCouncilors: Array<Pick<PublicCouncilor, 'uid'>>,
  records?: AttendanceRecord[]
): SessionQuorumSummary {
  const attMap = getEffectiveAttendanceMap(session, records);
  let presente = 0;
  let tarde = 0;
  let excusa = 0;
  let ausente = 0;
  let sinMarcar = 0;

  const activeSet = new Set(activeCouncilors.map((c) => c.uid));

  for (const c of activeCouncilors) {
    const st = attMap[c.uid];
    if (st === 'presente') presente += 1;
    else if (st === 'tarde') tarde += 1;
    else if (st === 'excusa') excusa += 1;
    else if (st === 'ausente') ausente += 1;
    else sinMarcar += 1;
  }

  for (const [uid, st] of Object.entries(attMap)) {
    if (activeSet.has(uid)) continue;
    if (st === 'presente') presente += 1;
    else if (st === 'tarde') tarde += 1;
    else if (st === 'excusa') excusa += 1;
    else if (st === 'ausente') ausente += 1;
  }

  const presentForQuorum = presente + tarde;
  const fallbackQuorum = Math.max(1, Math.floor(Math.max(1, activeCouncilors.length) / 2) + 1);
  const quorumRequired = Math.max(1, session.quorumRequired || fallbackQuorum);
  const hasQuorum = presentForQuorum >= quorumRequired;
  const quorumPct = Math.min(100, Math.round((presentForQuorum / quorumRequired) * 100));

  return {
    presente,
    tarde,
    excusa,
    ausente,
    sinMarcar,
    presentForQuorum,
    quorumRequired,
    hasQuorum,
    quorumPct,
    totalEvaluated: activeCouncilors.length,
  };
}

export interface CouncilorAttendanceStats {
  uid: string;
  totalSessions: number;
  recordedCount: number;
  attended: number;
  presentOnTime: number;
  late: number;
  excused: number;
  absent: number;
  rate: number;
  pct: number;
  consecutiveAbsences: number;
  atRisk: boolean;
  riskReasons: string[];
}

export function computeCouncilorAttendanceStats(
  uid: string,
  sessions: CouncilSession[],
  records?: AttendanceRecord[]
): CouncilorAttendanceStats {
  const orderedDesc = sessions
    .slice()
    .sort((a, b) => (b.dateIso || '').localeCompare(a.dateIso || ''));

  let recordedCount = 0;
  let presentOnTime = 0;
  let late = 0;
  let excused = 0;
  let absent = 0;
  let consecutiveAbsences = 0;
  let streakOpen = true;

  for (const sess of orderedDesc) {
    const attMap = getEffectiveAttendanceMap(sess, records);
    const st = attMap[uid];
    if (!st) continue;
    recordedCount += 1;
    if (st === 'presente') {
      presentOnTime += 1;
      streakOpen = false;
    } else if (st === 'tarde') {
      late += 1;
      streakOpen = false;
    } else if (st === 'excusa') {
      excused += 1;
      streakOpen = false;
    } else if (st === 'ausente') {
      absent += 1;
      if (streakOpen) consecutiveAbsences += 1;
    }
  }

  const attended = presentOnTime + late;
  const rate = recordedCount > 0 ? attended / recordedCount : 0;
  const pct = recordedCount > 0 ? Math.round(rate * 100) : 0;

  const riskReasons: string[] = [];
  if (consecutiveAbsences >= 2) {
    riskReasons.push(`${consecutiveAbsences} ausencias seguidas sin excusa`);
  }
  if (recordedCount >= 3 && pct < 70) {
    riskReasons.push(`Asistencia baja (${pct}% en ${recordedCount} sesiones)`);
  }

  return {
    uid,
    totalSessions: sessions.length,
    recordedCount,
    attended,
    presentOnTime,
    late,
    excused,
    absent,
    rate,
    pct,
    consecutiveAbsences,
    atRisk: riskReasons.length > 0,
    riskReasons,
  };
}

export function computeCommissionAttendanceRate(
  commissionId: string,
  sessions: CouncilSession[],
  councilors: PublicCouncilor[],
  records?: AttendanceRecord[]
): { memberCount: number; recordedEntries: number; attendedEntries: number; pct: number } {
  const members = councilors.filter((c) => c.active && c.commissionId === commissionId);
  if (members.length === 0) {
    return { memberCount: 0, recordedEntries: 0, attendedEntries: 0, pct: 0 };
  }
  const relevantSessions = sessions.filter(
    (s) => !s.commissionId || s.commissionId === commissionId
  );
  let recordedEntries = 0;
  let attendedEntries = 0;

  for (const member of members) {
    const stat = computeCouncilorAttendanceStats(member.uid, relevantSessions, records);
    recordedEntries += stat.recordedCount;
    attendedEntries += stat.attended;
  }

  return {
    memberCount: members.length,
    recordedEntries,
    attendedEntries,
    pct: recordedEntries > 0 ? Math.round((attendedEntries / recordedEntries) * 100) : 0,
  };
}

export interface GlobalAttendanceAnalytics {
  averagePct: number;
  quorumReachedCount: number;
  totalSessionsCount: number;
  atRiskCouncilors: Array<CouncilorAttendanceStats & { councilor: PublicCouncilor }>;
  commissionRates: Array<{
    commission: Commission;
    memberCount: number;
    pct: number;
  }>;
  sessionTrend: Array<{
    id: string;
    label: string;
    title: string;
    present: number;
    quorumRequired: number;
    hasQuorum: boolean;
    pct: number;
  }>;
}

export function computeGlobalAttendanceAnalytics(
  sessions: CouncilSession[],
  councilors: PublicCouncilor[],
  commissions: Commission[],
  records?: AttendanceRecord[]
): GlobalAttendanceAnalytics {
  const activeCouncilors = councilors.filter((c) => c.active);
  const stats = activeCouncilors.map((c) => ({
    councilor: c,
    ...computeCouncilorAttendanceStats(c.uid, sessions, records),
  }));
  const withRecords = stats.filter((s) => s.recordedCount > 0);
  const averagePct =
    withRecords.length > 0
      ? Math.round(withRecords.reduce((acc, s) => acc + s.pct, 0) / withRecords.length)
      : 0;

  const sortedAsc = sessions
    .slice()
    .sort((a, b) => (a.dateIso || '').localeCompare(b.dateIso || ''));

  let quorumReachedCount = 0;
  const sessionTrend = sortedAsc.slice(-10).map((s) => {
    const q = computeSessionQuorum(s, activeCouncilors, records);
    const pct = Math.min(100, Math.round((q.presentForQuorum / Math.max(1, activeCouncilors.length)) * 100));
    return {
      id: s.id,
      label: (s.dateIso || '').slice(5) || s.title.slice(0, 6),
      title: s.title,
      present: q.presentForQuorum,
      quorumRequired: q.quorumRequired,
      hasQuorum: q.hasQuorum,
      pct,
    };
  });

  for (const s of sortedAsc) {
    if (computeSessionQuorum(s, activeCouncilors, records).hasQuorum) {
      quorumReachedCount += 1;
    }
  }

  const commissionRates = commissions
    .slice()
    .sort((a, b) => a.number - b.number)
    .map((cm) => {
      const rate = computeCommissionAttendanceRate(cm.id, sessions, councilors, records);
      return {
        commission: cm,
        memberCount: rate.memberCount,
        pct: rate.pct,
      };
    });

  return {
    averagePct,
    quorumReachedCount,
    totalSessionsCount: sessions.length,
    atRiskCouncilors: stats.filter((s) => s.atRisk),
    commissionRates,
    sessionTrend,
  };
}

export function formatActaAttendanceSummary(
  session: CouncilSession,
  councilors: PublicCouncilor[],
  records?: AttendanceRecord[]
): string {
  const active = councilors
    .filter((c) => c.active)
    .slice()
    .sort((a, b) => (a.displayOrder ?? 50) - (b.displayOrder ?? 50));
  const attMap = getEffectiveAttendanceMap(session, records);
  const quorum = computeSessionQuorum(session, active, records);

  const byGroup: Record<AttendanceStatus, string[]> = {
    presente: [],
    tarde: [],
    excusa: [],
    ausente: [],
  };
  const unmarked: string[] = [];

  for (const c of active) {
    const st = attMap[c.uid];
    const line = `${c.fullName} (${c.roleLabel})`;
    if (st && byGroup[st]) {
      if (st === 'excusa' && session.excuses?.[c.uid]?.reason) {
        byGroup[st].push(`${line} — ${session.excuses[c.uid].reason}`);
      } else {
        byGroup[st].push(line);
      }
    } else {
      unmarked.push(line);
    }
  }

  const parts: string[] = [
    `Verificación de quórum: ${quorum.presentForQuorum} de ${quorum.quorumRequired} requeridos (${quorum.hasQuorum ? 'QUÓRUM VÁLIDO' : 'SIN QUÓRUM'}).`,
  ];
  if (byGroup.presente.length > 0) {
    parts.push(`Presentes (${byGroup.presente.length}): ${byGroup.presente.join('; ')}.`);
  }
  if (byGroup.tarde.length > 0) {
    parts.push(`Llegaron tarde (${byGroup.tarde.length}): ${byGroup.tarde.join('; ')}.`);
  }
  if (byGroup.excusa.length > 0) {
    parts.push(`Con excusa (${byGroup.excusa.length}): ${byGroup.excusa.join('; ')}.`);
  }
  if (byGroup.ausente.length > 0) {
    parts.push(`Ausentes (${byGroup.ausente.length}): ${byGroup.ausente.join('; ')}.`);
  }
  if (unmarked.length > 0) {
    parts.push(`Sin registro (${unmarked.length}): ${unmarked.join('; ')}.`);
  }

  return parts.join('\n');
}
