import type {
  BuiltinFestiveThemeId,
  CustomFestiveTheme,
  FestiveThemeId,
  PortalSettings,
  ResolvedThemeInfo,
  ThemeAmbientEffect,
  ThemeCategory,
  ThemeMode,
  ThemePaletteTokens,
  ThemePatternId,
  ThemeScheduleEntry,
  ThemeSoundPreset,
} from '../types/cmj.ts';

export interface ThemeCalendarRule {
  kind: 'fixed' | 'fixed_multi' | 'nth_weekday' | 'easter_offset';
  /** Regla principal */
  month?: number; // 1..12
  day?: number; // 1..31
  /** Reglas múltiples (ej: 20 de julio y 7 de agosto, o 22 de abril y 5 de junio) */
  dates?: Array<{ month: number; day: number; label?: string; daysBefore?: number; daysAfter?: number }>;
  /** Regla móvil: 0=Domingo .. 6=Sábado, nth=1..5 (-1 último) */
  weekday?: number;
  nth?: number;
  /** Rango respecto a Pascua (domingo de resurrección = 0) */
  easterOffsetStart?: number;
  easterOffsetEnd?: number;
  /** Ventana alrededor de fecha fija o móvil */
  daysBefore?: number;
  daysAfter?: number;
  /** Prioridad para desempate de fechas superpuestas (mayor gana) */
  priority: number;
  eventLabel: string;
}

export interface FestiveThemeConfig {
  id: BuiltinFestiveThemeId;
  name: string;
  subtitle: string;
  greeting: string;
  ribbonText: string;
  category: ThemeCategory;
  emoji: string;
  accentGradient: string;
  bannerBg: string;
  patternId: ThemePatternId;
  ambientEffect: ThemeAmbientEffect;
  soundPreset: ThemeSoundPreset;
  light: ThemePaletteTokens;
  dark: ThemePaletteTokens;
  calendarRule?: ThemeCalendarRule;
}

export const THEME_CATEGORY_LABELS: Record<ThemeCategory, string> = {
  institucional: 'Institucional CMJ',
  flandes_tolima: 'Flandes y Tolima',
  colombia: 'Fechas de Colombia',
  especial: 'Eventos y Modos Especiales',
  personalizado: 'Temas Personalizados',
};

