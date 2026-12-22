import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ session: vi.fn(), secret: vi.fn() }));

vi.mock('@/lib/admin', () => ({ requireAdmin: mocks.session }));
vi.mock('@/lib/prisma', () => ({ prisma: { twoFactorSecret: { findUnique: mocks.secret } } }));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('not found');
  },
}));

const { requireAdminPage } = await import('./admin-page-guard');

const admin = { user: { id: 'admin-1', email: 'admin@example.com', name: 'Nora' } };

const filesNamed = (name: string, folder: string) =>
  readdirSync(folder, { recursive: true, encoding: 'utf8' })
    .filter((file) => path.basename(file) === name)
    .map((file) => path.join(folder, file));

beforeEach(() => {
  mocks.session.mockResolvedValue(admin);
  mocks.secret.mockResolvedValue({ verifiedAt: new Date() });
});

describe('the page guard', () => {
  it('returns the admin whose second factor is verified', async () => {
    expect(await requireAdminPage()).toBe(admin);
  });

  it('answers "not found" to everyone else', async () => {
    mocks.secret.mockResolvedValue({ verifiedAt: null });
    await expect(requireAdminPage()).rejects.toThrow('not found');
    mocks.secret.mockResolvedValue(null);
    await expect(requireAdminPage()).rejects.toThrow('not found');
    mocks.session.mockResolvedValue(null);
    await expect(requireAdminPage()).rejects.toThrow('not found');
  });
});

// Forgetting the guard on a new page breaks nothing one can see: the layout
// still redirects the browser, while the answer already holds the rows.
describe('no admin file forgets it', () => {
  it.each(filesNamed('page.tsx', 'app/admin/(app)'))('%s', (file) => {
    const component = readFileSync(file, 'utf8').split('export default async function')[1];
    expect(component?.match(/\bawait\s+\w+/)?.[0]).toBe('await requireAdminPage');
  });

  it.each(filesNamed('route.ts', 'app/api/admin'))('%s', (file) => {
    const handlers = readFileSync(file, 'utf8').match(/^export .*\b(GET|POST|PUT|PATCH|DELETE)\b.*$/gm);
    expect(handlers).not.toBeNull();
    for (const handler of handlers!) expect(handler).toMatch(/^export const [A-Z]+ = withAdmin(<|\()/);
  });
});
