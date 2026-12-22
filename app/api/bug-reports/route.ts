import { NextRequest, NextResponse, after } from 'next/server';
import { Prisma } from '@/lib/generated/prisma/client';
import * as Sentry from '@sentry/nextjs';
import { guardPublicJson } from '@/lib/api/public-json';
import { getAuthSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { auditLog } from '@/lib/audit';
import { sendBugReportEmail, sendBugReportReceivedEmail } from '@/lib/email';
import { normalizeAppLocale } from '@/lib/locales';
import { logger } from '@/lib/logger';
import { RATE_LIMIT_PROFILES } from '@/lib/rate-limit';
import { BugReportCreateSchema } from '@/lib/schemas';
import { sanitizeInput } from '@/lib/validation';
import { BUG_REPORT_LIMITS, type BugReportMetadata } from '@/lib/bug-report-constants';

function sanitizedText(value: string): string {
  return sanitizeInput(value);
}

function nullableSanitizedText(value: string | null | undefined): string | null {
  if (!value) return null;
  const sanitized = sanitizeInput(value);
  return sanitized.length > 0 ? sanitized : null;
}

function nullableContextText(value: string | null | undefined, maxLength: number): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed.slice(0, maxLength) : null;
}

export async function POST(request: NextRequest) {
  const session = await getAuthSession();
  const guarded = await guardPublicJson(request, {
    rateLimitKeyPrefix: 'bug-report',
    // A customer counts for one, wherever they write from: an office shares one address.
    countBy: session ? `user:${session.user.id}` : undefined,
    rateLimitProfile: RATE_LIMIT_PROFILES.bugReport,
    maxBytes: 64 * 1024,
    schema: BugReportCreateSchema,
  });
  if (!guarded.ok) return guarded.response;
  const { data: form, ip } = guarded;

  try {
    const user = session?.user?.id
      ? await prisma.user.findUnique({
          where: { id: session.user.id },
          select: {
            id: true,
            email: true,
            name: true,
            locale: true,
            subscription: {
              select: {
                plan: true,
                status: true,
              },
            },
          },
        })
      : null;

    if (session?.user?.id && !user) {
      logger.warn('BUG_REPORT:create', `User not found - userId: ${session.user.id}`);
      return NextResponse.json({ error: 'user_not_found' }, { status: 404 });
    }

    const publicEmail = form.reporterEmail?.trim().toLowerCase() || null;
    const publicName = nullableSanitizedText(form.reporterName);
    if (!user && !publicEmail) {
      return NextResponse.json({ error: 'email_required' }, { status: 400 });
    }

    const locale = normalizeAppLocale(user?.locale ?? request.cookies.get('NEXT_LOCALE')?.value);
    const emailSnapshot = user?.email ?? publicEmail!;

    // The form says it: once the box is unticked, only the message is sent. So
    // nothing we could add by ourselves (browser, plan, version) is kept either.
    const { contextIncluded } = form;
    const context = contextIncluded ? form.context : undefined;
    const headerUserAgent = nullableContextText(request.headers.get('user-agent'), BUG_REPORT_LIMITS.userAgentMax);
    const appVersion = nullableContextText(process.env.VERCEL_GIT_COMMIT_SHA || process.env.APP_VERSION, 80);

    // Bug report creation and the audit log entry are intentionally not
    // wrapped in $transaction: auditLog() already swallows write errors via
    // try/catch so a logging failure must not roll back a legitimate bug
    // report. The accepted trade-off is that a report can persist without its
    // audit row, which logger.error captures separately for ops review.
    const report = await prisma.bugReport.create({
      data: {
        userId: user?.id ?? null,
        emailSnapshot,
        nameSnapshot: user?.name ?? publicName,
        title: sanitizedText(form.title),
        description: sanitizedText(form.description),
        stepsToReproduce: nullableSanitizedText(form.stepsToReproduce),
        expectedBehavior: nullableSanitizedText(form.expectedBehavior),
        actualBehavior: nullableSanitizedText(form.actualBehavior),
        severity: form.severity,
        contextIncluded,
        pageUrl: nullableContextText(context?.pageUrl, BUG_REPORT_LIMITS.pageUrlMax),
        pathname: nullableContextText(context?.pathname, BUG_REPORT_LIMITS.pathnameMax),
        locale: contextIncluded ? locale : null,
        userAgent: contextIncluded ? (nullableContextText(context?.userAgent, BUG_REPORT_LIMITS.userAgentMax) ?? headerUserAgent) : null,
        viewportWidth: context?.viewportWidth ?? null,
        viewportHeight: context?.viewportHeight ?? null,
        colorScheme: context?.colorScheme ?? null,
        timezone: nullableContextText(context?.timezone, BUG_REPORT_LIMITS.timezoneMax),
        planSnapshot: contextIncluded ? user?.subscription?.plan ?? null : null,
        subscriptionStatusSnapshot: contextIncluded ? user?.subscription?.status ?? null : null,
        appVersion: contextIncluded ? appVersion : null,
        sentryEventId: nullableContextText(context?.sentryEventId, BUG_REPORT_LIMITS.sentryEventIdMax),
        metadata: contextIncluded
          ? (({
              source: 'in_app',
              contextConsent: true,
            } satisfies BugReportMetadata) as unknown as Prisma.InputJsonValue)
          : Prisma.JsonNull,
      },
    });

    await auditLog({
      userId: user?.id ?? null,
      action: 'bug_report.created',
      metadata: {
        bugReportId: report.id,
        severity: report.severity,
        pathname: report.pathname,
        reporterType: user ? 'authenticated' : 'public',
        ip,
      },
    });

    Sentry.captureMessage('User bug report submitted', {
      level: report.severity === 'critical' ? 'error' : 'info',
      tags: {
        component: 'bug-report',
        severity: report.severity,
        status: report.status,
      },
      extra: {
        bugReportId: report.id,
        userId: user?.id ?? null,
        pathname: report.pathname,
      },
    });

    // Run admin notification + reporter ack after the response is sent so
    // Vercel keeps the function alive long enough for the SMTP round-trip.
    // A bare fire-and-forget Promise can be cancelled with the request.
    after(async () => {
      try {
        await sendBugReportEmail({
          id: report.id,
          title: report.title,
          description: report.description,
          severity: report.severity,
          userEmail: emailSnapshot,
          userName: user?.name ?? publicName,
          pageUrl: report.pageUrl,
          pathname: report.pathname,
          plan: report.planSnapshot,
          subscriptionStatus: report.subscriptionStatusSnapshot,
          locale: report.locale,
          userId: user?.id ?? null,
        });
      } catch (error) {
        logger.warn(
          'BUG_REPORT:email',
          `Admin notification failed - bugReportId: ${report.id}`,
          error instanceof Error ? error : new Error(String(error)),
        );
      }
    });

    // Reporter-facing acknowledgement. Failures are non-blocking: the admin
    // notification path is what guarantees the bug is treated; the ack is a
    // trust signal for cold-traffic submitters.
    after(async () => {
      try {
        await sendBugReportReceivedEmail({
          id: report.id,
          recipientEmail: emailSnapshot,
          // Anyone can type anyone's address. A visitor's receipt repeats
          // nothing they wrote, or this form would carry messages to strangers.
          recipientName: user?.name ?? null,
          title: user ? report.title : null,
          locale,
        });
      } catch (error) {
        logger.warn(
          'BUG_REPORT:email',
          `Reporter acknowledgement failed - bugReportId: ${report.id}`,
          error instanceof Error ? error : new Error(String(error)),
        );
      }
    });

    return NextResponse.json({
      success: true,
      id: report.id,
      reference: `BUG-${report.id.slice(0, 8).toUpperCase()}`,
    });
  } catch (error) {
    logger.error('BUG_REPORT:create', 'Failed to create bug report', error instanceof Error ? error : new Error(String(error)));
    return NextResponse.json({ error: 'internal_error' }, { status: 500 });
  }
}
