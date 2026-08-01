import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { Prisma } from '@/lib/generated/prisma/client';
import { hasEmailPreview } from '@/lib/email-audit';
import { PageHeader, Panel, Badge, EmptyState } from '@/app/admin/_components/ui';
import { labelForAction, toneForAction } from '@/app/admin/_components/actionLabels';
import { formatAdminDate } from '@/lib/admin/format';
import { AuditLogFilters } from './AuditLogFilters';

const PAGE_SIZE = 50;

const KNOWN_ACTIONS = [
  'account.activated',
  'account.logged_in',
  'account.login_failed',
  'gdpr.erasure.requested',
  'gdpr.erasure.completed',
  'gdpr.export.requested',
  'gdpr.profile.updated',
  'user.settings.updated',
  'password.reset.requested',
  'email.sent',
  'email.failed',
  'email.queued_dlq',
  'email.provider_event',
  'email.suppressed',
  'email.skipped_suppressed',
  'stripe.webhook.processed',
  'cgu.accepted',
  'bug_report.created',
  'admin.bug_report.updated',
  'admin.note.added',
  'admin.stripe.resynced',
  'admin.erasure.triggered',
  'admin.export.triggered',
  'admin.verification.resent',
  'analysis.recap_email_sent',
] as const;

type SearchParams = Promise<{
  action?: string;
  userId?: string;
  source?: string;
  locale?: string;
  provider?: string;
  emailType?: string;
  status?: string;
  dateFrom?: string;
  dateTo?: string;
  page?: string;
}>;

const formatDate = (date: Date) => formatAdminDate(date);


function buildFilterQuery(params: {
  action: string;
  userId: string;
  source: string;
  locale: string;
  provider: string;
  emailType: string;
  status: string;
  dateFrom: string;
  dateTo: string;
  page: number;
}) {
  return {
    ...(params.action ? { action: params.action } : {}),
    ...(params.userId ? { userId: params.userId } : {}),
    ...(params.source ? { source: params.source } : {}),
    ...(params.locale ? { locale: params.locale } : {}),
    ...(params.provider ? { provider: params.provider } : {}),
    ...(params.emailType ? { emailType: params.emailType } : {}),
    ...(params.status ? { status: params.status } : {}),
    ...(params.dateFrom ? { dateFrom: params.dateFrom } : {}),
    ...(params.dateTo ? { dateTo: params.dateTo } : {}),
    page: params.page,
  };
}

