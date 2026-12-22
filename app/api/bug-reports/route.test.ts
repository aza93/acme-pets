import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  session: vi.fn(),
  user: vi.fn(),
  create: vi.fn(),
  audit: vi.fn(),
  teamMail: vi.fn(),
  receiptMail: vi.fn(),
  rateLimit: vi.fn(),
  afterTasks: [] as Array<() => Promise<void>>,
}));

vi.mock('next/server', async (original) => ({
  ...(await original<typeof import('next/server')>()),
  after: (task: () => Promise<void>) => mocks.afterTasks.push(task),
}));
vi.mock('@/lib/auth', () => ({ getAuthSession: mocks.session }));
vi.mock('@/lib/prisma', () => ({
  prisma: { user: { findUnique: mocks.user }, bugReport: { create: mocks.create } },
}));
vi.mock('@/lib/audit', () => ({ auditLog: mocks.audit }));
vi.mock('@/lib/email', () => ({ sendBugReportEmail: mocks.teamMail, sendBugReportReceivedEmail: mocks.receiptMail }));
vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('@/lib/rate-limit', async (original) => ({
  ...(await original<typeof import('@/lib/rate-limit')>()),
  checkRateLimitRedis: mocks.rateLimit,
}));
vi.mock('@sentry/nextjs', () => ({ captureMessage: vi.fn(), captureException: vi.fn() }));

const { POST } = await import('./route');

const VALID = {
  title: 'The PDF export stays blank',
  description: 'Every page of the exported file is white.',
  severity: 'high',
};
const CONTEXT = { pageUrl: 'https://www.example.com/reports?week=12', pathname: '/reports', viewportWidth: 390, viewportHeight: 844 };

function post(body: unknown, headers: Record<string, string> = {}) {
  return POST(
    new NextRequest('http://localhost:4610/api/bug-reports', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'user-agent': 'Test browser', 'x-forwarded-for': '203.0.113.77', ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
  );
}

/** What the route hands to Next's `after()`: it runs once the answer is out. */
async function runAfterTasks() {
  for (const task of mocks.afterTasks) await task();
}

const stored = () => mocks.create.mock.calls[0][0].data;

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  mocks.afterTasks.length = 0;
  mocks.session.mockResolvedValue(null);
  mocks.rateLimit.mockResolvedValue({ allowed: true, remaining: 4, retryAfterMs: 0 });
  mocks.create.mockImplementation(async ({ data }) => ({ id: 'abcdef12-0000-4000-8000-000000000000', status: 'new', ...data }));
  mocks.teamMail.mockResolvedValue(undefined);
  mocks.receiptMail.mockResolvedValue(undefined);
});

