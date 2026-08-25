import { describe, it, expect, vi, beforeEach } from 'vitest';

const auditLogMock = vi.fn();
vi.mock('./audit', () => ({ auditLog: (...args: unknown[]) => auditLogMock(...args) }));

const { startCronRun } = await import('./cron-run');

type AuditCall = { userId: string | null; action: string; metadata: Record<string, unknown> };

function lastMetadata(): Record<string, unknown> {
  const call = auditLogMock.mock.calls.at(-1)?.[0] as AuditCall | undefined;
  if (!call) throw new Error('auditLog was never called');
  return call.metadata;
}

describe('startCronRun', () => {
  beforeEach(() => {
    auditLogMock.mockClear();
    auditLogMock.mockResolvedValue(undefined);
  });

  it('writes one trace per run, tagged with the cron slug', async () => {
    const run = startCronRun('weekly-menus');
    await run.finish();

    expect(auditLogMock).toHaveBeenCalledTimes(1);
    const call = auditLogMock.mock.calls[0][0] as AuditCall;
    expect(call.action).toBe('cron.run');
    expect(call.userId).toBeNull();
    expect(call.metadata.cron).toBe('weekly-menus');
  });

  it('reports a clean run as ok', async () => {
    const run = startCronRun('reminders');
    run.count('sent', 12);
    await run.finish();

    const metadata = lastMetadata();
    expect(metadata.ok).toBe(true);
    expect(metadata.failed).toBe(0);
    expect(metadata.sent).toBe(12);
  });

  it('reports item failures as not ok — the HTTP 200 case', async () => {
    // The shape that hid the Google Ads hole: every item failed, the handler
    // still returned success, and nothing anywhere said so.
    const run = startCronRun('comeback-reminders');
    run.count('sent', 0);
    run.fail();
    run.fail();
    await run.finish();

    const metadata = lastMetadata();
    expect(metadata.ok).toBe(false);
    expect(metadata.failed).toBe(2);
  });

  it('reports a thrown run as not ok and keeps the message', async () => {
    const run = startCronRun('data-purge');
    run.markFailed(new Error('connection terminated'));
    await run.finish();

    const metadata = lastMetadata();
    expect(metadata.ok).toBe(false);
    expect(metadata.error).toBe('connection terminated');
  });

  it('keeps a deliberate no-op run green and says why', async () => {
    const run = startCronRun('win-back');
    run.skip('beta');
    await run.finish();

    const metadata = lastMetadata();
    expect(metadata.ok).toBe(true);
    expect(metadata.skipped).toBe('beta');
  });

  it('never lets a caller counter overwrite the verdict', async () => {
    // A cron that counts its own `failed`/`skipped` must not be able to
    // silence the aggregate — that would turn a broken run green, which is
    // the precise failure this module exists to prevent.
    const run = startCronRun('email-dlq');
    run.count('failed', 0);
    run.count('skipped', 99);
    run.count('ok', 1);
    run.count('cron', 7);
    run.fail();
    await run.finish();

    const metadata = lastMetadata();
    expect(metadata.failed).toBe(1);
    expect(metadata.ok).toBe(false);
    expect(metadata.cron).toBe('email-dlq');
    expect(metadata.skipped).toBeUndefined();
  });

  it('writes exactly one trace even if finish is called twice', async () => {
    const run = startCronRun('keepalive');
    await run.finish();
    await run.finish();
    expect(auditLogMock).toHaveBeenCalledTimes(1);
  });

  it('never throws when the audit write fails', async () => {
    auditLogMock.mockRejectedValue(new Error('database unreachable'));
    const run = startCronRun('keepalive');
    await expect(run.finish()).resolves.toBeUndefined();
  });
});
