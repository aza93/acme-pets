import Link from 'next/link';
import { BugReportSeverity, BugReportStatus, Prisma } from '@/lib/generated/prisma/client';
import { ArrowRight } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { COUNTED_VIA_OPTIONAL_USER, excludedUserIds } from '@/lib/admin/stats-scope';
import { Badge, EmptyState, PageHeader, Panel, StatCard } from '@/app/admin/_components/ui';
import { formatAdminDate } from '@/lib/admin/format';
import { BugReportFilters } from './BugReportFilters';

const PAGE_SIZE = 30;

type SearchParams = Promise<{
  q?: string;
  status?: string;
  severity?: string;
  page?: string;
}>;

const STATUS_LABELS: Record<BugReportStatus, string> = {
  new: 'nouveau',
  triaged: 'trié',
  in_progress: 'en cours',
  waiting_user: 'attente user',
  fixed: 'corrigé',
  duplicate: 'doublon',
  closed: 'fermé',
};

const SEVERITY_LABELS: Record<BugReportSeverity, string> = {
  low: 'mineur',
  medium: 'gênant',
  high: 'important',
  critical: 'bloquant',
};

const OPEN_STATUSES: BugReportStatus[] = ['new', 'triaged', 'in_progress', 'waiting_user'];

function statusTone(status: BugReportStatus): 'danger' | 'info' | 'success' | 'warning' | 'neutral' {
  if (status === 'new' || status === 'waiting_user') return 'warning';
  if (status === 'in_progress' || status === 'triaged') return 'info';
  if (status === 'fixed') return 'success';
  if (status === 'duplicate' || status === 'closed') return 'neutral';
  return 'neutral';
}

function severityTone(severity: BugReportSeverity): 'danger' | 'info' | 'success' | 'warning' | 'neutral' {
  if (severity === 'critical') return 'danger';
  if (severity === 'high') return 'warning';
  if (severity === 'medium') return 'info';
  return 'neutral';
}

function isBugReportStatus(value: string): value is BugReportStatus {
  return Object.values(BugReportStatus).includes(value as BugReportStatus);
}

function isBugReportSeverity(value: string): value is BugReportSeverity {
  return Object.values(BugReportSeverity).includes(value as BugReportSeverity);
}


function normalizeBugReference(value: string): string {
  return value.replace(/^bug[-_\s]?/i, '').trim();
}

function buildFilterQuery(params: {
  q: string;
  status: string;
  severity: string;
  page: number;
}) {
  return {
    ...(params.q ? { q: params.q } : {}),
    ...(params.status ? { status: params.status } : {}),
    ...(params.severity ? { severity: params.severity } : {}),
    page: params.page,
  };
}

