import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BugReportSeverity, BugReportStatus, Prisma } from '@/lib/generated/prisma/client';
import { ChevronLeft, ExternalLink } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { Badge, PageHeader, Panel } from '@/app/admin/_components/ui';
import { formatAdminDate } from '@/lib/admin/format';
import { BugReportActions } from './BugReportActions';
import { BugReportSeenMarker } from './BugReportSeenMarker';

type Params = Promise<{ id: string }>;

const STATUS_LABELS: Record<BugReportStatus, string> = {
  new: 'nouveau',
  triaged: 'trié',
  in_progress: 'en cours',
  waiting_user: 'attente user',
  fixed: 'corrigé',
  duplicate: 'doublon',
  closed: 'fermé',
};

const SEVERITY_LABELS: Record<BugReportSeverity, string> = {
  low: 'mineur',
  medium: 'gênant',
  high: 'important',
  critical: 'bloquant',
};

function statusTone(status: BugReportStatus): 'danger' | 'info' | 'success' | 'warning' | 'neutral' {
  if (status === 'new' || status === 'waiting_user') return 'warning';
  if (status === 'in_progress' || status === 'triaged') return 'info';
  if (status === 'fixed') return 'success';
  return 'neutral';
}

function severityTone(severity: BugReportSeverity): 'danger' | 'info' | 'success' | 'warning' | 'neutral' {
  if (severity === 'critical') return 'danger';
  if (severity === 'high') return 'warning';
  if (severity === 'medium') return 'info';
  return 'neutral';
}

const formatDate = (date: Date | null) => formatAdminDate(date, { withTzSuffix: true });

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="mb-1 text-[10px] uppercase tracking-wider text-zinc-500">{label}</p>
      <div className="break-words text-sm text-zinc-200">{value || <span className="text-zinc-600">-</span>}</div>
    </div>
  );
}

function TextBlock({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-white/5 bg-white/[0.02] p-4">
      <p className="mb-2 text-[10px] font-medium uppercase tracking-wider text-zinc-500">{title}</p>
      <div className="whitespace-pre-wrap text-sm leading-6 text-zinc-200">{children || '-'}</div>
    </div>
  );
}

function formatMetadata(metadata: Prisma.JsonValue | null): string {
  if (!metadata) return '-';
  return JSON.stringify(metadata, null, 2);
}

