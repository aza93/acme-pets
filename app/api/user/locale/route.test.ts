import { beforeEach, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({ session: vi.fn(), update: vi.fn() }));

vi.mock('@/lib/auth', () => ({ getAuthSession: mocks.session }));
vi.mock('@/lib/prisma', () => ({ prisma: { user: { update: mocks.update } } }));
vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn() } }));

const { PATCH } = await import('./route');
const patch = (body: string) => PATCH(new NextRequest('http://localhost:4610/api/user/locale', { method: 'PATCH', body }));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.session.mockResolvedValue({ user: { id: 'user-1' } });
});

it('changes the language of the person signed in, whoever the body names', async () => {
  expect((await patch('{"locale":"it","id":"user-2"}')).status).toBe(200);
  expect(mocks.update).toHaveBeenCalledExactlyOnceWith({ where: { id: 'user-1' }, data: { locale: 'it' } });
});

it('refuses a visitor, an unknown language and a broken body', async () => {
  expect((await patch('{"locale":"de"}')).status).toBe(400);
  expect((await patch('{ broken')).status).toBe(400);
  mocks.session.mockResolvedValue(null);
  expect((await patch('{"locale":"it"}')).status).toBe(401);
  expect(mocks.update).not.toHaveBeenCalled();
});
