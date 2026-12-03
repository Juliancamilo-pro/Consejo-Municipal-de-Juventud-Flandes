import {
  ATTENDANCE_STATUS_META,
  computeCouncilorAttendanceStats,
  getEffectiveAttendanceMap,
} from '../../../lib/attendanceUtils';
import type { ExcelSheetSpec } from '../../../lib/excelExport';
import type {
  AttendanceRecord,
  CallOrSurvey,
  Commission,
  CommissionTask,
  Commitment,
  CouncilSession,
  CouncilVote,
  CouncilorPrivate,
  IdeaItem,
  PublicCouncilor,
  SpreadsheetColumn,
  WorkPlanItem,
} from '../../../types/cmj';

export type LiveSourceKey = 'asistencia' | 'votaciones' | 'compromisos' | 'directorio' | 'plan_trabajo' | 'encuestas_ideas';

export interface BuiltLiveSourceData {
  title: string;
  category: string;
  sourceType: 'asistencia' | 'votaciones' | 'compromisos' | 'directorio' | 'plan_trabajo' | 'encuestas' | 'ideas';
  columns: SpreadsheetColumn[];
  rows: Array<Record<string, string | number>>;
  excelSpec: ExcelSheetSpec;
}

export function buildLiveSourceData(
  source: LiveSourceKey,
  params: {
    activeCouncilors: PublicCouncilor[];
    privateCouncilors: CouncilorPrivate[];
    sessions: CouncilSession[];
    attendanceRecords: AttendanceRecord[];
    votes: CouncilVote[];
    commitments: Commitment[];
    commissionTasks: CommissionTask[];
    commissions: Commission[];
    workPlans: WorkPlanItem[];
    callsSurveys: CallOrSurvey[];
    ideas: IdeaItem[];
    commFilter: string;
    searchQuery: string;
  }
): BuiltLiveSourceData {
  const {
    activeCouncilors,
    privateCouncilors,
    sessions,
    attendanceRecords,
    votes,
    commitments,
    commissionTasks,
    commissions,
    workPlans,
    callsSurveys,
    ideas,
    commFilter,
    searchQuery,
  } = params;
  const q = searchQuery.trim().toLowerCase();

  if (source === 'asistencia') {
    const attendanceMatrix = activeCouncilors.map((c) => {
      const cells = sessions.map((s) => {
        const eff = getEffectiveAttendanceMap(s, attendanceRecords);
        return eff[c.uid] || '—';
      });
      const stats = computeCouncilorAttendanceStats(c.uid, sessions, attendanceRecords);
      return {
        councilor: c,
        cells,
        pct: stats.pct,
        recordedCount: stats.recordedCount,
        presentCount: stats.attended,
      };
    });

    const columns: SpreadsheetColumn[] = [
      { key: 'consejero', label: 'Consejero', type: 'text', width: 200 },
      { key: 'cargo', label: 'Cargo', type: 'text', width: 140 },
      { key: 'comision', label: 'Comisión', type: 'text', width: 180 },
      ...sessions.map((s, idx) => ({
        key: `ses_${idx}`,
        label: `${s.dateIso} · ${s.title.slice(0, 18)}`,
        type: 'text' as const,
        width: 130,
      })),
      { key: 'asistenciaPct', label: 'Asistencia %', type: 'percent', width: 110 },
    ];

    const rows = attendanceMatrix.map((row) => {
      const r: Record<string, string | number> = {
        consejero: row.councilor.fullName,
        cargo: row.councilor.roleLabel,
        comision: row.councilor.commissionName || 'Sin comisión',
        asistenciaPct: row.pct,
      };
      sessions.forEach((_s, idx) => {
        const st: string = row.cells[idx];
        r[`ses_${idx}`] =
          st !== '—' && st in ATTENDANCE_STATUS_META
            ? ATTENDANCE_STATUS_META[st as keyof typeof ATTENDANCE_STATUS_META].label
            : '—';
      });
      return r;
    });

    const avgPct =
      attendanceMatrix.length > 0
        ? attendanceMatrix.reduce((acc, r) => acc + r.pct, 0) / attendanceMatrix.length / 100
        : 0;
    const totalsRow: Record<string, unknown> = {
      consejero: `TOTAL ASISTENTES (${attendanceMatrix.length})`,
      cargo: 'Promedio / Conteo',
      comision: 'Consolidado',
      asistenciaPct: avgPct,
    };
    sessions.forEach((_s, idx) => {
      const attendedInSess = attendanceMatrix.filter(
        (r) => r.cells[idx] === 'presente' || r.cells[idx] === 'tarde'
      ).length;
      totalsRow[`ses_${idx}`] = `${attendedInSess} asist.`;
    });

    const excelSpec: ExcelSheetSpec = {
      name: 'Asistencia',
      title: 'Matriz Consolidada de Asistencia a Sesiones',
      columns: [
        { key: 'consejero', header: 'Consejero', type: 'text', minWidth: 24 },
        { key: 'cargo', header: 'Cargo', type: 'text', minWidth: 15 },
        { key: 'comision', header: 'Comisión', type: 'text', minWidth: 24, wrap: true },
        ...sessions.map((s, idx) => ({
          key: `ses_${idx}`,
          header: `${s.dateIso} · ${s.title.slice(0, 22)}`,
          type: 'text' as const,
          minWidth: 15,
          maxWidth: 24,
          align: 'center' as const,
          statusBadgeStyle: true,
        })),
        { key: 'asistenciaPct', header: 'Asistencia %', type: 'percent', minWidth: 14 },
      ],
      rows: rows.map((r) => ({ ...r, asistenciaPct: Number(r.asistenciaPct || 0) / 100 })),
      totalsRow,
    };

    return {
      title: `Matriz de Asistencia (${new Date().toLocaleDateString('es-CO')})`,
      category: 'Asistencia',
      sourceType: 'asistencia',
      columns,
      rows,
      excelSpec,
    };
  }

  if (source === 'votaciones') {
    const filteredVotes = votes.filter((v) => {
      if (commFilter !== 'todas' && commFilter !== 'sin_comision' && v.commissionId !== commFilter) {
        return false;
      }
      if (!q) return true;
      return (
        v.title.toLowerCase().includes(q) ||
        (v.resultSummary || '').toLowerCase().includes(q)
      );
    });
    const columns: SpreadsheetColumn[] = [
      { key: 'titulo', label: 'Moción / Votación', type: 'text', width: 240 },
      { key: 'modalidad', label: 'Modalidad', type: 'text', width: 120 },
      { key: 'mayoria', label: 'Mayoría', type: 'text', width: 120 },
      { key: 'estado', label: 'Estado', type: 'text', width: 110 },
      { key: 'participantes', label: 'Votantes', type: 'number', width: 100 },
      { key: 'detalle', label: 'Conteo por Opción', type: 'text', width: 220 },
      { key: 'resultado', label: 'Resultado Oficial', type: 'text', width: 200 },
    ];
    const rows = filteredVotes.map((v) => ({
      titulo: v.title,
      modalidad: v.voteMode || 'nominal',
      mayoria: v.majorityType || 'simple',
      estado: v.status,
      participantes: v.voterUids.length,
      detalle: v.options.map((o) => `${o}: ${v.tallies?.[o] || 0}`).join(' · '),
      resultado: v.resultSummary || 'En curso',
    }));
    return {
      title: `Consolidado Votaciones (${new Date().toLocaleDateString('es-CO')})`,
      category: 'Votaciones',
      sourceType: 'votaciones',
      columns,
      rows,
      excelSpec: {
        name: 'Votaciones',
        title: 'Consolidado de Votaciones y Escrutinios',
        columns: [
          { key: 'titulo', header: 'Moción / Votación', type: 'text', minWidth: 28, maxWidth: 44, wrap: true },
          { key: 'modalidad', header: 'Modalidad', type: 'text', minWidth: 14, align: 'center' },
          { key: 'mayoria', header: 'Mayoría', type: 'text', minWidth: 14, align: 'center' },
          { key: 'estado', header: 'Estado', type: 'text', minWidth: 12, align: 'center' },
          { key: 'participantes', header: 'Votantes', type: 'integer', minWidth: 12 },
          { key: 'detalle', header: 'Conteo por Opción', type: 'text', minWidth: 28, wrap: true },
          { key: 'resultado', header: 'Resultado Oficial', type: 'text', minWidth: 26, wrap: true },
        ],
        rows,
      },
    };
  }

  if (source === 'compromisos') {
    const combined = [
      ...commitments
        .filter((c) => commFilter === 'todas' || c.commissionId === commFilter)
        .map((c) => ({
          origin: 'Plenaria',
          title: c.title,
          responsible: c.responsibleName,
          commission:
            commissions.find((cm) => cm.id === c.commissionId)?.name || 'Plenaria / Sin comisión',
          dueDate: c.dueDate || '',
          status: c.status.replace('_', ' '),
          progress: c.progress,
        })),
      ...commissionTasks
        .filter((t) => commFilter === 'todas' || t.commissionId === commFilter)
        .map((t) => ({
          origin: 'Comisión',
          title: t.title,
          responsible: t.assignedName || 'Sin asignar',
          commission: commissions.find((cm) => cm.id === t.commissionId)?.name || t.commissionId,
          dueDate: t.dueDate || '',
          status: t.status.replace('_', ' '),
          progress: t.status === 'hecha' ? 100 : t.status === 'en_curso' ? 50 : 0,
        })),
    ].filter(
      (item) =>
        !q ||
        item.title.toLowerCase().includes(q) ||
        item.responsible.toLowerCase().includes(q) ||
        item.commission.toLowerCase().includes(q)
    );
    const columns: SpreadsheetColumn[] = [
      { key: 'origin', label: 'Origen', type: 'text', width: 110 },
      { key: 'title', label: 'Actividad / Compromiso', type: 'text', width: 240 },
      { key: 'responsible', label: 'Responsable', type: 'text', width: 170 },
      { key: 'commission', label: 'Comisión', type: 'text', width: 190 },
      { key: 'dueDate', label: 'Fecha Límite', type: 'date', width: 130 },
      { key: 'status', label: 'Estado', type: 'text', width: 120 },
      { key: 'progress', label: 'Avance %', type: 'percent', width: 110 },
    ];
    return {
      title: `Seguimiento Compromisos (${new Date().toLocaleDateString('es-CO')})`,
      category: 'Compromisos',
      sourceType: 'compromisos',
      columns,
      rows: combined,
      excelSpec: {
        name: 'Compromisos',
        title: 'Seguimiento de Compromisos y Tareas de Comisiones',
        columns: [
          { key: 'origin', header: 'Origen', type: 'text', minWidth: 14, align: 'center' },
          { key: 'title', header: 'Actividad / Compromiso', type: 'text', minWidth: 28, maxWidth: 44, wrap: true },
          { key: 'responsible', header: 'Responsable', type: 'text', minWidth: 20 },
          { key: 'commission', header: 'Comisión', type: 'text', minWidth: 24, wrap: true },
          { key: 'dueDate', header: 'Fecha Límite', type: 'date', minWidth: 14 },
          { key: 'status', header: 'Estado', type: 'text', minWidth: 14, align: 'center' },
          { key: 'progress', header: 'Avance %', type: 'percent', minWidth: 12 },
        ],
        rows: combined.map((i) => ({ ...i, progress: i.progress / 100 })),
      },
    };
  }

  if (source === 'plan_trabajo') {
    const filteredWp = workPlans.filter((w) => {
      if (commFilter !== 'todas' && commFilter !== 'sin_comision' && w.commissionId !== commFilter) {
        return false;
      }
      if (!q) return true;
      return (
        w.title.toLowerCase().includes(q) ||
        w.axis.toLowerCase().includes(q) ||
        (w.assigneeName || '').toLowerCase().includes(q)
      );
    });
    const columns: SpreadsheetColumn[] = [
      { key: 'title', label: 'Meta / Actividad', type: 'text', width: 230 },
      { key: 'axis', label: 'Eje Temático', type: 'text', width: 160 },
      { key: 'quarter', label: 'Trimestre', type: 'text', width: 100 },
      { key: 'commission', label: 'Comisión', type: 'text', width: 180 },
      { key: 'assignee', label: 'Responsable', type: 'text', width: 160 },
      { key: 'status', label: 'Estado', type: 'text', width: 120 },
      { key: 'progress', label: 'Avance %', type: 'percent', width: 110 },
    ];
    const rows = filteredWp.map((w) => ({
      title: w.title,
      axis: w.axis,
      quarter: w.quarter,
      commission: commissions.find((c) => c.id === w.commissionId)?.name || 'General',
      assignee: w.assigneeName || 'Sin asignar',
      status: w.status,
      progress: w.progress,
    }));
    return {
      title: `Plan de Trabajo (${new Date().toLocaleDateString('es-CO')})`,
      category: 'Plan de Trabajo',
      sourceType: 'plan_trabajo',
      columns,
      rows,
      excelSpec: {
        name: 'Plan_Trabajo',
        title: 'Consolidado Plan de Trabajo CMJ',
        columns: [
          { key: 'title', header: 'Meta / Actividad', type: 'text', minWidth: 26, wrap: true },
          { key: 'axis', header: 'Eje Temático', type: 'text', minWidth: 18 },
          { key: 'quarter', header: 'Trimestre', type: 'text', minWidth: 12 },
          { key: 'commission', header: 'Comisión', type: 'text', minWidth: 20 },
          { key: 'assignee', header: 'Responsable', type: 'text', minWidth: 18 },
          { key: 'status', header: 'Estado', type: 'text', minWidth: 14 },
          { key: 'progress', header: 'Avance %', type: 'percent', minWidth: 12 },
        ],
        rows: rows.map((r) => ({ ...r, progress: r.progress / 100 })),
      },
    };
  }

  if (source === 'encuestas_ideas') {
    const columns: SpreadsheetColumn[] = [
      { key: 'tipo', label: 'Tipo', type: 'text', width: 120 },
      { key: 'titulo', label: 'Título', type: 'text', width: 240 },
      { key: 'categoria', label: 'Categoría / Audiencia', type: 'text', width: 160 },
      { key: 'estado', label: 'Estado', type: 'text', width: 120 },
      { key: 'metrica', label: 'Respuestas / Apoyos', type: 'number', width: 140 },
    ];
    const rows = [
      ...callsSurveys.map((cs) => ({
        tipo: cs.kind === 'encuesta' ? 'Encuesta' : 'Convocatoria',
        titulo: cs.title,
        categoria: cs.audienceType || 'publico',
        estado: cs.status,
        metrica: cs.responseCount,
      })),
      ...ideas.map((i) => ({
        tipo: 'Iniciativa Juvenil',
        titulo: i.title,
        categoria: i.category,
        estado: i.status,
        metrica: i.upvoterUids.length,
      })),
    ].filter((r) => !q || r.titulo.toLowerCase().includes(q) || r.tipo.toLowerCase().includes(q));
    return {
      title: `Encuestas e Iniciativas (${new Date().toLocaleDateString('es-CO')})`,
      category: 'Participación',
      sourceType: 'encuestas',
      columns,
      rows,
      excelSpec: {
        name: 'Participacion',
        title: 'Consolidado de Encuestas, Convocatorias e Iniciativas',
        columns: [
          { key: 'tipo', header: 'Tipo', type: 'text', minWidth: 18 },
          { key: 'titulo', header: 'Título', type: 'text', minWidth: 30, wrap: true },
          { key: 'categoria', header: 'Categoría / Audiencia', type: 'text', minWidth: 20 },
          { key: 'estado', header: 'Estado', type: 'text', minWidth: 14 },
          { key: 'metrica', header: 'Respuestas / Apoyos', type: 'integer', minWidth: 16 },
        ],
        rows,
      },
    };
  }

  // Directorio
  const columns: SpreadsheetColumn[] = [
    { key: 'nombre', label: 'Nombre Completo', type: 'text', width: 210 },
    { key: 'correo', label: 'Correo Electrónico', type: 'text', width: 210 },
    { key: 'telefono', label: 'Teléfono', type: 'text', width: 130 },
    { key: 'cargo', label: 'Cargo', type: 'text', width: 140 },
    { key: 'comision', label: 'Comisión', type: 'text', width: 190 },
    { key: 'filiacion', label: 'Filiación', type: 'text', width: 140 },
    { key: 'organizacion', label: 'Organización / Partido', type: 'text', width: 180 },
  ];
  const rows = activeCouncilors.map((c) => {
    const priv = privateCouncilors.find((p) => p.uid === c.uid);
    return {
      nombre: c.fullName,
      correo: priv?.email || c.email || '—',
      telefono: priv?.phone || c.phone || '—',
      cargo: c.roleLabel,
      comision: c.commissionName || 'Sin comisión',
      filiacion:
        c.affiliationType === 'partido'
          ? 'Partido político'
          : c.affiliationType === 'fundacion'
          ? 'Fundación / Org.'
          : c.affiliationType === 'independiente'
          ? 'Independiente'
          : '—',
      organizacion: c.affiliationName || '—',
    };
  });
  return {
    title: `Directorio Oficial CMJ (${new Date().toLocaleDateString('es-CO')})`,
    category: 'Directorio',
    sourceType: 'directorio',
    columns,
    rows,
    excelSpec: {
      name: 'Directorio',
      title: 'Directorio Oficial de Consejeros Juveniles',
      columns: [
        { key: 'nombre', header: 'Nombre Completo', type: 'text', minWidth: 24 },
        { key: 'correo', header: 'Correo Electrónico', type: 'text', minWidth: 26 },
        { key: 'telefono', header: 'Teléfono', type: 'text', minWidth: 15, align: 'center' },
        { key: 'cargo', header: 'Cargo', type: 'text', minWidth: 15 },
        { key: 'comision', header: 'Comisión', type: 'text', minWidth: 26, wrap: true },
        { key: 'filiacion', header: 'Filiación', type: 'text', minWidth: 16 },
        { key: 'organizacion', header: 'Organización / Partido', type: 'text', minWidth: 22 },
      ],
      rows,
    },
  };
}
