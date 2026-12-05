import type { ChangelogRelease, UpdateUrgency } from '../types/cmj.ts';

export const APP_VERSION = '1.7.0';
export const APP_RELEASE_DATE = '2026-12-04';
export const APP_DEFAULT_URGENCY: UpdateUrgency = 'normal';

export const CHANGELOG_RELEASES: ChangelogRelease[] = [
  {
    version: '1.7.0',
    date: '2026-12-04',
    urgency: 'normal',
    title: 'Publicación directa de Actas/PDFs, Logo CMJ, Comisiones oficiales y Ley 1581',
    highlights: [
      'Cualquier consejero activo puede publicar o despublicar actas y documentos PDF en Transparencia, conservando el sello de aprobación final para Presidencia.',
      'Identidad visual organizada: escudo oficial CMJ en el portal y logo institucional exclusivo en actas, PDFs y documentos Word; generación automática de PDF oficial al publicar un acta.',
      'Carga directa de actas escaneadas o firmadas en PDF desde la creación de actas y en documentos públicos.',
      'Nomenclatura oficial actualizada de las 5 Comisiones del CMJ con edición privada de objetivo y metas por parte de sus integrantes y Perfil Público ciudadano completo.',
      'Protección integral de datos personales (Ley 1581 de 2012): eliminación de correos, teléfonos, cédulas y direcciones del directorio y APIs públicas.',
    ],
  },
  {
    version: '1.6.0',
    date: '2026-12-01',
    urgency: 'normal',
    title: 'Rediseño integral e integración real de Actas y Asistencias',
    highlights: [
      'Tablas normalizadas attendance_records y attendance_history con trazabilidad completa (canal manual, QR o excusa) y corrección post-cierre auditada.',
      'Check-in QR proyectable con detección automática de tardanza configurable, flujo formal de aprobación/rechazo de excusas y alertas por inasistencias reiteradas.',
      'Editor estructurado de Actas en 7 secciones con autollenado de quórum, asistencia, votaciones y compromisos, consecutivo sin saltos, asistente IA en 4 modos y adendas de corrección tras la firma.',
      'Exportación auténtica a Word (.docx) con membrete CMJ, planillas Excel con formato condicional de asistencia y verificación pública de actas por código hash o consecutivo.',
      'Integración directa con Sesiones, Votaciones, Documentos, Comisiones, Planillas, Ficha de Consejeros y Tablero Principal.',
    ],
  },
  {
    version: '1.5.0',
    date: '2026-11-30',
    urgency: 'normal',
    title: 'Identidad festiva del Tolima y actualizaciones sin interrupciones',
    highlights: [
      '25 temas festivos y conmemorativos para Flandes, Tolima y Colombia con soporte automático por calendario (incluyendo Semana Santa y días móviles).',
      'Programación de fechas y creador de temas personalizados con vista previa sin publicar en el Editor del Portal.',
      'Motor de actualización inteligente en segundo plano con 3 niveles de aviso, posponer flexible, novedades y respaldo offline.',
      'Protección automática contra pérdida de borradores durante votaciones, sesiones en curso o envíos en progreso.',
    ],
  },
  {
    version: '1.4.0',
    date: '2026-11-18',
    urgency: 'recommended',
    title: 'Chat CMJ renovado y Canal Ciudadano integrado',
    highlights: [
      'Recepción directa de mensajes ciudadanos por consejero con radicado único y seguimiento en tiempo real.',
      'Estados de mensaje con chulos de entrega y lectura, mensajes "Ver una vez", encuestas y respuestas rápidas.',
      'Cuentas ciudadanas verificadas y panel privado aislado para consulta de trámites.',
    ],
  },
  {
    version: '1.3.0',
    date: '2026-10-25',
    urgency: 'normal',
    title: 'Gestión Departamental y Relevos de Mesa Directiva',
    highlights: [
      'Módulo de Gestión Departamental (CDJ Tolima) con propuestas, veeduría e informes de interlocución.',
      'Control de períodos de mandato y relevos programados para Mesa Directiva y coordinadores de comisión.',
    ],
  },
];

export function getLatestChangelog(): ChangelogRelease {
  return CHANGELOG_RELEASES[0];
}
