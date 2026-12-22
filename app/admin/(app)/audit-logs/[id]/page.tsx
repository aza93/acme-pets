import { getTranslations } from 'next-intl/server';
import { InfoTip } from '@/app/admin/_components/InfoTip';
import { requireAdminPage } from '@/lib/admin-page-guard';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { prisma } from '@/lib/prisma';
import { PageHeader, Panel, Badge } from '@/app/admin/_components/ui';
import { labelForAction, hintForAction, toneForAction } from '@/app/admin/_components/actionLabels';
import { parisDateTimeFull } from '@/app/admin/_components/format';
import { SEVERITY_LABELS, STATUS_LABELS } from '@/app/admin/_components/bugReportLabels';
import { stringifyMetadata } from '@/app/admin/_components/recordFormat';
import type { BugReportChanges } from '@/lib/bug-report-constants';
import { hasEmailPreview } from '@/lib/email-audit';

export const metadata = { title: 'Audit log entry - Admin' };

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <li className="flex flex-col gap-1 px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
      <span className="text-zinc-500">{label}</span>
      {children}
    </li>
  );
}

/** What an admin changed on a bug report, one row per field. */
function ReportChanges({ status, severity, adminNote }: BugReportChanges) {
  const rows = [
    status && ['Status', `${STATUS_LABELS[status.from]} → ${STATUS_LABELS[status.to]}`],
    severity && ['Severity', `${SEVERITY_LABELS[severity.from]} → ${SEVERITY_LABELS[severity.to]}`],
    adminNote && ['Internal note', 'changed'],
  ].filter((row) => row !== undefined);
  return rows.map(([label, change]) => (
    <Row key={label} label={label}>
      <span className="text-zinc-200">{change}</span>
    </Row>
  ));
}

// Full view of one audit entry. The list page deliberately hides the raw
// metadata (it dwarfed every other column) — this is where it lives, sanitized
// (tokens masked) and pretty-printed.
export default async function AuditLogDetailPage({ params }: { params: Promise<{ id: string }> }) {
  // Page-level authorization: fail before any Prisma read (the (app)
  // layout redirect renders in parallel and does not stop these queries).
  await requireAdminPage();
  const help = await getTranslations({ locale: 'en', namespace: 'adminOperationsHelp' });

  const { id } = await params;
  const log = await prisma.auditLog.findUnique({
    where: { id },
    select: { id: true, action: true, userId: true, metadata: true, createdAt: true },
  });
  if (!log) notFound();

  const user = log.userId
    ? await prisma.user.findUnique({ where: { id: log.userId }, select: { id: true, email: true, name: true } })
    : null;

  const hint = hintForAction(log.action);
  const details = (log.metadata ?? {}) as { adminEmail?: string; changedFields?: BugReportChanges };

  return (
    <>
      <PageHeader title={labelForAction(log.action)} info={hint ?? 'One entry of the audit log.'} />

      <div className="mb-4">
        <Link href="/admin/audit-logs" className="text-xs text-zinc-400 hover:text-orange-300">
          ← Back to the audit log
        </Link>
      </div>

      <Panel>
        <ul className="divide-y divide-white/5 text-sm">
          <Row label="Date">
            <span className="font-mono text-xs text-zinc-200">{parisDateTimeFull(log.createdAt)}</span>
          </Row>
          <Row label="Action">
            <span className="flex flex-wrap items-center gap-2">
              <Badge tone={toneForAction(log.action)}>{labelForAction(log.action)}</Badge>
              <code className="font-mono text-[10px] text-zinc-600">{log.action}</code>
            </span>
          </Row>
          {details.adminEmail && (
            <Row label="Done by">
              <span className="text-zinc-200">{details.adminEmail}</span>
            </Row>
          )}
          {details.changedFields && <ReportChanges {...details.changedFields} />}
          <Row label="User">
            {user ? (
              <Link href={`/admin/users/${user.id}`} className="text-zinc-200 hover:text-orange-300">
                {user.email}
                {user.name && <span className="ml-1.5 text-xs text-zinc-500">({user.name})</span>}
              </Link>
            ) : (
              <span className="text-zinc-600">None (system event or deleted account)</span>
            )}
          </Row>
          {(log.action === 'email.sent' || log.action === 'email.failed' || log.action === 'email.queued_dlq') &&
            hasEmailPreview(log.metadata) && (
              <Row label="E-mail content">
                <Link href={`/admin/audit-logs/${log.id}/email`} className="text-orange-300 hover:text-orange-200">
                  Open the preview →
                </Link>
              </Row>
            )}
        </ul>
      </Panel>

      <div className="mt-4">
        <Panel>
          <details>
          <summary className="min-h-11 cursor-pointer px-5 py-4 text-sm font-semibold text-zinc-100">
            Metadata
          </summary>
          <div className="px-5">
            <InfoTip label={help('explanation')} text={help('auditMetadata')} />
          </div>
          {log.metadata ? (
            <pre className="whitespace-pre-wrap break-all px-5 py-4 font-mono text-[11px] leading-relaxed text-zinc-400">
              {stringifyMetadata(log.metadata)}
            </pre>
          ) : (
            <p className="px-5 py-4 text-xs text-zinc-600">No metadata on this entry.</p>
          )}
          </details>
        </Panel>
      </div>
    </>
  );
}
