import type {
  AttendanceStatsSummary,
  CouncilorAchievementItem,
  CouncilorGoalItem,
  ParticipatoryBudgetDistribution,
  ParticipatoryBudgetSummary,
  PublicSection,
  YouthAssistantResponse,
} from '../types/cmj.ts';

export const BUDGET_CATEGORIES: Array<{
  id: 'deporte' | 'cultura' | 'empleo' | 'ambiente' | 'educacion' | 'saludMental';
  label: string;
  shortLabel: string;
  description: string;
  color: string;
}> = [
  {
    id: 'educacion',
    label: 'Educación, becas y conectividad',
    shortLabel: 'Educación',
    description: 'Pre-ICFES gratuitos, acceso universitario y laboratorios SENA en Flandes.',
    color: '#2563EB',
  },
  {
    id: 'empleo',
    label: 'Empleo joven y emprendimiento',
    shortLabel: 'Empleo',
    description: 'Capital semilla juvenil, ferias de empleo local y mentoría digital.',
    color: '#D97706',
  },
  {
    id: 'deporte',
    label: 'Deporte y parques seguros',
    shortLabel: 'Deporte',
    description: 'Iluminación de polideportivos, dotación y torneos interbarriales.',
    color: '#047857',
  },
  {
    id: 'cultura',
    label: 'Cultura, arte y turismo local',
    shortLabel: 'Cultura',
    description: 'Festivales juveniles, música tolimense, muralismo y ruta del Magdalena.',
    color: '#7C3AED',
  },
  {
    id: 'saludMental',
    label: 'Salud mental y bienestar juvenil',
    shortLabel: 'Salud Mental',
    description: 'Escuchaderos estudiantiles, prevención y acompañamiento psicosocial.',
    color: '#E11D48',
  },
  {
    id: 'ambiente',
    label: 'Medio ambiente y río Magdalena',
    shortLabel: 'Ambiente',
    description: 'Limpieza de riberas, arborización urbana y educación climática rural.',
    color: '#0D9488',
  },
];

export function validateBudgetDistribution(
  raw: Partial<Record<keyof ParticipatoryBudgetDistribution, unknown>>
): { ok: true; value: ParticipatoryBudgetDistribution } | { ok: false; error: string } {
  const keys: Array<keyof ParticipatoryBudgetDistribution> = [
    'deporte',
    'cultura',
    'empleo',
    'ambiente',
    'educacion',
    'saludMental',
  ];
  const parsed: ParticipatoryBudgetDistribution = {
    deporte: 0,
    cultura: 0,
    empleo: 0,
    ambiente: 0,
    educacion: 0,
    saludMental: 0,
  };

  let sum = 0;
  for (const key of keys) {
    const val = Number(raw[key] ?? 0);
    if (!Number.isFinite(val) || !Number.isInteger(val) || val < 0 || val > 100) {
      return { ok: false, error: 'Cada prioridad debe ser un número entero entre 0 y 100 puntos.' };
    }
    parsed[key] = val;
    sum += val;
  }

  if (sum !== 100) {
    return {
      ok: false,
      error: `La suma exacta debe ser 100 puntos (actualmente tienes ${sum}).`,
    };
  }

  return { ok: true, value: parsed };
}

export function summarizeBudgetVotes(
  rows: Array<ParticipatoryBudgetDistribution>
): ParticipatoryBudgetSummary {
  if (!rows.length) {
    return {
      totalVotes: 0,
      averages: {
        deporte: 0,
        cultura: 0,
        empleo: 0,
        ambiente: 0,
        educacion: 0,
        saludMental: 0,
      },
    };
  }
  const totals = rows.reduce(
    (acc, r) => ({
      deporte: acc.deporte + Number(r.deporte || 0),
      cultura: acc.cultura + Number(r.cultura || 0),
      empleo: acc.empleo + Number(r.empleo || 0),
      ambiente: acc.ambiente + Number(r.ambiente || 0),
      educacion: acc.educacion + Number(r.educacion || 0),
      saludMental: acc.saludMental + Number(r.saludMental || 0),
    }),
    { deporte: 0, cultura: 0, empleo: 0, ambiente: 0, educacion: 0, saludMental: 0 }
  );
  const count = rows.length;
  return {
    totalVotes: count,
    averages: {
      deporte: Math.round(totals.deporte / count),
      cultura: Math.round(totals.cultura / count),
      empleo: Math.round(totals.empleo / count),
      ambiente: Math.round(totals.ambiente / count),
      educacion: Math.round(totals.educacion / count),
      saludMental: Math.round(totals.saludMental / count),
    },
  };
}

