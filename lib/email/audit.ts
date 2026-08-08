import { prisma } from '../prisma';
import { logger } from '../logger';
import { auditLog } from '../audit';
import { normalizeAppLocale } from '../locales';
import type { EmailTrackingContext } from './types';

export async function resolveAuditUserId(
  to: string,
  explicitUserId: string | null | undefined,
): Promise<string | null> {
  if (explicitUserId !== undefined) {
    return explicitUserId;
  }

  try {
    const user = await prisma.user.findUnique({
      where: { email: to },
      select: { id: true },
    });
    return user?.id ?? null;
  } catch (error) {
    logger.warn(
      'EMAIL',
      'Could not resolve audit user for email tracking',
      error instanceof Error ? error : new Error(String(error)),
    );
    return null;
  }
}

export async function getSuppressionState(
  to: string,
): Promise<{ suppressed: boolean; userId: string | null }> {
  const normalizedTo = to.trim().toLowerCase();
  const userId = await resolveAuditUserId(normalizedTo, undefined);
  const existingSuppression = await prisma.auditLog.findFirst({
    where: {
      action: 'email.suppressed',
      // A TRANSIENT bounce (full mailbox, temporary provider block) must
      // never block an address for good: the journal keeps the entry for
      // visibility, but only permanent bounces, complaints and provider
      // suppressions stop future sends. Seen live 08/08: one full Gmail
      // mailbox on the welcome email would have silently cut a real,
      // Google-signed-in customer off every future email.
      NOT: { metadata: { path: ['reason'], equals: 'Transient' } },
      OR: [
        ...(userId ? [{ userId }] : []),
        { metadata: { path: ['to'], equals: normalizedTo } },
      ],
    },
    select: { id: true },
  });

  return { suppressed: !!existingSuppression, userId };
}

function redactTrackedContent(content: string, values: string[] | undefined): string {
  if (!values || values.length === 0) {
    return content;
  }

  return values
    .filter((value) => value.length > 0)
    .reduce((current, value) => current.split(value).join('[redacted-token]'), content);
}

function buildTrackedContent(params: {
  html: string;
  text: string;
  tracking: EmailTrackingContext;
}): {
  previewHtml: string | null;
  previewText: string | null;
  contentMode: 'exact' | 'redacted' | 'hidden';
  contentRedactionReason: string | null;
} {
  const contentMode = params.tracking.contentMode ?? 'exact';

  if (contentMode === 'hidden') {
    return {
      previewHtml: null,
      previewText: null,
      contentMode,
      contentRedactionReason: params.tracking.contentRedactionReason ?? null,
    };
  }

  if (contentMode === 'redacted') {
    return {
      previewHtml: redactTrackedContent(params.html, params.tracking.redactValues),
      previewText: redactTrackedContent(params.text, params.tracking.redactValues),
      contentMode,
      contentRedactionReason: params.tracking.contentRedactionReason ?? 'one_time_token',
    };
  }

  return {
    previewHtml: params.html,
    previewText: params.text,
    contentMode: 'exact',
    contentRedactionReason: null,
  };
}

export async function trackEmailEvent(params: {
  tracking?: EmailTrackingContext;
  to: string;
  subject: string;
  html: string;
  text: string;
  status: 'sent' | 'failed' | 'queued_dlq';
  messageId?: string;
  error?: string;
  dlqId?: string;
}) {
  if (!params.tracking) {
    return;
  }

  try {
    const trackedContent = buildTrackedContent({
      html: params.html,
      text: params.text,
      tracking: params.tracking,
    });
    const userId = await resolveAuditUserId(params.to, params.tracking.userId);
    await auditLog({
      userId,
      action:
        params.status === 'sent'
          ? 'email.sent'
          : params.status === 'queued_dlq'
            ? 'email.queued_dlq'
            : 'email.failed',
      metadata: {
        emailType: params.tracking.emailType,
        locale: normalizeAppLocale(params.tracking.locale),
        status: params.status,
        to: params.to,
        subject: params.subject,
        providerMessageId: params.messageId ?? null,
        error: params.error ?? null,
        dlqId: params.dlqId ?? null,
        warningDay: params.tracking.warningDay ?? null,
        previewHtml: trackedContent.previewHtml,
        previewText: trackedContent.previewText,
        contentMode: trackedContent.contentMode,
        contentRedactionReason: trackedContent.contentRedactionReason,
      },
    });
  } catch (error) {
    logger.warn(
      'EMAIL',
      'Email audit tracking failed',
      error instanceof Error ? error : new Error(String(error)),
    );
  }
}
