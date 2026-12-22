import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ send: vi.fn(), enqueue: vi.fn(), audit: vi.fn(), suppression: vi.fn() }));

vi.mock('@/lib/email/transport', () => ({ transporter: { sendMail: mocks.send } }));
vi.mock('@/lib/prisma', () => ({
  prisma: {
    user: { findUnique: async () => null },
    auditLog: { findFirst: mocks.suppression },
    emailDeadLetter: { create: mocks.enqueue },
  },
}));
vi.mock('@/lib/audit', () => ({ auditLog: mocks.audit }));
vi.mock('@/lib/email-daily-counter', () => ({ recordEmailSent: vi.fn() }));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  maskEmail: (email: string) => email,
}));
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }));

const { sendAccountExistsEmail, sendBugReportEmail, sendBugReportReceivedEmail, sendVerificationEmail } = await import('./email');

const REPORT = { id: 'abcdef12-0000-4000-8000-000000000000', title: 'The PDF export stays blank' };
const notifyTeam = () =>
  sendBugReportEmail({ ...REPORT, description: 'Every page is white.', severity: 'high', userEmail: 'emma@example.com', userId: 'user-1' });

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
  vi.stubEnv('ADMIN_APP_URL', 'http://localhost:4610');
  mocks.send.mockResolvedValue({ messageId: 'message-1' });
  mocks.enqueue.mockResolvedValue({ id: 'dlq-1' });
  mocks.suppression.mockResolvedValue(null);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe('when the mail server is down', () => {
  /** Three attempts, 1 s then 3 s apart. */
  async function failing(send: () => Promise<unknown>) {
    mocks.send.mockRejectedValue(new Error('Connection timeout'));
    const result = expect(send()).rejects.toThrow('Connection timeout');
    await vi.advanceTimersByTimeAsync(4_000);
    await result;
    expect(mocks.send).toHaveBeenCalledTimes(3);
  }

  it('queues the notification to the team, and keeps its text out of the audit log', async () => {
    await failing(notifyTeam);
    expect(mocks.enqueue).toHaveBeenCalledExactlyOnceWith({
      data: expect.objectContaining({ emailType: 'bug_report', userId: 'user-1', html: expect.stringContaining('Every page is white.') }),
    });
    expect(mocks.audit).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ action: 'email.queued_dlq' }));
    expect(JSON.stringify(mocks.audit.mock.calls)).not.toContain('Every page is white.');
  });

  it('drops the receipt: the form has already shown the reference', async () => {
    await failing(() => sendBugReportReceivedEmail({ ...REPORT, recipientEmail: 'emma@example.com' }));
    expect(mocks.enqueue).not.toHaveBeenCalled();
    expect(mocks.audit).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ action: 'email.failed' }));
  });
});

describe('the mails of an account', () => {
  const sent = () => mocks.send.mock.calls[0][0] as { to: string; subject: string; html: string };
  const audited = () => JSON.stringify(mocks.audit.mock.calls);

  it('carry a one-time link that never reaches the audit log', async () => {
    await sendVerificationEmail({ to: 'emma@example.com', token: 'one-time-secret', locale: 'fr' });
    expect(sent().html).toContain('http://localhost:4610/fr/verify-email/one-time-secret');
    expect(audited()).toContain('email.sent');
    expect(audited()).not.toContain('one-time-secret');
  });

  it('are not queued: tomorrow, nobody waits for that link any more', async () => {
    mocks.send.mockRejectedValue(new Error('Connection timeout'));
    const result = expect(sendVerificationEmail({ to: 'emma@example.com', token: 'one-time-secret', locale: 'fr' })).rejects.toThrow('Connection timeout');
    await vi.advanceTimersByTimeAsync(4_000);
    await result;
    expect(mocks.enqueue).not.toHaveBeenCalled();
    expect(audited()).not.toContain('one-time-secret');
  });

  it('tell the owner of an account that someone typed their address', async () => {
    await sendAccountExistsEmail({ to: 'emma@example.com', locale: 'it', userId: 'user-1' });
    expect(sent()).toMatchObject({ to: 'emma@example.com', subject: 'Tentativo di creazione account - Acme Pets' });
    expect(sent().html).toContain('http://localhost:4610/it/login');
  });

  it('leave for an address that once complained about a newsletter: both, or the sign-up would tell them apart', async () => {
    mocks.suppression.mockResolvedValue({ id: 'complaint-1' });
    await sendVerificationEmail({ to: 'emma@example.com', token: 'one-time-secret', locale: 'fr' });
    await sendAccountExistsEmail({ to: 'emma@example.com', locale: 'fr', userId: 'user-1' });
    expect(mocks.send).toHaveBeenCalledTimes(2);
    await sendBugReportReceivedEmail({ ...REPORT, recipientEmail: 'emma@example.com' });
    expect(mocks.send).toHaveBeenCalledTimes(2);
  });
});

describe('the notification to the team', () => {
  const sent = () => mocks.send.mock.calls[0][0] as { to: string; replyTo: string; html: string };

  it('is answered to the customer, not to ourselves', async () => {
    await notifyTeam();
    expect(sent()).toMatchObject({ to: 'support@example.com', replyTo: 'emma@example.com' });
    expect(sent().html).toContain('http://localhost:4610/admin/bug-reports/abcdef12-0000-4000-8000-000000000000');
  });

  it('is still answered to them when it leaves from the queue', async () => {
    mocks.send.mockRejectedValue(new Error('Connection timeout'));
    const result = expect(notifyTeam()).rejects.toThrow('Connection timeout');
    await vi.advanceTimersByTimeAsync(4_000);
    await result;
    expect(mocks.enqueue.mock.calls[0][0].data).toMatchObject({ replyTo: 'emma@example.com' });
  });

  it('uses the words of the back office, and shows what the customer typed as text', async () => {
    await sendBugReportEmail({ ...REPORT, title: '<b>Blank</b>', description: 'Line 1\nLine 2 <img>', severity: 'critical', userEmail: 'emma@example.com', plan: 'premium', subscriptionStatus: 'trialing', locale: 'it' });
    expect(sent().html).toContain('<strong>Severity:</strong> blocking');
    expect(sent().html).toContain('<strong>Plan:</strong> Premium, trialing');
    expect(sent().html).toContain('<strong>Language:</strong> Italian');
    expect(sent().html).toContain('&lt;b&gt;Blank&lt;/b&gt;');
    expect(sent().html).toContain('Line 1<br>Line 2 &lt;img&gt;');
  });
});

describe('the receipt', () => {
  const sentHtml = () => mocks.send.mock.calls[0][0].html as string;

  it('greets a customer and repeats the title, escaped', async () => {
    await sendBugReportReceivedEmail({ ...REPORT, title: '<b>Blank</b>', recipientEmail: 'emma@example.com', recipientName: 'Emma', locale: 'it' });
    expect(sentHtml()).toContain('Ciao Emma,');
    expect(sentHtml()).toContain('&lt;b&gt;Blank&lt;/b&gt;');
  });

  it('holds the reference only when there is nothing safe to repeat', async () => {
    await sendBugReportReceivedEmail({ ...REPORT, title: null, recipientEmail: 'someone@example.com', recipientName: null, locale: 'en' });
    expect(sentHtml()).toContain('BUG-ABCDEF12');
    expect(sentHtml()).not.toContain('Title:');
  });
});
