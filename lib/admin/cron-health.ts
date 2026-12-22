import { prisma } from '@/lib/prisma';
import { Prisma } from '@/lib/generated/prisma/client';

// The declared schedule, mirrored from vercel.json, and the freshness verdict
// that turns "this job left no trace" into a red line on /admin/health.
//
// WHY A MIRROR AND NOT A vercel.json IMPORT. The page must keep working when
// the deployment bundle does not carry vercel.json, and — more importantly —
// a human-readable label and a tolerance are judgement calls that do not
// belong in a platform config file. `cron-health.test.ts` asserts this
// registry and vercel.json agree in BOTH directions, so a cron added to one
// and forgotten in the other fails the test suite instead of quietly never
// appearing on the health page.

// Tolerance before a silent job is called late. Daily and slower jobs are
// judged generously — Vercel schedules drift by minutes, and a single missed
// daily run is not worth a false alarm; two consecutive ones are. An hourly
// job gets one interval plus a margin: a run killed by the platform at 300 s
// leaves no trace, and three hours of tolerance hid 14 such runs in six days
// because the next run always wrote one. Its missed runs are also
// counted one by one below (missedRuns24h).
export const HOURLY_TOLERANCE_H = 1.5;
export const DAILY_TOLERANCE_H = 26;
export const WEEKLY_TOLERANCE_H = 24 * 8;
export const MONTHLY_TOLERANCE_H = 24 * 33;

const HOUR_MS = 60 * 60 * 1000;
/** Hours an hourly job's expected runs are counted over. */
const MISSED_RUN_WINDOW_H = 24;
/** A run is only expected once it had time to finish and write its trace
 *  (maxDuration 300 s plus the platform's start drift). */
const RUN_TRACE_GRACE_MS = 15 * 60 * 1000;
/** `M * * * *`: once an hour at a fixed minute. */
const HOURLY_SCHEDULE = /^(\d{1,2}) \* \* \* \*$/;

export interface CronDefinition {
  /** Folder name under app/api/crons — the slug written into the audit trace. */
  slug: string;
  /** What it does, in plain words. */
  label: string;
  /** Cron expression, identical to vercel.json. */
  schedule: string;
  /** Human reading of `schedule`. */
  cadence: string;
  /** Silence past this many hours = the job is considered stopped. */
  maxSilenceHours: number;
  /**
   * Deliberately absent from vercel.json. Such a job must never be reported as
   * broken — it is not scheduled, so of course it leaves no trace.
   */
  unscheduled?: true;
}

// The product declares 37 jobs; the extract keeps three of them.
export const CRON_REGISTRY: readonly CronDefinition[] = [
  { slug: 'data-purge', label: 'GDPR purge', schedule: '0 3 * * *', cadence: 'Every day', maxSilenceHours: DAILY_TOLERANCE_H },
  { slug: 'keepalive', label: 'Database ping', schedule: '0 6 * * *', cadence: 'Every day', maxSilenceHours: DAILY_TOLERANCE_H },
  { slug: 'email-dlq', label: 'Retry of failed e-mails', schedule: '30 7 * * *', cadence: 'Every day', maxSilenceHours: DAILY_TOLERANCE_H },
];

export type CronHealthStatus =
  /** Ran recently, last run clean. */
  | 'ok'
  /** Ran recently, but the last run reported item failures. */
  | 'failing'
  /** Silent for longer than its tolerance. */
  | 'late'
  /** Never left a single trace. */
  | 'never'
  /** Not scheduled on purpose. */
  | 'off';

export interface CronHealthRow extends CronDefinition {
  lastRunAt: Date | null;
  lastRunOk: boolean | null;
  lastRunFailed: number;
  runs7d: number;
  failedRuns7d: number;
  /** Hourly jobs: runs the schedule expected over the last 24 h, and how many
   *  of them left no trace. Null for every other cadence. */
  expectedRuns24h: number | null;
  missedRuns24h: number | null;
  status: CronHealthStatus;
  hoursSinceLastRun: number | null;
}

function statusFor(
  definition: CronDefinition,
  lastRunAt: Date | null,
  lastRunOk: boolean | null,
  hoursSince: number | null,
  missedRuns: number | null,
): CronHealthStatus {
  if (definition.unscheduled) return 'off';
  if (!lastRunAt || hoursSince === null) return 'never';
  if (hoursSince > definition.maxSilenceHours) return 'late';
  // One expected run without a trace is a run that did not finish: the same
  // red line as a stopped job, until it leaves the 24 h window.
  if (missedRuns !== null && missedRuns > 0) return 'late';
  return lastRunOk === false ? 'failing' : 'ok';
}

/**
 * Expected against traced runs of an hourly job over the last 24 hours.
 * Each scheduled start owns the hour that follows it: a trace written in that
 * hour (the trace is written when the run finishes) proves the run. Starts
 * before the job's first trace in the 7-day window are not expected, so a job
 * deployed today is not called broken for the hours before it existed.
 */