export interface CouncilorBadge {
  id: string;
  label: string;
  detail: string;
  tone: 'emerald' | 'amber' | 'sky' | 'indigo';
}

export function computeCouncilorBadges(params: {
  roleLabel: string;
  verificado?: boolean;
  attendance?: AttendanceStatsSummary | null;
  achievements?: CouncilorAchievementItem[];
  goals?: CouncilorGoalItem[];
  heartsCount?: number;
}): CouncilorBadge[] {
  const badges: CouncilorBadge[] = [];
  if (['Presidente', 'Vicepresidente', 'Secretario'].includes(params.roleLabel)) {
    badges.push({
      id: 'mesa',
      label: `Mesa Directiva · ${params.roleLabel}`,
      detail: 'Representación y coordinación institucional del CMJ Flandes.',
      tone: 'indigo',
    });
  }
  if (params.verificado) {
    badges.push({
      id: 'verificado',
      label: 'Credencial verificada',
      detail: 'Identidad institucional avalada por la Secretaría del CMJ.',
      tone: 'emerald',
    });
  }
  if (params.attendance && params.attendance.totalRecorded >= 1 && params.attendance.percentage >= 80) {
    badges.push({
      id: 'asistencia',
      label: `Asistencia destacada (${params.attendance.percentage}%)`,
      detail: `${params.attendance.presente + params.attendance.tarde} sesiones asistidas en el período.`,
      tone: 'sky',
    });
  }
  const doneGoals = (params.goals || []).filter((g) => g.status === 'hecha').length;
  if ((params.achievements || []).length >= 2 || doneGoals >= 2) {
    badges.push({
      id: 'impulsor',
      label: 'Impulsor de iniciativas',
      detail: 'Registra logros y metas cumplidas verificables en favor de Flandes.',
      tone: 'amber',
    });
  }
  if ((params.heartsCount || 0) >= 5) {
    badges.push({
      id: 'respaldo',
      label: `Respaldo juvenil (${params.heartsCount})`,
      detail: 'Reconocimiento ciudadano activo dentro del portal.',
      tone: 'emerald',
    });
  }
  return badges;
}

export function buildVolunteerVerificationCode(suffixHex?: string): string {
  const year = new Date().getFullYear();
  const suffix = (suffixHex || Math.random().toString(16).slice(2, 8)).toUpperCase().slice(0, 6);
  return `CMJ-VOL-${year}-${suffix}`;
}

export function formatTimeRemainingSpanish(deadlineIso: string): {
  label: string;
  expired: boolean;
} {
  if (!deadlineIso) return { label: 'Permanente', expired: false };
  const target = Date.parse(deadlineIso.length === 10 ? `${deadlineIso}T23:59:59-05:00` : deadlineIso);
  if (Number.isNaN(target)) return { label: deadlineIso, expired: false };
  const diffMs = target - Date.now();
  if (diffMs <= 0) return { label: 'Plazo finalizado', expired: true };
  const days = Math.ceil(diffMs / 86_400_000);
  if (days === 1) return { label: 'Vence mañana', expired: false };
  if (days <= 7) return { label: `Quedan ${days} días`, expired: false };
  return { label: `Cierra ${deadlineIso.slice(0, 10)}`, expired: false };
}

// ============================================================================
// EDITAR AQUÍ: BASE DE CONOCIMIENTO OFFLINE Y SUGERENCIAS DEL ASISTENTE
// ============================================================================
// - Agrega o edita grupos en ASSISTANT_SUGGESTION_GROUPS para cambiar los chips.
// - Agrega reglas en OFFLINE_FAQ_RULES para responder sin conexión o sin Gemini.
// ============================================================================