export const FESTIVE_THEMES: FestiveThemeConfig[] = [
  {
    id: 'default',
    name: 'Identidad Institucional CMJ',
    subtitle: 'Paleta oficial juvenil de Flandes, Tolima',
    greeting: '¡Construyamos juntos el futuro joven de Flandes!',
    ribbonText: '',
    category: 'institucional',
    emoji: '🏛️',
    accentGradient: 'from-emerald-700 via-teal-600 to-amber-500',
    bannerBg: 'bg-emerald-800 text-white',
    patternId: 'none',
    ambientEffect: 'none',
    soundPreset: 'none',
    light: {
      bg: '#f4f7fb',
      surface: '#ffffff',
      surfaceMuted: '#edf2f7',
      border: '#cbd5e1',
      text: '#0f172a',
      textMuted: '#475569',
      accent: '#047857',
      accentStrong: '#065f46',
      accentContrast: '#ffffff',
      secondary: '#d97706',
      heroBg: '#064e3b',
      bannerBg: '#065f46',
      bannerText: '#ffffff',
      themeColor: '#047857',
    },
    dark: {
      bg: '#070c16',
      surface: '#0f172a',
      surfaceMuted: '#172235',
      border: '#2a3950',
      text: '#f1f5f9',
      textMuted: '#cbd5e1',
      accent: '#10b981',
      accentStrong: '#34d399',
      accentContrast: '#022c22',
      secondary: '#fbbf24',
      heroBg: '#022c22',
      bannerBg: '#064e3b',
      bannerText: '#ecfdf5',
      themeColor: '#065f46',
    },
  },
  {
    id: 'aniversario_flandes',
    name: 'Aniversario de Flandes',
    subtitle: '5 de enero de 1954 · Orgullo ribereño del Magdalena y Coello',
    greeting: '¡Feliz Aniversario, Flandes! Juventud comprometida con nuestro municipio',
    ribbonText: 'Conmemoramos el Aniversario de Flandes, Tolima · Historia, río y futuro juvenil',
    category: 'flandes_tolima',
    emoji: '🌉',
    accentGradient: 'from-emerald-700 via-amber-500 to-sky-600',
    bannerBg: 'bg-gradient-to-r from-emerald-800 via-teal-700 to-amber-700 text-white',
    patternId: 'waves',
    ambientEffect: 'confetti',
    soundPreset: 'chime',
    light: {
      bg: '#f4fbf7',
      surface: '#ffffff',
      surfaceMuted: '#ecfdf5',
      border: '#ccebd9',
      text: '#0f172a',
      textMuted: '#3f5349',
      accent: '#047857',
      accentStrong: '#065f46',
      accentContrast: '#ffffff',
      secondary: '#b45309',
      heroBg: '#064e3b',
      bannerBg: '#047857',
      bannerText: '#ffffff',
      themeColor: '#047857',
    },
    dark: {
      bg: '#06120e',
      surface: '#0d1e17',
      surfaceMuted: '#132a21',
      border: '#1f4234',
      text: '#f8fafc',
      textMuted: '#a7c4b5',
      accent: '#34d399',
      accentStrong: '#10b981',
      accentContrast: '#022c22',
      secondary: '#fbbf24',
      heroBg: '#042f22',
      bannerBg: '#065f46',
      bannerText: '#ffffff',
      themeColor: '#065f46',
    },
    calendarRule: {
      kind: 'fixed',
      month: 1,
      day: 5,
      daysBefore: 2,
      daysAfter: 2,
      priority: 94,
      eventLabel: 'Aniversario de Flandes (5 de enero)',
    },
  },
  {
    id: 'san_pedro',
    name: 'Fiestas del San Pedro y San Juan',
    subtitle: 'Tradición folclórica, bambuco y tambora del Tolima',
    greeting: '¡Que viva el San Pedro en Flandes y todo el Tolima!',
    ribbonText: 'Celebramos el San Pedro y San Juan · Folclor, bambuco y juventud tolimense',
    category: 'flandes_tolima',
    emoji: '🥁',
    accentGradient: 'from-red-700 via-amber-600 to-yellow-500',
    bannerBg: 'bg-gradient-to-r from-red-800 via-amber-700 to-yellow-700 text-white',
    patternId: 'tolima_folk',
    ambientEffect: 'papel_picado',
    soundPreset: 'drum',
    light: {
      bg: '#fffaf5',
      surface: '#ffffff',
      surfaceMuted: '#fef3e7',
      border: '#f5d5b8',
      text: '#1c120c',
      textMuted: '#6b4730',
      accent: '#b91c1c',
      accentStrong: '#991b1b',
      accentContrast: '#ffffff',
      secondary: '#b45309',
      heroBg: '#7c2d12',
      bannerBg: '#991b1b',
      bannerText: '#ffffff',
      themeColor: '#b91c1c',
    },
    dark: {
      bg: '#160b07',
      surface: '#22120c',
      surfaceMuted: '#321b12',
      border: '#4d2b1d',
      text: '#fef7f0',
      textMuted: '#d8b49e',
      accent: '#f87171',
      accentStrong: '#ef4444',
      accentContrast: '#2a0808',
      secondary: '#fbbf24',
      heroBg: '#451209',
      bannerBg: '#7f1d1d',
      bannerText: '#fef2f2',
      themeColor: '#7f1d1d',
    },
    calendarRule: {
      kind: 'fixed',
      month: 6,
      day: 29,
      daysBefore: 6,
      daysAfter: 3,
      priority: 95,
      eventLabel: 'Fiestas del San Pedro y San Juan',
    },
  },
  {
    id: 'festival_folclorico',
    name: 'Festival Folclórico Colombiano',
    subtitle: 'Capital Musical de Colombia · Danza y cultura del Tolima',
    greeting: '¡Vibra el Tolima con el Festival Folclórico Colombiano!',
    ribbonText: 'Festival Folclórico del Tolima · Talento, música tradicional y cultura juvenil',
    category: 'flandes_tolima',
    emoji: '🎶',
    accentGradient: 'from-amber-600 via-orange-600 to-rose-600',
    bannerBg: 'bg-gradient-to-r from-amber-700 via-orange-700 to-rose-700 text-white',
    patternId: 'tolima_folk',
    ambientEffect: 'confetti',
    soundPreset: 'drum',
    light: {
      bg: '#fffcf5',
      surface: '#ffffff',
      surfaceMuted: '#fef3c7',
      border: '#fde68a',
      text: '#1f1608',
      textMuted: '#6e5225',
      accent: '#b45309',
      accentStrong: '#92400e',
      accentContrast: '#ffffff',
      secondary: '#be123c',
      heroBg: '#78350f',
      bannerBg: '#92400e',
      bannerText: '#ffffff',
      themeColor: '#b45309',
    },
    dark: {
      bg: '#151006',
      surface: '#211909',
      surfaceMuted: '#31250e',
      border: '#4d3a18',
      text: '#fefce8',
      textMuted: '#d6c18d',
      accent: '#fbbf24',
      accentStrong: '#f59e0b',
      accentContrast: '#291a03',
      secondary: '#fb7185',
      heroBg: '#451a03',
      bannerBg: '#78350f',
      bannerText: '#fef3c7',
      themeColor: '#78350f',
    },
    calendarRule: {
      kind: 'fixed',
      month: 6,
      day: 20,
      daysBefore: 4,
      daysAfter: 2,
      priority: 86,
      eventLabel: 'Festival Folclórico Colombiano',
    },
  },
  {
    id: 'rio_naturaleza',
    name: 'Río Magdalena y Naturaleza',
    subtitle: 'Conservación del Magdalena, el Coello y nuestros ecosistemas',
    greeting: '¡Cuidemos el Río Magdalena y el territorio verde de Flandes!',
    ribbonText: 'Territorio Vivo y Sostenible · Cuidado del Río Magdalena, agua y biodiversidad',
    category: 'flandes_tolima',
    emoji: '🌊',
    accentGradient: 'from-cyan-600 via-teal-600 to-emerald-600',
    bannerBg: 'bg-gradient-to-r from-cyan-800 via-teal-700 to-emerald-700 text-white',
    patternId: 'waves',
    ambientEffect: 'bubbles',
    soundPreset: 'chime',
    light: {
      bg: '#f2fbfb',
      surface: '#ffffff',
      surfaceMuted: '#e6f7f7',
      border: '#bae6e8',
      text: '#082529',
      textMuted: '#335c61',
      accent: '#0e7490',
      accentStrong: '#155e75',
      accentContrast: '#ffffff',
      secondary: '#047857',
      heroBg: '#164e63',
      bannerBg: '#0e7490',
      bannerText: '#ffffff',
      themeColor: '#0e7490',
    },
    dark: {
      bg: '#061518',
      surface: '#0b2126',
      surfaceMuted: '#123138',
      border: '#1c4a54',
      text: '#ecfeff',
      textMuted: '#99ccd4',
      accent: '#22d3ee',
      accentStrong: '#06b6d4',
      accentContrast: '#06262c',
      secondary: '#34d399',
      heroBg: '#083344',
      bannerBg: '#155e75',
      bannerText: '#ecfeff',
      themeColor: '#155e75',
    },
    calendarRule: {
      kind: 'fixed_multi',
      dates: [
        { month: 4, day: 22, label: 'Día de la Tierra (22 de abril)', daysBefore: 1, daysAfter: 1 },
        { month: 6, day: 5, label: 'Día Mundial del Medio Ambiente (5 de junio)', daysBefore: 1, daysAfter: 1 },
      ],
      priority: 74,
      eventLabel: 'Día de la Naturaleza y Río Magdalena',
    },
  },
  {
    id: 'semana_juventud',
    name: 'Semana de la Juventud Flandes',
    subtitle: '12 de agosto · Liderazgo, arte, deporte e innovación juvenil',
    greeting: '¡Es nuestra semana! Juventud de Flandes transformando el presente',
    ribbonText: 'Semana de la Juventud en Flandes · Cultura, participación y liderazgo joven',
    category: 'flandes_tolima',
    emoji: '🚀',
    accentGradient: 'from-indigo-600 via-violet-600 to-cyan-500',
    bannerBg: 'bg-gradient-to-r from-indigo-700 via-violet-700 to-cyan-700 text-white',
    patternId: 'confetti',
    ambientEffect: 'confetti',
    soundPreset: 'sparkle',
    light: {
      bg: '#f7f7ff',
      surface: '#ffffff',
      surfaceMuted: '#eef2ff',
      border: '#c7d2fe',
      text: '#111827',
      textMuted: '#4338ca',
      accent: '#4338ca',
      accentStrong: '#3730a3',
      accentContrast: '#ffffff',
      secondary: '#0891b2',
      heroBg: '#312e81',
      bannerBg: '#4338ca',
      bannerText: '#ffffff',
      themeColor: '#4338ca',
    },
    dark: {
      bg: '#09091a',
      surface: '#11132b',
      surfaceMuted: '#1c1f45',
      border: '#2e336b',
      text: '#f5f7ff',
      textMuted: '#a5b4fc',
      accent: '#818cf8',
      accentStrong: '#6366f1',
      accentContrast: '#0b0d24',
      secondary: '#22d3ee',
      heroBg: '#1e1b4b',
      bannerBg: '#312e81',
      bannerText: '#eef2ff',
      themeColor: '#3730a3',
    },
    calendarRule: {
      kind: 'fixed',
      month: 8,
      day: 12,
      daysBefore: 2,
      daysAfter: 5,
      priority: 93,
      eventLabel: 'Semana Internacional y Nacional de la Juventud',
    },
  },
  {
    id: 'dia_campesino',
    name: 'Día del Campesino y Producción Tolimense',
    subtitle: 'Primer domingo de junio · Campo, veredas y soberanía alimentaria',
    greeting: '¡Gratitud a nuestras familias campesinas y juventud rural del Tolima!',
    ribbonText: 'Día del Campesino · Reconocemos la fuerza rural de las veredas de Flandes',
    category: 'flandes_tolima',
    emoji: '🌾',
    accentGradient: 'from-lime-700 via-emerald-700 to-amber-600',
    bannerBg: 'bg-gradient-to-r from-lime-800 via-emerald-800 to-amber-700 text-white',
    patternId: 'leaves',
    ambientEffect: 'leaves',
    soundPreset: 'chime',
    light: {
      bg: '#f7fbf2',
      surface: '#ffffff',
      surfaceMuted: '#edf7e1',
      border: '#cbe3ad',
      text: '#14220a',
      textMuted: '#3f5a26',
      accent: '#3f6212',
      accentStrong: '#365314',
      accentContrast: '#ffffff',
      secondary: '#b45309',
      heroBg: '#1a2e05',
      bannerBg: '#3f6212',
      bannerText: '#ffffff',
      themeColor: '#3f6212',
    },
    dark: {
      bg: '#0b1206',
      surface: '#14200c',
      surfaceMuted: '#1f3013',
      border: '#324d1e',
      text: '#f4fceb',
      textMuted: '#b7d496',
      accent: '#a3e635',
      accentStrong: '#84cc16',
      accentContrast: '#132004',
      secondary: '#fbbf24',
      heroBg: '#1a2e05',
      bannerBg: '#365314',
      bannerText: '#ecfccb',
      themeColor: '#365314',
    },
    calendarRule: {
      kind: 'nth_weekday',
      month: 6,
      weekday: 0,
      nth: 1,
      daysBefore: 1,
      daysAfter: 1,
      priority: 82,
      eventLabel: 'Día del Campesino en Colombia (1.er domingo de junio)',
    },
  },
  {
    id: 'independencia',
    name: 'Fiestas Patrias de Colombia',
    subtitle: '20 de Julio y 7 de Agosto · Democracia e historia nacional',
    greeting: '¡Orgullo tricolor! Juventud construyendo democracia desde Flandes',
    ribbonText: 'Fiestas Patrias de Colombia · Independencia, memoria y participación juvenil',
    category: 'colombia',
    emoji: '🇨🇴',
    accentGradient: 'from-amber-500 via-blue-700 to-red-600',
    bannerBg: 'bg-gradient-to-r from-amber-600 via-blue-800 to-red-700 text-white',
    patternId: 'tricolor',
    ambientEffect: 'confetti',
    soundPreset: 'drum',
    light: {
      bg: '#f5f8ff',
      surface: '#ffffff',
      surfaceMuted: '#ebf1ff',
      border: '#c7d7fe',
      text: '#0f172a',
      textMuted: '#334155',
      accent: '#1d4ed8',
      accentStrong: '#1e40af',
      accentContrast: '#ffffff',
      secondary: '#b91c1c',
      heroBg: '#172554',
      bannerBg: '#1e3a8a',
      bannerText: '#ffffff',
      themeColor: '#1d4ed8',
    },
    dark: {
      bg: '#070d1b',
      surface: '#0f1930',
      surfaceMuted: '#172545',
      border: '#253969',
      text: '#f8fafc',
      textMuted: '#a6bde8',
      accent: '#60a5fa',
      accentStrong: '#3b82f6',
      accentContrast: '#07142e',
      secondary: '#facc15',
      heroBg: '#0c1838',
      bannerBg: '#1e3a8a',
      bannerText: '#eff6ff',
      themeColor: '#1e40af',
    },
    calendarRule: {
      kind: 'fixed_multi',
      dates: [
        { month: 7, day: 20, label: 'Día de la Independencia (20 de julio)', daysBefore: 2, daysAfter: 2 },
        { month: 8, day: 7, label: 'Batalla de Boyacá (7 de agosto)', daysBefore: 1, daysAfter: 1 },
      ],
      priority: 92,
      eventLabel: 'Fiestas Patrias (20 de julio / 7 de agosto)',
    },
  },
  {
    id: 'afrocolombianidad',
    name: 'Día de la Afrocolombianidad',
    subtitle: '21 de mayo · Memoria, cultura e igualdad afrocolombiana',
    greeting: 'Honramos el legado, arte y aporte de las comunidades afrocolombianas',
    ribbonText: '21 de Mayo · Día Nacional de la Afrocolombianidad (Ley 725 de 2001)',
    category: 'colombia',
    emoji: '✊🏿',
    accentGradient: 'from-amber-600 via-emerald-700 to-red-700',
    bannerBg: 'bg-gradient-to-r from-amber-700 via-emerald-800 to-red-800 text-white',
    patternId: 'tolima_folk',
    ambientEffect: 'sparkles',
    soundPreset: 'drum',
    light: {
      bg: '#fcfaf5',
      surface: '#ffffff',
      surfaceMuted: '#f7f1e3',
      border: '#e5d3b3',
      text: '#1c150c',
      textMuted: '#5e4930',
      accent: '#9a3412',
      accentStrong: '#7c2d12',
      accentContrast: '#ffffff',
      secondary: '#047857',
      heroBg: '#431407',
      bannerBg: '#7c2d12',
      bannerText: '#ffffff',
      themeColor: '#9a3412',
    },
    dark: {
      bg: '#140e07',
      surface: '#1f160c',
      surfaceMuted: '#2e2112',
      border: '#4a351e',
      text: '#fef9f0',
      textMuted: '#d6be9b',
      accent: '#fb923c',
      accentStrong: '#f97316',
      accentContrast: '#291202',
      secondary: '#34d399',
      heroBg: '#2b1206',
      bannerBg: '#7c2d12',
      bannerText: '#fff7ed',
      themeColor: '#7c2d12',
    },
    calendarRule: {
      kind: 'fixed',
      month: 5,
      day: 21,
      daysBefore: 1,
      daysAfter: 1,
      priority: 79,
      eventLabel: 'Día Nacional de la Afrocolombianidad (21 de mayo)',
    },
  },
  {
    id: 'diversidad_etnica',
    name: 'Día de la Diversidad Étnica y Cultural',
    subtitle: '12 de octubre · Pueblos indígenas, raíces y multiculturalidad',
    greeting: 'Celebramos la riqueza pluriétnica y multicultural de nuestra nación',
    ribbonText: '12 de Octubre · Día de la Diversidad Étnica y Cultural de Colombia',
    category: 'colombia',
    emoji: '🌎',
    accentGradient: 'from-teal-700 via-amber-600 to-orange-600',
    bannerBg: 'bg-gradient-to-r from-teal-800 via-amber-700 to-orange-700 text-white',
    patternId: 'tolima_folk',
    ambientEffect: 'leaves',
    soundPreset: 'chime',
    light: {
      bg: '#f5faf8',
      surface: '#ffffff',
      surfaceMuted: '#e6f5f0',
      border: '#bae0d5',
      text: '#0f1f1c',
      textMuted: '#3b5c54',
      accent: '#0f766e',
      accentStrong: '#115e59',
      accentContrast: '#ffffff',
      secondary: '#c2410c',
      heroBg: '#134e4a',
      bannerBg: '#0f766e',
      bannerText: '#ffffff',
      themeColor: '#0f766e',
    },
    dark: {
      bg: '#071412',
      surface: '#0e211e',
      surfaceMuted: '#16312d',
      border: '#234a44',
      text: '#f0fdfa',
      textMuted: '#99d5cb',
      accent: '#2dd4bf',
      accentStrong: '#14b8a6',
      accentContrast: '#042622',
      secondary: '#fb923c',
      heroBg: '#042f2e',
      bannerBg: '#115e59',
      bannerText: '#ccfbf1',
      themeColor: '#115e59',
    },
    calendarRule: {
      kind: 'fixed',
      month: 10,
      day: 12,
      daysBefore: 1,
      daysAfter: 1,
      priority: 77,
      eventLabel: 'Día de la Diversidad Étnica y Cultural (12 de octubre)',
    },
  },
  {
    id: 'dia_mujer',
    name: 'Día Internacional de la Mujer',
    subtitle: '8 de marzo · Equidad, liderazgo y derechos de las jóvenes',
    greeting: 'Reconocemos la voz y liderazgo transformador de las mujeres en Flandes',
    ribbonText: '8 de Marzo · Día Internacional de la Mujer · Igualdad y derechos juveniles',
    category: 'colombia',
    emoji: '💜',
    accentGradient: 'from-purple-700 via-fuchsia-600 to-rose-500',
    bannerBg: 'bg-gradient-to-r from-purple-800 via-fuchsia-700 to-rose-700 text-white',
    patternId: 'petals',
    ambientEffect: 'petals',
    soundPreset: 'sparkle',
    light: {
      bg: '#faf5ff',
      surface: '#ffffff',
      surfaceMuted: '#f3e8ff',
      border: '#e2ccff',
      text: '#1e102e',
      textMuted: '#5b3c7d',
      accent: '#7e22ce',
      accentStrong: '#6b21a8',
      accentContrast: '#ffffff',
      secondary: '#be185d',
      heroBg: '#4c1d95',
      bannerBg: '#6b21a8',
      bannerText: '#ffffff',
      themeColor: '#7e22ce',
    },
    dark: {
      bg: '#10081c',
      surface: '#190d2b',
      surfaceMuted: '#261440',
      border: '#3c2163',
      text: '#faf5ff',
      textMuted: '#cbb2eb',
      accent: '#c084fc',
      accentStrong: '#a855f7',
      accentContrast: '#1e0736',
      secondary: '#f472b6',
      heroBg: '#2e1065',
      bannerBg: '#581c87',
      bannerText: '#f3e8ff',
      themeColor: '#6b21a8',
    },
    calendarRule: {
      kind: 'fixed',
      month: 3,
      day: 8,
      daysBefore: 1,
      daysAfter: 1,
      priority: 86,
      eventLabel: 'Día Internacional de la Mujer (8 de marzo)',
    },
  },
  {
    id: 'dia_idioma',
    name: 'Día del Idioma y la Cultura',
    subtitle: '23 de abril · Lectura, palabra joven y memoria literaria',
    greeting: '¡Celebremos el Día del Idioma leyendo y creando nuevas historias!',
    ribbonText: '23 de Abril · Día del Idioma · Expresión, lectura y cultura juvenil en Flandes',
    category: 'colombia',
    emoji: '📚',
    accentGradient: 'from-sky-700 via-blue-700 to-amber-600',
    bannerBg: 'bg-gradient-to-r from-sky-800 via-blue-800 to-amber-700 text-white',
    patternId: 'stars',
    ambientEffect: 'sparkles',
    soundPreset: 'chime',
    light: {
      bg: '#f5f9fc',
      surface: '#ffffff',
      surfaceMuted: '#e8f1f8',
      border: '#c3d9ea',
      text: '#0f1c29',
      textMuted: '#3b5266',
      accent: '#0369a1',
      accentStrong: '#075985',
      accentContrast: '#ffffff',
      secondary: '#b45309',
      heroBg: '#0c4a6e',
      bannerBg: '#0369a1',
      bannerText: '#ffffff',
      themeColor: '#0369a1',
    },
    dark: {
      bg: '#071018',
      surface: '#0e1b29',
      surfaceMuted: '#15293d',
      border: '#22405e',
      text: '#f0f9ff',
      textMuted: '#9ec5e3',
      accent: '#38bdf8',
      accentStrong: '#0ea5e9',
      accentContrast: '#041c2c',
      secondary: '#fbbf24',
      heroBg: '#082f49',
      bannerBg: '#075985',
      bannerText: '#e0f2fe',
      themeColor: '#075985',
    },
    calendarRule: {
      kind: 'fixed',
      month: 4,
      day: 23,
      daysBefore: 1,
      daysAfter: 1,
      priority: 76,
      eventLabel: 'Día del Idioma en Colombia (23 de abril)',
    },
  },
  {
    id: 'dia_trabajo',
    name: 'Día del Trabajo y Juventud Trabajadora',
    subtitle: '1 de mayo · Empleo digno, emprendimiento y derechos laborales',
    greeting: 'Por más empleo digno, formación y oportunidades para la juventud',
    ribbonText: '1 de Mayo · Día del Trabajo · Impulsando empleo y emprendimiento juvenil',
    category: 'colombia',
    emoji: '🛠️',
    accentGradient: 'from-slate-700 via-blue-700 to-amber-600',
    bannerBg: 'bg-gradient-to-r from-slate-800 via-blue-800 to-amber-700 text-white',
    patternId: 'stars',
    ambientEffect: 'sparkles',
    soundPreset: 'none',
    light: {
      bg: '#f6f8fb',
      surface: '#ffffff',
      surfaceMuted: '#eaeff6',
      border: '#cbd5e1',
      text: '#0f172a',
      textMuted: '#475569',
      accent: '#1e40af',
      accentStrong: '#1e3a8a',
      accentContrast: '#ffffff',
      secondary: '#b45309',
      heroBg: '#1e293b',
      bannerBg: '#1e3a8a',
      bannerText: '#ffffff',
      themeColor: '#1e40af',
    },
    dark: {
      bg: '#080c14',
      surface: '#111827',
      surfaceMuted: '#1f2937',
      border: '#334155',
      text: '#f8fafc',
      textMuted: '#94a3b8',
      accent: '#60a5fa',
      accentStrong: '#3b82f6',
      accentContrast: '#07142e',
      secondary: '#f59e0b',
      heroBg: '#0f172a',
      bannerBg: '#1e293b',
      bannerText: '#f8fafc',
      themeColor: '#1e3a8a',
    },
    calendarRule: {
      kind: 'fixed',
      month: 5,
      day: 1,
      daysBefore: 1,
      daysAfter: 1,
      priority: 79,
      eventLabel: 'Día Internacional del Trabajo (1 de mayo)',
    },
  },
  {
    id: 'dia_madre',
    name: 'Día de la Madre',
    subtitle: 'Segundo domingo de mayo · Gratitud y cuidado familiar',
    greeting: '¡Feliz Día de la Madre! Un abrazo fraterno del CMJ Flandes',
    ribbonText: 'Celebramos el Día de la Madre en Flandes · Amor, ejemplo y cuidado en comunidad',
    category: 'colombia',
    emoji: '💐',
    accentGradient: 'from-rose-600 via-pink-600 to-amber-500',
    bannerBg: 'bg-gradient-to-r from-rose-700 via-pink-700 to-amber-600 text-white',
    patternId: 'petals',
    ambientEffect: 'petals',
    soundPreset: 'sparkle',
    light: {
      bg: '#fff5f7',
      surface: '#ffffff',
      surfaceMuted: '#ffe4ea',
      border: '#fecdd6',
      text: '#230b12',
      textMuted: '#6e3846',
      accent: '#be123c',
      accentStrong: '#9f1239',
      accentContrast: '#ffffff',
      secondary: '#b45309',
      heroBg: '#881337',
      bannerBg: '#be123c',
      bannerText: '#ffffff',
      themeColor: '#be123c',
    },
    dark: {
      bg: '#17070c',
      surface: '#240c14',
      surfaceMuted: '#36131f',
      border: '#541e30',
      text: '#fff1f2',
      textMuted: '#e3a8b5',
      accent: '#fb7185',
      accentStrong: '#f43f5e',
      accentContrast: '#2e0410',
      secondary: '#fbbf24',
      heroBg: '#4c0519',
      bannerBg: '#881337',
      bannerText: '#ffe4e6',
      themeColor: '#9f1239',
    },
    calendarRule: {
      kind: 'nth_weekday',
      month: 5,
      weekday: 0,
      nth: 2,
      daysBefore: 2,
      daysAfter: 1,
      priority: 85,
      eventLabel: 'Día de la Madre en Colombia (2.º domingo de mayo)',
    },
  },
  {
    id: 'dia_maestro',
    name: 'Día del Maestro',
    subtitle: '15 de mayo · Vocación docente en colegios de Flandes',
    greeting: '¡Gracias profes de Flandes por sembrar conocimiento y esperanza!',
    ribbonText: '15 de Mayo · Día del Maestro · Homenaje a quienes forman la juventud flamenca',
    category: 'colombia',
    emoji: '🍎',
    accentGradient: 'from-blue-700 via-teal-600 to-emerald-600',
    bannerBg: 'bg-gradient-to-r from-blue-800 via-teal-700 to-emerald-700 text-white',
    patternId: 'stars',
    ambientEffect: 'sparkles',
    soundPreset: 'chime',
    light: {
      bg: '#f4f9fb',
      surface: '#ffffff',
      surfaceMuted: '#e6f3f8',
      border: '#bfddeb',
      text: '#0c1b24',
      textMuted: '#3a5969',
      accent: '#0f766e',
      accentStrong: '#115e59',
      accentContrast: '#ffffff',
      secondary: '#1d4ed8',
      heroBg: '#134e4a',
      bannerBg: '#0f766e',
      bannerText: '#ffffff',
      themeColor: '#0f766e',
    },
    dark: {
      bg: '#071216',
      surface: '#0e1f26',
      surfaceMuted: '#162f38',
      border: '#234957',
      text: '#f0fdfa',
      textMuted: '#99ccd4',
      accent: '#2dd4bf',
      accentStrong: '#14b8a6',
      accentContrast: '#042622',
      secondary: '#60a5fa',
      heroBg: '#042f2e',
      bannerBg: '#115e59',
      bannerText: '#ccfbf1',
      themeColor: '#115e59',
    },
    calendarRule: {
      kind: 'fixed',
      month: 5,
      day: 15,
      daysBefore: 1,
      daysAfter: 1,
      priority: 83,
      eventLabel: 'Día del Maestro en Colombia (15 de mayo)',
    },
  },
  {
    id: 'dia_familia',
    name: 'Día de la Familia',
    subtitle: 'Vínculos solidarios y crianza amorosa en nuestros hogares',
    greeting: '¡Fortalezcamos el diálogo y apoyo en cada familia de Flandes!',
    ribbonText: 'Día de la Familia · Hogares solidarios y entornos protectores para la juventud',
    category: 'colombia',
    emoji: '🏡',
    accentGradient: 'from-amber-600 via-teal-600 to-emerald-600',
    bannerBg: 'bg-gradient-to-r from-amber-700 via-teal-700 to-emerald-700 text-white',
    patternId: 'confetti',
    ambientEffect: 'butterflies',
    soundPreset: 'chime',
    light: {
      bg: '#fbfaf5',
      surface: '#ffffff',
      surfaceMuted: '#f5f0e2',
      border: '#e6d8ba',
      text: '#1c1810',
      textMuted: '#594e38',
      accent: '#047857',
      accentStrong: '#065f46',
      accentContrast: '#ffffff',
      secondary: '#b45309',
      heroBg: '#064e3b',
      bannerBg: '#047857',
      bannerText: '#ffffff',
      themeColor: '#047857',
    },
    dark: {
      bg: '#100e08',
      surface: '#1b180e',
      surfaceMuted: '#282315',
      border: '#423a23',
      text: '#fefce8',
      textMuted: '#d4c9a3',
      accent: '#34d399',
      accentStrong: '#10b981',
      accentContrast: '#022c22',
      secondary: '#fbbf24',
      heroBg: '#022c22',
      bannerBg: '#065f46',
      bannerText: '#ecfdf5',
      themeColor: '#065f46',
    },
    calendarRule: {
      kind: 'fixed',
      month: 5,
      day: 17,
      daysBefore: 0,
      daysAfter: 2,
      priority: 75,
      eventLabel: 'Semana de la Familia (mayo)',
    },
  },
  {
    id: 'dia_padre',
    name: 'Día del Padre',
    subtitle: 'Tercer domingo de junio · Presencia, ejemplo y familia',
    greeting: '¡Feliz Día del Padre! Reconocimiento del CMJ Flandes a nuestros padres',
    ribbonText: 'Día del Padre · Celebrando la paternidad responsable y el ejemplo en familia',
    category: 'colombia',
    emoji: '👔',
    accentGradient: 'from-slate-800 via-blue-700 to-cyan-600',
    bannerBg: 'bg-gradient-to-r from-slate-800 via-blue-800 to-cyan-700 text-white',
    patternId: 'stars',
    ambientEffect: 'sparkles',
    soundPreset: 'chime',
    light: {
      bg: '#f4f7fb',
      surface: '#ffffff',
      surfaceMuted: '#e8eff7',
      border: '#c7d5e6',
      text: '#0f172a',
      textMuted: '#3b4d63',
      accent: '#1d4ed8',
      accentStrong: '#1e40af',
      accentContrast: '#ffffff',
      secondary: '#0e7490',
      heroBg: '#0f172a',
      bannerBg: '#1e3a8a',
      bannerText: '#ffffff',
      themeColor: '#1d4ed8',
    },
    dark: {
      bg: '#070b14',
      surface: '#0f172a',
      surfaceMuted: '#1c2942',
      border: '#2d3f63',
      text: '#f8fafc',
      textMuted: '#9db4d4',
      accent: '#60a5fa',
      accentStrong: '#3b82f6',
      accentContrast: '#07142e',
      secondary: '#22d3ee',
      heroBg: '#0f172a',
      bannerBg: '#1e3a8a',
      bannerText: '#eff6ff',
      themeColor: '#1e3a8a',
    },
    calendarRule: {
      kind: 'nth_weekday',
      month: 6,
      weekday: 0,
      nth: 3,
      daysBefore: 1,
      daysAfter: 1,
      priority: 79,
      eventLabel: 'Día del Padre en Colombia (3.er domingo de junio)',
    },
  },
  {
    id: 'semana_santa',
    name: 'Semana Santa',
    subtitle: 'Reflexión, paz, encuentro comunitario y tradición',
    greeting: 'Tiempo de reflexión, paz y unidad para todas las familias de Flandes',
    ribbonText: 'Semana Santa · Reflexión, solidaridad y convivencia pacífica en Flandes',
    category: 'colombia',
    emoji: '🕊️',
    accentGradient: 'from-violet-800 via-purple-700 to-amber-600',
    bannerBg: 'bg-gradient-to-r from-violet-900 via-purple-800 to-amber-700 text-white',
    patternId: 'candles',
    ambientEffect: 'candles',
    soundPreset: 'none',
    light: {
      bg: '#f8f5fc',
      surface: '#ffffff',
      surfaceMuted: '#f0e9f8',
      border: '#d9c9ee',
      text: '#1c1229',
      textMuted: '#533f6e',
      accent: '#6d28d9',
      accentStrong: '#5b21b6',
      accentContrast: '#ffffff',
      secondary: '#b45309',
      heroBg: '#3b0764',
      bannerBg: '#5b21b6',
      bannerText: '#ffffff',
      themeColor: '#6d28d9',
    },
    dark: {
      bg: '#0e0817',
      surface: '#170e24',
      surfaceMuted: '#241638',
      border: '#3b245c',
      text: '#f5f3ff',
      textMuted: '#c4b5fd',
      accent: '#a78bfa',
      accentStrong: '#8b5cf6',
      accentContrast: '#1a0736',
      secondary: '#fbbf24',
      heroBg: '#2e1065',
      bannerBg: '#4c1d95',
      bannerText: '#ede9fe',
      themeColor: '#5b21b6',
    },
    calendarRule: {
      kind: 'easter_offset',
      easterOffsetStart: -7,
      easterOffsetEnd: 0,
      priority: 96,
      eventLabel: 'Semana Santa (calendario litúrgico)',
    },
  },
  {
    id: 'amor_amistad',
    name: 'Amor y Amistad',
    subtitle: 'Tercer sábado de septiembre · Empatía, respeto y amistad',
    greeting: '¡Feliz mes del Amor y la Amistad! Cuidemos nuestros lazos juveniles',
    ribbonText: 'Amor y Amistad · Construyendo entornos respetuosos, solidarios y fraternos',
    category: 'colombia',
    emoji: '❤️',
    accentGradient: 'from-rose-600 via-pink-600 to-amber-500',
    bannerBg: 'bg-gradient-to-r from-rose-700 via-pink-700 to-amber-600 text-white',
    patternId: 'petals',
    ambientEffect: 'petals',
    soundPreset: 'sparkle',
    light: {
      bg: '#fff5f7',
      surface: '#ffffff',
      surfaceMuted: '#ffe4ea',
      border: '#fecdd6',
      text: '#230b12',
      textMuted: '#6e3846',
      accent: '#be123c',
      accentStrong: '#9f1239',
      accentContrast: '#ffffff',
      secondary: '#d97706',
      heroBg: '#881337',
      bannerBg: '#be123c',
      bannerText: '#ffffff',
      themeColor: '#be123c',
    },
    dark: {
      bg: '#16070d',
      surface: '#240c16',
      surfaceMuted: '#361322',
      border: '#541e35',
      text: '#fff1f2',
      textMuted: '#e3a8bb',
      accent: '#fb7185',
      accentStrong: '#f43f5e',
      accentContrast: '#2e0410',
      secondary: '#fbbf24',
      heroBg: '#4c0519',
      bannerBg: '#881337',
      bannerText: '#ffe4e6',
      themeColor: '#9f1239',
    },
    calendarRule: {
      kind: 'nth_weekday',
      month: 9,
      weekday: 6,
      nth: 3,
      daysBefore: 3,
      daysAfter: 1,
      priority: 86,
      eventLabel: 'Día del Amor y la Amistad (3.er sábado de septiembre)',
    },
  },
  {
    id: 'halloween',
    name: 'Día de los Niños y Halloween',
    subtitle: '31 de octubre · Creatividad, alegría y recreación segura',
    greeting: '¡Feliz Día de la Niñez y Recreación! Cultura y sonrisas en Flandes',
    ribbonText: '31 de Octubre · Día de los Niños y la Creatividad · Espacios seguros en Flandes',
    category: 'colombia',
    emoji: '🎃',
    accentGradient: 'from-orange-600 via-amber-600 to-purple-700',
    bannerBg: 'bg-gradient-to-r from-orange-700 via-amber-700 to-purple-800 text-white',
    patternId: 'stars',
    ambientEffect: 'sparkles',
    soundPreset: 'sparkle',
    light: {
      bg: '#fff8f2',
      surface: '#ffffff',
      surfaceMuted: '#ffedd5',
      border: '#fed7aa',
      text: '#211306',
      textMuted: '#6e451e',
      accent: '#c2410c',
      accentStrong: '#9a3412',
      accentContrast: '#ffffff',
      secondary: '#6d28d9',
      heroBg: '#7c2d12',
      bannerBg: '#c2410c',
      bannerText: '#ffffff',
      themeColor: '#c2410c',
    },
    dark: {
      bg: '#130b05',
      surface: '#1f1209',
      surfaceMuted: '#2e1b0e',
      border: '#4d2e17',
      text: '#fff7ed',
      textMuted: '#e3ba94',
      accent: '#fb923c',
      accentStrong: '#f97316',
      accentContrast: '#291202',
      secondary: '#c084fc',
      heroBg: '#431407',
      bannerBg: '#7c2d12',
      bannerText: '#ffedd5',
      themeColor: '#9a3412',
    },
    calendarRule: {
      kind: 'fixed',
      month: 10,
      day: 31,
      daysBefore: 2,
      daysAfter: 1,
      priority: 81,
      eventLabel: 'Día de los Niños / Halloween (31 de octubre)',
    },
  },
  {
    id: 'navidad',
    name: 'Navidad y Día de las Velitas',
    subtitle: '7 al 26 de diciembre · Solidaridad, novenas y luz junto al río',
    greeting: '¡Feliz Navidad Flandes! Encendamos juntos la solidaridad juvenil',
    ribbonText: 'Navidad y Velitas en Flandes · Solidaridad, cultura y unión en nuestros barrios y veredas',
    category: 'colombia',
    emoji: '🎄',
    accentGradient: 'from-emerald-700 via-red-700 to-amber-500',
    bannerBg: 'bg-gradient-to-r from-emerald-800 via-teal-800 to-amber-700 text-white',
    patternId: 'candles',
    ambientEffect: 'snow',
    soundPreset: 'sparkle',
    light: {
      bg: '#f4fbf7',
      surface: '#ffffff',
      surfaceMuted: '#e7f5ee',
      border: '#bfe3d0',
      text: '#0d1f16',
      textMuted: '#365c49',
      accent: '#047857',
      accentStrong: '#065f46',
      accentContrast: '#ffffff',
      secondary: '#b91c1c',
      heroBg: '#064e3b',
      bannerBg: '#065f46',
      bannerText: '#ffffff',
      themeColor: '#047857',
    },
    dark: {
      bg: '#06120c',
      surface: '#0d1f16',
      surfaceMuted: '#142e21',
      border: '#1f4733',
      text: '#f0fdf4',
      textMuted: '#a2d4b9',
      accent: '#34d399',
      accentStrong: '#10b981',
      accentContrast: '#022c22',
      secondary: '#fbbf24',
      heroBg: '#022c22',
      bannerBg: '#064e3b',
      bannerText: '#ecfdf5',
      themeColor: '#065f46',
    },
    calendarRule: {
      kind: 'fixed',
      month: 12,
      day: 25,
      daysBefore: 18,
      daysAfter: 1,
      priority: 92,
      eventLabel: 'Navidad y Día de las Velitas (dic. 7–26)',
    },
  },
  {
    id: 'fin_anio',
    name: 'Fin de Año y Año Nuevo',
    subtitle: '27 de diciembre al 2 de enero · Nuevas metas juveniles',
    greeting: '¡Próspero Año Nuevo, Flandes! Seguimos cumpliéndole a la juventud',
    ribbonText: 'Fin de Año y Año Nuevo · Balance, gratitud y nuevos proyectos para Flandes',
    category: 'colombia',
    emoji: '🎆',
    accentGradient: 'from-amber-600 via-indigo-700 to-slate-800',
    bannerBg: 'bg-gradient-to-r from-slate-900 via-indigo-800 to-amber-700 text-white',
    patternId: 'stars',
    ambientEffect: 'sparkles',
    soundPreset: 'sparkle',
    light: {
      bg: '#f7f8fc',
      surface: '#ffffff',
      surfaceMuted: '#edf0fa',
      border: '#ccd5eb',
      text: '#0f172a',
      textMuted: '#3b4a6b',
      accent: '#1e3a8a',
      accentStrong: '#172554',
      accentContrast: '#ffffff',
      secondary: '#b45309',
      heroBg: '#0f172a',
      bannerBg: '#1e293b',
      bannerText: '#fef3c7',
      themeColor: '#1e3a8a',
    },
    dark: {
      bg: '#070a14',
      surface: '#0f1526',
      surfaceMuted: '#19223b',
      border: '#2b3963',
      text: '#f8fafc',
      textMuted: '#aebcde',
      accent: '#fbbf24',
      accentStrong: '#f59e0b',
      accentContrast: '#1f1603',
      secondary: '#60a5fa',
      heroBg: '#0a0f24',
      bannerBg: '#172554',
      bannerText: '#fef3c7',
      themeColor: '#172554',
    },
    calendarRule: {
      kind: 'fixed_multi',
      dates: [
        { month: 12, day: 31, label: 'Fin de Año (31 de diciembre)', daysBefore: 4, daysAfter: 0 },
        { month: 1, day: 1, label: 'Año Nuevo (1 de enero)', daysBefore: 0, daysAfter: 1 },
      ],
      priority: 92,
      eventLabel: 'Fin de Año y Año Nuevo',
    },
  },
  {
    id: 'elecciones',
    name: 'Elecciones y Democracia Juvenil',
    subtitle: 'Voto joven, transparencia electoral y participación ciudadana',
    greeting: '¡Tu voto joven cuenta! Participación transparente para Flandes',
    ribbonText: 'Jornada de Democracia Juvenil · Infórmate, participa y decide el futuro de Flandes',
    category: 'especial',
    emoji: '🗳️',
    accentGradient: 'from-blue-800 via-cyan-700 to-emerald-600',
    bannerBg: 'bg-gradient-to-r from-blue-900 via-cyan-800 to-emerald-800 text-white',
    patternId: 'ballot',
    ambientEffect: 'none',
    soundPreset: 'none',
    light: {
      bg: '#f4f8fc',
      surface: '#ffffff',
      surfaceMuted: '#e6eff8',
      border: '#bfd3ea',
      text: '#0b1829',
      textMuted: '#364f6b',
      accent: '#1d4ed8',
      accentStrong: '#1e40af',
      accentContrast: '#ffffff',
      secondary: '#047857',
      heroBg: '#172554',
      bannerBg: '#1e40af',
      bannerText: '#ffffff',
      themeColor: '#1d4ed8',
    },
    dark: {
      bg: '#060c17',
      surface: '#0e1829',
      surfaceMuted: '#162640',
      border: '#243c63',
      text: '#f0f7ff',
      textMuted: '#a2bce0',
      accent: '#60a5fa',
      accentStrong: '#3b82f6',
      accentContrast: '#07142e',
      secondary: '#34d399',
      heroBg: '#0c1838',
      bannerBg: '#1e3a8a',
      bannerText: '#eff6ff',
      themeColor: '#1e40af',
    },
  },
  {
    id: 'seleccion_colombia',
    name: 'Modo Selección Colombia / Deporte',
    subtitle: 'Alentando el talento deportivo nacional y juvenil',
    greeting: '¡Vamos Colombia! El deporte une a la juventud de Flandes',
    ribbonText: 'Modo Selección Colombia · Deporte, juego limpio y pasión juvenil en Flandes',
    category: 'especial',
    emoji: '⚽',
    accentGradient: 'from-amber-500 via-blue-700 to-red-600',
    bannerBg: 'bg-gradient-to-r from-amber-600 via-blue-800 to-red-700 text-white',
    patternId: 'tricolor',
    ambientEffect: 'confetti',
    soundPreset: 'drum',
    light: {
      bg: '#fffdf2',
      surface: '#ffffff',
      surfaceMuted: '#fef6d8',
      border: '#f5df90',
      text: '#0f172a',
      textMuted: '#475569',
      accent: '#1d4ed8',
      accentStrong: '#1e40af',
      accentContrast: '#ffffff',
      secondary: '#b45309',
      heroBg: '#172554',
      bannerBg: '#1e3a8a',
      bannerText: '#fef08a',
      themeColor: '#1d4ed8',
    },
    dark: {
      bg: '#080e1c',
      surface: '#101a33',
      surfaceMuted: '#18284d',
      border: '#27407a',
      text: '#f8fafc',
      textMuted: '#b8c8e8',
      accent: '#facc15',
      accentStrong: '#eab308',
      accentContrast: '#1f1903',
      secondary: '#60a5fa',
      heroBg: '#0b1633',
      bannerBg: '#1e3a8a',
      bannerText: '#fef08a',
      themeColor: '#1e3a8a',
    },
  },
  {
    id: 'luto_nacional',
    name: 'Luto Nacional / Conmemoración Solemne',
    subtitle: 'Respeto institucional, sobriedad y solidaridad ciudadana',
    greeting: 'El Consejo Municipal de Juventudes expresa su solidaridad y respeto',
    ribbonText: 'Conmemoración solemne y solidaridad institucional del CMJ Flandes',
    category: 'especial',
    emoji: '🎗️',
    accentGradient: 'from-slate-800 via-slate-700 to-slate-600',
    bannerBg: 'bg-slate-900 text-slate-100',
    patternId: 'ribbon_black',
    ambientEffect: 'none',
    soundPreset: 'none',
    light: {
      bg: '#f4f4f5',
      surface: '#ffffff',
      surfaceMuted: '#e4e4e7',
      border: '#d4d4d8',
      text: '#18181b',
      textMuted: '#52525b',
      accent: '#27272a',
      accentStrong: '#18181b',
      accentContrast: '#ffffff',
      secondary: '#52525b',
      heroBg: '#18181b',
      bannerBg: '#18181b',
      bannerText: '#f4f4f5',
      themeColor: '#27272a',
    },
    dark: {
      bg: '#09090b',
      surface: '#121215',
      surfaceMuted: '#1c1c21',
      border: '#27272a',
      text: '#fafafa',
      textMuted: '#a1a1aa',
      accent: '#d4d4d8',
      accentStrong: '#a1a1aa',
      accentContrast: '#09090b',
      secondary: '#71717a',
      heroBg: '#09090b',
      bannerBg: '#18181b',
      bannerText: '#f4f4f5',
      themeColor: '#18181b',
    },
  },
];

