import { getTranslations } from 'next-intl/server';
import { requireAdminPage } from '@/lib/admin-page-guard';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { getEmailPreview } from '@/lib/email-audit';
import { BackLink, Badge, PageHeader, Panel } from '@/app/admin/_components/ui';
import { labelForAction, toneForAction } from '@/app/admin/_components/actionLabels';
import { ownLabel } from '@/lib/admin/labels';
import { EMAIL_STATUS_LABELS, emailTypeLabel, languageLabel } from '@/lib/admin/user-labels';

function getMetadataString(metadata: unknown, key: string): string | null {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
    return null;
  }

  const value = (metadata as Record<string, unknown>)[key];
  return typeof value === 'string' ? value : null;
}

type Props = {
  params: Promise<{ id: string }>;
};

export default async function AdminEmailPreviewPage({ params }: Props) {
  // Page-level authorization: fail before any Prisma read (the (app)
  // layout redirect renders in parallel and does not stop these queries).
  await requireAdminPage();
  const help = await getTranslations({ locale: 'en', namespace: 'adminOperationsHelp' });

  const { id } = await params;
  const auditLog = await prisma.auditLog.findUnique({
    where: { id },
    select: {
      id: true,
      action: true,
      createdAt: true,
      userId: true,
      metadata: true,
    },
  });

  if (!auditLog) {
    notFound();
  }

  // The account may have been erased since: "Open the user" then led to a 404.
  const targetStillExists = auditLog.userId
    ? (await prisma.user.findUnique({ where: { id: auditLog.userId }, select: { id: true } })) !== null
    : false;

  const subject = getMetadataString(auditLog.metadata, 'subject');
  const emailType = getMetadataString(auditLog.metadata, 'emailType');
  const locale = getMetadataString(auditLog.metadata, 'locale');
  const status = getMetadataString(auditLog.metadata, 'status');
  const to = getMetadataString(auditLog.metadata, 'to');
  const error = getMetadataString(auditLog.metadata, 'error');
  const preview = getEmailPreview(auditLog.metadata);

  if (!preview.html && !preview.reason && !error) {
    notFound();
  }

  return (
    <>
      <BackLink href="/admin/audit-logs">Back to the audit log</BackLink>
      <PageHeader
        title={subject ?? 'E-mail content'}
        info={help('emailPreview')}
      />

      <div className="mb-6 flex flex-wrap items-center gap-3 text-xs text-zinc-400">
        <Badge tone={toneForAction(auditLog.action)}>{labelForAction(auditLog.action)}</Badge>
        {emailType && <span>{emailTypeLabel(emailType)}</span>}
        {locale && <span>Language: {languageLabel(locale)}</span>}
        {status && <span>State: {ownLabel(EMAIL_STATUS_LABELS, status, status)}</span>}
        {to && <span>Recipient: {to}</span>}
        {auditLog.userId && targetStillExists && (
          <Link href={`/admin/users/${auditLog.userId}`} className="text-orange-300 hover:text-orange-200">
            Open the user
          </Link>
        )}
        {auditLog.userId && !targetStillExists && (
          <span className="text-zinc-500">account deleted since</span>
        )}
      </div>

      {error && (
        <Panel className="p-4 mb-4">
          <p className="text-sm text-rose-300">{error}</p>
        </Panel>
      )}

      {preview.reason && (
        <Panel className="p-4 mb-4">
          <p className="text-sm text-amber-200">{preview.reason}</p>
        </Panel>
      )}

      {preview.html ? (
        <Panel className="overflow-hidden">
          <iframe
            title={subject ?? 'E-mail preview'}
            srcDoc={preview.html}
            className="w-full min-h-[640px] bg-white"
            sandbox=""
          />
        </Panel>
      ) : (
        <Panel className="p-6">
          <p className="text-sm text-zinc-300">
            No HTML preview was kept for this e-mail.
          </p>
        </Panel>
      )}
    </>
  );
}
