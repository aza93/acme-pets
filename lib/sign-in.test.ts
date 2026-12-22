import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const signIn = vi.hoisted(() => vi.fn());
vi.mock('next-auth/react', () => ({ signIn }));

const { signInAsDemo, signInWithPassword } = await import('./sign-in');

// What NextAuth answers, always with HTTP 200, when the CSRF cookie is missing.
const CSRF_REFUSAL = { ok: true, status: 200, error: null, url: 'http://localhost:4610/api/auth/signin?csrf=true' };
const OPENED = { ok: true, status: 200, error: null, url: 'http://localhost:4610/en' };

beforeEach(() => {
  signIn.mockReset();
});

describe.each([
  ['a password', () => signInWithPassword('emma@example.com', 'x')],
  ['a demo account', () => signInAsDemo('customer')],
])('signing in with %s', (_, attempt) => {
  it('tries again when the browser had no CSRF cookie yet', async () => {
    signIn.mockResolvedValueOnce(CSRF_REFUSAL).mockResolvedValueOnce(OPENED);
    expect(await attempt()).toEqual({ ok: true, error: null });
    expect(signIn).toHaveBeenCalledTimes(2);
    // The page stays: it is the one that shows what went wrong.
    expect(signIn.mock.calls.every(([, options]) => options.redirect === false)).toBe(true);
  });

  it('never takes that refusal for a success', async () => {
    signIn.mockResolvedValue(CSRF_REFUSAL);
    expect(await attempt()).toEqual({ ok: false, error: null });
  });

  it('does not repeat a real refusal', async () => {
    signIn.mockResolvedValue({ ok: false, status: 401, error: 'CredentialsSignin', url: null });
    expect(await attempt()).toEqual({ ok: false, error: 'CredentialsSignin' });
    expect(signIn).toHaveBeenCalledTimes(1);
    signIn.mockResolvedValue({ ...OPENED, error: 'Configuration' });
    expect(await attempt()).toEqual({ ok: false, error: 'Configuration' });
  });
});

it('no screen signs anybody in without it', () => {
  const screens = ['app', 'components'].flatMap((folder) =>
    readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith('.tsx')).map((file) => path.join(folder, file)));
  const direct = screens.filter((file) => /import \{[^}]*\bsignIn\b[^}]*\} from ['"]next-auth\/react['"]/.test(readFileSync(file, 'utf8')));
  expect(direct).toEqual([]);
});
