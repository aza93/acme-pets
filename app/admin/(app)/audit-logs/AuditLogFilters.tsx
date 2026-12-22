'use client';

import { useTranslations } from 'next-intl';
import { InfoTip } from '@/app/admin/_components/InfoTip';
import { useEffect, useRef, useState, useTransition } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Loader2, RotateCcw } from 'lucide-react';
import { UserSearchSelect } from '@/app/admin/_components/UserSearchSelect';

type FilterValues = {
  action: string;
  userId: string;
  source: string;
  locale: string;
  provider: string;
  emailType: string;
  status: string;
  dateFrom: string;
  dateTo: string;
};

type Props = {
  initialValues: FilterValues;
  /** Set by a link of the page, not by a field here: a new filter keeps it. */
  showTechnical: boolean;
  actionOptions: Array<{ value: string; label: string }>;
};

function buildQuery(values: FilterValues): string {
  const params = new URLSearchParams();

  Object.entries(values).forEach(([key, value]) => {
    const trimmed = value.trim();
    if (trimmed) {
      params.set(key, trimmed);
    }
  });

  return params.toString();
}

export function AuditLogFilters({ initialValues, showTechnical, actionOptions }: Props) {
  const help = useTranslations('adminOperationsHelp');
  const router = useRouter();
  const pathname = usePathname();
  const [isPending, startTransition] = useTransition();
  const [filters, setFilters] = useState<FilterValues>(initialValues);
  const lastCommittedQueryRef = useRef(buildQuery(initialValues));

  useEffect(() => {
    const nextQuery = buildQuery(filters);

    if (nextQuery === lastCommittedQueryRef.current) {
      return;
    }

    const timeoutId = window.setTimeout(() => {
      lastCommittedQueryRef.current = nextQuery;
      const query = [nextQuery, showTechnical ? 'technical=1' : ''].filter(Boolean).join('&');
      startTransition(() => {
        router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
      });
    }, 250);

    return () => window.clearTimeout(timeoutId);
  }, [filters, showTechnical, pathname, router]);

  function updateField<Key extends keyof FilterValues>(key: Key, value: FilterValues[Key]) {
    setFilters((current) => ({ ...current, [key]: value }));
  }

  function resetFilters() {
    lastCommittedQueryRef.current = '';
    setFilters({
      action: '',
      userId: '',
      source: '',
      locale: '',
      provider: '',
      emailType: '',
      status: '',
      dateFrom: '',
      dateTo: '',
    });
    startTransition(() => {
      router.replace(pathname, { scroll: false });
    });
  }

  return (
    <div className="admin-audit-filters" aria-busy={isPending || undefined}>
        <div>
          <label htmlFor="filter-action" className="block text-[10px] uppercase tracking-wider text-zinc-500 mb-1.5">
            Action <InfoTip label={help('explanation')} text={<><span className="block">{help('filterAction')}</span><span className="mt-2 block">Filters apply by themselves while you type.</span></>} />
          </label>
          <select
            id="filter-action"
            value={filters.action}
            onChange={(event) => updateField('action', event.target.value)}
            className="w-full px-3 py-2 bg-zinc-900/50 border border-white/10 rounded-lg text-sm text-zinc-100 focus:outline-none focus:ring-2 focus:ring-orange-500/40"
          >
            <option value="">All actions</option>
            {actionOptions.map((entry) => (
              <option key={entry.value} value={entry.value}>
                {entry.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="filter-userId" className="block text-[10px] uppercase tracking-wider text-zinc-500 mb-1.5">
            User <InfoTip label={help('explanation')} text={help('filterUser')} />
          </label>
          <UserSearchSelect
            id="filter-userId"
            value={filters.userId}
            onChange={(value) => updateField('userId', value)}
            placeholder="e-mail, name or id"
          />
        </div>

      <details className="admin-audit-advanced">
        <summary className="min-h-11 cursor-pointer text-sm text-zinc-300">{help('advancedFilters')}</summary>
        <div className="admin-audit-advanced-content grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
        <div>
          <label htmlFor="filter-source" className="block text-[10px] uppercase tracking-wider text-zinc-500 mb-1.5">
            Source <InfoTip label={help('explanation')} text={help('filterSource')} />
          </label>
          <input
            id="filter-source"
            type="text"
            value={filters.source}
            onChange={(event) => updateField('source', event.target.value)}
            placeholder="profile, locale-switcher..."
            className="w-full px-3 py-2 bg-zinc-900/50 border border-white/10 rounded-lg text-sm text-zinc-100 placeholder-zinc-600 focus:outline-none focus:ring-2 focus:ring-orange-500/40"
          />
        </div>

        <div>
          <label htmlFor="filter-locale" className="block text-[10px] uppercase tracking-wider text-zinc-500 mb-1.5">
            Language <InfoTip label={help('explanation')} text={help('filterLocale')} />
          </label>
          <select
            id="filter-locale"
            value={filters.locale}
            onChange={(event) => updateField('locale', event.target.value)}
            className="w-full px-3 py-2 bg-zinc-900/50 border border-white/10 rounded-lg text-sm text-zinc-100 focus:outline-none focus:ring-2 focus:ring-orange-500/40"
          >
            <option value="">All languages</option>
            <option value="fr">fr</option>
            <option value="en">en</option>
            <option value="es">es</option>
            <option value="it">it</option>
            <option value="pt">pt</option>
          </select>
        </div>

        <div>
          <label htmlFor="filter-provider" className="block text-[10px] uppercase tracking-wider text-zinc-500 mb-1.5">
            Sign-in method <InfoTip label={help('explanation')} text={help('filterProvider')} />
          </label>
          <input
            id="filter-provider"
            type="text"
            value={filters.provider}
            onChange={(event) => updateField('provider', event.target.value)}
            placeholder="credentials, google..."
            className="w-full px-3 py-2 bg-zinc-900/50 border border-white/10 rounded-lg text-sm text-zinc-100 placeholder-zinc-600 focus:outline-none focus:ring-2 focus:ring-orange-500/40"
          />
        </div>

        <div>
          <label htmlFor="filter-emailType" className="block text-[10px] uppercase tracking-wider text-zinc-500 mb-1.5">
            Kind of e-mail <InfoTip label={help('explanation')} text={help('filterEmailType')} />
          </label>
          <input
            id="filter-emailType"
            type="text"
            value={filters.emailType}
            onChange={(event) => updateField('emailType', event.target.value)}
            placeholder="welcome, trial_ending..."
            className="w-full px-3 py-2 bg-zinc-900/50 border border-white/10 rounded-lg text-sm text-zinc-100 placeholder-zinc-600 focus:outline-none focus:ring-2 focus:ring-orange-500/40"
          />
        </div>

        <div>
          <label htmlFor="filter-status" className="block text-[10px] uppercase tracking-wider text-zinc-500 mb-1.5">
            E-mail status <InfoTip label={help('explanation')} text={help('filterStatus')} />
          </label>
          <input
            id="filter-status"
            type="text"
            value={filters.status}
            onChange={(event) => updateField('status', event.target.value)}
            placeholder="sent, failed, queued_dlq"
            className="w-full px-3 py-2 bg-zinc-900/50 border border-white/10 rounded-lg text-sm text-zinc-100 placeholder-zinc-600 focus:outline-none focus:ring-2 focus:ring-orange-500/40"
          />
        </div>

        <div>
          <label htmlFor="filter-dateFrom" className="block text-[10px] uppercase tracking-wider text-zinc-500 mb-1.5">
            From <InfoTip label={help('explanation')} text={help('filterDate')} />
          </label>
          <input
            id="filter-dateFrom"
            type="date"
            value={filters.dateFrom}
            onChange={(event) => updateField('dateFrom', event.target.value)}
            className="w-full px-3 py-2 bg-zinc-900/50 border border-white/10 rounded-lg text-sm text-zinc-100 focus:outline-none focus:ring-2 focus:ring-orange-500/40"
          />
        </div>

        <div>
          <label htmlFor="filter-dateTo" className="block text-[10px] uppercase tracking-wider text-zinc-500 mb-1.5">
            To
          </label>
          <input
            id="filter-dateTo"
            type="date"
            value={filters.dateTo}
            onChange={(event) => updateField('dateTo', event.target.value)}
            className="w-full px-3 py-2 bg-zinc-900/50 border border-white/10 rounded-lg text-sm text-zinc-100 focus:outline-none focus:ring-2 focus:ring-orange-500/40"
          />
        </div>
      </div>

      </details>
        {/* The pending state shows on the reset button (spinner), so the row
            never grows while typing; screen readers still hear it. */}
        <p className="sr-only" role="status">
          {isPending ? 'Updating...' : ''}
        </p>
        <button
          type="button"
          onClick={resetFilters}
          disabled={isPending}
          className="admin-audit-reset inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs font-medium text-zinc-300 hover:bg-white/10 hover:text-zinc-100"
        >
          {isPending ? <Loader2 aria-hidden="true" className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw aria-hidden="true" className="w-3.5 h-3.5" />}
          Clear filters
        </button>
    </div>
  );
}
