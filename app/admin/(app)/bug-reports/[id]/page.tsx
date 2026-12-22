import type { ReactNode } from 'react';
import { getTranslations } from 'next-intl/server';
import { InfoTip } from '@/app/admin/_components/InfoTip';
import { requireAdminPage } from '@/lib/admin-page-guard';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { STATUS_LABELS, SEVERITY_LABELS, statusTone, severityTone } from '@/lib/bug-report-labels';
import { languageLabel, planLabel } from '@/lib/admin/user-labels';
import { Field } from '@/app/admin/_components/recordFormat';
import { ExternalLink } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { BackLink, Badge, PageHeader, Panel } from '@/app/admin/_components/ui';
import { formatAdminDate } from '@/lib/admin/format';
import { RETENTION_DAYS } from '@/lib/retention';
import { BugReportActions } from './BugReportActions';
import { BugReportSeenMarker } from './BugReportSeenMarker';

type Params = Promise<{ id: string }>;

function TextBlock({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-white/5 bg-white/[0.02] p-4">
      <p className="mb-2 text-[10px] font-medium uppercase tracking-wider text-zinc-500">{title}</p>
      <div className="whitespace-pre-wrap break-words text-sm leading-6 text-zinc-200">{children || '-'}</div>
    </div>
  );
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
  const context = ([
    ['Page', report.pageUrl ? (
      // Anyone can send any address: the link shows the one it opens.
      <a key="page" href={report.pageUrl} target="_blank" rel="noreferrer" className="inline-flex max-w-full items-center gap-1 break-all text-orange-300 hover:text-orange-200">
        {report.pageUrl}
        <ExternalLink aria-hidden="true" className="h-3 w-3 shrink-0" />
      </a>
    ) : report.pathname],
    ['Browser', report.userAgent],
    ['Window size', report.viewportWidth && report.viewportHeight ? `${report.viewportWidth} × ${report.viewportHeight}` : null],
    ['Theme', report.colorScheme],
    ['Language', languageLabel(report.locale)],
    ['Time zone', report.timezone],
    ['Plan at that moment', planLabel(report.planSnapshot, report.subscriptionStatusSnapshot)],
    ['App version', report.appVersion],
  ] satisfies Array<[string, ReactNode]>).filter(([, value]) => value);

  return (
    <>
      <BugReportSeenMarker reportId={report.id} alreadySeen={!!report.adminSeenAt} />

      <BackLink href="/admin/bug-reports">Back to bug reports</BackLink>
      <PageHeader
        title={report.title}
        description={`${reference}, reported on ${formatAdminDate(report.createdAt)}`}
        action={
          <div className="flex items-center gap-2">
            <Badge tone={statusTone(report.status)}>{STATUS_LABELS[report.status]}</Badge>
            <Badge tone={severityTone(report.severity)}>{SEVERITY_LABELS[report.severity]}</Badge>
          </div>
        }
      />

      {/* On a phone the triage comes right after the message; on a computer it
          stands beside the whole report. */}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px] lg:grid-rows-[auto_1fr]">
        <Panel className="p-5">
          <h2 className="mb-4 text-sm font-semibold text-zinc-100">What the customer wrote</h2>
          <div className="space-y-3">
            <TextBlock title="Description">{report.description}</TextBlock>
            {report.stepsToReproduce && <TextBlock title="Steps to reproduce">{report.stepsToReproduce}</TextBlock>}
            {(report.expectedBehavior || report.actualBehavior) && (
              <div className="grid gap-3 md:grid-cols-2">
                <TextBlock title="Expected result">{report.expectedBehavior}</TextBlock>
                <TextBlock title="Actual result">{report.actualBehavior}</TextBlock>
              </div>
            )}
          </div>
        </Panel>

        <Panel className="p-5 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-start">
          <h2 className="mb-4 text-sm font-semibold text-zinc-100">Triage <InfoTip label="Explanation: triage" text={<><span className="block">{help('bugStatus')}</span><span className="mt-2 block">{help('bugSeverity')}</span></>} /></h2>
          <BugReportActions
            reportId={report.id}
            initialStatus={report.status}
            initialSeverity={report.severity}
            initialAdminNote={report.adminNote ?? ''}
          />
        </Panel>

        <div className="space-y-4">
          <Panel className="p-5">
            <h2 className="mb-4 text-sm font-semibold text-zinc-100">Technical context <InfoTip label="Explanation: technical context" text={help('bugTechnical')} /></h2>
            {report.contextIncluded ? (
              <div className="grid gap-4 md:grid-cols-2">
                {context.map(([label, value]) => <Field key={label} label={label} value={value} />)}
              </div>
            ) : (
              <p className="text-sm text-zinc-400">The customer chose to send the message only.</p>
            )}
          </Panel>

          <div className="grid gap-4 md:grid-cols-2">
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
                {report.nameSnapshot && <Field label="Name" value={report.nameSnapshot} />}
                {report.user && <Field label="Language today" value={languageLabel(report.user.locale)} />}
                {report.user && <Field label="Plan today" value={planLabel(report.user.subscription?.plan, report.user.subscription?.status) ?? 'none'} />}
              </div>
            </Panel>

            <Panel className="p-5">
              <h2 className="mb-4 text-sm font-semibold text-zinc-100">Timeline <InfoTip label="Explanation: timeline" text={help('bugCycle', { days: RETENTION_DAYS.closedReport })} /></h2>
              <div className="grid gap-4">
                <Field label="Created" value={formatAdminDate(report.createdAt)} />
                {report.adminSeenAt && <Field label="First opened" value={formatAdminDate(report.adminSeenAt)} />}
                {report.triagedAt && <Field label="Triaged" value={formatAdminDate(report.triagedAt)} />}
                {report.resolvedAt && <Field label="Resolved" value={formatAdminDate(report.resolvedAt)} />}
              </div>
            </Panel>
          </div>
        </div>
      </div>
    </>
  );
}
