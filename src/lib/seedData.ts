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
    name: 'Comisión de Educación, Cultura y Deporte',
    iconName: 'BookOpen',
    accentColor: '#2563EB',
    coverUrl: '',
    description:
      'Espacio de trabajo del Consejo Municipal de Juventudes de Flandes para iniciativas educativas, culturales y deportivas.',
    coordinatorName: 'Por asignar',
    workPlanSummary: '',
  },
  {
    id: 'comision-2',
    number: 2,
    name: 'Comisión de Empleo, Emprendimiento e Innovación',
    iconName: 'Briefcase',
    accentColor: '#059669',
    coverUrl: '',
    description:
      'Espacio de trabajo juvenil enfocado en emprendimiento, formación laboral y desarrollo económico en Flandes.',
    coordinatorName: 'Por asignar',
    workPlanSummary: '',
  },
  {
    id: 'comision-3',
    number: 3,
    name: 'Comisión de Salud Mental, Bienestar y Recreación',
    iconName: 'HeartPulse',
    accentColor: '#E11D48',
    coverUrl: '',
    description:
      'Espacio de seguimiento a bienestar integral, salud mental y convivencia juvenil en el municipio.',
    coordinatorName: 'Por asignar',
    workPlanSummary: '',
  },
  {
    id: 'comision-4',
    number: 4,
    name: 'Comisión de Ambiente, Territorio y Sostenibilidad',
    iconName: 'Leaf',
    accentColor: '#0D9488',
    coverUrl: '',
    description:
      'Espacio de gestión ambiental, cuidado del entorno urbano y rural y participación territorial juvenil.',
    coordinatorName: 'Por asignar',
    workPlanSummary: '',
  },
  {
    id: 'comision-5',
    number: 5,
    name: 'Comisión de Derechos Humanos, Participación y Control Social',
    iconName: 'Scale',
    accentColor: '#4F46E5',
    coverUrl: '',
    description:
      'Espacio de control social, transparencia institucional, veeduría y derechos juveniles en Flandes.',
    coordinatorName: 'Por asignar',
    workPlanSummary: '',
  },
];
