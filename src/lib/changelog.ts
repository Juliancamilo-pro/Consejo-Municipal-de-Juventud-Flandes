import type { ChangelogRelease, UpdateUrgency } from '../types/cmj.ts';

export const APP_VERSION = '1.8.0';
export const APP_RELEASE_DATE = '2026-12-08';
export const APP_DEFAULT_URGENCY: UpdateUrgency = 'normal';

export const CHANGELOG_RELEASES: ChangelogRelease[] = [
  {
    version: '1.8.0',
    date: '2026-12-08',
    urgency: 'normal',
    title: 'Plataforma viva de participación juvenil, Territorio Flandes, Asistente IA y Carnet QR',
    highlights: [
      'Identidad territorial de Flandes ("Puerta de Oro del Tolima"): patrón fluvial del Magdalena, paleta del atardecer tolimense, franja de Historias Rápidas de 30 segundos y compartir directo por WhatsApp en noticias, actas y oportunidades.',
      'Presupuesto Participativo Juvenil simulado de 100 puntos con promedios en tiempo real, Banco de Ideas Juveniles con votaciones +1 y formulario ciudadano, y Directorio de Colectivos Juveniles de Flandes.',
      'Mapa Interactivo de Flandes (8 barrios, Malecón del Río Magdalena y veredas Topacio y Colegio) para reportar y priorizar iniciativas locales con seguimiento CMJ y cola automática sin conexión.',
      'Cartelera de Oportunidades (becas, SENA, empleo y emprendimiento con cuenta regresiva), registro de Voluntariado y Servicio Social con constancia verificable imprimible, y nuevo módulo privado "Participación y Territorio".',
      'Tablero de Gestión en Vivo con avance del Plan de Trabajo y línea de tiempo, Carnet Digital del Consejero con código QR e Insignias de Gestión, Guía Interactiva "Entiende el CMJ" (Ley 1622/1885 + Quiz) y Asistente "Flandes Joven" con IA y respaldo offline.',
      'Rediseño integral de Consejeros, Calendario Público con descarga .ics, Chat CMJ con convocatorias RSVP y Modo Offline Lite PWA con sincronización automática al reconectarte.',
      'Mapa territorial de Flandes integrado con Google Maps Platform, módulo Google Workspace (Gmail, Drive y Docs en memoria con confirmación previa) y panel opcional "Mi seguridad" (app autenticadora TOTP desactivada por defecto).',
    ],
  },
  {
    version: '1.7.5',
    date: '2026-12-07',
    urgency: 'normal',
    title: 'Blindaje electoral de Mesa Directiva, escrutinio animado y relevo automático 2027',
    highlights: [
      'Seguridad transaccional con bloqueo FOR UPDATE y tabla de recibos verificables (vote_receipts) que garantiza un único tarjetón por consejero habilitado.',
      'Aislamiento estricto del voto secreto: separación total entre quién participó y el sentido del tarjetón, ocultando conteos parciales mientras la votación sigue abierta.',
      'Nuevo tarjetón guiado paso a paso (Presidente → Vicepresidente → Secretario → Revisar y confirmar) con propuestas breves por candidato, Voto en blanco y comprobante digital.',
      'Escrutinio oficial animado cargo por cargo con salto de animación, soporte prefers-reduced-motion, segunda vuelta automática para cargos empatados y persistencia del escrutinio.',
      'Mandatos automáticos de 1 año (1 ene 2027 – 31 dic 2027 hora Colombia) con intercambio atómico de roles sin degradar ascensos cruzados y endpoint cron protegido (/api/cron/role-transitions).',
    ],
  },
  {
    version: '1.7.0',
    date: '2026-12-07',
    urgency: 'normal',
    title: 'Rediseño integral de plataforma, Tarjetón Único de Mesa Directiva y Actas mejoradas',
    highlights: [
      'Rediseño visual completo en toda la plataforma (portal público, espacio privado y canal ciudadano) con tipografía moderna (Outfit, Plus Jakarta Sans y JetBrains Mono), tarjetas redondeadas con glassmorphism sutil, fondos orgánicos en modo claro y oscuro, y barra lateral colapsable con búsqueda global (Ctrl+K).',
      'Nueva pantalla dividida de acceso y registro con cambio directo entre Consejero/a y Ciudadano/a, manteniendo el asistente guiado paso a paso.',
      'Elección de Mesa Directiva en tarjetón único: votación simultánea para Presidente, Vicepresidente y Secretario con Voto en blanco por cargo, bloqueo opcional de autovoto, postulación múltiple configurable, escrutinio independiente y creación automática de relevos programados.',
      'Rediseño completo del bloque "Orden del día" en componente reutilizable aplicado al generador de actas, vista previa, sesiones, impresión y exportación PDF.',
      'Mapeo automático de firmas digitales por cargo (Presidente, Vicepresidente y Secretario) sobre sus casillas autógrafas institucionales, mostrando nombre, insignia, sello, fecha/hora y verificación SHA-256.',
      'Corrección integral en Actas: marcación fluida de asistencia (Presente, Ausente, Excusa, Tarde, Salió antes) con guardado inmediato, edición completa de asistentes manuales o sincronizados desde sesión y publicación pública libre sin alterar fechas.',
      'Separación y ajuste visual del logo del Portal Público y del logo oficial para Actas/documentos, junto con formularios espaciados y responsivos sin campos encimados.',
    ],
  },
  {
    version: '1.6.0',
    date: '2026-12-01',
    urgency: 'normal',
    title: 'Asistencias normalizadas, Actas en 7 secciones, PDFs directos y Ley 1581',
    highlights: [
      'Tablas normalizadas attendance_records y attendance_history con trazabilidad completa (canal manual, QR o excusa) y corrección post-cierre auditada.',
      'Check-in QR proyectable con detección automática de tardanza configurable, flujo formal de aprobación/rechazo de excusas y alertas por inasistencias reiteradas.',
      'Editor estructurado de Actas en 7 secciones con autollenado de quórum, asistencia, votaciones y compromisos, consecutivo sin saltos y adendas de corrección tras la firma.',
      'Carga directa de actas escaneadas o firmadas en PDF, generación automática de PDF oficial al publicar y exportación auténtica a Word (.docx) y Excel (.xlsx).',
      'Protección integral de datos personales (Ley 1581 de 2012): eliminación de correos, teléfonos, cédulas y direcciones del directorio y APIs públicas.',
    ],
  },
  {
    version: '1.5.0',
    date: '2026-11-30',
    urgency: 'normal',
    title: 'Identidad festiva del Tolima, Comisiones oficiales y actualización inteligente',
    highlights: [
      '25 temas festivos y conmemorativos para Flandes, Tolima y Colombia con soporte automático por calendario (incluyendo Semana Santa y días móviles) y creador de temas personalizados.',
      'Nomenclatura oficial actualizada de las 5 Comisiones del CMJ con edición privada de objetivos y metas por sus integrantes y Perfil Público completo.',
      'Motor de actualización inteligente en segundo plano con 3 niveles de aviso, posponer flexible, modal de novedades y respaldo offline.',
      'Protección automática contra pérdida de borradores durante votaciones, sesiones en curso o envíos en progreso.',
    ],
  },
  {
    version: '1.4.0',
    date: '2026-11-18',
    urgency: 'recommended',
    title: 'Chat CMJ renovado, Canal Ciudadano y participación en Actas públicas',
    highlights: [
      'Recepción directa de solicitudes y PQRS ciudadanas por consejero con radicado único y seguimiento en tiempo real con adjuntos.',
      'Chat interno renovado con confirmaciones de entrega y lectura, mensajes "Ver una vez", encuestas rápidas y plantillas de respuesta.',
      'Cuentas ciudadanas verificadas con panel privado aislado para consulta de trámites y notificaciones.',
      'Reacciones y comentarios moderados por Mesa Directiva en actas públicas, con filtro antispam y validación de sesión activa.',
    ],
  },
  {
    version: '1.3.0',
    date: '2026-10-25',
    urgency: 'normal',
    title: 'Gestión Departamental, Relevos de Mesa Directiva y Oficios oficiales',
    highlights: [
      'Módulo de Gestión e Interlocución Departamental (CDJ Tolima) con propuestas, veeduría juvenil e informes de gestión.',
      'Control de períodos de mandato y relevos programados para Mesa Directiva, Delegación Departamental y Coordinadores de Comisión.',
      'Módulo de Correspondencia, Oficios y Plantillas con radicado consecutivo automático (OF-AAAA-NNN), envío por correo y emisión masiva en lote/ZIP.',
    ],
  },
  {
    version: '1.2.0',
    date: '2026-10-08',
    urgency: 'normal',
    title: 'Planillas en vivo, Agenda Unificada, Banco de Ideas y Certificados QR',
    highlights: [
      'Planillas y hojas de cálculo CMJ con matrices en vivo conectadas a sesiones y asistencia, fórmulas seguras, snapshots versionados y exportación.',
      'Agenda y Calendario Institucional unificado para eventos propios, sesiones, cierres de votación, compromisos y convocatorias.',
      'Banco Colaborativo de Ideas para proponer iniciativas juveniles, votar apoyos y convertirlas en metas o puntos de agenda.',
      'Plan de Trabajo en vista Kanban con subtareas y emisión de certificados oficiales verificables en línea mediante código QR.',
    ],
  },
  {
    version: '1.1.0',
    date: '2026-09-20',
    urgency: 'normal',
    title: 'Archivo Documental, Votaciones Unificadas y Seguridad RBAC',
    highlights: [
      'Archivo Documental Institucional con carpetas, versiones restaurables, enlaces temporales y descarga en paquete ZIP.',
      'Sistema Unificado de Votaciones (plenarias, comisiones y cargos) con modalidad secreta, nominal o mano alzada y cálculo reglamentario de mayorías.',
      'Matriz granular de roles y permisos con flujo secuencial de aprobación especial (Presidencia → Vicepresidencia → Secretaría).',
      'Historial de Auditoría inmutable con cadena criptográfica SHA-256 y verificación de integridad en vivo.',
    ],
  },
  {
    version: '1.0.0',
    date: '2026-09-01',
    urgency: 'normal',
    title: 'Lanzamiento inicial del Portal Oficial CMJ Flandes · Tolima',
    highlights: [
      'Portal público institucional con identidad del municipio de Flandes ("Puerta de Oro del Tolima"), directorio de consejeros, comisiones, noticias y galería multimedia.',
      'Módulos base de Sesiones Plenarias, Actas, Compromisos, Encuestas ciudadanas y administración de Junta Directiva.',
      'Soporte instalable como Aplicación Web Progresiva (PWA) con modo sin conexión para consulta rápida desde celular y computador.',
    ],
  },
];

export function getLatestChangelog(): ChangelogRelease {
  return CHANGELOG_RELEASES[0];
}
