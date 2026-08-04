'use client';

// Admin UI is intentionally French-only — internal back-office, not customer
// facing. Hardcoded FR strings here are by design; do not move to next-intl.

import { useEffect, useRef, useState, useTransition } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { RotateCcw } from 'lucide-react';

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

export function AuditLogFilters({ initialValues, actionOptions }: Props) {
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
    <div className="mb-6 space-y-3">
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
        <div>
          <label htmlFor="filter-action" className="block text-[10px] uppercase tracking-wider text-zinc-500 mb-1.5">
            Action
          </label>
          <select
            id="filter-action"
            value={filters.action}
            onChange={(event) => updateField('action', event.target.value)}
            className="w-full px-3 py-2 bg-zinc-900/50 border border-white/10 rounded-lg text-sm text-zinc-100 focus:outline-none focus:ring-2 focus:ring-orange-500/40"
          >
            <option value="">Toutes les actions</option>
            {actionOptions.map((entry) => (
              <option key={entry.value} value={entry.value}>
                {entry.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="filter-userId" className="block text-[10px] uppercase tracking-wider text-zinc-500 mb-1.5">
            Utilisateur
          </label>
          <input
            id="filter-userId"
            type="text"
            value={filters.userId}
            onChange={(event) => updateField('userId', event.target.value)}
            placeholder="email, nom ou id"
            className="w-full px-3 py-2 bg-zinc-900/50 border border-white/10 rounded-lg text-sm text-zinc-100 placeholder-zinc-600 focus:outline-none focus:ring-2 focus:ring-orange-500/40"
          />
        </div>

        <div>
          <label htmlFor="filter-source" className="block text-[10px] uppercase tracking-wider text-zinc-500 mb-1.5">
            Source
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
            Locale
          </label>
          <select
            id="filter-locale"
            value={filters.locale}
            onChange={(event) => updateField('locale', event.target.value)}
            className="w-full px-3 py-2 bg-zinc-900/50 border border-white/10 rounded-lg text-sm text-zinc-100 focus:outline-none focus:ring-2 focus:ring-orange-500/40"
          >
            <option value="">Toutes les locales</option>
            <option value="fr">fr</option>
            <option value="en">en</option>
            <option value="es">es</option>
            <option value="it">it</option>
            <option value="pt">pt</option>
          </select>
        </div>

        <div>
          <label htmlFor="filter-provider" className="block text-[10px] uppercase tracking-wider text-zinc-500 mb-1.5">
            Méthode de connexion
          </label>
          <input
            id="filter-provider"
            type="text"
            value={filters.provider}
            onChange={(event) => updateField('provider', event.target.value)}
            placeholder="credentials, auto-login..."
            className="w-full px-3 py-2 bg-zinc-900/50 border border-white/10 rounded-lg text-sm text-zinc-100 placeholder-zinc-600 focus:outline-none focus:ring-2 focus:ring-orange-500/40"
          />
        </div>

        <div>
          <label htmlFor="filter-emailType" className="block text-[10px] uppercase tracking-wider text-zinc-500 mb-1.5">
            Type d’email
          </label>
          <input
            id="filter-emailType"
            type="text"
            value={filters.emailType}
            onChange={(event) => updateField('emailType', event.target.value)}
            placeholder="welcome, monthly_recap..."
            className="w-full px-3 py-2 bg-zinc-900/50 border border-white/10 rounded-lg text-sm text-zinc-100 placeholder-zinc-600 focus:outline-none focus:ring-2 focus:ring-orange-500/40"
          />
        </div>

        <div>
          <label htmlFor="filter-status" className="block text-[10px] uppercase tracking-wider text-zinc-500 mb-1.5">
            Statut email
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
            Depuis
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
            Jusqu’à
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

      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-zinc-500">
          Filtres appliqués automatiquement pendant la saisie.
          {isPending ? ' Mise à jour en cours...' : ''}
        </p>
        <button
          type="button"
          onClick={resetFilters}
          className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs font-medium text-zinc-300 hover:bg-white/10 hover:text-zinc-100"
        >
          <RotateCcw aria-hidden="true" className="w-3.5 h-3.5" />
          Vider les filtres
        </button>
      </div>
    </div>
  );
}