export function getBuiltinTheme(themeId: string): FestiveThemeConfig {
  return FESTIVE_THEMES.find((t) => t.id === themeId) || FESTIVE_THEMES[0];
}

export function isBuiltinThemeId(themeId: string): themeId is BuiltinFestiveThemeId {
  return FESTIVE_THEMES.some((t) => t.id === themeId);
}

/** Calcula el Domingo de Pascua gregoriano (algoritmo Meeus/Jones/Butcher) */
export function getEasterSunday(year: number): { month: number; day: number } {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return { month, day };
}

/** Obtiene el día de mes del enésimo día de semana (0=Domingo .. 6=Sábado) */
export function resolveNthWeekdayDate(
  year: number,
  month: number,
  weekday: number,
  nth: number
): Date {
  if (nth === -1) {
    const lastDay = new Date(Date.UTC(year, month, 0));
    const diff = (lastDay.getUTCDay() - weekday + 7) % 7;
    return new Date(Date.UTC(year, month - 1, lastDay.getUTCDate() - diff));
  }
  const firstOfMonth = new Date(Date.UTC(year, month - 1, 1));
  const firstWeekday = firstOfMonth.getUTCDay();
  const offset = (weekday - firstWeekday + 7) % 7;
  const day = 1 + offset + (nth - 1) * 7;
  return new Date(Date.UTC(year, month - 1, day));
}

