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
