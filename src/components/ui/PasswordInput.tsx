import React, { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

export interface PasswordStrengthInfo {
  score: number;
  label: string;
  color: string;
  pct: number;
}

export function evaluatePasswordStrength(pwd: string): PasswordStrengthInfo {
  if (!pwd) return { score: 0, label: '', color: 'bg-slate-300', pct: 0 };
  let score = 0;
  if (pwd.length >= 8) score += 1;
  if (/[A-Z]/.test(pwd)) score += 1;
  if (/[a-z]/.test(pwd)) score += 1;
  if (/\d/.test(pwd)) score += 1;
  if (/[^A-Za-z0-9]/.test(pwd) || pwd.length >= 12) score += 1;
  if (score <= 2) return { score, label: 'Débil', color: 'bg-rose-500', pct: 35 };
  if (score === 3) return { score, label: 'Media', color: 'bg-amber-500', pct: 65 };
  return { score, label: 'Fuerte', color: 'bg-emerald-600', pct: 100 };
}

export function PasswordInput({
  value,
  onChange,
  placeholder,
  required,
  minLength,
  autoComplete,
  ariaLabel,
  leftIcon,
  showStrength = false,
  controlledVisible,
  onToggleVisible,
  className = '',
}: {
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  required?: boolean;
  minLength?: number;
  autoComplete?: string;
  ariaLabel?: string;
  leftIcon?: React.ReactNode;
  showStrength?: boolean;
  controlledVisible?: boolean;
  onToggleVisible?: () => void;
  className?: string;
}) {
  const [internalShow, setInternalShow] = useState(false);
  const visible = controlledVisible !== undefined ? controlledVisible : internalShow;
  const toggle = onToggleVisible || (() => setInternalShow((v) => !v));
  const strength = showStrength ? evaluatePasswordStrength(value) : null;

  return (
    <div>
      <div className="relative">
        {leftIcon && (
          <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400">
            {leftIcon}
          </span>
        )}
        <input
          type={visible ? 'text' : 'password'}
          required={required}
          minLength={minLength}
          autoComplete={autoComplete}
          aria-label={ariaLabel || placeholder || 'Contraseña'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className={`w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 ${
            leftIcon ? 'pl-10' : 'pl-3.5'
          } pr-10 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500 ${className}`}
        />
        <button
          type="button"
          onClick={toggle}
          aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
          className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
        >
          {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>
      {showStrength && value && strength && (
        <div className="mt-1.5 flex items-center gap-2">
          <div className="h-1.5 flex-1 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
            <div
              className={`h-full transition-all ${strength.color}`}
              style={{ width: `${strength.pct}%` }}
            />
          </div>
          <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
            {strength.label}
          </span>
        </div>
      )}
    </div>
  );
}
