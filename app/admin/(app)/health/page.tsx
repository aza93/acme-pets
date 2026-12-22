import { useTranslations } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import { requireAdminPage } from '@/lib/admin-page-guard';
import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { PageHeader, Panel, StatCard, Badge, TableScroll } from '@/app/admin/_components/ui';
import { InfoTip } from '@/app/admin/_components/InfoTip';
import { parisDateTimeFull, formatRelative } from '@/app/admin/_components/format';
import { getCronHealth, type CronHealthStatus } from '@/lib/admin/cron-health';
import { COUNTED_USER } from '@/lib/admin/stats-scope';
import { EMAIL_DLQ_MAX_ATTEMPTS } from '@/lib/email/types';

// "A dead channel shows at a glance, without reading a log."
//
// This screen exists because of the Google Ads hole (08/08→25/08/2026): the
// "Sign-up" conversion was refused by Google on EVERY call for 17 days
// while people kept signing up. Nothing was broken enough to crash, so nothing
// showed. The lesson was not "log it better" — the failure WAS logged, at a
// level nobody reads. The lesson is that a channel has to be watched by
// something that counts, and compared against a number we own.
//
// So every panel here answers one question: WHEN did this last work? A date
// that stops advancing is the signal. No log reading, no Sentry search.
//
// The product's page also watches the payment and mail webhooks, the ad
// conversions and two more queues; the extract keeps the jobs, the e-mails and
// the sign-ups.

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Health - Admin' };

// The queue also keeps the mails nobody will try again, until the purge. They
// used to be counted as waiting: a queue that looked alive and was not.
const STILL_RETRIED = { attempts: { lt: EMAIL_DLQ_MAX_ATTEMPTS } };

const STATUS_TONE: Record<CronHealthStatus, 'success' | 'warning' | 'danger' | 'neutral'> = {
  ok: 'success',
  failing: 'warning',
  late: 'danger',
  never: 'danger',
  off: 'neutral',
};

const STATUS_LABEL: Record<CronHealthStatus, string> = {
  ok: 'OK',
  failing: 'Failing',
  late: 'Stopped',
  never: 'Never ran',
  off: 'Off',
};

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

function ageInDays(date: Date | null, now: Date): number | null {
  if (!date) return null;
  return Math.floor((now.getTime() - date.getTime()) / (24 * 60 * 60 * 1000));
}

/** A channel row: what it is, when it last produced something, how much lately. */
function ChannelRow({
  name,
  explanation,
  lastAt,
  volume,
  now,
  staleAfterDays,
  silenceIsGood = false,
}: {
  name: string;
  explanation: string;
  lastAt: Date | null;
  volume: string;
  now: Date;
  staleAfterDays: number;
  /** Channels whose signal is BAD news (failures): silence is the good state
   *  and a recent event is the alarm. Without it the failure row went GREEN
   *  precisely when emails were failing (review 28/08). */
  silenceIsGood?: boolean;
}) {
  const help = useTranslations('adminControlHelp');
  const days = ageInDays(lastAt, now);
  // "Never" is only alarming for a channel that should have fired by now; a
  // brand-new queue that has legitimately never been used reads as neutral.
  const tone = silenceIsGood
    ? days === null || days > staleAfterDays
      ? 'success'
      : 'danger'
    : days === null
      ? 'neutral'
      : days > staleAfterDays
        ? 'danger'
        : 'success';
  return (
    <tr className="border-t border-white/5">
      <td className="px-4 py-3">
        <p className="font-medium text-zinc-100">
          {name}
          <InfoTip text={<>{explanation}<span className="mt-3 block">{help('health.channelVolume')}</span><span className="mt-3 block">{help('health.channelState', { days: staleAfterDays })}</span></>} label={`Explanation: ${name}`} />
        </p>
      </td>
      <td className="px-4 py-3 text-zinc-300">{volume}</td>
      <td className="px-4 py-3 text-zinc-400">
        {lastAt ? (
          <span title={parisDateTimeFull(lastAt)}>{formatRelative(lastAt)}</span>
        ) : (
          <span className="text-zinc-500">never</span>
        )}
      </td>
      <td className="px-4 py-3">
        <Badge tone={tone}>
          {silenceIsGood
            ? days === null || days > staleAfterDays
              ? 'silent'
              : 'recent failures'
            : days === null
              ? 'no signal'
              : days > staleAfterDays
                ? 'silent'
                : 'active'}
        </Badge>
      </td>
    </tr>
  );
}

