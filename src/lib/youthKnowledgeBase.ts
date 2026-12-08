import type {
  AttendanceStatsSummary,
  CouncilorAchievementItem,
  CouncilorGoalItem,
  ParticipatoryBudgetDistribution,
  ParticipatoryBudgetSummary,
  PublicSection,
  YouthAssistantResponse,
} from '../types/cmj.ts';

export type FlandesMacroZone =
  | 'fluvial'
  | 'urbano_centro'
  | 'urbano_norte'
  | 'urbano_sur'
  | 'rural';

export interface FlandesSectorDef {
  id: string;
  name: string;
  shortName: string;
  zoneType: 'urbano' | 'rural' | 'rio';
  macroZone: FlandesMacroZone;
  summary: string;
}

export const FLANDES_MACRO_ZONES: Array<{
  id: FlandesMacroZone;
  title: string;
  subtitle: string;
  zoneType: 'urbano' | 'rural' | 'rio';
}> = [
  {
    id: 'fluvial',
    title: 'Corredor Fluvial Río Magdalena',
    subtitle: 'Malecón, riberas y zona turística frente al Magdalena',
    zoneType: 'rio',
  },
  {
    id: 'urbano_centro',
    title: 'Centro y Sector Fundacional',
    subtitle: 'Casco histórico, Puente Férreo, parque principal y comercio',
    zoneType: 'urbano',
  },
  {
    id: 'urbano_norte',
    title: 'Barrios Urbanos Norte y Oriente',
    subtitle: 'Sectores residenciales tradicionales, aeropuerto y eje vial',
    zoneType: 'urbano',
  },
  {
    id: 'urbano_sur',
    title: 'Barrios Urbanos Sur y Occidente',
    subtitle: 'Comunidades juveniles en crecimiento y equipamiento barrial',
    zoneType: 'urbano',
  },
  {
    id: 'rural',
    title: 'Zona Rural (7 Veredas Oficiales)',
    subtitle: 'Topacio, El Colegio, Paradero I y II, Camalá, Puerta Blanca y El Paraíso',
    zoneType: 'rural',
  },
];

