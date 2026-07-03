import { NextResponse } from 'next/server';
import { BugReportStatus } from '@/lib/generated/prisma/client';
import { withAdmin } from '@/lib/admin';
import { auditLog } from '@/lib/audit';
import { logger } from '@/lib/logger';
import { prisma } from '@/lib/prisma';
import { AdminBugReportUpdateSchema, parseBody } from '@/lib/schemas';
import { sanitizeInput } from '@/lib/validation';

function resolveTimestamps(previousStatus: BugReportStatus, nextStatus: BugReportStatus, current: {
  triagedAt: Date | null;
  resolvedAt: Date | null;
}) {
  const now = new Date();
  const isResolved = nextStatus === 'fixed' || nextStatus === 'closed' || nextStatus === 'duplicate';

  return {
    triagedAt: current.triagedAt ?? (previousStatus === 'new' && nextStatus !== 'new' ? now : undefined),
    // Preserve the historical resolution timestamp even if an admin reverts
    // the report to a non-terminal status, so audit trails stay intact.
    resolvedAt: isResolved ? (current.resolvedAt ?? now) : current.resolvedAt,
  };
}

export const PATCH = withAdmin<{ params: Promise<{ id: string }> }>(
  async (request, session, context) => {
    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    if (body === null) {
      return NextResponse.json({ error: 'JSON body invalide' }, { status: 400 });
    }

    const parsed = parseBody(AdminBugReportUpdateSchema, body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }

    const currentReport = await prisma.bugReport.findUnique({
      where: { id },
      select: {
        id: true,
        userId: true,
        status: true,
        severity: true,
        triagedAt: true,
        resolvedAt: true,
      },
    });

    if (!currentReport) {
      return NextResponse.json({ error: 'Signalement introuvable' }, { status: 404 });
    }

    const timestamps = resolveTimestamps(currentReport.status, parsed.data.status, currentReport);
    const updatedReport = await prisma.bugReport.update({
      where: { id },
      data: {
        status: parsed.data.status,
        severity: parsed.data.severity,
        adminNote: parsed.data.adminNote ? sanitizeInput(parsed.data.adminNote) : null,
        triagedAt: timestamps.triagedAt,
        resolvedAt: timestamps.resolvedAt,
      },
      select: {
        id: true,
        userId: true,
        status: true,
        severity: true,
      },
    });

    await auditLog({
      userId: updatedReport.userId,
      action: 'admin.bug_report.updated',
      metadata: {
        adminUserId: session.user.id,
        adminEmail: session.user.email,
        bugReportId: updatedReport.id,
        changedFields: {
          status: {
            from: currentReport.status,
            to: updatedReport.status,
          },
          severity: {
            from: currentReport.severity,
            to: updatedReport.severity,
          },
        },
      },
    });

    logger.info(
      'ADMIN:bug_report',
      `Bug report updated - bugReportId: ${updatedReport.id}, adminUserId: ${session.user.id}, status: ${updatedReport.status}`,
    );

    return NextResponse.json({ success: true, report: updatedReport });
  },
);
