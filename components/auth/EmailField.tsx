'use client';

import { useTranslations } from 'next-intl';
import { Mail } from 'lucide-react';
import type { emailError } from '@/lib/validation';
import { authErrorClass, authFieldClass, authLabelClass } from './field-class';

interface EmailFieldProps {
  id: string;
  label: string;
  placeholder?: string;
  value: string;
  onChange?: (value: string) => void;
  onBlur?: () => void;
  error?: ReturnType<typeof emailError>;
  /** Red without a message of its own: the form says what is wrong. */
  invalid?: boolean;
  autoComplete?: 'email' | 'username';
}

/** Without `onChange` the address is shown, not asked. */
export function EmailField({ id, label, placeholder, value, onChange, onBlur, error, invalid = false, autoComplete = 'email' }: EmailFieldProps) {
  const t = useTranslations('validation');
  const refused = invalid || Boolean(error);
  return (
    <div>
      <label htmlFor={id} className={authLabelClass}>{label}</label>
      <div className="relative">
        <Mail aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-500 dark:text-slate-300" />
        <input
          id={id}
          // Not type="email": the browser's own check refuses internationalised
          // domains, which the server accepts.
          type="text"
          inputMode="email"
          // The placeholder is an address pattern. A page translator turning it
          // into words produces a domain that people do type in.
          translate="no"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          autoComplete={autoComplete}
          placeholder={placeholder}
          value={value}
          readOnly={!onChange}
          onChange={(event) => onChange?.(event.target.value)}
          onBlur={onBlur}
          aria-required={onChange ? true : undefined}
          aria-invalid={refused}
          aria-describedby={error ? `${id}-error` : undefined}
          className={authFieldClass(refused ? 'error' : 'neutral')}
        />
      </div>
      {error && <p id={`${id}-error`} role="alert" className={`mt-2 ${authErrorClass}`}>{t(error)}</p>}
    </div>
  );
}