export interface AssistantSuggestionGroup {
  id: string;
  label: string;
  questions: string[];
}

export const ASSISTANT_SUGGESTION_GROUPS: AssistantSuggestionGroup[] = [
  {
    id: 'participacion',
    label: 'Participación',
    questions: [
      '¿Qué hace y qué NO hace el CMJ?',
      '¿Cómo propongo una idea para mi barrio?',
      '¿Cómo funciona el presupuesto de 100 puntos?',
    ],
  },
  {
    id: 'oportunidades',
    label: 'Oportunidades',
    questions: [
      '¿Hay becas o cursos SENA vigentes?',
      '¿Cómo certifico horas de servicio social?',
      '¿Dónde registro mi colectivo juvenil?',
    ],
  },
  {
    id: 'transparencia',
    label: 'Transparencia',
    questions: [
      '¿Cómo consulto actas y verifico certificados?',
      '¿Dónde veo votaciones y asistencia del CMJ?',
      '¿Qué convocatorias y calendario hay activos?',
    ],
  },
  {
    id: 'directorio',
    label: 'Directorio',
    questions: [
      '¿Cómo contacto a un consejero o radico PQRS?',
      '¿Cuáles son las 5 comisiones del CMJ?',
      '¿Dónde veo noticias y galería de eventos?',
    ],
  },
];

interface OfflineFaqRule {
  keywords: string[];
  answer: string;
  suggestedSection: PublicSection;
  suggestedLabel: string;
  secondaryRoute?: { section: PublicSection; label: string };
}