export function getBogotaDateParts(date: Date = new Date()): {
  year: number;
  month: number;
  day: number;
  isoDate: string;
} {
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Bogota',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    const parts = formatter.formatToParts(date);
    const year = Number(parts.find((p) => p.type === 'year')?.value || date.getUTCFullYear());
    const month = Number(parts.find((p) => p.type === 'month')?.value || date.getUTCMonth() + 1);
    const day = Number(parts.find((p) => p.type === 'day')?.value || date.getUTCDate());
    return {
      year,
      month,
      day,
      isoDate: `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
    };
  } catch {
    const year = date.getUTCFullYear();
    const month = date.getUTCMonth() + 1;
    const day = date.getUTCDate();
    return {
      year,
      month,
      day,
      isoDate: `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
    };
  }
}

function toUtcDate(year: number, month: number, day: number): Date {
  return new Date(Date.UTC(year, month - 1, day));
}

function addDaysUtc(d: Date, delta: number): Date {
  return new Date(d.getTime() + delta * 86400000);
}

function formatUtcIso(d: Date): string {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(
    d.getUTCDate()
  ).padStart(2, '0')}`;
}

export function diffDaysIso(fromIso: string, toIso: string): number | null {
  if (!fromIso || !toIso) return null;
  const fromMs = Date.parse(`${fromIso}T00:00:00Z`);
  const toMs = Date.parse(`${toIso}T00:00:00Z`);
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs)) return null;
  return Math.round((toMs - fromMs) / 86400000);
}

interface CalendarMatch {
  theme: FestiveThemeConfig;
  priority: number;
  eventDateIso: string;
  eventLabel: string;
  daysUntilEvent: number;
}

export function resolveBuiltinCalendarMatchForDate(todayIso: string): CalendarMatch | null {
  const [yStr, mStr, dStr] = todayIso.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  const day = Number(dStr);
  if (!year || !month || !day) return null;

  const todayUtc = toUtcDate(year, month, day);
  const candidates: CalendarMatch[] = [];

  for (const theme of FESTIVE_THEMES) {
    const rule = theme.calendarRule;
    if (!rule) continue;

    if (rule.kind === 'fixed' && rule.month && rule.day) {
      for (const targetYear of [year - 1, year, year + 1]) {
        const eventDate = toUtcDate(targetYear, rule.month, rule.day);
        const start = addDaysUtc(eventDate, -(rule.daysBefore ?? 0));
        const end = addDaysUtc(eventDate, rule.daysAfter ?? 0);
        if (todayUtc >= start && todayUtc <= end) {
          const eventIso = formatUtcIso(eventDate);
          candidates.push({
            theme,
            priority: rule.priority,
            eventDateIso: eventIso,
            eventLabel: rule.eventLabel,
            daysUntilEvent: diffDaysIso(todayIso, eventIso) ?? 0,
          });
        }
      }
    } else if (rule.kind === 'fixed_multi' && rule.dates?.length) {
      for (const spec of rule.dates) {
        for (const targetYear of [year - 1, year, year + 1]) {
          const eventDate = toUtcDate(targetYear, spec.month, spec.day);
          const start = addDaysUtc(eventDate, -(spec.daysBefore ?? rule.daysBefore ?? 0));
          const end = addDaysUtc(eventDate, spec.daysAfter ?? rule.daysAfter ?? 0);
          if (todayUtc >= start && todayUtc <= end) {
            const eventIso = formatUtcIso(eventDate);
            candidates.push({
              theme,
              priority: rule.priority,
              eventDateIso: eventIso,
              eventLabel: spec.label || rule.eventLabel,
              daysUntilEvent: diffDaysIso(todayIso, eventIso) ?? 0,
            });
          }
        }
      }
    } else if (
      rule.kind === 'nth_weekday' &&
      rule.month &&
      rule.weekday !== undefined &&
      rule.nth !== undefined
    ) {
      const eventDate = resolveNthWeekdayDate(year, rule.month, rule.weekday, rule.nth);
      const start = addDaysUtc(eventDate, -(rule.daysBefore ?? 0));
      const end = addDaysUtc(eventDate, rule.daysAfter ?? 0);
      if (todayUtc >= start && todayUtc <= end) {
        const eventIso = formatUtcIso(eventDate);
        candidates.push({
          theme,
          priority: rule.priority,
          eventDateIso: eventIso,
          eventLabel: rule.eventLabel,
          daysUntilEvent: diffDaysIso(todayIso, eventIso) ?? 0,
        });
      }
    } else if (rule.kind === 'easter_offset') {
      const easter = getEasterSunday(year);
      const easterDate = toUtcDate(year, easter.month, easter.day);
      const start = addDaysUtc(easterDate, rule.easterOffsetStart ?? -7);
      const end = addDaysUtc(easterDate, rule.easterOffsetEnd ?? 0);
      if (todayUtc >= start && todayUtc <= end) {
        const eventIso = formatUtcIso(easterDate);
        candidates.push({
          theme,
          priority: rule.priority,
          eventDateIso: eventIso,
          eventLabel: rule.eventLabel,
          daysUntilEvent: diffDaysIso(todayIso, eventIso) ?? 0,
        });
      }
    }
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    return Math.abs(a.daysUntilEvent) - Math.abs(b.daysUntilEvent);
  });
  return candidates[0];
}

export function getUpcomingFestiveEvents(todayIso: string, limit = 8): Array<{
  themeId: BuiltinFestiveThemeId;
  name: string;
  emoji: string;
  eventDate: string;
  eventLabel: string;
  daysUntil: number;
}> {
  const [yStr] = todayIso.split('-');
  const year = Number(yStr) || new Date().getUTCFullYear();
  const list: Array<{
    themeId: BuiltinFestiveThemeId;
    name: string;
    emoji: string;
    eventDate: string;
    eventLabel: string;
    daysUntil: number;
  }> = [];

  for (const theme of FESTIVE_THEMES) {
    const rule = theme.calendarRule;
    if (!rule) continue;
    const candidateDates: Array<{ date: Date; label: string }> = [];

    if (rule.kind === 'fixed' && rule.month && rule.day) {
      candidateDates.push({ date: toUtcDate(year, rule.month, rule.day), label: rule.eventLabel });
      candidateDates.push({ date: toUtcDate(year + 1, rule.month, rule.day), label: rule.eventLabel });
    } else if (rule.kind === 'fixed_multi' && rule.dates?.length) {
      for (const spec of rule.dates) {
        candidateDates.push({
          date: toUtcDate(year, spec.month, spec.day),
          label: spec.label || rule.eventLabel,
        });
        candidateDates.push({
          date: toUtcDate(year + 1, spec.month, spec.day),
          label: spec.label || rule.eventLabel,
        });
      }
    } else if (
      rule.kind === 'nth_weekday' &&
      rule.month &&
      rule.weekday !== undefined &&
      rule.nth !== undefined
    ) {
      candidateDates.push({
        date: resolveNthWeekdayDate(year, rule.month, rule.weekday, rule.nth),
        label: rule.eventLabel,
      });
      candidateDates.push({
        date: resolveNthWeekdayDate(year + 1, rule.month, rule.weekday, rule.nth),
        label: rule.eventLabel,
      });
    } else if (rule.kind === 'easter_offset') {
      const e1 = getEasterSunday(year);
      const e2 = getEasterSunday(year + 1);
      candidateDates.push({ date: toUtcDate(year, e1.month, e1.day), label: rule.eventLabel });
      candidateDates.push({ date: toUtcDate(year + 1, e2.month, e2.day), label: rule.eventLabel });
    }

    let best: { eventDate: string; eventLabel: string; daysUntil: number } | null = null;
    for (const item of candidateDates) {
      const iso = formatUtcIso(item.date);
      const diff = diffDaysIso(todayIso, iso);
      if (diff !== null && diff >= 0 && (!best || diff < best.daysUntil)) {
        best = { eventDate: iso, eventLabel: item.label, daysUntil: diff };
      }
    }

    if (best) {
      list.push({
        themeId: theme.id,
        name: theme.name,
        emoji: theme.emoji,
        eventDate: best.eventDate,
        eventLabel: best.eventLabel,
        daysUntil: best.daysUntil,
      });
    }
  }

  return list.sort((a, b) => a.daysUntil - b.daysUntil).slice(0, limit);
}

/** Utilidades de color para garantizar contraste AA en temas personalizados */
function parseHexColor(hex: string, fallback = '#047857'): { r: number; g: number; b: number } {
  const clean = (hex || '').trim().replace('#', '');
  const valid = /^[0-9a-fA-F]{6}$/.test(clean) ? clean : fallback.replace('#', '');
  return {
    r: parseInt(valid.slice(0, 2), 16),
    g: parseInt(valid.slice(2, 4), 16),
    b: parseInt(valid.slice(4, 6), 16),
  };
}

function mixHex(hexA: string, hexB: string, ratioB: number): string {
  const a = parseHexColor(hexA);
  const b = parseHexColor(hexB);
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  const r = clamp(a.r * (1 - ratioB) + b.r * ratioB);
  const g = clamp(a.g * (1 - ratioB) + b.g * ratioB);
  const bl = clamp(a.b * (1 - ratioB) + b.b * ratioB);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${bl.toString(16).padStart(2, '0')}`;
}

