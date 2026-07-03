import { NextResponse } from 'next/server';
import { withAdmin } from '@/lib/admin';
import { prisma } from '@/lib/prisma';

export const POST = withAdmin<{ params: Promise<{ id: string }> }>(
  async (_request, _session, context) => {
    const { id } = await context.params;
    const report = await prisma.bugReport.findUnique({
      where: { id },
      select: {
        id: true,
        adminSeenAt: true,
      },
    });

    if (!report) {
      return NextResponse.json({ error: 'Signalement introuvable' }, { status: 404 });
    }

    if (report.adminSeenAt) {
      return NextResponse.json({ success: true, adminSeenAt: report.adminSeenAt.toISOString() });
    }

    const updatedReport = await prisma.bugReport.update({
      where: { id },
      data: {
        adminSeenAt: new Date(),
      },
      select: {
        adminSeenAt: true,
      },
    });

    return NextResponse.json({ success: true, adminSeenAt: updatedReport.adminSeenAt?.toISOString() ?? null });
  },
);
