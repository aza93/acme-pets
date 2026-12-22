'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Eye, EyeOff, Lock } from 'lucide-react';
import { authFieldClass, authLabelClass } from './field-class';

interface PasswordFieldProps {
  id: string;
  label: string;
  placeholder?: string;
  value: string;
  onChange: (value: string) => void;
  invalid?: boolean;
  describedBy?: string;
  /** Tells a password manager whether to fill a password or to offer a new one. */
  autoComplete: 'current-password' | 'new-password';
}

export function PasswordField({ id, label, placeholder, value, onChange, invalid = false, describedBy, autoComplete }: PasswordFieldProps) {
  const t = useTranslations('common');
  const [visible, setVisible] = useState(false);
  const Icon = visible ? EyeOff : Eye;
  return (
    <div>
      <label htmlFor={id} className={authLabelClass}>{label}</label>
      <div className="relative">
        <Lock aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-500 dark:text-slate-300" />
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          autoComplete={autoComplete}
          placeholder={placeholder}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-required="true"
          aria-invalid={invalid}
          aria-describedby={describedBy}
          className={`${authFieldClass(invalid ? 'error' : 'neutral')} pr-14`}
        />
        <button
          type="button"
          onClick={() => setVisible((shown) => !shown)}
          aria-label={t(visible ? 'hidePassword' : 'showPassword')}
          className="absolute inset-y-0 right-0 flex w-12 items-center justify-center text-slate-500 transition-colors hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
        >
          <Icon aria-hidden="true" className="h-5 w-5" />
        </button>
      </div>
    </div>
  );
}