export const FLANDES_SECTORS: FlandesSectorDef[] = [
  // Corredor Fluvial
  {
    id: 'rio_magdalena',
    name: 'Malecón y Sector Río Magdalena',
    shortName: 'Malecón Río Magdalena',
    zoneType: 'rio',
    macroZone: 'fluvial',
    summary: 'Zona ribereña, turismo juvenil, gastronomía y recreación frente al río Magdalena.',
  },
  // Centro y Fundacional
  {
    id: 'centro',
    name: 'Barrio Centro y Parque Principal',
    shortName: 'Centro / Parque Principal',
    zoneType: 'urbano',
    macroZone: 'urbano_centro',
    summary: 'Sede institucional, Casa de la Cultura, comercio central y encuentros juveniles.',
  },
  {
    id: 'puente_ferreo',
    name: 'Triángulo y Puente Férreo',
    shortName: 'Triángulo / Puente Férreo',
    zoneType: 'urbano',
    macroZone: 'urbano_centro',
    summary: 'Corredor histórico ferroviario, acceso vial desde Girardot y comercio juvenil.',
  },
  {
    id: 'obrero',
    name: 'Barrio Obrero',
    shortName: 'Barrio Obrero',
    zoneType: 'urbano',
    macroZone: 'urbano_centro',
    summary: 'Sector tradicional céntrico con vida comunitaria y comercio vecinal.',
  },
  {
    id: 'las_quintas',
    name: 'Barrio Las Quintas y Quintas Ferroviarias',
    shortName: 'Las Quintas',
    zoneType: 'urbano',
    macroZone: 'urbano_centro',
    summary: 'Zona residencial tradicional, canchas barriales y colegios públicos.',
  },
  {
    id: 'casa_nueva',
    name: 'Barrio Casa Nueva',
    shortName: 'Casa Nueva',
    zoneType: 'urbano',
    macroZone: 'urbano_centro',
    summary: 'Sector urbano histórico con fuerte participación de familias y jóvenes.',
  },
  // Barrios Urbanos Norte y Oriente
  {
    id: 'aeropuerto_santiago_vila',
    name: 'Sector Aeropuerto y Santiago Vila',
    shortName: 'Aeropuerto Santiago Vila',
    zoneType: 'urbano',
    macroZone: 'urbano_norte',
    summary: 'Corredor aeroportuario, proyección logística y emprendimientos juveniles.',
  },
  {
    id: 'santofimio',
    name: 'Barrio Santofimio',
    shortName: 'Barrio Santofimio',
    zoneType: 'urbano',
    macroZone: 'urbano_norte',
    summary: 'Sector residencial conectado al eje urbano norte de Flandes.',
  },
  {
    id: 'libertador',
    name: 'Barrio Libertador',
    shortName: 'Barrio Libertador',
    zoneType: 'urbano',
    macroZone: 'urbano_norte',
    summary: 'Comunidad residencial con iniciativas deportivas y culturales barriales.',
  },
  {
    id: 'la_esperanza',
    name: 'Barrio La Esperanza',
    shortName: 'Barrio La Esperanza',
    zoneType: 'urbano',
    macroZone: 'urbano_norte',
    summary: 'Sector urbano con liderazgos juveniles y proyectos comunitarios.',
  },
  {
    id: 'pakistan',
    name: 'Barrio Pakistán',
    shortName: 'Barrio Pakistán',
    zoneType: 'urbano',
    macroZone: 'urbano_norte',
    summary: 'Barrio tradicional con procesos comunitarios y espacios deportivos.',
  },
  {
    id: 'el_tesoro',
    name: 'Barrio El Tesoro',
    shortName: 'Barrio El Tesoro',
    zoneType: 'urbano',
    macroZone: 'urbano_norte',
    summary: 'Sector urbano con enfoque en convivencia, iluminación y recreación.',
  },
  {
    id: 'alfonso_lopez',
    name: 'Barrio Alfonso López',
    shortName: 'Alfonso López',
    zoneType: 'urbano',
    macroZone: 'urbano_norte',
    summary: 'Comunidad residencial con actividad juvenil deportiva y educativa.',
  },
  {
    id: 'la_holanda',
    name: 'Barrio La Holanda',
    shortName: 'La Holanda',
    zoneType: 'urbano',
    macroZone: 'urbano_norte',
    summary: 'Sector barrial con iniciativas de seguridad vial y espacios públicos.',
  },
  {
    id: 'los_dibujos',
    name: 'Barrio Los Dibujos',
    shortName: 'Los Dibujos',
    zoneType: 'urbano',
    macroZone: 'urbano_norte',
    summary: 'Zona residencial tradicional del casco urbano de Flandes.',
  },
  {
    id: 'la_victoria',
    name: 'Barrio La Victoria',
    shortName: 'La Victoria',
    zoneType: 'urbano',
    macroZone: 'urbano_norte',
    summary: 'Sector urbano con participación cultural y liderazgo vecinal.',
  },
  // Barrios Urbanos Sur y Occidente
  {
    id: 'villa_esperanza',
    name: 'Barrio Villa Esperanza',
    shortName: 'Villa Esperanza',
    zoneType: 'urbano',
    macroZone: 'urbano_sur',
    summary: 'Sector en expansión con escuelas deportivas y liderazgo comunitario juvenil.',
  },
  {
    id: 'gaitan',
    name: 'Barrio Gaitán',
    shortName: 'Barrio Gaitán',
    zoneType: 'urbano',
    macroZone: 'urbano_sur',
    summary: 'Barrio tradicional con juventudes activas en deporte y cultura.',
  },
  {
    id: 'alto_de_la_cruz',
    name: 'Barrio Alto de la Cruz y La Paz',
    shortName: 'Alto de la Cruz',
    zoneType: 'urbano',
    macroZone: 'urbano_sur',
    summary: 'Comunidad juvenil activa en cultura, seguridad vial e iluminación comunitaria.',
  },
  {
    id: 'ayacucho',
    name: 'Barrio Ayacucho',
    shortName: 'Barrio Ayacucho',
    zoneType: 'urbano',
    macroZone: 'urbano_sur',
    summary: 'Sector residencial conectado al área urbana sur-occidental.',
  },
  {
    id: 'guaterlo',
    name: 'Barrio Guaterlo',
    shortName: 'Barrio Guaterlo',
    zoneType: 'urbano',
    macroZone: 'urbano_sur',
    summary: 'Comunidad urbana con necesidades en infraestructura juvenil y parques.',
  },
  {
    id: 'la_palma',
    name: 'Barrio La Palma',
    shortName: 'Barrio La Palma',
    zoneType: 'urbano',
    macroZone: 'urbano_sur',
    summary: 'Sector barrial con iniciativas comunitarias y deportivas.',
  },
  {
    id: 'villa_leonor',
    name: 'Barrio Villa Leonor',
    shortName: 'Villa Leonor',
    zoneType: 'urbano',
    macroZone: 'urbano_sur',
    summary: 'Zona residencial con participación de juventudes y madres comunitarias.',
  },
  {
    id: 'el_progreso',
    name: 'Barrio El Progreso',
    shortName: 'El Progreso',
    zoneType: 'urbano',
    macroZone: 'urbano_sur',
    summary: 'Sector urbano enfocado en empleo joven, cultura y equipamiento.',
  },
  {
    id: 'las_acacias',
    name: 'Barrio Las Acacias',
    shortName: 'Las Acacias',
    zoneType: 'urbano',
    macroZone: 'urbano_sur',
    summary: 'Urbanización y sector residencial con ambiente familiar y deportivo.',
  },
  {
    id: 'el_esfuerzo',
    name: 'Barrio El Esfuerzo',
    shortName: 'El Esfuerzo',
    zoneType: 'urbano',
    macroZone: 'urbano_sur',
    summary: 'Comunidad activa en organización juvenil y mejoramiento de entorno.',
  },
  {
    id: 'providencia',
    name: 'Barrio Providencia',
    shortName: 'Providencia',
    zoneType: 'urbano',
    macroZone: 'urbano_sur',
    summary: 'Sector residencial urbano de Flandes con proyección comunitaria.',
  },
  // Las 7 Veredas Oficiales de Flandes, Tolima
  {
    id: 'vereda_topacio',
    name: 'Vereda Topacio',
    shortName: 'Vereda Topacio',
    zoneType: 'rural',
    macroZone: 'rural',
    summary: 'Juventud rural, emprendimientos agrícolas arroceros y conectividad educativa.',
  },
  {
    id: 'vereda_colegio',
    name: 'Vereda El Colegio',
    shortName: 'Vereda El Colegio',
    zoneType: 'rural',
    macroZone: 'rural',
    summary: 'Comunidad rural del sur de Flandes, transporte escolar y cuidado del agua.',
  },
  {
    id: 'vereda_paradero_1',
    name: 'Vereda Paradero I',
    shortName: 'Vereda Paradero I',
    zoneType: 'rural',
    macroZone: 'rural',
    summary: 'Sector rural agrícola con iniciativas juveniles de educación y vías rurales.',
  },
  {
    id: 'vereda_paradero_2',
    name: 'Vereda Paradero II',
    shortName: 'Vereda Paradero II',
    zoneType: 'rural',
    macroZone: 'rural',
    summary: 'Comunidad campesina enfocada en conectividad, deporte rural y cultura.',
  },
  {
    id: 'vereda_camala',
    name: 'Vereda Camalá',
    shortName: 'Vereda Camalá',
    zoneType: 'rural',
    macroZone: 'rural',
    summary: 'Zona rural estratégica de producción agrícola y organización juvenil campesina.',
  },
  {
    id: 'vereda_puerta_blanca',
    name: 'Vereda Puerta Blanca',
    shortName: 'Vereda Puerta Blanca',
    zoneType: 'rural',
    macroZone: 'rural',
    summary: 'Comunidad rural con prioridad en movilidad, ambiente y oportunidades SENA.',
  },
  {
    id: 'vereda_el_paraiso',
    name: 'Vereda El Paraíso',
    shortName: 'Vereda El Paraíso',
    zoneType: 'rural',
    macroZone: 'rural',
    summary: 'Vereda de Flandes comprometida con turismo ecológico, deporte y agroemprendimiento.',
  },
];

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

