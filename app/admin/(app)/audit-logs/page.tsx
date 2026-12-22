import type { ReactNode } from 'react';
import Link from 'next/link';
import { AuditLogFilters } from './AuditLogFilters';
import { ACTION_LABELS, labelForAction, toneForAction } from '@/app/admin/_components/actionLabels';
import { Badge, EmptyState, PageHeader, Panel, TableScroll } from '@/app/admin/_components/ui';
import { requireAdminPage } from '@/lib/admin-page-guard';
import { formatAdminDate } from '@/lib/admin/format';
import { pageWithin } from '@/lib/admin/pagination';
import { EMAIL_STATUS_LABELS, EMAIL_TYPE_LABELS, SIGN_IN_LABELS, languageLabel } from '@/lib/admin/user-labels';
import { getEmailPreview } from '@/lib/email-audit';
import type { Prisma } from '@/lib/generated/prisma/client';
import { APP_LOCALES } from '@/lib/locales';
import { prisma } from '@/lib/prisma';

const PAGE_SIZE = 50;

type SearchParams = Promise<{
  action?: string;
  technical?: string;
  userId?: string;
  locale?: string;
  provider?: string;
  emailType?: string;
  status?: string;
  dateFrom?: string;
  dateTo?: string;
  page?: string;
}>;

// The admin types calendar days and reads the table in Paris time
// (formatAdminDate), so the filter window must cover the PARIS day, not the
// UTC one. During summer time both offsets map back to the same Paris day, so
// keep the LARGEST offset that still does.
const PARIS_DAY_FORMAT = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Paris',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function parisDayStart(isoDay: string): Date {
  for (const offsetHours of [2, 1]) {
    const candidate = new Date(`${isoDay}T00:00:00.000Z`);
    candidate.setUTCHours(candidate.getUTCHours() - offsetHours);
    if (PARIS_DAY_FORMAT.format(candidate) === isoDay) return candidate;
  }
  return new Date(`${isoDay}T00:00:00.000Z`);
}