export default async function AdminBugReportDetailPage({
  params,
}: {
  params: Params;
}) {
  const { id } = await params;
  const report = await prisma.bugReport.findUnique({
    where: { id },
    include: {
      user: {
        select: {
          id: true,
          email: true,
          name: true,
          companyName: true,
          locale: true,
          subscription: {
            select: {
              plan: true,
              status: true,
            },
          },
        },
      },
    },
  });

  if (!report) {
    notFound();
  }

  const reference = `BUG-${report.id.slice(0, 8).toUpperCase()}`;

  return (
    <>
      <BugReportSeenMarker reportId={report.id} alreadySeen={!!report.adminSeenAt} />

      <Link href="/admin/bug-reports" className="mb-6 inline-flex items-center gap-2 text-sm text-zinc-400 hover:text-zinc-100">
        <ChevronLeft aria-hidden="true" className="h-4 w-4" />
        Retour aux bugs
      </Link>

      <PageHeader
        title={report.title}
        description={`${reference} · signalé le ${formatDate(report.createdAt)}`}
        action={
          <div className="flex items-center gap-2">
            <Badge tone={statusTone(report.status)}>{STATUS_LABELS[report.status]}</Badge>
            <Badge tone={severityTone(report.severity)}>{SEVERITY_LABELS[report.severity]}</Badge>
          </div>
        }
      />

      <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
        <div className="space-y-4">
          <Panel className="p-5">
            <h2 className="mb-4 text-sm font-semibold text-zinc-100">Signalement utilisateur</h2>
            <div className="space-y-3">
              <TextBlock title="Description">{report.description}</TextBlock>
              <TextBlock title="Étapes pour reproduire">{report.stepsToReproduce}</TextBlock>
              <div className="grid gap-3 md:grid-cols-2">
                <TextBlock title="Résultat attendu">{report.expectedBehavior}</TextBlock>
                <TextBlock title="Résultat observé">{report.actualBehavior}</TextBlock>
              </div>
            </div>
          </Panel>

          <Panel className="p-5">
            <h2 className="mb-4 text-sm font-semibold text-zinc-100">Contexte technique</h2>
            <div className="grid gap-4 md:grid-cols-2">
              <Field
                label="Page"
                value={report.pageUrl ? (
                  <a href={report.pageUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-orange-300 hover:text-orange-200">
                    {report.pathname ?? report.pageUrl}
                    <ExternalLink aria-hidden="true" className="h-3 w-3" />
                  </a>
                ) : report.pathname}
              />
              <Field label="Contexte inclus" value={report.contextIncluded ? 'oui' : 'non'} />
              <Field label="Pièces jointes" value="non acceptées par l'API" />
              <Field label="Langue" value={report.locale} />
              <Field label="Thème" value={report.colorScheme} />
              <Field label="Viewport" value={report.viewportWidth && report.viewportHeight ? `${report.viewportWidth} × ${report.viewportHeight}` : null} />
              <Field label="Fuseau horaire" value={report.timezone} />
              <Field label="Navigateur" value={report.userAgent} />
              <Field label="Version app" value={report.appVersion} />
              <Field label="Sentry event" value={report.sentryEventId} />
              <Field label="Plan snapshot" value={[report.planSnapshot, report.subscriptionStatusSnapshot].filter(Boolean).join(' · ')} />
            </div>

            <div className="mt-4">
              <p className="mb-1 text-[10px] uppercase tracking-wider text-zinc-500">Métadonnées</p>
              <pre className="max-h-56 overflow-auto rounded-xl border border-white/5 bg-zinc-950/60 p-3 text-[11px] leading-5 text-zinc-400">
                {formatMetadata(report.metadata)}
              </pre>
            </div>
          </Panel>
        </div>

        <div className="space-y-4">
          <Panel className="p-5">
            <h2 className="mb-4 text-sm font-semibold text-zinc-100">Triage</h2>
            <BugReportActions
              reportId={report.id}
              initialStatus={report.status}
              initialSeverity={report.severity}
              initialAdminNote={report.adminNote ?? ''}
            />
          </Panel>

          <Panel className="p-5">
            <h2 className="mb-4 text-sm font-semibold text-zinc-100">Utilisateur</h2>
            <div className="space-y-4">
              <Field
                label="Compte"
                value={report.userId ? (
                  <Link href={`/admin/users/${report.userId}`} className="text-orange-300 hover:text-orange-200">
                    {report.emailSnapshot}
                  </Link>
                ) : (
                  `${report.emailSnapshot} · visiteur public`
                )}
              />
              <Field label="Nom snapshot" value={report.nameSnapshot} />
              <Field label="Société snapshot" value={report.companyNameSnapshot} />
              <Field label="Compte actuel" value={report.user ? [report.user.name, report.user.companyName].filter(Boolean).join(' · ') : null} />
              <Field label="Locale actuelle" value={report.user?.locale} />
              <Field label="Abonnement actuel" value={report.user ? [report.user.subscription?.plan, report.user.subscription?.status].filter(Boolean).join(' · ') : null} />
            </div>
          </Panel>

          <Panel className="p-5">
            <h2 className="mb-4 text-sm font-semibold text-zinc-100">Cycle</h2>
            <div className="grid gap-4">
              <Field label="Créé le" value={formatDate(report.createdAt)} />
              <Field label="Trié le" value={formatDate(report.triagedAt)} />
              <Field label="Résolu le" value={formatDate(report.resolvedAt)} />
              <Field label="Mis à jour le" value={formatDate(report.updatedAt)} />
            </div>
          </Panel>
        </div>
      </div>
    </>
  );
}