interface OfflineFaqRule {
  keywords: string[];
  answer: string;
  suggestedSection: PublicSection;
  suggestedLabel: string;
}

const OFFLINE_FAQ_RULES: OfflineFaqRule[] = [
  {
    keywords: ['que es', 'qué es', 'ley 1622', 'ley 1885', 'funciones', 'hace el cmj', 'para que sirve'],
    answer:
      'El Consejo Municipal de Juventudes (CMJ) de Flandes es el mecanismo autónomo de participación, concertación, vigilancia y control de la gestión pública juvenil creado por las Leyes 1622 de 2013 y 1885 de 2018. Dialoga con la Alcaldía y el Concejo Municipal, construye agenda juvenil y vigila programas para jóvenes entre 14 y 28 años, aunque NO maneja presupuesto directo ni nombra funcionarios.',
    suggestedSection: 'quienes_somos',
    suggestedLabel: 'Ir a ¿Qué es el CMJ?',
  },
  {
    keywords: ['idea', 'proponer', 'propuesta', 'proyecto', 'bache', 'parque', 'barrio', 'vereda', 'mapa'],
    answer:
      'Puedes participar de dos formas directas: en el Banco de Ideas Juveniles para proponer iniciativas por comisión o en el Mapa Territorial de Flandes para reportar necesidades de tu barrio o vereda (iluminación, deporte, ambiente, cultura). Incluso sin internet, tus aportes quedan guardados en cola y se envían solos al reconectarte.',
    suggestedSection: 'participacion',
    suggestedLabel: 'Ir a Participación Juvenil',
  },
  {
    keywords: ['presupuesto', 'prioridad', 'puntos', 'votar presupuesto'],
    answer:
      'En el módulo de Presupuesto Participativo Juvenil puedes repartir exactamente 100 puntos entre Educación, Empleo, Deporte, Cultura, Salud Mental y Ambiente. Los resultados se promedian en tiempo real para orientar las propuestas del CMJ ante la Alcaldía de Flandes.',
    suggestedSection: 'participacion',
    suggestedLabel: 'Repartir mis 100 puntos',
  },
  {
    keywords: ['beca', 'sena', 'empleo', 'trabajo', 'oportunidad', 'convocatoria', 'curso', 'voluntariado', 'servicio social', 'horas'],
    answer:
      'En la Cartelera de Oportunidades publicamos becas, vacantes juveniles, cursos SENA y capital semilla con filtro por categoría. Debajo encuentras el registro de Voluntariado y Servicio Social del CMJ para sumar y certificar horas sociales con código verificable.',
    suggestedSection: 'oportunidades',
    suggestedLabel: 'Ver Oportunidades y Servicio Social',
  },
  {
    keywords: ['acta', 'actas', 'sesion', 'sesiones', 'verificar', 'sha', 'certificado', 'voto', 'votacion'],
    answer:
      'Todas las actas autorizadas se publican en la sección Actas y Transparencia con código de integridad SHA-256 y firmas institucionales verificables. También puedes verificar certificados por código o consultar resultados de votaciones y elecciones de Mesa Directiva.',
    suggestedSection: 'documentos',
    suggestedLabel: 'Ver Actas y Verificador',
  },
  {
    keywords: ['consejero', 'consejeros', 'colectivo', 'club', 'organizacion', 'contacto', 'radicado', 'pqrs'],
    answer:
      'En el directorio de Consejeros puedes abrir la ficha de cada representante, ver sus logros, metas, asistencias y descargar su Carnet Digital verificable con QR. Además puedes registrar tu colectivo juvenil en el directorio o enviar un radicado por el Canal Ciudadano.',
    suggestedSection: 'consejeros',
    suggestedLabel: 'Ver Consejeros CMJ',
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
        score += normKw.includes(' ') ? 2 : 1;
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
      'Soy Flandes Joven, la guía del Consejo Municipal de Juventudes de Flandes, Tolima. Pregúntame cómo proponer una idea juvenil, reportar una necesidad de tu barrio o vereda en el mapa, consultar becas y horas de servicio social, o verificar actas y certificados del CMJ.',
    source: 'offline_faq',
    suggestedSection: 'participacion',
    suggestedLabel: 'Explorar Participación Juvenil',
  };
}