export default async function AdminAuditLogsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const params = await searchParams;
  const action = (params.action ?? '').trim();
  const userId = (params.userId ?? '').trim();
  const source = (params.source ?? '').trim();
  const locale = (params.locale ?? '').trim();
  const provider = (params.provider ?? '').trim();
  const emailType = (params.emailType ?? '').trim();
  const status = (params.status ?? '').trim();
  // Only calendar-valid YYYY-MM-DD values keep the filter: a hand-edited
  // ?dateFrom=garbage would otherwise build an Invalid Date and make the
  // Prisma query throw (500 on the whole page).
  const isIsoDay = (s: string) =>
    /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(new Date(`${s}T00:00:00.000Z`).getTime());
  const rawDateFrom = (params.dateFrom ?? '').trim();
  const rawDateTo = (params.dateTo ?? '').trim();
  const dateFrom = isIsoDay(rawDateFrom) ? rawDateFrom : '';
  const dateTo = isIsoDay(rawDateTo) ? rawDateTo : '';
  const page = Math.max(1, Number.parseInt(params.page ?? '1', 10) || 1);

  const matchingUsers = userId
    ? await prisma.user.findMany({
        where: {
          OR: [
            { id: { contains: userId, mode: 'insensitive' } },
            { email: { contains: userId, mode: 'insensitive' } },
            { name: { contains: userId, mode: 'insensitive' } },
          ],
        },
        select: { id: true },
        take: 50,
      })
    : [];
  const matchingUserIds = matchingUsers.map((user) => user.id);

  const andFilters: Prisma.AuditLogWhereInput[] = [];
  if (source) {
    andFilters.push({ metadata: { path: ['source'], equals: source } });
  }
  if (locale) {
    andFilters.push({
      OR: [
        { metadata: { path: ['locale'], equals: locale } },
        { metadata: { path: ['displayedLocale'], equals: locale } },
        { metadata: { path: ['signupLocale'], equals: locale } },
      ],
    });
  }
  if (provider) {
    andFilters.push({ metadata: { path: ['provider'], equals: provider } });
  }
  if (emailType) {
    andFilters.push({ metadata: { path: ['emailType'], equals: emailType } });
  }
  if (status) {
    andFilters.push({ metadata: { path: ['status'], equals: status } });
  }

  const where: Prisma.AuditLogWhereInput = {
    ...(action && KNOWN_ACTIONS.includes(action as (typeof KNOWN_ACTIONS)[number]) ? { action } : {}),
    ...(userId
      ? {
          OR: [
            { userId },
            ...(matchingUserIds.length > 0 ? [{ userId: { in: matchingUserIds } }] : []),
          ],
        }
      : {}),
    ...((dateFrom || dateTo)
      ? {
          createdAt: {
            ...(dateFrom ? { gte: new Date(`${dateFrom}T00:00:00.000Z`) } : {}),
            ...(dateTo ? { lte: new Date(`${dateTo}T23:59:59.999Z`) } : {}),
          },
        }
      : {}),
    ...(andFilters.length > 0 ? { AND: andFilters } : {}),
  };

  // NOT scoped by the statistics exclusion, on purpose — the table AND the
  // header count stay complete.
  //
  // The table is a compliance trail: dropping events would defeat its point,
  // and it is the surface support reads to answer "did that email actually go
  // out?".
  //
  // The header count could technically filter on excludedUserIds() +
  // `userId: { notIn }`, and that is exactly the trap. AuditLog.userId has no
  // stable meaning: it is the TARGET on 'admin.note.added' or
  // 'admin.erasure.triggered', the ACTOR on 'admin.invited' or
  // 'admin.product_news_sent', and it is null on every event fired before the
  // account existed or after it was erased. So `notIn` would silently mix
  // "events about an excluded account" with "events performed BY an admin" —
  // i.e. delete most of the admin trail — while the null rows would survive
  // untouched. There is no just filter to write here, and a figure that looks
  // filtered but is not would be worse than a raw one: the count is the number
  // of rows the table shows, nothing else.
  const [logs, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: { id: true, action: true, userId: true, metadata: true, createdAt: true },
    }),
    prisma.auditLog.count({ where }),
  ]);
  const logUserIds = Array.from(new Set(logs.map((log) => log.userId).filter((value): value is string => !!value)));
  const users = logUserIds.length > 0
    ? await prisma.user.findMany({
        where: { id: { in: logUserIds } },
        select: { id: true, email: true, name: true },
      })
    : [];
  const userMap = new Map(users.map((user) => [user.id, user]));

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <>
      <PageHeader
        title="Journal d'audit"
        description={`${total.toLocaleString('fr-FR')} ${total > 1 ? 'événements' : 'événement'} — filtre par action, email, nom, source, langue, méthode de connexion, type d'email ou période.`}
      />

      <AuditLogFilters
        initialValues={{ action, userId, source, locale, provider, emailType, status, dateFrom, dateTo }}
        actionOptions={KNOWN_ACTIONS.map((entry) => ({
          value: entry,
          label: labelForAction(entry),
        }))}
      />

      <Panel>
        {logs.length === 0 ? (
          <EmptyState title="Aucun événement pour ces filtres" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-[11px] uppercase tracking-wider text-zinc-500 border-b border-white/5">
                  <th className="hidden text-left font-medium px-3 py-3 md:table-cell sm:px-5">Horodatage</th>
                  <th className="text-left font-medium px-3 py-3 sm:px-5">Action</th>
                  <th className="text-left font-medium px-3 py-3 sm:px-5">Utilisateur</th>
                  <th className="hidden text-left font-medium px-3 py-3 lg:table-cell sm:px-5">Détails</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {logs.map((log) => (
                  <tr key={log.id} className="hover:bg-white/[0.02]">
                    <td className="hidden px-3 py-3 text-zinc-400 tabular-nums text-xs font-mono md:table-cell sm:px-5">
                      {formatDate(log.createdAt)}
                    </td>
                    <td className="px-3 py-3 sm:px-5">
                      <div className="flex flex-col gap-1">
                        <Badge tone={toneForAction(log.action)}>{labelForAction(log.action)}</Badge>
                        <code className="text-[10px] text-zinc-600 font-mono break-all">{log.action}</code>
                        {/* Mobile: show timestamp under action since the column is hidden */}
                        <span className="text-[10px] text-zinc-500 tabular-nums font-mono md:hidden">
                          {formatDate(log.createdAt)}
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-3 sm:px-5">
                      {log.userId ? (() => {
                        const user = userMap.get(log.userId);
                        return (
                          <div className="min-w-0 max-w-[160px] sm:max-w-none">
                            <Link
                              href={`/admin/users/${log.userId}`}
                              className="text-sm text-zinc-200 hover:text-orange-300 truncate block"
                            >
                              {user?.email ?? 'Utilisateur supprimé'}
                            </Link>
                            <p className="text-[11px] text-zinc-500 truncate">
                              {user?.name ?? log.userId}
                            </p>
                            {/* Mobile: surface the email preview link here since
                                the metadata column is hidden below md. */}
                            {(log.action === 'email.sent' || log.action === 'email.failed' || log.action === 'email.queued_dlq') &&
                              hasEmailPreview(log.metadata) && (
                                <Link
                                  href={`/admin/audit-logs/${log.id}/email`}
                                  className="mt-1 inline-flex text-[11px] text-orange-300 hover:text-orange-200 lg:hidden"
                                >
                                  Aperçu email →
                                </Link>
                              )}
                          </div>
                        );
                      })() : (() => {
                        // No account behind the row — but an e-mail row still
                        // has a RECIPIENT (calculator leads, refusal reminders:
                        // addresses without an account). Showing metadata.to
                        // answers "envoyé à qui ?" without opening the detail;
                        // a bare em dash read as "sent to nobody".
                        const meta = (log.metadata ?? {}) as Record<string, unknown>;
                        const to = typeof meta.to === 'string' ? meta.to : null;
                        return to ? (
                          <div className="min-w-0 max-w-[160px] sm:max-w-none">
                            <span className="block truncate text-sm text-zinc-200">{to}</span>
                            <p className="text-[11px] text-zinc-500">sans compte (email seul)</p>
                          </div>
                        ) : (
                          <span className="text-zinc-600 text-xs">—</span>
                        );
                      })()}
                    </td>
                    {/* Raw metadata JSON is deliberately NOT shown in the list
                        (it dwarfed every other column) — the detail page
                        renders it in full. */}
                    <td className="hidden px-3 py-3 lg:table-cell sm:px-5">
                      <div className="flex flex-wrap items-center gap-3">
                        <Link
                          href={`/admin/audit-logs/${log.id}`}
                          className="inline-flex text-xs text-zinc-400 hover:text-orange-300"
                        >
                          {log.metadata ? 'Détails →' : 'Fiche →'}
                        </Link>
                        {(log.action === 'email.sent' || log.action === 'email.failed' || log.action === 'email.queued_dlq') &&
                          hasEmailPreview(log.metadata) && (
                            <Link
                              href={`/admin/audit-logs/${log.id}/email`}
                              className="inline-flex text-xs text-orange-300 hover:text-orange-200"
                            >
                              Aperçu email
                            </Link>
                          )}
                      </div>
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
          <p className="text-zinc-500 text-xs">
            Page {page} sur {totalPages}
          </p>
          <div className="flex gap-2">
            {page > 1 && (
              <Link
                href={{
                  pathname: '/admin/audit-logs',
                  query: buildFilterQuery({ action, userId, source, locale, provider, emailType, status, dateFrom, dateTo, page: page - 1 }),
                }}
                className="px-3 py-1.5 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 text-xs text-zinc-200"
              >
                Précédent
              </Link>
            )}
            {page < totalPages && (
              <Link
                href={{
                  pathname: '/admin/audit-logs',
                  query: buildFilterQuery({ action, userId, source, locale, provider, emailType, status, dateFrom, dateTo, page: page + 1 }),
                }}
                className="px-3 py-1.5 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 text-xs text-zinc-200"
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
