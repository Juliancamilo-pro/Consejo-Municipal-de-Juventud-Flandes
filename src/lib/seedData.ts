import type { Commission, PortalSettings } from '../types/cmj';
export { FESTIVE_THEMES, type FestiveThemeConfig } from './festiveThemes';

export const EMPTY_PORTAL_SETTINGS: PortalSettings = {
  id: 'site_content',
  heroTitle: 'CMJ Flandes · Consejo Municipal de Juventudes',
  heroSubtitle:
    'Plataforma oficial de participación, concertación, vigilancia y agenda juvenil de Flandes, Tolima.',
  heroImageUrl: '',
  aboutText:
    'Espacio institucional del Consejo Municipal de Juventudes (CMJ) de Flandes, Tolima, en el marco de la Ley Estatutaria 1622 de 2013 y la Ley 1885 de 2018. Edita este contenido desde el Editor del Portal Público.',
  missionText: 'Por definir por la Mesa Directiva del CMJ Flandes.',
  visionText: 'Por definir por la Mesa Directiva del CMJ Flandes.',
  contactEmail: '',
  contactAddress: 'Flandes, Tolima, Colombia',
  activeTheme: 'default',
};

export const STRUCTURAL_COMMISSIONS: Commission[] = [
  {
    id: 'comision-1',
    number: 1,
    name: 'Comisión 1 - Educación, Emprendimiento y Empleo',
    iconName: 'BookOpen',
    accentColor: '#2563EB',
    coverUrl: '',
    description:
      'Espacio de trabajo del Consejo Municipal de Juventudes de Flandes para fortalecer la educación, el emprendimiento y la empleabilidad juvenil.',
    objective:
      'Impulsar oportunidades de educación, emprendimiento juvenil y empleabilidad digna para los jóvenes de Flandes.',
    goals: [],
    coordinatorName: 'Por asignar',
    workPlanSummary: '',
  },
  {
    id: 'comision-2',
    number: 2,
    name: 'Comisión 2 - Libertad Religiosa, Inclusión Social y Medio Ambiente',
    iconName: 'Leaf',
    accentColor: '#059669',
    coverUrl: '',
    description:
      'Espacio de articulación juvenil enfocado en libertad de conciencia y culto, inclusión social y sostenibilidad ambiental en el territorio.',
    objective:
      'Promover el respeto por la diversidad espiritual, la inclusión social sin barreras y el cuidado sostenible del ambiente en Flandes.',
    goals: [],
    coordinatorName: 'Por asignar',
    workPlanSummary: '',
  },
  {
    id: 'comision-3',
    number: 3,
    name: 'Comisión 3 - Equidad de Género, Salud y Deporte',
    iconName: 'HeartPulse',
    accentColor: '#E11D48',
    coverUrl: '',
    description:
      'Espacio de seguimiento a equidad de género, salud integral, bienestar mental, actividad física y deporte juvenil en Flandes.',
    objective:
      'Fomentar la equidad de género, el bienestar físico y mental, y los escenarios deportivos y recreativos juveniles.',
    goals: [],
    coordinatorName: 'Por asignar',
    workPlanSummary: '',
  },
  {
    id: 'comision-4',
    number: 4,
    name: 'Comisión 4 - Cultura, Turismo, Arte y Tecnologías de la Información',
    iconName: 'Sparkles',
    accentColor: '#0D9488',
    coverUrl: '',
    description:
      'Espacio dedicado al fomento artístico, patrimonio cultural, turismo juvenil y apropiación de tecnologías de la información.',
    objective:
      'Visibilizar el talento artístico, fortalecer el turismo local y acercar la apropiación tecnológica a la juventud flandense.',
    goals: [],
    coordinatorName: 'Por asignar',
    workPlanSummary: '',
  },
  {
    id: 'comision-5',
    number: 5,
    name: 'Comisión 5 - Participación Política, Agendas Públicas y Liderazgo',
    iconName: 'Scale',
    accentColor: '#4F46E5',
    coverUrl: '',
    description:
      'Espacio de control social, incidencia en agendas públicas, participación democrática y formación de liderazgos juveniles en Flandes.',
    objective:
      'Consolidar el liderazgo juvenil, la incidencia en políticas públicas municipales y el control social transparente.',
    goals: [],
    coordinatorName: 'Por asignar',
    workPlanSummary: '',
  },
];
