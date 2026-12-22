import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  session: vi.fn(),
  membership: vi.fn(),
  secondFactor: vi.fn(),
  account: vi.fn(),
  read: vi.fn(),
  update: vi.fn(),
  audit: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({ getAuthSession: mocks.session }));
vi.mock('@/lib/prisma', () => ({
  prisma: {
    adminMembership: { findUnique: mocks.membership },
    twoFactorSecret: { findUnique: mocks.secondFactor },
    user: { findUnique: mocks.account },
    bugReport: { findUnique: mocks.read, update: mocks.update },
  },
}));
vi.mock('@/lib/audit', () => ({ auditLog: mocks.audit }));
vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

// lib/admin.ts is NOT mocked: these tests go through the real guard.
const { PATCH } = await import('./route');

const TRIAGED = new Date('2026-12-01T09:00:00Z');
const RESOLVED = new Date('2026-12-02T09:00:00Z');

function patch(body: unknown) {
  return PATCH(
    new NextRequest('http://localhost:4610/api/admin/bug-reports/bug-1', { method: 'PATCH', body: JSON.stringify(body) }),
    { params: Promise.resolve({ id: 'bug-1' }) },
  );
}

const written = () => mocks.update.mock.calls[0][0].data;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.session.mockResolvedValue({ user: { id: 'admin-1', email: 'admin@example.com', name: 'Admin' } });
  mocks.membership.mockResolvedValue({ id: 'membership-1' });
  mocks.secondFactor.mockResolvedValue({ verifiedAt: TRIAGED });
  mocks.account.mockResolvedValue({ email: 'emma@example.com', emailVerified: TRIAGED });
  mocks.read.mockResolvedValue({ id: 'bug-1', userId: 'user-1', status: 'new', severity: 'low', triagedAt: null, resolvedAt: null });
  mocks.update.mockImplementation(async ({ data }) => ({ id: 'bug-1', userId: 'user-1', status: data.status, severity: data.severity }));
});

describe('who gets in', () => {
  it.each([
    ['nobody signed in', () => mocks.session.mockResolvedValue(null), 'Forbidden'],
    ['a customer', () => mocks.membership.mockResolvedValue(null), 'Forbidden'],
    ['an admin without a second factor', () => mocks.secondFactor.mockResolvedValue(null), 'admin_2fa_required'],
    ['an admin who never finished setting it up', () => mocks.secondFactor.mockResolvedValue({ verifiedAt: null }), 'admin_2fa_required'],
  ])('%s is refused before the report is even read', async (_who, arrange, error) => {
    arrange();
    const response = await patch({ status: 'fixed', severity: 'low' });
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error });
    expect(mocks.read).not.toHaveBeenCalled();
  });
});

describe('the two dates of a report', () => {
  it('stamps the first time it leaves « new », and only that one', async () => {
    await patch({ status: 'in_progress', severity: 'low' });
    expect(written().triagedAt).toBeInstanceOf(Date);

    mocks.update.mockClear();
    mocks.read.mockResolvedValue({ id: 'bug-1', userId: 'user-1', status: 'triaged', severity: 'low', triagedAt: TRIAGED, resolvedAt: null });
    await patch({ status: 'in_progress', severity: 'low' });
    expect(written().triagedAt).toBe(TRIAGED);
  });

  it.each(['fixed', 'closed', 'duplicate'])('stamps the resolution on « %s »', async (status) => {
    await patch({ status, severity: 'low' });
    expect(written().resolvedAt).toBeInstanceOf(Date);
  });

  it('keeps the resolution date of a report that is reopened', async () => {
    mocks.read.mockResolvedValue({ id: 'bug-1', userId: 'user-1', status: 'fixed', severity: 'low', triagedAt: TRIAGED, resolvedAt: RESOLVED });
    await patch({ status: 'in_progress', severity: 'low' });
    expect(written().resolvedAt).toBe(RESOLVED);
  });
});

it('leaves a trace of who changed what, before and after', async () => {
  await patch({ status: 'triaged', severity: 'critical', adminNote: 'Reproduced on a phone' });
  expect(mocks.audit).toHaveBeenCalledWith({
    userId: 'user-1',
    action: 'admin.bug_report.updated',
    metadata: {
      adminUserId: 'admin-1',
      adminEmail: 'admin@example.com',
      bugReportId: 'bug-1',
      changedFields: { status: { from: 'new', to: 'triaged' }, severity: { from: 'low', to: 'critical' } },
    },
  });
});

it('answers 404 for a report that no longer exists', async () => {
  mocks.read.mockResolvedValue(null);
  expect((await patch({ status: 'fixed', severity: 'low' })).status).toBe(404);
  expect(mocks.update).not.toHaveBeenCalled();
});