export default async function AdminBugReportsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const params = await searchParams;
  const q = (params.q ?? '').trim();
  const rawStatus = (params.status ?? '').trim();
  const rawSeverity = (params.severity ?? '').trim();
  const status = isBugReportStatus(rawStatus) ? rawStatus : '';
  const severity = isBugReportSeverity(rawSeverity) ? rawSeverity : '';
  const page = Math.max(1, Number.parseInt(params.page ?? '1', 10) || 1);
  const normalizedReference = normalizeBugReference(q);
  const idQueries = Array.from(new Set([q, normalizedReference].filter(Boolean)));

  const where: Prisma.BugReportWhereInput = {
    ...(status ? { status } : {}),
    ...(severity ? { severity } : {}),
    ...(q
      ? {
          OR: [
            ...idQueries.map((idQuery) => ({ id: { contains: idQuery, mode: 'insensitive' as const } })),
            { title: { contains: q, mode: 'insensitive' } },
            { description: { contains: q, mode: 'insensitive' } },
            { emailSnapshot: { contains: q, mode: 'insensitive' } },
            { nameSnapshot: { contains: q, mode: 'insensitive' } },
            { pathname: { contains: q, mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  // Split on purpose. The three cards are FIGURES: they answer "how much noise
  // is the product really making", so they drop the ops team and the marked
  // accounts. COUNTED_VIA_OPTIONAL_USER (not COUNTED_VIA_USER) because
  // BugReport.userId is nullable — a report filed by a logged-out visitor has
  // no account and must keep counting.
  // The table below is a WORKLOAD queue and stays complete: a bug is a bug even
  // when a tester found it, and hiding it would lose the fix. `excludedIds`
  // only badges those rows so the gap with the cards reads as intended.
  const [reports, total, newCount, openHighCount, totalOpenCount, excludedIds] = await Promise.all([
    prisma.bugReport.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true,
        title: true,
        emailSnapshot: true,
        nameSnapshot: true,
        severity: true,
        status: true,
        pathname: true,
        createdAt: true,
        userId: true,
      },
    }),
    prisma.bugReport.count({ where }),
    prisma.bugReport.count({ where: { status: 'new', ...COUNTED_VIA_OPTIONAL_USER } }),
    prisma.bugReport.count({
      where: {
        status: { in: OPEN_STATUSES },
        severity: { in: ['high', 'critical'] },
        ...COUNTED_VIA_OPTIONAL_USER,
      },
    }),
    prisma.bugReport.count({ where: { status: { in: OPEN_STATUSES }, ...COUNTED_VIA_OPTIONAL_USER } }),
    excludedUserIds(),
  ]);

  const excludedUsers = new Set(excludedIds);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <>
      <PageHeader
        title="Signalements de bugs"
        description={`${total.toLocaleString('fr-FR')} ${total > 1 ? 'signalements' : 'signalement'} — triage par statut, gravité, utilisateur ou page. Les trois compteurs ci-dessous excluent l’équipe et les comptes marqués « exclu des statistiques » ; la liste, elle, reste complète.`}
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">
        <StatCard label="Nouveaux" value={newCount.toLocaleString('fr-FR')} hint="À qualifier en priorité" />
        <StatCard label="Ouverts" value={totalOpenCount.toLocaleString('fr-FR')} hint="Nouveau, trié, en cours ou attente user" />
        <StatCard label="Haut impact" value={openHighCount.toLocaleString('fr-FR')} hint="Ouverts en important ou bloquant" />
      </div>

      <BugReportFilters
        initialValues={{ q, status, severity }}
        statusOptions={Object.entries(STATUS_LABELS).map(([value, label]) => ({ value, label }))}
        severityOptions={Object.entries(SEVERITY_LABELS).map(([value, label]) => ({ value, label }))}
      />

      <Panel>
        {reports.length === 0 ? (
          <EmptyState
            title="Aucun signalement pour ces filtres"
            description="Les nouveaux signalements utilisateurs apparaîtront ici avec leur contexte technique."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-white/5 text-[11px] uppercase tracking-wider text-zinc-500">
                  <th className="px-3 py-3 text-left font-medium sm:px-5">Signalement</th>
                  <th className="px-3 py-3 text-left font-medium sm:px-5">Utilisateur</th>
                  <th className="hidden px-3 py-3 text-left font-medium sm:table-cell sm:px-5">Statut</th>
                  <th className="hidden px-3 py-3 text-left font-medium sm:table-cell sm:px-5">Gravité</th>
                  <th className="hidden px-3 py-3 text-left font-medium lg:table-cell sm:px-5">Page</th>
                  <th className="hidden px-3 py-3 text-left font-medium md:table-cell sm:px-5">Créé le</th>
                  <th className="w-10 px-3 py-3 sm:px-5"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {reports.map((report) => (
                  <tr key={report.id} className="group hover:bg-white/[0.02]">
                    <td className="px-3 py-3 sm:px-5">
                      <Link
                        href={`/admin/bug-reports/${report.id}`}
                        className="block max-w-[160px] truncate font-medium text-zinc-100 hover:text-orange-300 sm:max-w-none"
                      >
                        {report.title}
                      </Link>
                      <p className="mt-0.5 font-mono text-[10px] text-zinc-600">
                        BUG-{report.id.slice(0, 8).toUpperCase()}
                      </p>
                      {/* Mobile: status + severity collapsed under the title */}
                      <div className="mt-1.5 flex flex-wrap gap-1 sm:hidden">
                        <Badge tone={statusTone(report.status)}>{STATUS_LABELS[report.status]}</Badge>
                        <Badge tone={severityTone(report.severity)}>{SEVERITY_LABELS[report.severity]}</Badge>
                      </div>
                    </td>
                    <td className="px-3 py-3 sm:px-5">
                      {report.userId ? (
                        <Link
                          href={`/admin/users/${report.userId}`}
                          className="block max-w-[160px] truncate text-zinc-200 hover:text-orange-300 sm:max-w-none"
                        >
                          {report.emailSnapshot}
                        </Link>
                      ) : (
                        <span className="block max-w-[160px] truncate text-zinc-200 sm:max-w-none">{report.emailSnapshot}</span>
                      )}
                      <p className="mt-0.5 text-[11px] text-zinc-500">{report.nameSnapshot ?? '—'}</p>
                      {/* Why this row is in the list but not in the cards. */}
                      {report.userId && excludedUsers.has(report.userId) && (
                        <span className="mt-1 inline-flex">
                          <Badge tone="neutral">exclu des stats</Badge>
                        </span>
                      )}
                    </td>
                    <td className="hidden px-3 py-3 sm:table-cell sm:px-5">
                      <Badge tone={statusTone(report.status)}>{STATUS_LABELS[report.status]}</Badge>
                    </td>
                    <td className="hidden px-3 py-3 sm:table-cell sm:px-5">
                      <Badge tone={severityTone(report.severity)}>{SEVERITY_LABELS[report.severity]}</Badge>
                    </td>
                    <td className="hidden max-w-[220px] px-3 py-3 text-xs text-zinc-500 lg:table-cell sm:px-5">
                      <span className="block truncate" title={report.pathname ?? undefined}>
                        {report.pathname ?? '—'}
                      </span>
                    </td>
                    <td className="hidden px-3 py-3 text-xs tabular-nums text-zinc-400 md:table-cell sm:px-5">
                      {formatAdminDate(report.createdAt)}
                    </td>
                    <td className="px-3 py-3 sm:px-5">
                      <Link
                        href={`/admin/bug-reports/${report.id}`}
                        className="inline-flex text-zinc-500 transition-colors group-hover:text-zinc-200"
                        aria-label={`Ouvrir le signalement ${report.title}`}
                      >
                        <ArrowRight aria-hidden="true" className="h-4 w-4" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {totalPages > 1 && (
        <div className="mt-6 flex items-center justify-between text-sm">
          <p className="text-xs text-zinc-500">
            Page {page} sur {totalPages}
          </p>
          <div className="flex gap-2">
            {page > 1 && (
              <Link
                href={{ pathname: '/admin/bug-reports', query: buildFilterQuery({ q, status, severity, page: page - 1 }) }}
                className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-zinc-200 hover:bg-white/10"
              >
                Précédent
              </Link>
            )}
            {page < totalPages && (
              <Link
                href={{ pathname: '/admin/bug-reports', query: buildFilterQuery({ q, status, severity, page: page + 1 }) }}
                className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-zinc-200 hover:bg-white/10"
              >
                Suivant
              </Link>
            )}
          </div>
        </div>
      )}
    </>
  );
}