export default async function AdminHealthPage() {
  // Page-level authorization: fail before any Prisma read (the (app)
  // layout redirect renders in parallel and does not stop these queries).
  await requireAdminPage();
  const help = await getTranslations({ locale: 'en', namespace: 'adminControlHelp' });
  const operationsHelp = await getTranslations({ locale: 'en', namespace: 'adminOperationsHelp' });

  const now = new Date();
  const since = new Date(now.getTime() - SEVEN_DAYS_MS);

  const [
    crons,
    emailDlqCount,
    emailDlqOldest,
    emailDlqGivenUp,
    lastEmailSent,
    emailsSent7d,
    lastEmailFailed,
    emailsFailed7d,
    lastSignup,
    signups7d,
  ] = await Promise.all([
    getCronHealth(now),
    prisma.emailDeadLetter.count({ where: STILL_RETRIED }),
    prisma.emailDeadLetter.findFirst({ where: STILL_RETRIED, orderBy: { createdAt: 'asc' }, select: { createdAt: true } }),
    prisma.emailDeadLetter.count({ where: { NOT: STILL_RETRIED } }),
    prisma.auditLog.findFirst({ where: { action: 'email.sent' }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } }),
    prisma.auditLog.count({ where: { action: 'email.sent', createdAt: { gte: since } } }),
    prisma.auditLog.findFirst({ where: { action: { in: ['email.failed', 'email.queued_dlq'] } }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } }),
    prisma.auditLog.count({ where: { action: { in: ['email.failed', 'email.queued_dlq'] }, createdAt: { gte: since } } }),
    // Same scope as every other admin figure: counting WITHOUT the statistics
    // exclusion made this page contradict two other screens by a handful of
    // signups (review 28/08).
    prisma.user.findFirst({ where: COUNTED_USER, orderBy: { createdAt: 'desc' }, select: { createdAt: true } }),
    prisma.user.count({ where: { createdAt: { gte: since }, ...COUNTED_USER } }),
  ]);

  const brokenCrons = crons.filter((c) => c.status === 'late' || c.status === 'never');
  const failingCrons = crons.filter((c) => c.status === 'failing');

  return (
    <>
      <PageHeader
        title="Health"
        info={
          <>
            <span className="block">{help('health.summary')}</span>
            <span className="mt-2 block">
              The Google Ads “sign-up” conversion was refused on every call for 17 days while people kept signing up. The failure was caught and logged, at a level nobody reads. No log would have been enough: what was missing was one place that counts the runs and shows the one that stopped. This is that page.
            </span>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <StatCard
          label="Stopped jobs"
          value={brokenCrons.length}
          hint={brokenCrons.length ? undefined : 'Every scheduled job ran on time'}
          footer={brokenCrons.length > 0 ? <details className="admin-disclosure"><summary>{help('health.broken')}</summary><ul className="admin-disclosure-content space-y-2">{brokenCrons.map((cron) => <li key={cron.slug}>{cron.label}</li>)}</ul></details> : undefined}
          info="A job is called stopped when it left NO trace for longer than its tolerance (1.5 hours for an hourly job, 26 hours for a daily one, 8 days for a weekly one). It is the only way to notice a job that no longer runs at all: it raises no error, it simply stops producing anything."
        />
        <StatCard
          label="E-mails waiting for a retry"
          value={emailDlqCount}
          hint={
            emailDlqOldest
              ? `The oldest one was queued ${formatRelative(emailDlqOldest.createdAt)}`
              : 'Nothing to send again'
          }
          footer={emailDlqGivenUp > 0 ? `${emailDlqGivenUp} given up after ${EMAIL_DLQ_MAX_ATTEMPTS} tries` : undefined}
          info={operationsHelp('emailDlqRetryHelp')}
        />
      </div>

      <Panel className="mt-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/5 px-4 py-3">
          <h2 className="text-sm font-semibold text-zinc-100">
            Scheduled jobs
            <InfoTip
              label="Explanation: scheduled jobs"
              text="Every run writes one line in the audit log (counters and duration, no personal data). The “last run” column is therefore what really happened, not what the schedule promises. A job dropped from the deployment schedule raises no error: it simply stops leaving traces, and this is where it shows."
            />
          </h2>
          <p className="text-xs text-zinc-500">{crons.length} jobs over 7 days</p>
        </div>
        <TableScroll>
          <table className="w-full whitespace-nowrap text-left text-sm">
            <thead className="text-xs uppercase tracking-wider text-zinc-500">
              <tr>
                <th className="px-4 py-2 font-medium">Job</th>
                <th className="px-4 py-2 font-medium">Frequency<InfoTip text={help('health.cronCadence')} /></th>
                <th className="px-4 py-2 font-medium">Last run<InfoTip text={help('health.lastRun')} /></th>
                <th className="px-4 py-2 font-medium">Runs (7 d)<InfoTip text={help('health.cronRuns')} /></th>
                <th className="px-4 py-2 font-medium">State</th>
              </tr>
            </thead>
            <tbody>
              {crons.map((cron) => (
                <tr key={cron.slug} className="border-t border-white/5">
                  <td className="px-4 py-3">
                    <p className="font-medium text-zinc-100">{cron.label}</p>
                    <p className="text-xs text-zinc-500">{cron.slug}</p>
                  </td>
                  <td className="px-4 py-3 text-zinc-400">{cron.cadence}</td>
                  <td className="px-4 py-3 text-zinc-300">
                    {cron.lastRunAt ? (
                      <span title={parisDateTimeFull(cron.lastRunAt)}>{formatRelative(cron.lastRunAt)}</span>
                    ) : (
                      <span className="text-zinc-500">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3 tabular-nums text-zinc-300">
                    {cron.unscheduled ? '—' : cron.runs7d}
                    {cron.failedRuns7d > 0 && (
                      <span className="ml-2 text-xs text-amber-400">{cron.failedRuns7d} with failures</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span className="inline-flex items-center"><Badge tone={STATUS_TONE[cron.status]}>{STATUS_LABEL[cron.status]}</Badge><InfoTip label={cron.label} text={<>{help('health.cronState')}<span className="mt-2 block">{cron.lastRunAt ? parisDateTimeFull(cron.lastRunAt) : '—'}</span></>} /></span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableScroll>
        {failingCrons.length > 0 && (
          <p className="border-t border-white/5 px-4 py-3 text-xs text-amber-300">
            {failingCrons.length === 1 ? 'One job ran' : `${failingCrons.length} jobs ran`} with failures the last
            time. The details are in the{' '}
            <Link href="/admin/audit-logs?action=cron.run" className="underline">
              audit log
            </Link>
            .
          </p>
        )}
      </Panel>

      <Panel className="mt-6">
        <div className="border-b border-white/5 px-4 py-3">
          <h2 className="text-sm font-semibold text-zinc-100">
            Channels
            <InfoTip
              label="Explanation: channels"
              text="Each line is a flow that should keep producing something. The date of the last signal is what matters: a channel that was cut keeps a flattering 7-day figure for a day or two, but its date freezes at once."
            />
          </h2>
        </div>
        <TableScroll>
          <table className="w-full text-left text-sm">
            <thead className="text-xs uppercase tracking-wider text-zinc-500">
              <tr>
                <th className="px-4 py-2 font-medium">Channel</th>
                <th className="px-4 py-2 font-medium">Over 7 days<InfoTip text={help('health.channelVolume')} /></th>
                <th className="px-4 py-2 font-medium">Last signal<InfoTip text={help('health.channelLast')} /></th>
                <th className="px-4 py-2 font-medium">State</th>
              </tr>
            </thead>
            <tbody>
              <ChannelRow
                now={now}
                name="E-mails sent"
                explanation="Sends accepted by the mail provider, counted from the audit log. If this figure drops to zero while the sending jobs run, the provider is down, not the product."
                volume={`${emailsSent7d} sent`}
                lastAt={lastEmailSent?.createdAt ?? null}
                staleAfterDays={2}
              />
              <ChannelRow
                now={now}
                name="E-mails failed"
                explanation="Final failures and e-mails put in the retry queue. Here a SILENT channel is good news: it is the only line of the page where no signal is the wanted result."
                volume={`${emailsFailed7d} failed`}
                lastAt={lastEmailFailed?.createdAt ?? null}
                staleAfterDays={2}
                silenceIsGood
              />
              <ChannelRow
                now={now}
                name="Sign-ups"
                explanation="Accounts really created in our database: the reference to compare with what each ad platform claims to have seen. The gap between the two is what revealed the Google Ads hole."
                volume={`${signups7d} sign-ups`}
                lastAt={lastSignup?.createdAt ?? null}
                staleAfterDays={7}
              />
            </tbody>
          </table>
        </TableScroll>
      </Panel>

    </>
  );
}
