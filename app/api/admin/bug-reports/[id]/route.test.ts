import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  session: vi.fn(),
  membership: vi.fn(),
  secondFactor: vi.fn(),
  account: vi.fn(),
  read: vi.fn(),
  audit: vi.fn(),
}));

const TRIAGED = new Date('2026-12-01T09:00:00Z');
const RESOLVED = new Date('2026-12-02T09:00:00Z');
const NEW_REPORT = {
  id: 'bug-1', userId: 'user-1', status: 'new', severity: 'low',
  adminNote: null as string | null, triagedAt: null as Date | null, resolvedAt: null as Date | null,
};
type Report = typeof NEW_REPORT;
let stored: Report;

vi.mock('@/lib/auth', () => ({ getAuthSession: mocks.session }));
vi.mock('@/lib/prisma', () => ({
  prisma: {
    adminMembership: { findUnique: mocks.membership },
    twoFactorSecret: { findUnique: mocks.secondFactor },
    user: { findUnique: mocks.account },
    bugReport: {
      findUnique: mocks.read,
      // As the database does it: nothing is written unless the WHERE still matches.
      updateMany: async ({ where, data }: { where: Partial<Report>; data: Partial<Report> }) => {
        const matches = Object.entries(where).every(([key, value]) => stored[key as keyof Report] === value);
        if (matches) stored = { ...stored, ...data };
        return { count: Number(matches) };
      },
    },
  },
}));
vi.mock('@/lib/audit', () => ({ auditLog: mocks.audit }));
vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

// lib/admin.ts is NOT mocked: these tests go through the real guard.
const { PATCH } = await import('./route');

const screen = ({ status, severity, adminNote }: Report) => ({ status, severity, adminNote: adminNote ?? '' });

/** A save from a page that shows `loaded`: by default, the report as it is now. */
function save(changes: Partial<ReturnType<typeof screen>>, loaded = screen(stored)) {
  return PATCH(
    new NextRequest('http://localhost:4610/api/admin/bug-reports/bug-1', { method: 'PATCH', body: JSON.stringify({ ...loaded, ...changes, loaded }) }),
    { params: Promise.resolve({ id: 'bug-1' }) },
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  stored = { ...NEW_REPORT };
  mocks.session.mockResolvedValue({ user: { id: 'admin-1', email: 'admin@example.com', name: 'Admin' } });
  mocks.membership.mockResolvedValue({ id: 'membership-1' });
  mocks.secondFactor.mockResolvedValue({ verifiedAt: TRIAGED });
  mocks.account.mockResolvedValue({ email: 'emma@example.com', emailVerified: TRIAGED });
  mocks.read.mockImplementation(async () => stored);
});

describe('who gets in', () => {
  it.each([
    ['nobody signed in', () => mocks.session.mockResolvedValue(null), 'Forbidden'],
    ['a customer', () => mocks.membership.mockResolvedValue(null), 'Forbidden'],
    ['an admin without a second factor', () => mocks.secondFactor.mockResolvedValue(null), 'admin_2fa_required'],
    ['an admin who never finished setting it up', () => mocks.secondFactor.mockResolvedValue({ verifiedAt: null }), 'admin_2fa_required'],
  ])('%s is refused before the report is even read', async (_who, arrange, error) => {
    arrange();
    const response = await save({ status: 'fixed' });
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error });
    expect(mocks.read).not.toHaveBeenCalled();
    expect(stored).toEqual(NEW_REPORT);
  });
});

describe('the two dates of a report', () => {
  it('stamps the first time it is no longer new, and only that one', async () => {
    await save({ status: 'triaged' });
    const { triagedAt } = stored;
    expect(triagedAt).toBeInstanceOf(Date);
    await save({ status: 'new' });
    await save({ status: 'in_progress' });
    expect(stored.triagedAt).toBe(triagedAt);
  });

  it.each(['fixed', 'closed', 'duplicate'])('stamps the resolution on "%s"', async (status) => {
    await save({ status });
    expect(stored.resolvedAt).toBeInstanceOf(Date);
  });

  it('keeps the resolution date when a fixed report is closed', async () => {
    stored = { ...stored, status: 'fixed', resolvedAt: RESOLVED };
    await save({ status: 'closed' });
    expect(stored.resolvedAt).toBe(RESOLVED);
  });

  // The purge counts 90 days from it: with the first date, a report fixed a
  // second time would be deleted the same night.
  it('starts afresh when a report is reopened, then fixed again', async () => {
    stored = { ...stored, status: 'fixed', resolvedAt: RESOLVED };
    await save({ status: 'in_progress' });
    expect(stored.resolvedAt).toBe(RESOLVED);
    await save({ status: 'fixed' });
    expect(stored.resolvedAt!.getTime()).toBeGreaterThan(RESOLVED.getTime());
  });
});

describe('two tabs open on the same report', () => {
  it('refuses the second save instead of erasing the first note', async () => {
    const loaded = screen(stored);
    expect((await save({ adminNote: 'Reproduced on a phone' }, loaded)).status).toBe(200);
    const second = await save({ status: 'closed' }, loaded);
    expect(second.status).toBe(409);
    expect(stored).toMatchObject({ status: 'new', adminNote: 'Reproduced on a phone' });
    expect(mocks.audit).toHaveBeenCalledOnce();
  });

  it('answers with the note as it is stored, so the same tab can save again', async () => {
    const first = await (await save({ adminNote: '  Reproduced\u200bon a phone ' })).json();
    expect(first.report).toEqual({ id: 'bug-1', status: 'new', severity: 'low', adminNote: 'Reproduced on a phone' });
    expect((await save({ status: 'triaged' }, first.report)).status).toBe(200);
  });
});

describe('the trace', () => {
  it('says who changed what, before and after, without the text of the note', async () => {
    await save({ status: 'triaged', severity: 'critical', adminNote: 'Reproduced on a phone' });
    expect(mocks.audit).toHaveBeenCalledExactlyOnceWith({
      userId: 'user-1',
      action: 'admin.bug_report.updated',
      metadata: {
        adminUserId: 'admin-1',
        adminEmail: 'admin@example.com',
        bugReportId: 'bug-1',
        changedFields: { status: { from: 'new', to: 'triaged' }, severity: { from: 'low', to: 'critical' }, adminNote: 'changed' },
      },
    });
  });

  it('names only what changed', async () => {
    await save({ adminNote: 'Reproduced on a phone' });
    expect(mocks.audit.mock.calls[0][0].metadata.changedFields).toEqual({ adminNote: 'changed' });
  });

  it('is not written for a save that changes nothing', async () => {
    expect((await save({})).status).toBe(200);
    expect(mocks.audit).not.toHaveBeenCalled();
  });
});

it('answers 404 for a report that no longer exists', async () => {
  mocks.read.mockResolvedValue(null);
  expect((await save({ status: 'fixed' })).status).toBe(404);
});
