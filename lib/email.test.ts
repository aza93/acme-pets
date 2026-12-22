import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ send: vi.fn(), enqueue: vi.fn(), audit: vi.fn() }));

vi.mock('@/lib/email/transport', () => ({ transporter: { sendMail: mocks.send } }));
vi.mock('@/lib/prisma', () => ({
  prisma: {
    user: { findUnique: async () => null },
    auditLog: { findFirst: async () => null },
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

const { sendBugReportEmail, sendBugReportReceivedEmail } = await import('./email');

const REPORT = { id: 'abcdef12-0000-4000-8000-000000000000', title: 'The PDF export stays blank' };
const notifyTeam = () =>
  sendBugReportEmail({ ...REPORT, description: 'Every page is white.', severity: 'high', userEmail: 'emma@example.com', userId: 'user-1' });

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
  vi.stubEnv('ADMIN_APP_URL', 'http://localhost:4610');
  mocks.send.mockResolvedValue({ messageId: 'message-1' });
  mocks.enqueue.mockResolvedValue({ id: 'dlq-1' });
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
