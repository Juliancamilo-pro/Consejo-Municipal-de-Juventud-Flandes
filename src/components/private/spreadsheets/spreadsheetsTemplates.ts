import type { SpreadsheetColumn, SpreadsheetDoc } from '../../../types/cmj';

export interface SpreadsheetTemplateSeed {
  id: string;
  title: string;
  category: string;
  description: string;
  sourceType: SpreadsheetDoc['sourceType'];
  columns: SpreadsheetColumn[];
  rows: Array<Record<string, string | number>>;
}

export const CMJ_SPREADSHEET_TEMPLATES: SpreadsheetTemplateSeed[] = [
  {
    id: 'tpl_sheet_presupuesto',
    title: 'Control Presupuestal y Viáticos Juveniles',
    category: 'Finanzas',
    description:
      'Seguimiento de partidas, rubros asignados, ejecutados y cálculo automático de saldo disponible.',
    sourceType: 'manual',
    columns: [
      { key: 'rubro', label: 'Rubro / Actividad', type: 'text', width: 220 },
      { key: 'comision', label: 'Comisión / Área', type: 'text', width: 170 },
      { key: 'asignado', label: 'Asignado (COP)', type: 'currency', width: 140 },
      { key: 'ejecutado', label: 'Ejecutado (COP)', type: 'currency', width: 140 },
      { key: 'saldo', label: 'Saldo Disponible', type: 'formula', formula: '=C - D', width: 150 },
      {
        key: 'estado',
        label: 'Estado',
        type: 'select',
        options: ['Planeado', 'En ejecución', 'Ejecutado'],
        width: 130,
      },
    ],
    rows: [
      {
        rubro: 'Semana Municipal de la Juventud',
        comision: 'Cultura y Recreación',
        asignado: 3500000,
        ejecutado: 1200000,
        saldo: 0,
        estado: 'En ejecución',
      },
      {
        rubro: 'Material pedagógico Colegios Flandes',
        comision: 'Educación',
        asignado: 1200000,
        ejecutado: 0,
        saldo: 0,
        estado: 'Planeado',
      },
    ],
  },
  {
    id: 'tpl_sheet_inventario_comision',
    title: 'Inventario de Insumos y Logística CMJ',
    category: 'Comisiones',
    description:
      'Control de materiales, equipos y elementos institucionales con cálculo de valor total.',
    sourceType: 'manual',
    columns: [
      { key: 'elemento', label: 'Elemento / Recurso', type: 'text', width: 220 },
      { key: 'cantidad', label: 'Cantidad', type: 'number', width: 100 },
      { key: 'valor_unit', label: 'Valor Unit.', type: 'currency', width: 130 },
      { key: 'total', label: 'Subtotal', type: 'formula', formula: '=B * C', width: 140 },
      { key: 'responsable', label: 'Responsable', type: 'text', width: 170 },
      {
        key: 'estado',
        label: 'Condición',
        type: 'select',
        options: ['Disponible', 'Prestado', 'En mantenimiento'],
        width: 140,
      },
    ],
    rows: [
      {
        elemento: 'Pendón Institucional CMJ Flandes',
        cantidad: 2,
        valor_unit: 180000,
        total: 0,
        responsable: 'Mesa Directiva',
        estado: 'Disponible',
      },
    ],
  },
  {
    id: 'tpl_sheet_actividades_eventos',
    title: 'Cronograma Operativo de Jornadas y Eventos',
    category: 'Plan de Trabajo',
    description:
      'Registro de convocatorias territoriales, meta de asistentes, asistentes reales y porcentaje de cumplimiento.',
    sourceType: 'plan_trabajo',
    columns: [
      { key: 'evento', label: 'Jornada / Evento', type: 'text', width: 220 },
      { key: 'fecha', label: 'Fecha', type: 'date', width: 130 },
      { key: 'meta', label: 'Meta Jóvenes', type: 'number', width: 110 },
      { key: 'asistentes', label: 'Asistentes Reales', type: 'number', width: 120 },
      { key: 'logro', label: 'Cumplimiento (%)', type: 'formula', formula: '=D / C * 100', width: 130 },
      { key: 'lugar', label: 'Barrio / Vereda', type: 'text', width: 160 },
    ],
    rows: [
      {
        evento: 'Cabildo Juvenil Barrio Las Rosas',
        fecha: new Date().toISOString().slice(0, 10),
        meta: 60,
        asistentes: 54,
        logro: 0,
        lugar: 'Salón Comunal',
      },
    ],
  },
  {
    id: 'tpl_sheet_acuerdos_seguimiento',
    title: 'Matriz de Acuerdos Interinstitucionales (Alcaldía / Entes)',
    category: 'Incidencia',
    description:
      'Seguimiento a mesas de concertación con secretarías municipales y entidades departamentales.',
    sourceType: 'manual',
    columns: [
      { key: 'entidad', label: 'Entidad / Secretaría', type: 'text', width: 200 },
      { key: 'acuerdo', label: 'Compromiso Pactado', type: 'text', width: 240 },
      { key: 'radicado', label: 'Consecutivo / Oficio', type: 'text', width: 140 },
      { key: 'fecha_limite', label: 'Fecha Límite', type: 'date', width: 130 },
      { key: 'avance', label: 'Avance %', type: 'percent', width: 110 },
      {
        key: 'estado',
        label: 'Estado',
        type: 'select',
        options: ['Pendiente', 'En gestión', 'Cumplido', 'Vencido'],
        width: 130,
      },
    ],
    rows: [
      {
        entidad: 'Secretaría de Educación y Cultura',
        acuerdo: 'Espacio juvenil en Casa de la Cultura',
        radicado: 'OF-2025-001',
        fecha_limite: new Date().toISOString().slice(0, 10),
        avance: 50,
        estado: 'En gestión',
      },
    ],
  },
  {
    id: 'tpl_sheet_asistencia_simplificada',
    title: 'Planilla Manual de Asistencia a Mesas de Trabajo',
    category: 'Asistencia',
    description:
      'Formato editable rápido para tomar asistencia en talleres o visitas barriales con jóvenes externos.',
    sourceType: 'asistencia',
    columns: [
      { key: 'nombre', label: 'Nombre Completo', type: 'text', width: 220 },
      { key: 'documento', label: 'Documento / Edad', type: 'text', width: 140 },
      { key: 'sector', label: 'Barrio / Colegio', type: 'text', width: 170 },
      { key: 'telefono', label: 'Teléfono / WhatsApp', type: 'text', width: 140 },
      {
        key: 'asistio',
        label: 'Asistencia',
        type: 'select',
        options: ['Presente', 'Virtual', 'Excusa'],
        width: 120,
      },
    ],
    rows: [],
  },
];
