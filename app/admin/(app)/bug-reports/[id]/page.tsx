import { getTranslations } from 'next-intl/server';
import { InfoTip } from '@/app/admin/_components/InfoTip';
import { requireAdminPage } from '@/lib/admin-page-guard';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Prisma } from '@/lib/generated/prisma/client';
import { STATUS_LABELS, SEVERITY_LABELS, statusTone, severityTone } from '@/app/admin/_components/bugReportLabels';
import { Field } from '@/app/admin/_components/recordFormat';
import { ChevronLeft, ExternalLink } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { Badge, PageHeader, Panel } from '@/app/admin/_components/ui';
import { formatAdminDate } from '@/lib/admin/format';
import { BugReportActions } from './BugReportActions';
import { BugReportSeenMarker } from './BugReportSeenMarker';

type Params = Promise<{ id: string }>;


const formatDate = (date: Date | null) => formatAdminDate(date, { withTzSuffix: true });

function TextBlock({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-white/5 bg-white/[0.02] p-4">
      <p className="mb-2 text-[10px] font-medium uppercase tracking-wider text-zinc-500">{title}</p>
      <div className="whitespace-pre-wrap break-words text-sm leading-6 text-zinc-200">{children || '-'}</div>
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
  // Page-level authorization: fail before any Prisma read (the (app)
  // layout redirect renders in parallel and does not stop these queries).
  await requireAdminPage();
  const help = await getTranslations({ locale: 'en', namespace: 'adminOperationsHelp' });

  const { id } = await params;
  const report = await prisma.bugReport.findUnique({
    where: { id },
    include: {
      user: {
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
        Back to bug reports
      </Link>

      <PageHeader
        title={report.title}
        description={`${reference}, reported on ${formatDate(report.createdAt)}`}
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
            <h2 className="mb-4 text-sm font-semibold text-zinc-100">What the customer wrote</h2>
            <div className="space-y-3">
              <TextBlock title="Description">{report.description}</TextBlock>
              <TextBlock title="Steps to reproduce">{report.stepsToReproduce}</TextBlock>
              <div className="grid gap-3 md:grid-cols-2">
                <TextBlock title="Expected result">{report.expectedBehavior}</TextBlock>
                <TextBlock title="Actual result">{report.actualBehavior}</TextBlock>
              </div>
            </div>
          </Panel>

          <Panel className="px-5 py-2">
            <details>
            <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold text-zinc-100">Technical context</summary>
            <InfoTip label={help('explanation')} text={help('bugTechnical')} />
            <div className="grid gap-4 md:grid-cols-2">
              <Field
                label="Page"
                value={report.pageUrl ? (
                  // Anyone can send any address: the link shows the one it opens.
                  <a href={report.pageUrl} target="_blank" rel="noreferrer" className="inline-flex max-w-full items-center gap-1 break-all text-orange-300 hover:text-orange-200">
                    {report.pageUrl}
                    <ExternalLink aria-hidden="true" className="h-3 w-3 shrink-0" />
                  </a>
                ) : report.pathname}
              />
              <Field label="Context included" value={report.contextIncluded ? 'yes' : 'no'} />
              <Field label="Attachments" value="not accepted by the API" />
              <Field label="Language" value={report.locale} />
              <Field label="Theme" value={report.colorScheme} />
              <Field label="Window size" value={report.viewportWidth && report.viewportHeight ? `${report.viewportWidth} × ${report.viewportHeight}` : null} />
              <Field label="Time zone" value={report.timezone} />
              <Field label="Browser" value={report.userAgent} />
              <Field label="App version" value={report.appVersion} />
              <Field label="Sentry event" value={report.sentryEventId} />
              <Field label="Plan at that moment" value={[report.planSnapshot, report.subscriptionStatusSnapshot].filter(Boolean).join(' · ')} />
            </div>

            <div className="mt-4">
              <p className="mb-1 text-[10px] uppercase tracking-wider text-zinc-500">Metadata</p>
              <pre className="max-h-56 overflow-auto whitespace-pre-wrap break-all rounded-xl border border-white/5 bg-zinc-950/60 p-3 text-[11px] leading-5 text-zinc-400">
                {formatMetadata(report.metadata)}
              </pre>
            </div>
            </details>
          </Panel>
        </div>

        <div className="space-y-4">
          <Panel className="p-5">
            <h2 className="mb-4 text-sm font-semibold text-zinc-100">Triage <InfoTip label={help('explanation')} text={help('bugStatus') + ' ' + help('bugSeverity')} /></h2>
            <BugReportActions
              reportId={report.id}
              initialStatus={report.status}
              initialSeverity={report.severity}
              initialAdminNote={report.adminNote ?? ''}
            />
          </Panel>

          <Panel className="p-5">
            <h2 className="mb-4 text-sm font-semibold text-zinc-100">User</h2>
            <div className="space-y-4">
              <Field
                label="Account"
                value={report.userId ? (
                  <Link href={`/admin/users/${report.userId}`} className="text-orange-300 hover:text-orange-200">
                    {report.emailSnapshot}
                  </Link>
                ) : (
                  `${report.emailSnapshot} (no account)`
                )}
              />
              <Field label="Name in the report" value={report.nameSnapshot} />
              <Field label="Name today" value={report.user ? report.user.name : null} />
              <Field label="Language today" value={report.user?.locale} />
              <Field label="Plan today" value={report.user ? [report.user.subscription?.plan, report.user.subscription?.status].filter(Boolean).join(' · ') : null} />
            </div>
          </Panel>

          <Panel className="p-5">
            <h2 className="mb-4 text-sm font-semibold text-zinc-100">Timeline <InfoTip label={help('explanation')} text={help('bugCycle')} /></h2>
            <div className="grid gap-4">
              <Field label="Created" value={formatDate(report.createdAt)} />
              <Field label="Triaged" value={formatDate(report.triagedAt)} />
              <Field label="Resolved" value={formatDate(report.resolvedAt)} />
              <Field label="Last change" value={formatDate(report.updatedAt)} />
            </div>
          </Panel>
        </div>
      </div>
    </>
  );
}
