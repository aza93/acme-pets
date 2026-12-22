'use client';

import { useEffect, useRef, useState, useTransition, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { ChevronRight, Loader2, RotateCcw } from 'lucide-react';
import { InfoTip } from '@/app/admin/_components/InfoTip';
import { UserSearchSelect } from '@/app/admin/_components/UserSearchSelect';

const NO_FILTER = { action: '', userId: '', emailType: '', status: '', locale: '', provider: '', dateFrom: '', dateTo: '' };
export type AuditFilterValues = typeof NO_FILTER;
type Option = { value: string; label: string };

type Props = {
  initialValues: AuditFilterValues;
  /** Set by a link of the page, not by a field here: a new filter keeps it. */
  showTechnical: boolean;
  options: Record<'action' | 'emailType' | 'status' | 'locale' | 'provider', Option[]>;
};

const fieldClass = 'w-full rounded-lg border border-white/10 bg-zinc-900/50 px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:ring-2 focus:ring-orange-500/40';

function buildQuery(values: AuditFilterValues): string {
  const params = new URLSearchParams();
  Object.entries(values).forEach(([key, value]) => {
    const trimmed = value.trim();
    if (trimmed) params.set(key, trimmed);
  });
  return params.toString();
}

export function AuditLogFilters({ initialValues, showTechnical, options }: Props) {
  const help = useTranslations('adminOperationsHelp');
  const router = useRouter();
  const pathname = usePathname();
  const [isPending, startTransition] = useTransition();
  const [filters, setFilters] = useState(initialValues);
  const lastCommittedQueryRef = useRef(buildQuery(initialValues));

  useEffect(() => {
    const nextQuery = buildQuery(filters);
    if (nextQuery === lastCommittedQueryRef.current) return;

    const timeoutId = window.setTimeout(() => {
      lastCommittedQueryRef.current = nextQuery;
      const query = [nextQuery, showTechnical ? 'technical=1' : ''].filter(Boolean).join('&');
      startTransition(() => {
        router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
      });
    }, 250);

    return () => window.clearTimeout(timeoutId);
  }, [filters, showTechnical, pathname, router]);

  const update = (key: keyof AuditFilterValues, value: string) => setFilters((current) => ({ ...current, [key]: value }));

  function resetFilters() {
    lastCommittedQueryRef.current = '';
    setFilters(NO_FILTER);
    startTransition(() => {
      router.replace(pathname, { scroll: false });
    });
  }

  const field = (key: keyof AuditFilterValues, label: string, control: ReactNode, explanation?: string) => (
    <div>
      <label htmlFor={`filter-${key}`} className="flex min-h-7 items-center text-xs text-zinc-400">
        {label}
        {explanation && <InfoTip label={`Explanation: ${label}`} text={explanation} />}
      </label>
      {control}
    </div>
  );
  const choice = (key: keyof Props['options'], label: string, all: string, explanation?: string) =>
    field(key, label, (
      <select id={`filter-${key}`} value={filters[key]} onChange={(event) => update(key, event.target.value)} className={fieldClass}>
        <option value="">{all}</option>
        {options[key].map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    ), explanation);
  const day = (key: 'dateFrom' | 'dateTo', label: string, explanation?: string) =>
    field(key, label, (
      <input id={`filter-${key}`} type="date" value={filters[key]} onChange={(event) => update(key, event.target.value)} className={fieldClass} />
    ), explanation);

  return (
    <div className="admin-audit-filters" aria-busy={isPending || undefined}>
      {choice('action', 'Action', 'All actions')}
      {field('userId', 'User', (
        <UserSearchSelect id="filter-userId" value={filters.userId} onChange={(value) => update('userId', value)} placeholder="e-mail, name or id" />
      ), help('filterUser'))}
      <button
        type="button"
        onClick={resetFilters}
        disabled={isPending}
        className="inline-flex items-center gap-2 justify-self-start rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs font-medium text-zinc-300 hover:bg-white/10 hover:text-zinc-100"
      >
        {/* The pending state shows here, so the row never grows while typing;
            screen readers hear it below. */}
        {isPending ? <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />}
        Clear filters
      </button>
      <p className="sr-only" role="status">{isPending ? 'Updating...' : ''}</p>

      <details className="admin-audit-advanced">
        <summary><ChevronRight aria-hidden="true" />{help('advancedFilters')}</summary>
        <div>
          {choice('emailType', 'Kind of e-mail', 'All kinds')}
          {choice('status', 'State of the e-mail', 'All states', help('filterStatus'))}
          {choice('locale', 'Language', 'All languages', help('filterLocale'))}
          {choice('provider', 'Sign-in method', 'All methods')}
          {day('dateFrom', 'From', help('filterDate'))}
          {day('dateTo', 'To')}
        </div>
      </details>
    </div>
  );
}
