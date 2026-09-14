import { getTranslations } from 'next-intl/server';
import { InfoTip } from '@/app/admin/_components/InfoTip';
import { requireAdminPage } from '@/lib/admin-page-guard';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { PageHeader, Panel, Badge } from '@/app/admin/_components/ui';
import { labelForAction, hintForAction } from '@/app/admin/_components/actionLabels';
import { frDateTimeFull } from '@/app/admin/_components/format';
import { sanitizeMetadataForDisplay, stringifyMetadata } from '@/app/admin/(app)/users/[id]/_lib/format';
import { getEmailPreviewEmailType, hasEmailPreview } from '@/lib/email-audit';
import { hasSampleEmailPreview } from '@/lib/email-preview-sample';

export const metadata = { title: 'Détail du journal — Admin' };

// Full view of one audit entry. The list page deliberately hides the raw
// metadata (it dwarfed every other column) — this is where it lives, sanitized
// (tokens masked) and pretty-printed.
export default async function AuditLogDetailPage({ params }: { params: Promise<{ id: string }> }) {
  // Page-level authorization: fail before any Prisma read (the (app)
  // layout redirect renders in parallel and does not stop these queries).
  await requireAdminPage();
  const help = await getTranslations({ locale: 'fr', namespace: 'adminOperationsHelp' });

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

  return (
    <>
      <PageHeader title={labelForAction(log.action)} description={hint ?? 'Entrée du journal d’audit.'} />

      <div className="mb-4">
        <Link href="/admin/audit-logs" className="text-xs text-zinc-400 hover:text-orange-300">
          ← Retour au journal d&apos;audit
        </Link>
      </div>

      <Panel>
        <ul className="divide-y divide-white/5 text-sm">
          <li className="flex flex-col gap-1 px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
            <span className="text-zinc-500">Horodatage</span>
            <span className="font-mono text-xs text-zinc-200">{frDateTimeFull(log.createdAt)}</span>
          </li>
          <li className="flex flex-col gap-1 px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
            <span className="text-zinc-500">Action</span>
            <span className="flex flex-wrap items-center gap-2">
              <Badge tone="info">{labelForAction(log.action)}</Badge>
              <code className="font-mono text-[10px] text-zinc-600">{log.action}</code>
            </span>
          </li>
          <li className="flex flex-col gap-1 px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
            <span className="text-zinc-500">Utilisateur</span>
            {user ? (
              <Link href={`/admin/users/${user.id}`} className="text-zinc-200 hover:text-orange-300">
                {user.email}
                {user.name && <span className="ml-1.5 text-xs text-zinc-500">({user.name})</span>}
              </Link>
            ) : (
              <span className="text-zinc-600">— (système ou compte supprimé)</span>
            )}
          </li>
          {(log.action === 'email.sent' || log.action === 'email.failed' || log.action === 'email.queued_dlq') &&
            (hasEmailPreview(log.metadata) || hasSampleEmailPreview(getEmailPreviewEmailType(log.metadata))) && (
              <li className="flex flex-col gap-1 px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
                <span className="text-zinc-500">Contenu de l&apos;email</span>
                <Link href={`/admin/audit-logs/${log.id}/email`} className="text-orange-300 hover:text-orange-200">
                  {hasEmailPreview(log.metadata) ? 'Ouvrir l’aperçu →' : 'Ouvrir l’aperçu générique →'}
                </Link>
              </li>
            )}
        </ul>
      </Panel>

      <div className="mt-4">
        <Panel>
          <details>
          <summary className="min-h-11 cursor-pointer px-5 py-4 text-sm font-semibold text-zinc-100">
            Métadonnées
          </summary>
          <div className="px-5">
            <InfoTip label={help('explanation')} text={help('auditMetadata')} />
          </div>
          <div className="sr-only">
            <h2 className="text-sm font-semibold text-zinc-100">
              Métadonnées
              <span className="ml-2 text-xs font-normal text-zinc-500">tokens et secrets masqués</span>
            </h2>
          </div>
          {log.metadata ? (
            <pre className="whitespace-pre-wrap break-all px-5 py-4 font-mono text-[11px] leading-relaxed text-zinc-400">
              {stringifyMetadata(sanitizeMetadataForDisplay(log.metadata))}
            </pre>
          ) : (
            <p className="px-5 py-4 text-xs text-zinc-600">Aucune métadonnée sur cette entrée.</p>
          )}
          </details>
        </Panel>
      </div>
    </>
  );
}
