import { beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ create: vi.fn(), error: vi.fn() }));

vi.mock('@/lib/generated/prisma/client', () => ({ Prisma: { JsonNull: 'JsonNull' } }));
vi.mock('./prisma', () => ({ prisma: { auditLog: { create: mocks.create } } }));
vi.mock('./logger', () => ({ logger: { error: mocks.error } }));

const { auditLog, auditLogConfirmed } = await import('./audit');

beforeEach(() => vi.resetAllMocks());

it('never breaks the action it observes, and says the row is missing', async () => {
  mocks.create.mockRejectedValue(new Error('database down'));
  await expect(auditLog({ userId: 'user-1', action: 'bug_report.created' })).resolves.toBeUndefined();
  expect(await auditLogConfirmed({ userId: 'user-1', action: 'bug_report.created' })).toBe(false);
  expect(mocks.error).toHaveBeenCalledTimes(2);
});

it('shortens the address it stores, not the one the caller holds', async () => {
  const metadata = { ip: '203.0.113.42', reference: 'BUG-1' };
  expect(await auditLogConfirmed({ userId: null, action: 'bug_report.created', metadata })).toBe(true);
  expect(mocks.create.mock.calls[0][0].data.metadata).toEqual({ ip: '203.0.113.0', reference: 'BUG-1' });
  expect(metadata.ip).toBe('203.0.113.42');
});