// End of the Paris day = start of the NEXT Paris day minus 1 ms, so DST
// transition days (23 h or 25 h long) keep their exact boundary.
function parisDayEnd(isoDay: string): Date {
  const next = new Date(`${isoDay}T00:00:00.000Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return new Date(parisDayStart(next.toISOString().slice(0, 10)).getTime() - 1);
}

function buildFilterQuery(params: {
  action?: string;
  technical?: string;
  userId?: string;
  locale?: string;
  provider?: string;
  emailType?: string;
  status?: string;
  dateFrom?: string;
  dateTo?: string;
  page?: number;
}) {
  return {
    ...(params.action ? { action: params.action } : {}),
    ...(params.technical ? { technical: params.technical } : {}),
    ...(params.userId ? { userId: params.userId } : {}),
    ...(params.locale ? { locale: params.locale } : {}),
    ...(params.provider ? { provider: params.provider } : {}),
    ...(params.emailType ? { emailType: params.emailType } : {}),
    ...(params.status ? { status: params.status } : {}),
    ...(params.dateFrom ? { dateFrom: params.dateFrom } : {}),
    ...(params.dateTo ? { dateTo: params.dateTo } : {}),
    page: params.page,
  };
}

const EMAIL_ACTIONS = ['email.sent', 'email.failed', 'email.queued_dlq'];

const asOptions = (labels: Record<string, string>) => Object.entries(labels).map(([value, label]) => ({ value, label }));

type Details = { to?: string; adminEmail?: string; reporterType?: string };

function User({ account, user, details }: { account: string | null; user?: { email: string; name: string | null }; details: Details }): ReactNode {
  if (user) {
    return (
      <>
        <Link href={`/admin/users/${account}`} className="text-zinc-200 hover:text-orange-300">{user.email}</Link>
        {user.name && <p className="text-[11px] text-zinc-500">{user.name}</p>}
      </>
    );
  }
  if (account) return <span className="text-zinc-400">Deleted account</span>;
  // "Sent to whom?" is answered without opening the row, account or not.
  const visitor = details.to ?? (details.reporterType === 'public' ? 'A visitor' : null);
  if (visitor) return <><span className="text-zinc-200">{visitor}</span><p className="text-[11px] text-zinc-500">no account</p></>;
  return <span className="text-zinc-600">-</span>;
}

export default async function AdminAuditLogsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  // Page-level authorization: fail before any Prisma read (the (app)
  // layout redirect renders in parallel and does not stop these queries).
  await requireAdminPage();

  const params = await searchParams;
  const action = (params.action ?? '').trim();
  // One row per run of a scheduled job, which the health page reads: a job that
  // runs every 15 minutes writes a hundred of them a day. They are always
  // written; only this list leaves them out, until asked.
  const TECHNICAL_ACTIONS = ['cron.run'];
  const showTechnical = params.technical === '1' || TECHNICAL_ACTIONS.includes(action);
  const userId = (params.userId ?? '').trim();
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
        // A search that finds more accounts than this is too wide to read.
        take: 200,
      })
    : [];
  const matchingUserIds = matchingUsers.map((user) => user.id);

  const andFilters: Prisma.AuditLogWhereInput[] = [];
  if (locale) {
    andFilters.push({ metadata: { path: ['locale'], equals: locale } });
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
    // Filter on the action ASKED FOR, labelled or not: an unknown value used
    // to fall through and render the whole journal, which reads as "the
    // filter does nothing". The shape check keeps it a well-formed action name.
    ...(action && /^[a-z0-9][a-z0-9_]*(\.[a-z0-9_]+)+$/.test(action)
      ? { action }
      : showTechnical
        ? {}
        : { action: { notIn: TECHNICAL_ACTIONS } }),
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
            ...(dateFrom ? { gte: parisDayStart(dateFrom) } : {}),
            ...(dateTo ? { lte: parisDayEnd(dateTo) } : {}),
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
  // Nor is there a fair way to filter the count: userId is the author of a
  // sign-in, the target of an admin's change, and empty on what happened
  // before the account existed.
  const total = await prisma.auditLog.count({ where });
  const { page, totalPages } = pageWithin(params.page, total, PAGE_SIZE);
  const logs = await prisma.auditLog.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    skip: (page - 1) * PAGE_SIZE,
    take: PAGE_SIZE,
    select: { id: true, action: true, userId: true, metadata: true, createdAt: true },
  });
  const logUserIds = Array.from(new Set(logs.map((log) => log.userId).filter((value): value is string => !!value)));
  const users = logUserIds.length > 0
    ? await prisma.user.findMany({
        where: { id: { in: logUserIds } },
        select: { id: true, email: true, name: true },
      })
    : [];
  const userMap = new Map(users.map((user) => [user.id, user]));

  return (
    <>
      <PageHeader
        title="Audit log"
        description={`${total.toLocaleString('en-GB')} ${total === 1 ? 'event' : 'events'}`}
        info={
          <>
            <span className="block">Every event of the app, newest first: a sign-in, an e-mail, a change made by the team.</span>
            <span className="mt-2 block">The user is the account the event is about, not always the one who acted: a change made by the team names its author under the customer.</span>
          </>
        }
      />

      <AuditLogFilters
        initialValues={{ action, userId, emailType, status, locale, provider, dateFrom, dateTo }}
        showTechnical={params.technical === '1'}
        options={{
          action: Object.entries(ACTION_LABELS).map(([value, { label }]) => ({ value, label })),
          emailType: asOptions(EMAIL_TYPE_LABELS),
          status: asOptions(EMAIL_STATUS_LABELS),
          locale: APP_LOCALES.map((value) => ({ value, label: languageLabel(value)! })),
          provider: asOptions(SIGN_IN_LABELS),
        }}
      />

      {!action && (
        <p className="mb-4 text-xs text-zinc-500">
          {showTechnical ? (
            <>
              The runs of the scheduled jobs are shown.{' '}
              <Link
                // Keeps the active filters: this link used to reset the view.
                href={{ pathname: '/admin/audit-logs', query: { ...params, technical: undefined } }}
                className="text-orange-300 hover:text-orange-200"
              >
                Hide them
              </Link>
            </>
          ) : (
            <>
              The runs of the scheduled jobs are hidden.{' '}
              <Link
                href={{ pathname: '/admin/audit-logs', query: { ...params, technical: '1' } }}
                className="text-orange-300 hover:text-orange-200"
              >
                Show them
              </Link>
            </>
          )}
        </p>
      )}

      <Panel>
        {logs.length === 0 ? (
          <EmptyState title="No event matches these filters" />
        ) : (
          <TableScroll label="Audit log">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Action</th>
                  <th>User</th>
                  <th><span className="sr-only">Preview</span></th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log) => {
                  const user = log.userId ? userMap.get(log.userId) : undefined;
                  const details = (log.metadata ?? {}) as Details;
                  return (
                    <tr key={log.id} className="admin-row-link">
                      <td data-label="Date" className="whitespace-nowrap text-xs text-zinc-400">
                        {formatAdminDate(log.createdAt)}
                      </td>
                      <td data-label="Action">
                        <Link href={`/admin/audit-logs/${log.id}`} className="admin-row-target">
                          <Badge tone={toneForAction(log.action)}>{labelForAction(log.action)}</Badge>
                        </Link>
                      </td>
                      <td data-label="User">
                        <User account={log.userId} user={user} details={details} />
                        {details.adminEmail && <p className="text-[11px] text-zinc-500">by {details.adminEmail}</p>}
                      </td>
                      {EMAIL_ACTIONS.includes(log.action) && getEmailPreview(log.metadata).html ? (
                        <td data-label="E-mail">
                          <Link href={`/admin/audit-logs/${log.id}/email`} className="whitespace-nowrap text-xs text-orange-300 hover:text-orange-200">
                            E-mail preview
                          </Link>
                        </td>
                      ) : (
                        <td />
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TableScroll>
        )}
      </Panel>

      {totalPages > 1 && (
        <div className="mt-6 flex items-center justify-between text-sm">
          <p className="text-zinc-500 text-xs">
            Page {page} of {totalPages}
          </p>
          <div className="flex gap-2">
            {page > 1 && (
              <Link
                href={{
                  pathname: '/admin/audit-logs',
                  query: buildFilterQuery({ action, technical: showTechnical ? '1' : undefined, userId, locale, provider, emailType, status, dateFrom, dateTo, page: page - 1 }),
                }}
                className="px-3 py-1.5 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 text-xs text-zinc-200"
              >
                Previous
              </Link>
            )}
            {page < totalPages && (
              <Link
                href={{
                  pathname: '/admin/audit-logs',
                  query: buildFilterQuery({ action, technical: showTechnical ? '1' : undefined, userId, locale, provider, emailType, status, dateFrom, dateTo, page: page + 1 }),
                }}
                className="px-3 py-1.5 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 text-xs text-zinc-200"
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