export function getRelativeLuminance(hex: string): number {
  const { r, g, b } = parseHexColor(hex);
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

export function getContrastingTextColor(bgHex: string): '#ffffff' | '#0f172a' {
  const lum = getRelativeLuminance(bgHex);
  return lum > 0.36 ? '#0f172a' : '#ffffff';
}

export function buildCustomThemeTokens(
  custom: CustomFestiveTheme,
  isDark: boolean
): ThemePaletteTokens {
  const primary = /^#[0-9a-fA-F]{6}$/.test(custom.primaryColor) ? custom.primaryColor : '#047857';
  const secondary = /^#[0-9a-fA-F]{6}$/.test(custom.secondaryColor)
    ? custom.secondaryColor
    : '#d97706';
  const accent = /^#[0-9a-fA-F]{6}$/.test(custom.accentColor) ? custom.accentColor : primary;

  if (isDark) {
    const lightAccent = getRelativeLuminance(accent) < 0.22 ? mixHex(accent, '#ffffff', 0.35) : accent;
    return {
      bg: mixHex('#070b14', primary, 0.14),
      surface: mixHex('#0f172a', primary, 0.16),
      surfaceMuted: mixHex('#1e293b', primary, 0.2),
      border: mixHex('#334155', primary, 0.25),
      text: '#f8fafc',
      textMuted: '#cbd5e1',
      accent: lightAccent,
      accentStrong: mixHex(lightAccent, '#000000', 0.15),
      accentContrast: getContrastingTextColor(lightAccent),
      secondary: mixHex(secondary, '#ffffff', 0.2),
      heroBg: mixHex('#090d16', primary, 0.38),
      bannerBg: mixHex(primary, '#000000', 0.25),
      bannerText: getContrastingTextColor(mixHex(primary, '#000000', 0.25)),
      themeColor: primary,
    };
  }

  const safeAccent = getRelativeLuminance(accent) > 0.52 ? mixHex(accent, '#000000', 0.35) : accent;
  const safeBanner = getRelativeLuminance(primary) > 0.5 ? mixHex(primary, '#000000', 0.32) : primary;
  return {
    bg: mixHex('#f8fafc', primary, 0.045),
    surface: '#ffffff',
    surfaceMuted: mixHex('#f1f5f9', primary, 0.08),
    border: mixHex('#e2e8f0', primary, 0.14),
    text: '#0f172a',
    textMuted: '#475569',
    accent: safeAccent,
    accentStrong: mixHex(safeAccent, '#000000', 0.18),
    accentContrast: getContrastingTextColor(safeAccent),
    secondary,
    heroBg: safeBanner,
    bannerBg: safeBanner,
    bannerText: getContrastingTextColor(safeBanner),
    themeColor: safeAccent,
  };
}

export function buildResolvedThemeInfo(input: {
  themeId: FestiveThemeId;
  source: ResolvedThemeInfo['source'];
  customThemes?: CustomFestiveTheme[];
  bannerOverride?: string;
  greetingOverride?: string;
  eventDate?: string;
  eventName?: string;
  daysUntilEvent?: number | null;
}): ResolvedThemeInfo {
  const custom = input.customThemes?.find((c) => c.id === input.themeId) || null;
  if (custom) {
    return {
      themeId: custom.id,
      name: custom.name,
      subtitle: custom.subtitle || 'Tema personalizado institucional',
      greeting: input.greetingOverride || custom.greeting || custom.name,
      ribbonText: input.bannerOverride || custom.ribbonText || custom.subtitle || custom.name,
      category: 'personalizado',
      source: input.source,
      patternId: custom.patternId || 'none',
      ambientEffect: custom.ambientEffect || 'none',
      soundPreset: 'none',
      emoji: '🎨',
      accentGradient: 'from-emerald-600 via-teal-600 to-amber-500',
      bannerBg: 'bg-slate-900 text-white',
      bannerImageUrl: custom.bannerImageUrl || '',
      eventDate: input.eventDate,
      eventName: input.eventName || custom.name,
      daysUntilEvent: input.daysUntilEvent ?? null,
      isCustom: true,
      customTheme: custom,
    };
  }

  const builtin = getBuiltinTheme(input.themeId);
  return {
    themeId: builtin.id,
    name: builtin.name,
    subtitle: builtin.subtitle,
    greeting: input.greetingOverride || builtin.greeting,
    ribbonText: input.bannerOverride || builtin.ribbonText,
    category: builtin.category,
    source: input.source,
    patternId: builtin.patternId,
    ambientEffect: builtin.ambientEffect,
    soundPreset: builtin.soundPreset,
    emoji: builtin.emoji,
    accentGradient: builtin.accentGradient,
    bannerBg: builtin.bannerBg,
    eventDate: input.eventDate,
    eventName: input.eventName || builtin.calendarRule?.eventLabel || builtin.name,
    daysUntilEvent: input.daysUntilEvent ?? null,
    isCustom: false,
    customTheme: null,
  };
}

/**
 * Resuelve el tema activo respetando:
 * 1) Preview manual (si se pasa overrideThemeId)
 * 2) Si modo === 'programado' o existe programación vigente en el rango de hoy: ordena por prioridad
 * 3) Si modo === 'auto': consulta el calendario colombiano/tolimense en zona America/Bogota
 * 4) Si modo === 'manual' (o fallback): usa settings.activeTheme
 */
export function resolveActiveThemeForDate(params: {
  settings?: Partial<PortalSettings> | null;
  schedules?: ThemeScheduleEntry[];
  customThemes?: CustomFestiveTheme[];
  overrideThemeId?: FestiveThemeId | null;
  now?: Date;
}): ResolvedThemeInfo {
  const { settings, schedules = [], customThemes = [], overrideThemeId, now = new Date() } = params;
  const { isoDate: todayIso } = getBogotaDateParts(now);

  if (overrideThemeId && overrideThemeId.trim()) {
    return buildResolvedThemeInfo({
      themeId: overrideThemeId.trim(),
      source: 'manual',
      customThemes,
    });
  }

  const mode: ThemeMode = settings?.themeMode || 'manual';

  // Programaciones activas para la fecha actual en Bogotá
  if (mode === 'programado' || mode === 'auto') {
    const activeSchedules = schedules
      .filter(
        (s) =>
          s.enabled !== false &&
          Boolean(s.startDate) &&
          Boolean(s.endDate) &&
          s.startDate <= todayIso &&
          todayIso <= s.endDate
      )
      .sort((a, b) => (b.priority || 0) - (a.priority || 0));

    if (activeSchedules.length > 0) {
      const winner = activeSchedules[0];
      const chosenId = winner.customThemeId || winner.themeId;
      const daysUntil = diffDaysIso(todayIso, winner.endDate);
      return buildResolvedThemeInfo({
        themeId: chosenId,
        source: 'programado',
        customThemes,
        bannerOverride: winner.bannerOverride,
        greetingOverride: winner.greetingOverride,
        eventDate: winner.endDate,
        eventName: winner.bannerOverride || undefined,
        daysUntilEvent: daysUntil,
      });
    }
  }

  if (mode === 'auto') {
    const calMatch = resolveBuiltinCalendarMatchForDate(todayIso);
    if (calMatch) {
      return buildResolvedThemeInfo({
        themeId: calMatch.theme.id,
        source: 'auto',
        customThemes,
        eventDate: calMatch.eventDateIso,
        eventName: calMatch.eventLabel,
        daysUntilEvent: calMatch.daysUntilEvent,
      });
    }
    return buildResolvedThemeInfo({
      themeId: 'default',
      source: 'default',
      customThemes,
    });
  }

  // Modo manual
  const manualId = settings?.activeTheme || 'default';
  const builtin = isBuiltinThemeId(manualId) ? getBuiltinTheme(manualId) : null;
  let manualEventDate: string | undefined;
  let manualDaysUntil: number | null = null;
  if (builtin?.calendarRule) {
    const upcoming = getUpcomingFestiveEvents(todayIso, 30).find((e) => e.themeId === builtin.id);
    if (upcoming) {
      manualEventDate = upcoming.eventDate;
      manualDaysUntil = upcoming.daysUntil;
    }
  }

  return buildResolvedThemeInfo({
    themeId: manualId,
    source: manualId === 'default' ? 'default' : 'manual',
    customThemes,
    eventDate: manualEventDate,
    daysUntilEvent: manualDaysUntil,
  });
}
