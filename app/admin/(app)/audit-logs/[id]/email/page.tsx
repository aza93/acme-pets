import { getTranslations } from 'next-intl/server';
import { InfoTip } from '@/app/admin/_components/InfoTip';
import { requireAdminPage } from '@/lib/admin-page-guard';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { formatEmailPreviewReason, getEmailPreviewState } from '@/lib/email-audit';
import { renderSampleEmailPreview } from '@/lib/email-preview-sample';
import { PageHeader, Panel, Badge } from '@/app/admin/_components/ui';
import { labelForAction } from '@/app/admin/_components/actionLabels';
import { emailTypeLabel } from '@/lib/admin/user-labels';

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
  const help = await getTranslations({ locale: 'fr', namespace: 'adminOperationsHelp' });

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

  // The account may have been erased since: « Ouvrir l'utilisateur » then led
  // to a 404 (review 28/08).
  const targetStillExists = auditLog.userId
    ? (await prisma.user.findUnique({ where: { id: auditLog.userId }, select: { id: true } })) !== null
    : false;

  const subject = getMetadataString(auditLog.metadata, 'subject');
  const emailType = getMetadataString(auditLog.metadata, 'emailType');
  const locale = getMetadataString(auditLog.metadata, 'locale');
  const status = getMetadataString(auditLog.metadata, 'status');
  const to = getMetadataString(auditLog.metadata, 'to');
  const error = getMetadataString(auditLog.metadata, 'error');
  const previewState = getEmailPreviewState(auditLog.metadata);
  const previewReason = formatEmailPreviewReason(previewState.reason);

  // Hidden-content emails (pet profiles never stored): render the production
  // template with sample data so the admin still sees what was sent.
  const sampleHtml = previewState.html
    ? null
    : await renderSampleEmailPreview(emailType, locale).catch(() => null);

  if (!previewState.html && !sampleHtml && !previewReason && !error) {
    notFound();
  }

  return (
    <>
      <PageHeader
        title={subject ?? 'Contenu d’email'}
        description="Aperçu tracé du contenu envoyé. Les liens à usage unique sont automatiquement masqués."
      />

      <div className="mb-4">
        <Link href="/admin/audit-logs" className="text-xs text-zinc-400 hover:text-orange-300">
          ← Retour au journal d&apos;audit
        </Link>
      </div>

      <div className="flex flex-wrap gap-3 mb-6 text-xs text-zinc-400">
        <Badge tone="info">{labelForAction(auditLog.action)}</Badge>
        <Badge tone={previewState.mode === 'exact' ? 'success' : previewState.mode === 'redacted' ? 'warning' : sampleHtml ? 'warning' : 'neutral'}>
          {previewState.mode === 'exact'
            ? 'aperçu exact'
            : previewState.mode === 'redacted'
              ? 'aperçu masqué'
              : sampleHtml
                ? 'aperçu générique (données fictives)'
                : 'aperçu indisponible'}
        </Badge>
        <InfoTip label={help('explanation')} text={help('emailPreview')} />
        {emailType && <span>Type d’email: {emailTypeLabel(emailType)}</span>}
        {locale && <span>Langue: {locale}</span>}
        {status && <span>Statut: {status} <InfoTip label={help('explanation')} text={help('filterStatus')} /></span>}
        {to && <span>Destinataire: {to}</span>}
        {auditLog.userId && targetStillExists && (
          <Link href={`/admin/users/${auditLog.userId}`} className="text-orange-300 hover:text-orange-200">
            Ouvrir l’utilisateur
          </Link>
        )}
        {auditLog.userId && !targetStillExists && (
          <span className="text-zinc-500">compte supprimé depuis</span>
        )}
      </div>

      {error && (
        <Panel className="p-4 mb-4">
          <p className="text-sm text-rose-300">{error}</p>
        </Panel>
      )}

      {previewReason && (
        <Panel className="p-4 mb-4">
          <p className="text-sm text-amber-200">{previewReason}</p>
        </Panel>
      )}

      {previewState.html || sampleHtml ? (
        <Panel className="overflow-hidden">
          <iframe
            title={subject ?? 'Aperçu email'}
            srcDoc={previewState.html ?? sampleHtml ?? ''}
            className="w-full min-h-[900px] bg-white"
            sandbox=""
          />
        </Panel>
      ) : (
        <Panel className="p-6">
          <p className="text-sm text-zinc-300">
            Aucun aperçu HTML exploitable n’a été conservé pour cet email.
          </p>
        </Panel>
      )}
    </>
  );
}
