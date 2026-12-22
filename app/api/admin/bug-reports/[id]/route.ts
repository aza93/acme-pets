import { NextResponse } from 'next/server';
import { BugReportStatus } from '@/lib/generated/prisma/client';
import { withAdmin } from '@/lib/admin';
import { auditLog } from '@/lib/audit';
import type { BugReportChanges } from '@/lib/bug-report-constants';
import { logger } from '@/lib/logger';
import { prisma } from '@/lib/prisma';
import { AdminBugReportUpdateSchema, parseBody } from '@/lib/schemas';
import { sanitizeInput } from '@/lib/validation';

function isResolvedStatus(status: BugReportStatus): boolean {
  return status === 'fixed' || status === 'closed' || status === 'duplicate';
}

function resolveTimestamps(previousStatus: BugReportStatus, nextStatus: BugReportStatus, current: {
  triagedAt: Date | null;
  resolvedAt: Date | null;
}) {
  const now = new Date();
  const isResolved = isResolvedStatus(nextStatus);

  return {
    triagedAt: current.triagedAt ?? (previousStatus === 'new' && nextStatus !== 'new' ? now : undefined),
    // The purge deletes a report 90 days after this date. Going from fixed to
    // closed keeps it; a report reopened, then fixed again, starts afresh. It
    // used to keep the first date, and was deleted the night it was fixed.
    resolvedAt: isResolved && !(isResolvedStatus(previousStatus) && current.resolvedAt) ? now : current.resolvedAt,
  };
}

export const PATCH = withAdmin<{ params: Promise<{ id: string }> }>(
  async (request, session, context) => {
    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    if (body === null) {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }

    const parsed = parseBody(AdminBugReportUpdateSchema, body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }

    const currentReport = await prisma.bugReport.findUnique({
      where: { id },
      select: {
        userId: true,
        status: true,
        triagedAt: true,
        resolvedAt: true,
      },
    });

    if (!currentReport) {
      return NextResponse.json({ error: 'Report not found' }, { status: 404 });
    }

    const { status, severity } = parsed.data;
    const adminNote = sanitizeInput(parsed.data.adminNote ?? '') || null;
    const loaded = { ...parsed.data.loaded, adminNote: parsed.data.loaded.adminNote || null };

    // Two admins, or two tabs: the second save must not erase the note of the
    // first. The comparison is part of the write, so nothing fits in between.
    const { count } = await prisma.bugReport.updateMany({
      where: { id, ...loaded },
      data: { status, severity, adminNote, ...resolveTimestamps(currentReport.status, status, currentReport) },
    });
    if (count === 0) {
      return NextResponse.json(
        { error: 'This report changed while it was open here, so nothing was saved. Copy your note, then reload the page.' },
        { status: 409 },
      );
    }

    const changedFields: BugReportChanges = {
      ...(loaded.status !== status && { status: { from: loaded.status, to: status } }),
      ...(loaded.severity !== severity && { severity: { from: loaded.severity, to: severity } }),
      ...(loaded.adminNote !== adminNote && { adminNote: 'changed' }),
    };
    if (Object.keys(changedFields).length > 0) {
      await auditLog({
        userId: currentReport.userId,
        action: 'admin.bug_report.updated',
        metadata: {
          adminUserId: session.user.id,
          adminEmail: session.user.email,
          bugReportId: id,
          changedFields,
        },
      });
    }

    logger.info(
      'ADMIN:bug_report',
      `Bug report updated - bugReportId: ${id}, adminUserId: ${session.user.id}, status: ${status}`,
    );

    return NextResponse.json({ success: true, report: { id, status, severity, adminNote } });
  },
);
