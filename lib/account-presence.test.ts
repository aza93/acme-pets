import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ update: vi.fn(), warn: vi.fn() }));
vi.mock('@/lib/prisma', () => ({ prisma: { user: { updateMany: mocks.update } } }));
vi.mock('@/lib/logger', () => ({ logger: { warn: mocks.warn } }));

const { touchAccountPresence } = await import('./account-presence');

const NOW = new Date('2026-12-22T10:00:00Z');
const minutesAgo = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000);

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers({ now: NOW });
});
afterEach(() => vi.useRealTimers());

it('writes at most once every ten minutes', async () => {
  await touchAccountPresence('user-1', minutesAgo(9));
  expect(mocks.update).not.toHaveBeenCalled();
  await touchAccountPresence('user-1', minutesAgo(10));
  await touchAccountPresence('user-1', null);
  expect(mocks.update.mock.calls).toEqual(Array(2).fill([{ where: { id: 'user-1' }, data: { lastSeenAt: NOW } }]));
});

it('never breaks the page it observes', async () => {
  mocks.update.mockRejectedValue(new Error('Database is down'));
  await expect(touchAccountPresence('user-1', null)).resolves.toBeUndefined();
  expect(mocks.warn).toHaveBeenCalledOnce();
});
