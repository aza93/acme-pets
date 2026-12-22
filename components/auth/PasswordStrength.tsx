'use client';

import { useTranslations } from 'next-intl';
import { CheckCircle } from 'lucide-react';
import { isPasswordTooLong, passwordRules } from '@/lib/validation';

const LEVELS = [
  { label: 'veryWeak', bar: 'bg-red-500', text: 'text-red-600 dark:text-red-400' },
  { label: 'weak', bar: 'bg-orange-500', text: 'text-orange-700 dark:text-orange-300' },
  { label: 'medium', bar: 'bg-yellow-500', text: 'text-yellow-700 dark:text-yellow-300' },
  { label: 'strong', bar: 'bg-green-500', text: 'text-green-700 dark:text-green-400' },
  { label: 'veryStrong', bar: 'bg-green-600', text: 'text-green-700 dark:text-green-400' },
] as const;

/**
 * 0 to 4. A password the form would refuse never goes past "medium": calling it
 * strong would tell its owner they can submit when they cannot.
 */
function strength(password: string): number {
  const rules = Object.values(passwordRules(password));
  const met = rules.filter(Boolean).length;
  if (met < rules.length || isPasswordTooLong(password)) return Math.min(met, 2);
  return password.length >= 12 ? 4 : 3;
}

export function PasswordStrength({ id, password }: { id: string; password: string }) {
  const t = useTranslations('auth.passwordStrength');
  const score = strength(password);
  const level = LEVELS[score];

  return (
    <div id={id} className="space-y-3">
      <div className="space-y-1">
        <div className="flex justify-between text-xs">
          <span className="text-slate-600 dark:text-slate-300">{t('label')}</span>
          {password && <span className={`font-semibold ${level.text}`}>{t(level.label)}</span>}
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
          <div className={`h-full transition-all duration-300 ${level.bar}`} style={{ width: `${(score / 4) * 100}%` }} />
        </div>
      </div>
      <ul className="space-y-2">
        {Object.entries(passwordRules(password)).map(([rule, met]) => (
          <li key={rule} className={`flex items-center gap-2 text-sm transition-colors ${met ? 'text-green-700 dark:text-green-400' : 'text-slate-600 dark:text-slate-300'}`}>
            <CheckCircle aria-hidden="true" className={`h-4 w-4 shrink-0 transition-opacity ${met ? 'opacity-100' : 'opacity-25'}`} />
            <span>{t(rule)}<span className="sr-only">: {t(met ? 'met' : 'notMet')}</span></span>
          </li>
        ))}
      </ul>
    </div>
  );
}
