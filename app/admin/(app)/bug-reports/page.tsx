import { getTranslations } from 'next-intl/server';
import { requireAdminPage } from '@/lib/admin-page-guard';
import Link from 'next/link';
import { BugReportSeverity, BugReportStatus, Prisma } from '@/lib/generated/prisma/client';
import { prisma } from '@/lib/prisma';
import { COUNTED_VIA_OPTIONAL_USER, excludedUserIds } from '@/lib/admin/stats-scope';
import { Badge, EmptyState, PageHeader, TableScroll, Panel, StatCard } from '@/app/admin/_components/ui';
import { formatAdminDate } from '@/lib/admin/format';
import { pageWithin } from '@/lib/admin/pagination';
import { STATUS_LABELS, SEVERITY_LABELS, statusTone, severityTone } from '@/lib/bug-report-labels';
import { BugReportFilters } from './BugReportFilters';

const PAGE_SIZE = 30;

type SearchParams = Promise<{
  q?: string;
  status?: string;
  severity?: string;
  page?: string;
}>;

const OPEN_STATUSES: BugReportStatus[] = ['new', 'triaged', 'in_progress', 'waiting_user'];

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
  // Page-level authorization: fail before any Prisma read (the (app)
  // layout redirect renders in parallel and does not stop these queries).
  await requireAdminPage();
  const help = await getTranslations({ locale: 'en', namespace: 'adminOperationsHelp' });

  const params = await searchParams;
  const q = (params.q ?? '').trim();
  const rawStatus = (params.status ?? '').trim();
  const rawSeverity = (params.severity ?? '').trim();
  const status = isBugReportStatus(rawStatus) ? rawStatus : '';
  const severity = isBugReportSeverity(rawSeverity) ? rawSeverity : '';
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
  // accounts, and say how many they dropped. COUNTED_VIA_OPTIONAL_USER because
  // BugReport.userId is nullable — a report filed by a logged-out visitor has
  // no account and must keep counting.
  // The table below is a WORKLOAD queue and stays complete: a bug is a bug even
  // when a tester found it, and hiding it would lose the fix.
  const figure = async (which: Prisma.BugReportWhereInput) => {
    const [all, counted] = await Promise.all([
      prisma.bugReport.count({ where: which }),
      prisma.bugReport.count({ where: { ...which, ...COUNTED_VIA_OPTIONAL_USER } }),
    ]);
    return {
      value: counted.toLocaleString('en-GB'),
      hint: all > counted ? `+ ${all - counted} from the team or a tester` : undefined,
    };
  };

  const total = await prisma.bugReport.count({ where });
  const { page, totalPages } = pageWithin(params.page, total, PAGE_SIZE);
  const [reports, fresh, open, openHigh, excludedIds] = await Promise.all([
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
    figure({ status: 'new' }),
    figure({ status: { in: OPEN_STATUSES } }),
    figure({ status: { in: OPEN_STATUSES }, severity: { in: ['high', 'critical'] } }),
    excludedUserIds(),
  ]);

  const excludedUsers = new Set(excludedIds);

  return (
    <>
      <PageHeader
        title="Bug reports"
        description={`${total.toLocaleString('en-GB')} ${total === 1 ? 'report' : 'reports'}`}
        info={
          <>
            <span className="block">{help('bugOverviewHelp')}</span>
            <span className="mt-2 block">{help('bugNotCounted')}</span>
          </>
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">
        <StatCard info={help('bugNew')} label="New" {...fresh} />
        <StatCard info={help('bugOpen')} label="Open" {...open} />
        <StatCard info={help('bugHigh')} label="High impact" {...openHigh} />
      </div>

      <BugReportFilters
        initialValues={{ q, status, severity }}
        statusOptions={Object.entries(STATUS_LABELS).map(([value, label]) => ({ value, label }))}
        severityOptions={Object.entries(SEVERITY_LABELS).map(([value, label]) => ({ value, label }))}
      />

      <Panel>
        {reports.length === 0 ? (
          <EmptyState
            title="No report matches these filters"
            description="New reports from customers appear here with their technical context."
          />
        ) : (
          <TableScroll label="Bug reports">
            <table>
              <thead>
                <tr>
                  <th>Report</th>
                  <th>User</th>
                  <th>Status</th>
                  <th>Severity</th>
                  <th>Page</th>
                  <th>Created</th>
                </tr>
              </thead>
              <tbody>
                {reports.map((report) => (
                  <tr key={report.id} className="admin-row-link">
                    <td className="min-w-48">
                      <Link href={`/admin/bug-reports/${report.id}`} className="admin-row-target font-medium text-zinc-100">
                        {report.title}
                      </Link>
                      <p className="mt-0.5 font-mono text-[10px] text-zinc-600">BUG-{report.id.slice(0, 8).toUpperCase()}</p>
                    </td>
                    <td data-label="User" className="min-w-52">
                      {report.userId ? (
                        <Link href={`/admin/users/${report.userId}`} className="text-zinc-200 hover:text-orange-300">{report.emailSnapshot}</Link>
                      ) : (
                        <span className="text-zinc-200">{report.emailSnapshot}</span>
                      )}
                      <p className="text-[11px] text-zinc-500">
                        {report.nameSnapshot}
                        {/* Why this row is in the list but not in the cards. */}
                        {report.userId && excludedUsers.has(report.userId) && (
                          <span className="ml-2 inline-flex" title={help('bugNotCounted')}><Badge tone="neutral">not counted</Badge></span>
                        )}
                      </p>
                    </td>
                    <td data-label="Status">
                      <Badge tone={statusTone(report.status)}>{STATUS_LABELS[report.status]}</Badge>
                    </td>
                    <td data-label="Severity">
                      <Badge tone={severityTone(report.severity)}>{SEVERITY_LABELS[report.severity]}</Badge>
                    </td>
                    <td data-label="Page" className="text-xs text-zinc-500">{report.pathname ?? '-'}</td>
                    <td data-label="Created" className="whitespace-nowrap text-xs text-zinc-400">{formatAdminDate(report.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        )}
      </Panel>

      {totalPages > 1 && (
        <div className="mt-6 flex items-center justify-between text-sm">
          <p className="text-xs text-zinc-500">
            Page {page} of {totalPages}
          </p>
          <div className="flex gap-2">
            {page > 1 && (
              <Link
                href={{ pathname: '/admin/bug-reports', query: buildFilterQuery({ q, status, severity, page: page - 1 }) }}
                className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-zinc-200 hover:bg-white/10"
              >
                Previous
              </Link>
            )}
            {page < totalPages && (
              <Link
                href={{ pathname: '/admin/bug-reports', query: buildFilterQuery({ q, status, severity, page: page + 1 }) }}
                className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-zinc-200 hover:bg-white/10"
              >
                Next
              </Link>
            )}
          </div>
        </div>
      )}
    </>
  );
}
