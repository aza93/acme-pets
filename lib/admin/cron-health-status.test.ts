import { describe, it, expect, vi, beforeEach } from 'vitest';

// The verdict logic is what turns a pile of audit rows into "this job has
// stopped". Prisma is mocked so the rules can be exercised on the exact
// timelines that matter — an hourly job silent for 4 hours, a monthly job
// whose last run predates the 7-day window, a job that has never run at all.

const findMany = vi.fn();
const findFirst = vi.fn();
vi.mock('@/lib/prisma', () => ({
  prisma: { auditLog: { findMany: (...a: unknown[]) => findMany(...a), findFirst: (...a: unknown[]) => findFirst(...a) } },
}));

const { getCronHealth } = await import('./cron-health');

const NOW = new Date('2026-08-25T12:00:00.000Z');
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 60 * 60 * 1000);

function row(cron: string, at: Date, ok = true, failed = 0) {
  return { metadata: { cron, ok, failed }, createdAt: at };
}

async function health(rows: ReturnType<typeof row>[]) {
  findMany.mockResolvedValue(rows);
  findFirst.mockResolvedValue(null);
  const all = await getCronHealth(NOW);
  return new Map(all.map((r) => [r.slug, r]));
}

describe('getCronHealth verdicts', () => {
  beforeEach(() => {
    findMany.mockReset();
    findFirst.mockReset();
  });

  it('calls an hourly job late once it passes its tolerance', async () => {
    const byslug = await health([row('meal-reminder', hoursAgo(4))]);
    expect(byslug.get('meal-reminder')?.status).toBe('late');
  });

  it('leaves an hourly job ok inside its tolerance', async () => {
    const byslug = await health([row('meal-reminder', hoursAgo(1))]);
    expect(byslug.get('meal-reminder')?.status).toBe('ok');
  });

  it('does not call a daily job late after a single skipped hour', async () => {
    const byslug = await health([row('data-purge', hoursAgo(25))]);
    expect(byslug.get('data-purge')?.status).toBe('ok');
  });

  it('calls a daily job late after more than a day of silence', async () => {
    const byslug = await health([row('data-purge', hoursAgo(30))]);
    expect(byslug.get('data-purge')?.status).toBe('late');
  });

  it('reports a job that has never left a trace', async () => {
    const byslug = await health([]);
    expect(byslug.get('weekly-menus')?.status).toBe('never');
    expect(byslug.get('weekly-menus')?.lastRunAt).toBeNull();
  });

  it('separates a failing run from a stopped one', async () => {
    const byslug = await health([row('reminders', hoursAgo(2), false, 5)]);
    expect(byslug.get('reminders')?.status).toBe('failing');
    expect(byslug.get('reminders')?.lastRunFailed).toBe(5);
  });

  it('never reports the deliberately unscheduled job as broken', async () => {
    const byslug = await health([]);
    expect(byslug.get('pricing-nudge')?.status).toBe('off');
  });

  it('looks beyond the 7-day window so a monthly job is not called "never"', async () => {
    // inactivity-purge runs on the 2nd of each month: its last run is always
    // outside a 7-day window. Reading only that window reported it as dead
    // every single day of the month.
    findMany.mockResolvedValue([]);
    findFirst.mockResolvedValue({ metadata: { cron: 'inactivity-purge', ok: true, failed: 0 }, createdAt: hoursAgo(24 * 23) });

    const all = await getCronHealth(NOW);
    const monthly = all.find((r) => r.slug === 'inactivity-purge');
    expect(monthly?.status).toBe('ok');
    expect(monthly?.lastRunAt).not.toBeNull();
  });

  it('takes the most recent row as the last run and counts the week', async () => {
    const byslug = await health([
      row('keepalive', hoursAgo(2)),
      row('keepalive', hoursAgo(26)),
      row('keepalive', hoursAgo(50), false, 1),
    ]);
    const keepalive = byslug.get('keepalive');
    expect(keepalive?.lastRunAt).toEqual(hoursAgo(2));
    expect(keepalive?.runs7d).toBe(3);
    expect(keepalive?.failedRuns7d).toBe(1);
    expect(keepalive?.status).toBe('ok');
  });

  it('ignores rows whose metadata carries no cron slug', async () => {
    const byslug = await health([{ metadata: { ok: true }, createdAt: hoursAgo(1) } as never]);
    expect(byslug.get('keepalive')?.status).toBe('never');
  });
});

describe('hourly jobs: one missed run is enough', () => {
  beforeEach(() => {
    findMany.mockReset();
    findFirst.mockReset();
  });

  // meal-reminder runs at minute 0 and writes its trace when it finishes.
  // Rows newest first, like the query.
  const traceAt = (h: number) => new Date(hoursAgo(h).getTime() + 4 * 60 * 1000);
  const fullDay = () => Array.from({ length: 30 }, (_, i) => row('meal-reminder', traceAt(i + 1)));

  it('stays ok when every expected run of the last 24 h left a trace', async () => {
    const meal = (await health(fullDay())).get('meal-reminder');
    expect(meal?.status).toBe('ok');
    expect(meal?.expectedRuns24h).toBe(24);
    expect(meal?.missedRuns24h).toBe(0);
  });

  it('turns red on a single run cut by the platform, even when the next runs wrote theirs', async () => {
    // The 08:00 run of 20/10 shape: killed at 300 s, no trace, the 09:00 run fine.
    const rows = fullDay().filter((r) => r.createdAt.getTime() !== traceAt(4).getTime());
    const meal = (await health(rows)).get('meal-reminder');
    expect(meal?.missedRuns24h).toBe(1);
    expect(meal?.status).toBe('late');
  });

  it('calls an hourly job late after two hours of silence (one interval and a margin)', async () => {
    expect((await health([row('meal-reminder', hoursAgo(2))])).get('meal-reminder')?.status).toBe('late');
  });

  it('does not expect the run still in progress, nor runs before the job first ran', async () => {
    // gift-week-reminder runs at minute 50. First run at 09:50 (trace 09:52),
    // then 10:50; at 12:00 the 11:50 run may still be running.
    const minutesAgo = (m: number) => new Date(NOW.getTime() - m * 60 * 1000);
    const reminder = (await health([row('gift-week-reminder', minutesAgo(68)), row('gift-week-reminder', minutesAgo(128))])).get('gift-week-reminder');
    expect(reminder?.expectedRuns24h).toBe(2);
    expect(reminder?.missedRuns24h).toBe(0);
    expect(reminder?.status).toBe('ok');
  });

  it('counts nothing for jobs that are not hourly', async () => {
    const byslug = await health([row('data-purge', hoursAgo(5)), row('reminders', hoursAgo(30))]);
    expect(byslug.get('data-purge')?.missedRuns24h).toBeNull();
    expect(byslug.get('reminders')?.expectedRuns24h).toBeNull();
  });
});
