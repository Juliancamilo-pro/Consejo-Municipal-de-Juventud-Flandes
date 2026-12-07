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
          className={`cmj-input ${leftIcon ? 'cmj-input-with-icon' : ''} pr-12 ${className}`}
        />
        <button
          type="button"
          onClick={toggle}
          aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
          className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 transition-colors cursor-pointer"
        >
          {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>
      {showStrength && value && strength && (
        <div className="mt-2 space-y-1">
          <div className="grid grid-cols-4 gap-1.5">
            {[1, 2, 3, 4].map((seg) => {
              const active = strength.score >= seg + (seg === 4 ? 1 : 0);
              return (
                <div
                  key={seg}
                  className={`h-1.5 rounded-full transition-colors duration-200 ${
                    active ? strength.color : 'bg-slate-200 dark:bg-slate-800'
                  }`}
                />
              );
            })}
          </div>
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-slate-500 dark:text-slate-400">
              Mínimo 8 caracteres, mayúscula y número
            </span>
            <span className="font-bold text-slate-700 dark:text-slate-200">
              {strength.label}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