const OFFLINE_FAQ_RULES: OfflineFaqRule[] = [
  {
    keywords: [
      'que es',
      'qué es',
      'ley 1622',
      'ley 1885',
      'funciones',
      'hace el cmj',
      'no hace',
      'para que sirve',
      'edad',
    ],
    answer:
      'El **CMJ de Flandes** es el espacio autónomo de participación juvenil (14 a 28 años) creado por las **Leyes 1622 de 2013 y 1885 de 2018**:\n• **Sí hace**: dialoga e incide ante la Alcaldía y el Concejo, formula agenda juvenil y vigila programas públicos.\n• **No hace**: no ejecuta presupuesto municipal ni nombra funcionarios.',
    suggestedSection: 'quienes_somos',
    suggestedLabel: 'Ir a ¿Qué es el CMJ?',
    secondaryRoute: { section: 'comisiones', label: 'Ver las 5 Comisiones' },
  },
  {
    keywords: [
      'idea',
      'proponer',
      'propuesta',
      'proyecto',
      'barrio',
      'vereda',
      'participar',
      'colectivo',
      'club',
      'organizacion',
    ],
    answer:
      'En **Participación Juvenil** puedes actuar de inmediato:\n• Publica propuestas para tu barrio o vereda en el **Banco de Ideas Juveniles** y vota +1 por las existentes.\n• Inscribe a tu grupo en el **Directorio de Colectivos Juveniles**.\n• Incluso sin internet, tus envíos se guardan en cola y se sincronizan al volver tu conexión.',
    suggestedSection: 'participacion',
    suggestedLabel: 'Ir a Participación Juvenil',
  },
  {
    keywords: ['presupuesto', 'prioridad', '100 puntos', 'votar presupuesto', 'inversion'],
    answer:
      'El ejercicio de **Presupuesto Participativo Juvenil** funciona así:\n• Reparte exactamente **100 puntos** entre Educación, Empleo, Deporte, Cultura, Salud Mental y Ambiente.\n• El promedio ciudadano en tiempo real orienta las prioridades que el CMJ presenta ante la Alcaldía de Flandes.',
    suggestedSection: 'participacion',
    suggestedLabel: 'Repartir mis 100 puntos',
  },
  {
    keywords: [
      'beca',
      'sena',
      'empleo',
      'trabajo',
      'oportunidad',
      'curso',
      'voluntariado',
      'servicio social',
      'horas',
      'emprendimiento',
    ],
    answer:
      'En **Oportunidades y Servicio Social** encuentras:\n• **Cartelera vigente**: becas, formación SENA, vacantes juveniles y convocatorias de emprendimiento con fecha límite.\n• **Servicio Social y Voluntariado**: regístrate, acumula horas con el CMJ y consulta tu constancia verificable por código (`CMJ-VOL-AAAA-XXXXXX`).',
    suggestedSection: 'oportunidades',
    suggestedLabel: 'Ver Oportunidades y Servicio Social',
  },
  {
    keywords: [
      'acta',
      'actas',
      'sha',
      'documento',
      'certificado',
      'verificar',
      'archivo',
      'plan de trabajo',
    ],
    answer:
      'Puedes auditar los documentos oficiales del CMJ aquí:\n• **Actas y Transparencia**: descarga actas aprobadas con código SHA-256 y firmas digitales de Mesa Directiva.\n• **Verificador de Certificados**: valida al instante constancias oficiales y actas públicas emitidas por el Consejo.',
    suggestedSection: 'documentos',
    suggestedLabel: 'Ir a Actas y Verificador',
    secondaryRoute: { section: 'transparencia', label: 'Ver Resultados y Votaciones' },
  },
  {
    keywords: [
      'votacion',
      'votaciones',
      'asistencia',
      'resultados',
      'transparencia',
      'escrutinio',
      'gestion',
      'tablero',
    ],
    answer:
      'En **Resultados y Votaciones** se publica la rendición de cuentas en vivo:\n• Porcentajes reales de asistencia por consejero y sesiones plenarias.\n• Resultados de votaciones cerradas y avances del Plan de Trabajo juvenil.',
    suggestedSection: 'transparencia',
    suggestedLabel: 'Ver Resultados y Votaciones',
    secondaryRoute: { section: 'documentos', label: 'Consultar Actas' },
  },
  {
    keywords: ['consejero', 'consejeros', 'mesa directiva', 'presidente', 'carnet', 'qr', 'quienes son'],
    answer:
      'El directorio de **Consejeros CMJ** te permite conocer a cada integrante:\n• Consulta su curul, sector o lista, comisión asignada, logros, metas y porcentaje de asistencia.\n• Descarga el **Carnet Digital con QR verificable** de cada representante vigente.',
    suggestedSection: 'consejeros',
    suggestedLabel: 'Ver Consejeros CMJ',
  },
  {
    keywords: ['comision', 'comisiones', 'mesa tecnica', 'ejes'],
    answer:
      'El CMJ Flandes trabaja mediante **5 Comisiones temáticas** que articulan educación, deporte, cultura, emprendimiento, salud mental y territorio.\n• Abre cualquier comisión para revisar sus objetivos estratégicos, integrantes y metas activas.',
    suggestedSection: 'comisiones',
    suggestedLabel: 'Explorar las 5 Comisiones',
  },
  {
    keywords: ['convocatoria', 'encuesta', 'encuestas', 'sondeo'],
    answer:
      'En **Convocatorias** puedes responder consultas juveniles vigentes y conocer las invitaciones abiertas del Consejo Municipal de Juventudes.',
    suggestedSection: 'convocatorias',
    suggestedLabel: 'Ir a Convocatorias',
  },
  {
    keywords: ['calendario', 'fecha', 'agenda', 'reunion', 'sesion', 'cuando', 'ics'],
    answer:
      'El **Calendario Público** reúne las sesiones plenarias, eventos comunitarios y fechas clave del CMJ.\n• Puedes descargar cualquier evento en formato **.ics** para guardarlo en tu celular o computador.',
    suggestedSection: 'calendario',
    suggestedLabel: 'Abrir Calendario Público',
  },
  {
    keywords: ['noticia', 'noticias', 'evento', 'eventos', 'galeria', 'fotos', 'videos', 'audios'],
    answer:
      'Mantente al día con la actividad juvenil en Flandes:\n• **Noticias y Eventos**: crónicas oficiales, comunicados e historias breves.\n• **Galería**: registro fotográfico, audiovisual y de audio de jornadas en barrios y veredas.',
    suggestedSection: 'noticias',
    suggestedLabel: 'Ver Noticias y Eventos',
    secondaryRoute: { section: 'galeria', label: 'Abrir Galería' },
  },
  {
    keywords: ['contacto', 'buzon', 'pqrs', 'radicado', 'queja', 'reclamo', 'denuncia', 'canal ciudadano', 'solicitud'],
    answer:
      '¿Necesitas radicar una solicitud formal o escribir a un consejero?\n• Usa el **Buzón y Contacto (Canal Ciudadano)** para enviar tu PQRS con seguimiento por número de radicado único y adjuntos protegidos.\n• También puedes ingresar a **Mi Canal Ciudadano** para consultar tus casos.',
    suggestedSection: 'contacto',
    suggestedLabel: 'Ir a Buzón y Contacto',
  },
  {
    keywords: [
      'receta',
      'chiste',
      'horoscopo',
      'futbol',
      'messi',
      'cripto',
      'bitcoin',
      'tarea',
      'matematicas',
      'clima',
      'novela',
      'musica',
    ],
    answer:
      'Mi especialidad es acompañarte exclusivamente en temas del **CMJ de Flandes, Tolima**:\n• Cómo funciona el Consejo (Leyes 1622 y 1885), cómo proponer ideas, becas/SENA, servicio social, actas, votaciones y canal ciudadano.\n• Elige una ruta rápida abajo o pregúntame sobre tu participación juvenil.',
    suggestedSection: 'inicio',
    suggestedLabel: 'Ir al Inicio del Portal',
    secondaryRoute: { section: 'participacion', label: 'Ir a Participación' },
  },
];

