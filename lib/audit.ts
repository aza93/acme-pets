import { Prisma } from '@/lib/generated/prisma/client';
import { prisma } from './prisma';
import { logger } from './logger';
import { truncateIp } from './ip';

// Canonical action codes. Adding a new code = new line here so we get a
// grep-friendly view of every auditable event in the app.
export type AuditAction =
  | 'account.activated'
  | 'account.logged_in'
  | 'account.login_failed'
  | 'email.sent'
  | 'email.failed'
  | 'email.queued_dlq'
  | 'email.retry_skipped'
  // Written by the webhook of the mail provider, which stayed in the product.
  // Here it is only read, before every send.
  | 'email.suppressed'
  | 'email.skipped_suppressed'
  // Pausable email skipped during a repeated-transient-bounce backoff window.
  | 'email.skipped_backoff'
  // One row per scheduled-job execution (lib/cron-run.ts). Carries only the
  // cron slug, its counters and its duration — never personal data. It exists
  // so the ABSENCE of a run is visible: a cron dropped from vercel.json throws
  // no error anywhere, it simply stops leaving marks. Read by /admin/health.
  | 'cron.run'
  | 'bug_report.created'
  // The subject is the customer; who did it is in metadata.adminEmail.
  | 'admin.bug_report.updated';

// Persist a GDPR-relevant action. Best-effort: failures are logged but never
// propagated because an audit-log write must never break the business
// operation it is observing (the rights of the data subject take priority over
// instrumentation).
//
// Any `metadata.ip` field is truncated automatically before storage so the
// caller does not have to remember. This is enforced here (not at the edge)
// so future callers cannot forget and leak full IPs into the JSONB column.
export async function auditLog(params: {
  userId: string | null;
  action: AuditAction;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  await auditLogConfirmed(params);
}

// Same best-effort write, for the rare caller whose own counter or dedup must
// know whether the row exists: true once persisted, false when it failed (the
// failure is already logged here).
export async function auditLogConfirmed(params: {
  userId: string | null;
  action: AuditAction;
  metadata?: Record<string, unknown>;
}): Promise<boolean> {
  try {
    const metadata = params.metadata ? { ...params.metadata } : undefined;
    if (metadata && typeof metadata.ip === 'string') {
      metadata.ip = truncateIp(metadata.ip);
    }
    await prisma.auditLog.create({
      data: {
        userId: params.userId,
        action: params.action,
        metadata: metadata
          ? (metadata as Prisma.InputJsonValue)
          : Prisma.JsonNull,
      },
    });
    return true;
  } catch (err) {
    logger.error(
      'AUDIT',
      `Failed to persist audit log (${params.action})`,
      err instanceof Error ? err : new Error(String(err)),
    );
    return false;
  }
}