export function hourlyRunCount(
  schedule: string,
  traces: readonly Date[],
  now: Date,
): { expected: number; missed: number } | null {
  const match = HOURLY_SCHEDULE.exec(schedule);
  if (!match) return null;
  const minute = Number(match[1]);
  if (traces.length === 0) return { expected: 0, missed: 0 };
  const firstTrace = Math.min(...traces.map((trace) => trace.getTime()));
  const from = Math.max(now.getTime() - MISSED_RUN_WINDOW_H * HOUR_MS, firstTrace - HOUR_MS);
  let start = new Date(now.getTime());
  start.setUTCMinutes(minute, 0, 0);
  if (start.getTime() > now.getTime()) start = new Date(start.getTime() - HOUR_MS);
  let expected = 0;
  let missed = 0;
  for (let at = start.getTime(); at >= from; at -= HOUR_MS) {
    if (at + RUN_TRACE_GRACE_MS > now.getTime()) continue;
    if (at + HOUR_MS <= firstTrace) continue;
    expected += 1;
    if (!traces.some((trace) => trace.getTime() >= at && trace.getTime() < at + HOUR_MS)) missed += 1;
  }
  return { expected, missed };
}

function readNumber(metadata: Prisma.JsonValue | null, key: string): number {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return 0;
  const value = (metadata as Record<string, unknown>)[key];
  return typeof value === 'number' ? value : 0;
}

function readBoolean(metadata: Prisma.JsonValue | null, key: string): boolean | null {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return null;
  const value = (metadata as Record<string, unknown>)[key];
  return typeof value === 'boolean' ? value : null;
}

function readSlug(metadata: Prisma.JsonValue | null): string | null {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return null;
  const value = (metadata as Record<string, unknown>).cron;
  return typeof value === 'string' ? value : null;
}

/**
 * One row per declared cron, with its last real execution.
 *
 * Reads the whole 7-day window ONCE and groups in memory rather than issuing
 * two queries per cron. The window is bounded by
 * `createdAt` and the table is indexed on `[action, createdAt]`, so this stays
 * a single index range scan.
 */
export async function getCronHealth(
  now: Date = new Date(),
  registry: readonly CronDefinition[] = CRON_REGISTRY,
): Promise<CronHealthRow[]> {
  const windowStart = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  const rows = await prisma.auditLog.findMany({
    where: { action: 'cron.run', createdAt: { gte: windowStart } },
    select: { metadata: true, createdAt: true },
    orderBy: { createdAt: 'desc' },
  });

  // A cron may have last run BEFORE the 7-day window (weekly and monthly jobs
  // always will). Their latest trace is fetched separately, per slug, so a
  // monthly job is never reported as "never ran" just because the window is
  // shorter than its period.
  const grouped = new Map<string, { latest: Date; latestOk: boolean | null; latestFailed: number; runs: number; failedRuns: number }>();
  const tracesBySlug = new Map<string, Date[]>();
  for (const row of rows) {
    const slug = readSlug(row.metadata);
    if (!slug) continue;
    const traces = tracesBySlug.get(slug);
    if (traces) traces.push(row.createdAt);
    else tracesBySlug.set(slug, [row.createdAt]);
    const ok = readBoolean(row.metadata, 'ok');
    const failed = readNumber(row.metadata, 'failed');
    const existing = grouped.get(slug);
    if (!existing) {
      // Rows arrive newest-first, so the first one seen for a slug is its last run.
      grouped.set(slug, { latest: row.createdAt, latestOk: ok, latestFailed: failed, runs: 1, failedRuns: ok === false ? 1 : 0 });
      continue;
    }
    existing.runs += 1;
    if (ok === false) existing.failedRuns += 1;
  }

  return Promise.all(
    registry.map(async (definition) => {
      let entry = grouped.get(definition.slug) ?? null;

      if (!entry && !definition.unscheduled) {
        const older = await prisma.auditLog.findFirst({
          where: {
            action: 'cron.run',
            metadata: { path: ['cron'], equals: definition.slug },
          },
          select: { metadata: true, createdAt: true },
          orderBy: { createdAt: 'desc' },
        });
        if (older) {
          entry = {
            latest: older.createdAt,
            latestOk: readBoolean(older.metadata, 'ok'),
            latestFailed: readNumber(older.metadata, 'failed'),
            runs: 0,
            failedRuns: 0,
          };
        }
      }

      const lastRunAt = entry?.latest ?? null;
      const hoursSinceLastRun = lastRunAt
        ? (now.getTime() - lastRunAt.getTime()) / (60 * 60 * 1000)
        : null;
      const hourly = definition.unscheduled ? null : hourlyRunCount(definition.schedule, tracesBySlug.get(definition.slug) ?? [], now);

      return {
        ...definition,
        lastRunAt,
        lastRunOk: entry?.latestOk ?? null,
        lastRunFailed: entry?.latestFailed ?? 0,
        runs7d: entry?.runs ?? 0,
        failedRuns7d: entry?.failedRuns ?? 0,
        expectedRuns24h: hourly?.expected ?? null,
        missedRuns24h: hourly?.missed ?? null,
        hoursSinceLastRun,
        status: statusFor(definition, lastRunAt, entry?.latestOk ?? null, hoursSinceLastRun, hourly?.missed ?? null),
      };
    }),
  );
}
