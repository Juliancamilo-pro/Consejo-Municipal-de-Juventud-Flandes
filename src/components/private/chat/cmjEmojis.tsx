import React from 'react';

export interface CmjEmojiDef {
  key: string;
  label: string;
  render: (sizeClass?: string) => React.ReactNode;
}

export const CMJ_EMOJIS: CmjEmojiDef[] = [
  {
    key: ':cmj_corazon:',
    label: 'Corazón Tricolor',
    render: (sizeClass = 'h-5 w-5') => (
      <svg viewBox="0 0 32 32" className={`${sizeClass} inline-block align-middle shrink-0`} aria-hidden="true">
        <defs>
          <clipPath id="cmj-heart-clip">
            <path d="M16 28.2C16 28.2 4 20.5 4 11.7C4 7.7 7.1 4.6 10.9 4.6C13.2 4.6 15.1 5.8 16 7.4C16.9 5.8 18.8 4.6 21.1 4.6C24.9 4.6 28 7.7 28 11.7C28 20.5 16 28.2 16 28.2Z" />
          </clipPath>
        </defs>
        <g clipPath="url(#cmj-heart-clip)">
          <rect x="0" y="0" width="32" height="16" fill="#FCD116" />
          <rect x="0" y="16" width="32" height="6.5" fill="#003893" />
          <rect x="0" y="22.5" width="32" height="9.5" fill="#CE1126" />
        </g>
        <path
          d="M16 28.2C16 28.2 4 20.5 4 11.7C4 7.7 7.1 4.6 10.9 4.6C13.2 4.6 15.1 5.8 16 7.4C16.9 5.8 18.8 4.6 21.1 4.6C24.9 4.6 28 7.7 28 11.7C28 20.5 16 28.2 16 28.2Z"
          fill="none"
          stroke="#0F172A"
          strokeOpacity="0.16"
          strokeWidth="1.2"
        />
      </svg>
    ),
  },
  {
    key: ':cmj_palabra:',
    label: 'Pido la palabra',
    render: (sizeClass = 'h-5 w-5') => (
      <svg viewBox="0 0 32 32" className={`${sizeClass} inline-block align-middle shrink-0`} aria-hidden="true">
        <circle cx="16" cy="16" r="14" fill="#ECFDF5" />
        <path
          d="M14 7.5C14 6.67 14.67 6 15.5 6C16.33 6 17 6.67 17 7.5V15H14V7.5ZM17.5 11C17.5 10.17 18.17 9.5 19 9.5C19.83 9.5 20.5 10.17 20.5 11V17.5H17.5V11ZM10.5 11.5C10.5 10.67 11.17 10 12 10C12.83 10 13.5 10.67 13.5 11.5V17.5H10.5V11.5ZM21 14C21 13.17 21.67 12.5 22.5 12.5C23.33 12.5 24 13.17 24 14V20C24 23.87 20.87 27 17 27H14.5C11.46 27 9 24.54 9 21.5V16.5C9 15.67 9.67 15 10.5 15H21V14Z"
          fill="#047857"
        />
        <circle cx="24" cy="7" r="3" fill="#FCD116" />
      </svg>
    ),
  },
  {
    key: ':cmj_voto:',
    label: 'Urna y voto',
    render: (sizeClass = 'h-5 w-5') => (
      <svg viewBox="0 0 32 32" className={`${sizeClass} inline-block align-middle shrink-0`} aria-hidden="true">
        <rect x="6" y="14" width="20" height="13" rx="3" fill="#003893" />
        <rect x="10" y="16.5" width="12" height="2" rx="1" fill="#93C5FD" />
        <path d="M12 6L20 4.5L22 16.5H10L12 6Z" fill="#FFFFFF" stroke="#0F172A" strokeWidth="1.2" />
        <path d="M13.5 11.5L15.5 13.5L19 9.5" stroke="#059669" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      </svg>
    ),
  },
  {
    key: ':cmj_megafono:',
    label: 'Convocatoria',
    render: (sizeClass = 'h-5 w-5') => (
      <svg viewBox="0 0 32 32" className={`${sizeClass} inline-block align-middle shrink-0`} aria-hidden="true">
        <path d="M7 13H12L23 7V25L12 19H7C5.9 19 5 18.1 5 17V15C5 13.9 5.9 13 7 13Z" fill="#D97706" />
        <path d="M12 13L23 7V25L12 19V13Z" fill="#F59E0B" />
        <path d="M10 19L12.5 26H9.5L7.5 19H10Z" fill="#0F172A" />
        <path d="M25.5 12C27 13.5 27 18.5 25.5 20" stroke="#CE1126" strokeWidth="2.2" strokeLinecap="round" fill="none" />
      </svg>
    ),
  },
  {
    key: ':cmj_idea:',
    label: 'Idea juvenil',
    render: (sizeClass = 'h-5 w-5') => (
      <svg viewBox="0 0 32 32" className={`${sizeClass} inline-block align-middle shrink-0`} aria-hidden="true">
        <path
          d="M16 4C11.03 4 7 8.03 7 13C7 16.38 8.86 19.32 11.6 20.85L12 24H20L20.4 20.85C23.14 19.32 25 16.38 25 13C25 8.03 20.97 4 16 4Z"
          fill="#FCD116"
        />
        <rect x="12.5" y="24.5" width="7" height="2.5" rx="1.2" fill="#475569" />
        <rect x="13.5" y="27.5" width="5" height="2" rx="1" fill="#334155" />
        <path d="M16 9V16M13 12.5H19" stroke="#B45309" strokeWidth="2" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    key: ':cmj_union:',
    label: 'Unidad',
    render: (sizeClass = 'h-5 w-5') => (
      <svg viewBox="0 0 32 32" className={`${sizeClass} inline-block align-middle shrink-0`} aria-hidden="true">
        <circle cx="11" cy="11" r="4" fill="#059669" />
        <circle cx="21" cy="11" r="4" fill="#003893" />
        <path d="M4.5 24C4.5 19.8 7.4 17 11 17C14.6 17 17.5 19.8 17.5 24H4.5Z" fill="#10B981" />
        <path d="M14.5 24C14.5 19.8 17.4 17 21 17C24.6 17 27.5 19.8 27.5 24H14.5Z" fill="#2563EB" fillOpacity="0.88" />
        <circle cx="16" cy="7.5" r="2.2" fill="#FCD116" />
      </svg>
    ),
  },
  {
    key: ':cmj_aplausos:',
    label: 'Aplausos',
    render: (sizeClass = 'h-5 w-5') => (
      <svg viewBox="0 0 32 32" className={`${sizeClass} inline-block align-middle shrink-0`} aria-hidden="true">
        <circle cx="16" cy="17" r="11" fill="#FEF3C7" />
        <path d="M10.5 18L15 9.5L18 11.5L14 19.5L10.5 18Z" fill="#F59E0B" />
        <path d="M14 18.5L19.5 11.5L22.5 14L17 21.5L14 18.5Z" fill="#D97706" />
        <path d="M8 8L10 10M16 4V7M24 8L22 10" stroke="#059669" strokeWidth="2" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    key: ':cmj_fuerza:',
    label: 'Fuerza joven',
    render: (sizeClass = 'h-5 w-5') => (
      <svg viewBox="0 0 32 32" className={`${sizeClass} inline-block align-middle shrink-0`} aria-hidden="true">
        <circle cx="16" cy="16" r="13" fill="#047857" />
        <path
          d="M17.5 6L10.5 17H16L14.5 26L21.5 15H16L17.5 6Z"
          fill="#FCD116"
          stroke="#FFFFFF"
          strokeWidth="0.9"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  {
    key: ':cmj_acta:',
    label: 'Acta aprobada',
    render: (sizeClass = 'h-5 w-5') => (
      <svg viewBox="0 0 32 32" className={`${sizeClass} inline-block align-middle shrink-0`} aria-hidden="true">
        <rect x="7" y="4" width="18" height="24" rx="3" fill="#FFFFFF" stroke="#0F172A" strokeWidth="1.5" />
        <path d="M11 10H21M11 14H18" stroke="#94A3B8" strokeWidth="2" strokeLinecap="round" />
        <circle cx="19" cy="21" r="5" fill="#059669" />
        <path d="M16.8 21L18.3 22.5L21.5 19.3" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      </svg>
    ),
  },
  {
    key: ':cmj_sol:',
    label: 'Sol de Flandes',
    render: (sizeClass = 'h-5 w-5') => (
      <svg viewBox="0 0 32 32" className={`${sizeClass} inline-block align-middle shrink-0`} aria-hidden="true">
        <circle cx="16" cy="16" r="6.5" fill="#F59E0B" />
        <circle cx="16" cy="16" r="4.5" fill="#FCD116" />
        <path
          d="M16 3V6.5M16 25.5V29M3 16H6.5M25.5 16H29M6.8 6.8L9.3 9.3M22.7 22.7L25.2 25.2M25.2 6.8L22.7 9.3M9.3 22.7L6.8 25.2"
          stroke="#F59E0B"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </svg>
    ),
  },
];

const EMOJI_MAP = new Map(CMJ_EMOJIS.map((e) => [e.key, e]));

export function getCmjEmojiByKey(key: string): CmjEmojiDef | undefined {
  return EMOJI_MAP.get(key);
}

export function isOnlyCmjEmojis(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  const matches = trimmed.match(/:cmj_[a-z]+:/g);
  if (!matches || matches.length === 0 || matches.length > 5) return false;
  if (!matches.every((m) => EMOJI_MAP.has(m))) return false;
  const leftover = trimmed.replace(/:cmj_[a-z]+:/g, '').trim();
  return leftover.length === 0;
}

export function renderMessageBodyWithEmojis(
  text: string,
  options?: {
    largeEmojiMode?: boolean;
    mentionNames?: string[];
    isOwn?: boolean;
  }
): React.ReactNode[] {
  const large = Boolean(options?.largeEmojiMode);
  const sizeClass = large ? 'h-10 w-10 mx-0.5' : 'h-5 w-5 mx-0.5';

  const parts = text.split(/(:cmj_[a-z]+:|@[A-Za-zÁÉÍÓÚáéíóúÑñ0-9_.-]+(?:\s[A-Za-zÁÉÍÓÚáéíóúÑñ0-9_.-]+)?)/g);
  return parts.map((part, idx) => {
    if (!part) return null;
    if (part.startsWith(':cmj_') && part.endsWith(':')) {
      const def = EMOJI_MAP.get(part);
      if (def) {
        return (
          <span key={`em-${idx}`} title={def.label} className="inline-flex items-center align-middle">
            {def.render(sizeClass)}
          </span>
        );
      }
    }
    if (part.startsWith('@') && part.length > 1) {
      return (
        <span
          key={`mn-${idx}`}
          className={`font-extrabold underline decoration-dotted underline-offset-2 ${
            options?.isOwn ? 'text-[var(--cmj-accent-contrast)]' : 'text-[var(--cmj-accent)]'
          }`}
        >
          {part}
        </span>
      );
    }
    return <React.Fragment key={`tx-${idx}`}>{part}</React.Fragment>;
  });
}
