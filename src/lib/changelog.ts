import type { ChangelogChangeItem, ChangelogRelease, UpdateUrgency } from '../types/cmj.ts';

// ============================================================================
// EDITAR AQUÍ: VERSIÓN ACTUAL E HISTORIAL DE NOVEDADES (MÁXIMO 3 VERSIONES)
// ============================================================================
// Cómo publicar una futura versión (ej. 4.0.0):
// 1. Cambia "version" en package.json a "4.0.0".
// 2. Actualiza APP_VERSION = '4.0.0' y APP_RELEASE_DATE abajo.
// 3. Agrega la nueva entrada al inicio de CHANGELOG_RELEASES con isCurrent: true
//    (quitando isCurrent de la anterior) y consolidando si deseas mantener
//    la vista en máximo 3 hitos principales.
// ============================================================================

export const APP_VERSION = '3.0.0';
export const APP_RELEASE_DATE = '2026-12-10';
export const APP_DEFAULT_URGENCY: UpdateUrgency = 'normal';

const V300_CHANGES: ChangelogChangeItem[] = [
  {
    type: 'nuevo',
    text: 'Motor centralizado de audio Web Audio API con 16 eventos sutiles (clics, navegación, modales, chat, carga multimedia, temas y notificaciones), control de volumen y silenciado en cabecera, más soporte para audios propios MP3/WAV/OGG/OPUS.',
  },
  {
    type: 'nuevo',
    text: 'Reproductor AudioPlayer personalizado con forma de onda interactiva, velocidad 1x–2x, silencio y compatibilidad ampliada para 13 formatos de audio (.mp3, .wav, .ogg, .oga, .opus, .aac, .m4a, .flac, .weba, .webm, .aiff, .amr, .3gp) y descarga de respaldo.',
  },
  {
    type: 'nuevo',
    text: 'Cargador multimedia potenciado con grabación de audio directa en el navegador y captura fotográfica en vivo mediante cámara web (con cambio frontal/trasera y respaldo nativo).',
  },
  {
    type: 'mejorado',
    text: 'Chat CMJ renovado: burbujas adaptadas con alto contraste a los 25 temas festivos y modo claro/oscuro, previsualización de audio y video antes de enviar, indicador animado de escritura en el hilo y botón flotante mejorado.',
  },
  {
    type: 'mejorado',
    text: 'Asistente inteligente "Flandes Joven" modernizado con historial persistente en el navegador, botón para limpiar conversación, chips por categorías, respuestas formateadas en viñetas, rutas directas y guía offline ampliada a las 13 secciones.',
  },
  {
    type: 'mejorado',
    text: 'Sistema de diseño documentado con marcadores "EDITAR AQUÍ:", tokens CSS unificados, historial limpio en 3 versiones mayores con línea de tiempo y README.md integral en español.',
  },
  {
    type: 'corregido',
    text: 'Corrección de contraste en tarjetas internas de encuestas, convocatorias, citas, enlaces y reproductores de voz dentro de burbujas propias bajo todos los temas y modo oscuro.',
  },
];

const V200_CHANGES: ChangelogChangeItem[] = [
  {
    type: 'nuevo',
    text: 'Plataforma viva de participación juvenil: Presupuesto Participativo de 100 puntos en tiempo real, Banco de Ideas Juveniles con votos +1, Directorio de Colectivos, Cartelera de Oportunidades (becas/SENA/empleo) y Voluntariado con constancia verificable.',
  },
  {
    type: 'nuevo',
    text: 'Carnet Digital del Consejero con código QR e Insignias de Gestión, Guía Interactiva "Entiende el CMJ" (Ley 1622/1885 + Quiz), Tablero de Gestión en Vivo, Asistente "Flandes Joven" y Modo Offline Lite PWA con archivos .ics.',
  },
  {
    type: 'nuevo',
    text: 'Elección de Mesa Directiva en tarjetón único guiado con bloqueo FOR UPDATE, aislamiento de voto secreto, recibos vote_receipts, escrutinio animado con segunda vuelta automática y relevos programados 2027.',
  },
  {
    type: 'nuevo',
    text: '25 temas festivos de Flandes, Tolima y Colombia con calendario automático (Semana Santa y fechas móviles), creador de temas personalizados y nomenclatura oficial de las 5 Comisiones.',
  },
  {
    type: 'mejorado',
    text: 'Actas en 7 secciones con autollenado de quórum, bloque reutilizable "Orden del día", mapeo de firmas digitales por cargo, carga de PDFs firmados y exportación auténtica a Word (.docx) y Excel (.xlsx).',
  },
  {
    type: 'mejorado',
    text: 'Asistencias normalizadas con check-in QR proyectable, flujo de excusas y protección integral de datos personales (Ley 1581 de 2012) en directorio y APIs públicas.',
  },
  {
    type: 'corregido',
    text: 'Corrección de marcado inmediato de asistencia en actas, edición de asistentes sincronizados, publicación libre sin alterar fechas y espaciado responsivo en formularios de acceso y portal.',
  },
];

const V100_CHANGES: ChangelogChangeItem[] = [
  {
    type: 'nuevo',
    text: 'Lanzamiento oficial del Portal CMJ Flandes ("Puerta de Oro del Tolima"): portal público institucional, directorio de consejeros, comisiones, noticias, galería, calendario y soporte PWA instalable.',
  },
  {
    type: 'nuevo',
    text: 'Módulos base de Sesiones Plenarias, Actas, Compromisos, Plan de Trabajo Kanban, Banco Colaborativo de Ideas, Agenda Institucional y Certificados oficiales verificables con QR.',
  },
  {
    type: 'nuevo',
    text: 'Archivo Documental con versiones y paquetes ZIP, Planillas Excel en vivo con fórmulas seguras, Gestión Departamental (CDJ Tolima) y módulo de Correspondencia y Oficios (OF-AAAA-NNN).',
  },
  {
    type: 'nuevo',
    text: 'Chat interno CMJ con salas por comisión y grupos gobernados, notas de voz, "Ver una vez", encuestas rápidas y Canal Ciudadano PQRS con cuentas verificadas.',
  },
  {
    type: 'mejorado',
    text: 'Sistema Unificado de Votaciones (secreta, nominal y mano alzada), matriz granular RBAC con aprobación especial secuencial y bitácora de auditoría inmutable con cadena SHA-256.',
  },
];

export const CHANGELOG_RELEASES: ChangelogRelease[] = [
  {
    version: '3.0.0',
    date: 'Diciembre de 2026',
    urgency: 'normal',
    isCurrent: true,
    title: 'Versión Final: Sistema de Audio, Multimedia Universal, Chat Renovado y Asistente Inteligente',
    highlights: V300_CHANGES.map((c) => c.text),
    changes: V300_CHANGES,
  },
  {
    version: '2.0.0',
    date: 'Diciembre de 2026',
    urgency: 'normal',
    title: 'Participación Viva, Blindaje Electoral, Actas en 7 Secciones y 25 Temas del Tolima',
    highlights: V200_CHANGES.map((c) => c.text),
    changes: V200_CHANGES,
  },
  {
    version: '1.0.0',
    date: '02/11/2026',
    urgency: 'normal',
    title: 'Lanzamiento Fundacional del Portal Oficial CMJ Flandes · Tolima',
    highlights: V100_CHANGES.map((c) => c.text),
    changes: V100_CHANGES,
  },
];

export function getLatestChangelog(): ChangelogRelease {
  return CHANGELOG_RELEASES[0];
}