describe('what it refuses', () => {
  // Whatever the reason, a refusal writes nothing.
  afterEach(() => {
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it('anything that is not JSON', async () => {
    expect((await post('title=x', { 'content-type': 'application/x-www-form-urlencoded' })).status).toBe(415);
    expect((await post('{ broken')).status).toBe(400);
  });

  it('a form posted by another site, or a body that would fill the memory', async () => {
    expect((await post({ ...VALID, reporterEmail: 'a@example.com' }, { origin: 'https://evil.example' })).status).toBe(403);
    expect((await post({ ...VALID, reporterEmail: 'a@example.com', description: 'x'.repeat(65 * 1024) })).status).toBe(413);
  });

  it('a visitor who leaves no address', async () => {
    const response = await post(VALID);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'email_required' });
  });

  it.each(['emma@example.c', 'emma..clarke@example.com', 'josé@example.com', 'x<emma@example.com>'])('an address the form refuses too: %s', async (reporterEmail) => {
    expect((await post({ ...VALID, reporterEmail })).status).toBe(400);
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it('a page address that is not http(s): the back office turns it into a link', async () => {
    const response = await post({ ...VALID, reporterEmail: 'a@example.com', context: { ...CONTEXT, pageUrl: 'javascript:alert(1)' } });
    expect(response.status).toBe(400);
  });

  it.each([
    [{ allowed: false, remaining: 0, retryAfterMs: 120_000 }, 429],
    // Redis is down: refused as an outage, not as an abuse.
    [{ allowed: false, remaining: 0, retryAfterMs: 5_000, serviceUnavailable: true }, 503],
  ])('a blocked sender', async (limit, status) => {
    mocks.rateLimit.mockResolvedValue(limit);
    expect((await post({ ...VALID, reporterEmail: 'a@example.com' })).status).toBe(status);
  });
});

describe('a visitor without an account', () => {
  it('is counted by network: one IPv6 customer owns billions of addresses', async () => {
    for (const address of ['2001:db8:85a3:8d3::1', '2001:db8:85a3:8d3:ffff::2', '203.0.113.77']) {
      await post({ ...VALID, reporterEmail: 'someone@example.com' }, { 'x-forwarded-for': address });
    }
    const [first, second, ipv4] = mocks.rateLimit.mock.calls.map(([key]) => key);
    expect(second).toBe(first);
    expect(ipv4).toBe('bug-report:203.0.113.77');
  });

  it('is stored with the typed address, and answered in the language of the page', async () => {
    const response = await post({ ...VALID, reporterEmail: '  Paul@Example.org ' }, { cookie: 'NEXT_LOCALE=it' });
    expect(await response.json()).toEqual({ success: true, id: expect.any(String), reference: 'BUG-ABCDEF12' });
    expect(stored()).toMatchObject({ userId: null, emailSnapshot: 'paul@example.org', locale: 'it', planSnapshot: null });

    await runAfterTasks();
    expect(mocks.receiptMail).toHaveBeenCalledWith(expect.objectContaining({ recipientEmail: 'paul@example.org', locale: 'it' }));
  });

  it('gets a receipt that repeats nothing they typed: the address may be a stranger\'s', async () => {
    await post({ ...VALID, reporterEmail: 'a@example.com', reporterName: 'Your bank' });
    await runAfterTasks();
    expect(mocks.receiptMail).toHaveBeenCalledWith(expect.objectContaining({ recipientName: null, title: null }));
    expect(mocks.teamMail).toHaveBeenCalledWith(expect.objectContaining({ userName: 'Your bank', title: VALID.title }));
  });

  it('gets English when the cookie holds anything but one of our languages', async () => {
    await post({ ...VALID, reporterEmail: 'a@example.com' }, { cookie: 'NEXT_LOCALE=<script>' });
    expect(stored().locale).toBe('en');
  });
});

describe('a signed-in customer', () => {
  beforeEach(() => {
    mocks.session.mockResolvedValue({ user: { id: 'user-1', email: 'emma@example.com' } });
    mocks.user.mockResolvedValue({ id: 'user-1', email: 'emma@example.com', name: 'Emma', locale: 'en', subscription: { plan: 'premium', status: 'active' } });
  });

  it('is identified by the session, never by what the form says', async () => {
    await post({ ...VALID, reporterEmail: 'someone.else@example.com', reporterName: 'Someone else' });
    expect(stored()).toMatchObject({ userId: 'user-1', emailSnapshot: 'emma@example.com', nameSnapshot: 'Emma', planSnapshot: 'premium' });
    expect(mocks.rateLimit).toHaveBeenCalledWith('bug-report:user:user-1', expect.anything());
  });

  it('sends only the message once the box is unticked, and still gets a receipt in their language', async () => {
    vi.stubEnv('APP_VERSION', '1.2.3');
    mocks.user.mockResolvedValue({ id: 'user-1', email: 'emma@example.com', name: 'Emma', locale: 'pt', subscription: { plan: 'premium', status: 'active' } });
    await post({ ...VALID, contextIncluded: false, context: CONTEXT });

    const { userId, emailSnapshot, nameSnapshot, title, description, severity, contextIncluded, ...rest } = stored();
    expect({ userId, emailSnapshot, nameSnapshot, title, description, severity, contextIncluded }).toEqual({
      ...VALID, userId: 'user-1', emailSnapshot: 'emma@example.com', nameSnapshot: 'Emma', contextIncluded: false,
    });
    expect(Object.values(rest).filter((value) => value !== null)).toEqual([]);

    await runAfterTasks();
    expect(mocks.teamMail).toHaveBeenCalledWith(expect.objectContaining({ plan: null, subscriptionStatus: null, locale: null }));
    expect(mocks.receiptMail).toHaveBeenCalledWith(expect.objectContaining({ locale: 'pt' }));
  });

  it('gets an answer even when both mails fail', async () => {
    mocks.teamMail.mockRejectedValue(new Error('SMTP unavailable'));
    mocks.receiptMail.mockRejectedValue(new Error('SMTP unavailable'));
    expect((await post(VALID)).status).toBe(200);
    await expect(runAfterTasks()).resolves.toBeUndefined();
  });
});