export function matchOfflineYouthAssistantFaq(question: string): YouthAssistantResponse {
  const normalized = (question || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  let bestRule: OfflineFaqRule | null = null;
  let bestScore = 0;

  for (const rule of OFFLINE_FAQ_RULES) {
    let score = 0;
    for (const kw of rule.keywords) {
      const normKw = kw.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      if (normalized.includes(normKw)) {
        score += normKw.includes(' ') ? 2.5 : 1;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestRule = rule;
    }
  }

  if (bestRule) {
    return {
      answer: bestRule.answer,
      source: 'offline_faq',
      suggestedSection: bestRule.suggestedSection,
      suggestedLabel: bestRule.suggestedLabel,
    };
  }

  return {
    answer:
      'Soy **Flandes Joven**, tu guía del Consejo Municipal de Juventudes de Flandes, Tolima.\n• Pregúntame sobre funciones del CMJ, Banco de Ideas, Presupuesto Participativo (100 pts), becas/SENA, servicio social, actas SHA-256, consejeros o radicados PQRS.',
    source: 'offline_faq',
    suggestedSection: 'participacion',
    suggestedLabel: 'Explorar Participación Juvenil',
  };
}

export function detectSuggestedRoutesForQuestion(
  question: string,
  answer?: string
): Array<{ section: PublicSection; label: string }> {
  const combined = `${question || ''} ${answer || ''}`
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  const scored: Array<{ rule: OfflineFaqRule; score: number }> = [];
  for (const rule of OFFLINE_FAQ_RULES) {
    let score = 0;
    for (const kw of rule.keywords) {
      const normKw = kw.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      if (combined.includes(normKw)) score += normKw.includes(' ') ? 2 : 1;
    }
    if (score > 0) scored.push({ rule, score });
  }
  scored.sort((a, b) => b.score - a.score);

  const routes: Array<{ section: PublicSection; label: string }> = [];
  const seen = new Set<PublicSection>();
  for (const item of scored) {
    if (!seen.has(item.rule.suggestedSection)) {
      seen.add(item.rule.suggestedSection);
      routes.push({
        section: item.rule.suggestedSection,
        label: item.rule.suggestedLabel,
      });
    }
    if (item.rule.secondaryRoute && !seen.has(item.rule.secondaryRoute.section) && routes.length < 2) {
      seen.add(item.rule.secondaryRoute.section);
      routes.push(item.rule.secondaryRoute);
    }
    if (routes.length >= 2) break;
  }
  return routes;
}

