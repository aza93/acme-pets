'use client';

import { useTranslations } from 'next-intl';
import { InfoTip } from '@/app/admin/_components/InfoTip';


// Admin UI is intentionally French-only — internal back-office, not customer
// facing. Hardcoded FR strings here are by design; do not move to next-intl.

import { useEffect, useRef, useState, useTransition } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Loader2, RotateCcw, Search } from 'lucide-react';
import { UserSearchSelect } from '@/app/admin/_components/UserSearchSelect';

type FilterValues = {
  q: string;
  status: string;
  severity: string;
};

type Props = {
  initialValues: FilterValues;
  statusOptions: Array<{ value: string; label: string }>;
  severityOptions: Array<{ value: string; label: string }>;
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

export function BugReportFilters({ initialValues, statusOptions, severityOptions }: Props) {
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
      startTransition(() => {
        router.replace(nextQuery ? `${pathname}?${nextQuery}` : pathname, { scroll: false });
      });
    }, 250);

    return () => window.clearTimeout(timeoutId);
  }, [filters, pathname, router]);

  function updateField<Key extends keyof FilterValues>(key: Key, value: FilterValues[Key]) {
    setFilters((current) => ({ ...current, [key]: value }));
  }

  function resetFilters() {
    lastCommittedQueryRef.current = '';
    setFilters({
      q: '',
      status: '',
      severity: '',
    });
    startTransition(() => {
      router.replace(pathname, { scroll: false });
    });
  }

  return (
    <div className="mb-6 space-y-3">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_180px_180px_auto]">
        <div className="relative">
          <label className="flex items-center text-xs text-zinc-400" htmlFor="bug-report-search">Recherche <InfoTip label={help('explanation')} text={<><span className="block">{help('bugSearch')}</span><span className="mt-2 block">Filtres appliqués automatiquement pendant la saisie.</span></>} /></label>
          <Search aria-hidden="true" className="absolute bottom-3.5 left-3 h-4 w-4 text-zinc-500" />
          {/* The field also matches BUG refs, titles and pages — the user
              dropdown is one of its uses, not a constraint: free text keeps
              filtering exactly as before. */}
          <UserSearchSelect
            id="bug-report-search"
            value={filters.q}
            onChange={(value) => updateField('q', value)}
            placeholder="Référence BUG, email, nom, titre, page..."
            className="w-full rounded-lg border border-white/10 bg-zinc-900/50 py-2.5 pl-10 pr-4 text-sm text-zinc-100 placeholder-zinc-600 focus:border-orange-500/50 focus:outline-none focus:ring-2 focus:ring-orange-500/40"
          />
        </div>

        <div>
        <label className="flex items-center text-xs text-zinc-400" htmlFor="bug-report-status">Statut <InfoTip label={help('explanation')} text={help('bugStatus')} /></label>
        <select
          id="bug-report-status"
          value={filters.status}
          onChange={(event) => updateField('status', event.target.value)}
          className="w-full rounded-lg border border-white/10 bg-zinc-900/50 px-3 py-2.5 text-sm text-zinc-100 focus:outline-none focus:ring-2 focus:ring-orange-500/40"
        >
          <option value="">Tous les statuts</option>
          {statusOptions.map((entry) => (
            <option key={entry.value} value={entry.value}>{entry.label}</option>
          ))}
        </select>
        </div>

        <div>
        <label className="flex items-center text-xs text-zinc-400" htmlFor="bug-report-severity">Gravité <InfoTip label={help('explanation')} text={help('bugSeverity')} /></label>
        <select
          id="bug-report-severity"
          value={filters.severity}
          onChange={(event) => updateField('severity', event.target.value)}
          className="w-full rounded-lg border border-white/10 bg-zinc-900/50 px-3 py-2.5 text-sm text-zinc-100 focus:outline-none focus:ring-2 focus:ring-orange-500/40"
        >
          <option value="">Toutes les gravités</option>
          {severityOptions.map((entry) => (
            <option key={entry.value} value={entry.value}>{entry.label}</option>
          ))}
        </select>
        </div>

        <button
          type="button"
          onClick={resetFilters}
          className="inline-flex h-11 self-end items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-3 text-xs font-medium text-zinc-300 hover:bg-white/10 hover:text-zinc-100"
        >
          {isPending ? <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />}
          Vider les filtres
        </button>
      </div>

      {/* The pending state shows on the reset button (spinner), so the block
          never grows while typing; screen readers still hear it. */}
      <p className="sr-only" role="status">
        {isPending ? 'Mise à jour en cours...' : ''}
      </p>
    </div>
  );
}
