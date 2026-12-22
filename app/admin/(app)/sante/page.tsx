import { useTranslations } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import { requireAdminPage } from '@/lib/admin-page-guard';
import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { PageHeader, Panel, StatCard, Badge, TableScroll } from '@/app/admin/_components/ui';
import { InfoTip } from '@/app/admin/_components/InfoTip';
import { frDateTimeFull, formatRelative } from '@/app/admin/_components/format';
import { getCronHealth, type CronHealthStatus } from '@/lib/admin/cron-health';
import { COUNTED_USER } from '@/lib/admin/stats-scope';

// "Un canal mort se voit en un coup d'œil, sans lire un log."
//
// This screen exists because of the Google Ads hole (08/08→25/08/2026): the
// "Inscription" conversion was refused by Google on EVERY call for 17 days
// while people kept signing up. Nothing was broken enough to crash, so nothing
// showed. The lesson was not "log it better" — the failure WAS logged, at a
// level nobody reads. The lesson is that a channel has to be watched by
// something that counts, and compared against a number we own.
//
// So every panel here answers one question: WHEN did this last work? A date
// that stops advancing is the signal. No log reading, no Sentry search.
//
// The product's page also watches the payment and mail webhooks, the ad
// conversions and two more queues; the extract keeps the jobs, the e-mails and
// the sign-ups.

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Santé — Admin' };

const STATUS_TONE: Record<CronHealthStatus, 'success' | 'warning' | 'danger' | 'neutral'> = {
  ok: 'success',
  failing: 'warning',
  late: 'danger',
  never: 'danger',
  off: 'neutral',
};

const STATUS_LABEL: Record<CronHealthStatus, string> = {
  ok: 'OK',
  failing: 'Échecs',
  late: 'En panne',
  never: 'Jamais vue',
  off: 'Désactivée',
};

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

function ageInDays(date: Date | null, now: Date): number | null {
  if (!date) return null;
  return Math.floor((now.getTime() - date.getTime()) / (24 * 60 * 60 * 1000));
}

/** A channel row: what it is, when it last produced something, how much lately. */
function ChannelRow({
  name,
  explanation,
  lastAt,
  volume,
  now,
  staleAfterDays,
  silenceIsGood = false,
}: {
  name: string;
  explanation: string;
  lastAt: Date | null;
  volume: string;
  now: Date;
  staleAfterDays: number;
  /** Channels whose signal is BAD news (failures): silence is the good state
   *  and a recent event is the alarm. Without it the failure row went GREEN
   *  precisely when emails were failing (review 28/08). */
  silenceIsGood?: boolean;
}) {
  const help = useTranslations('adminControlHelp');
  const days = ageInDays(lastAt, now);
  // "Never" is only alarming for a channel that should have fired by now; a
  // brand-new queue that has legitimately never been used reads as neutral.
  const tone = silenceIsGood
    ? days === null || days > staleAfterDays
      ? 'success'
      : 'danger'
    : days === null
      ? 'neutral'
      : days > staleAfterDays
        ? 'danger'
        : 'success';
  return (
    <tr className="border-t border-white/5">
      <td className="px-4 py-3">
        <p className="font-medium text-zinc-100">
          {name}
          <InfoTip text={<>{explanation}<span className="mt-3 block">{help('health.channelVolume')}</span><span className="mt-3 block">{help('health.channelState', { days: staleAfterDays })}</span></>} label={`Explication — ${name}`} />
        </p>
      </td>
      <td className="px-4 py-3 text-zinc-300">{volume}</td>
      <td className="px-4 py-3 text-zinc-400">
        {lastAt ? (
          <span title={frDateTimeFull(lastAt)}>{formatRelative(lastAt)}</span>
        ) : (
          <span className="text-zinc-500">jamais</span>
        )}
      </td>
      <td className="px-4 py-3">
        <Badge tone={tone}>
          {silenceIsGood
            ? days === null || days > staleAfterDays
              ? 'silencieux'
              : 'échecs récents'
            : days === null
              ? 'aucun signal'
              : days > staleAfterDays
                ? 'silencieux'
                : 'actif'}
        </Badge>
      </td>
    </tr>
  );
}

export default async function AdminHealthPage() {
  // Page-level authorization: fail before any Prisma read (the (app)
  // layout redirect renders in parallel and does not stop these queries).
  await requireAdminPage();
  const help = await getTranslations({ locale: 'fr', namespace: 'adminControlHelp' });
  const operationsHelp = await getTranslations({ locale: 'fr', namespace: 'adminOperationsHelp' });

  const now = new Date();
  const since = new Date(now.getTime() - SEVEN_DAYS_MS);

  const [
    crons,
    emailDlqCount,
    emailDlqOldest,
    lastEmailSent,
    emailsSent7d,
    lastEmailFailed,
    emailsFailed7d,
    lastSignup,
    signups7d,
  ] = await Promise.all([
    getCronHealth(now),
    prisma.emailDeadLetter.count(),
    prisma.emailDeadLetter.findFirst({ orderBy: { createdAt: 'asc' }, select: { createdAt: true } }),
    prisma.auditLog.findFirst({ where: { action: 'email.sent' }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } }),
    prisma.auditLog.count({ where: { action: 'email.sent', createdAt: { gte: since } } }),
    prisma.auditLog.findFirst({ where: { action: { in: ['email.failed', 'email.queued_dlq'] } }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } }),
    prisma.auditLog.count({ where: { action: { in: ['email.failed', 'email.queued_dlq'] }, createdAt: { gte: since } } }),
    // Same scope as every other admin figure: counting WITHOUT the statistics
    // exclusion made this page contradict two other screens by a handful of
    // signups (review 28/08).
    prisma.user.findFirst({ where: COUNTED_USER, orderBy: { createdAt: 'desc' }, select: { createdAt: true } }),
    prisma.user.count({ where: { createdAt: { gte: since }, ...COUNTED_USER } }),
  ]);

  const brokenCrons = crons.filter((c) => c.status === 'late' || c.status === 'never');
  const failingCrons = crons.filter((c) => c.status === 'failing');

  return (
    <>
      <PageHeader
        title="Santé"
        info={
          <>
            <span className="block">{help('health.summary')}</span>
            <span className="mt-2 block">
              La conversion Google Ads « Inscription » a été refusée à chaque appel pendant 17 jours pendant que des personnes s&apos;inscrivaient. L&apos;échec était bien attrapé et bien loggé — à un niveau que personne ne lit. Aucun log n&apos;aurait suffi : ce qui manquait, c&apos;était un endroit qui compte les passages et montre celui qui s&apos;arrête. C&apos;est cette page.
            </span>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <StatCard
          label="Tâches en panne"
          value={brokenCrons.length}
          hint={brokenCrons.length ? undefined : 'Toutes les tâches planifiées ont tourné à l’heure'}
          footer={brokenCrons.length > 0 ? <details className="admin-disclosure"><summary>{help('health.broken')}</summary><ul className="admin-disclosure-content space-y-2">{brokenCrons.map((cron) => <li key={cron.slug}>{cron.label}</li>)}</ul></details> : undefined}
          info="Une tâche est dite en panne quand elle n'a laissé AUCUNE trace depuis plus longtemps que sa tolérance (3 h pour une tâche horaire, 26 h pour une quotidienne, 8 jours pour une hebdomadaire). C'est le seul moyen de détecter une tâche qui ne tourne plus du tout : elle ne produit pas d'erreur, elle ne produit plus rien."
        />
        <StatCard
          label="E-mails en file de reprise"
          value={emailDlqCount}
          hint={
            emailDlqOldest
              ? `Le plus ancien attend depuis ${formatRelative(emailDlqOldest.createdAt)}`
              : 'Aucun e-mail en attente de reprise'
          }
          info={operationsHelp('emailDlqRetryHelp')}
        />
      </div>

      <Panel className="mt-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/5 px-4 py-3">
          <h2 className="text-sm font-semibold text-zinc-100">
            Tâches planifiées
            <InfoTip
              label="Explication — tâches planifiées"
              text="Chaque passage écrit une ligne dans le journal d'audit (compteurs et durée, aucune donnée personnelle). La colonne « dernier passage » est donc la vérité du terrain, pas la théorie du planning. Une tâche retirée du planning Vercel ne déclenche aucune erreur : elle arrête simplement de laisser des traces, et c'est ici que ça se voit."
            />
          </h2>
          <p className="text-xs text-zinc-500">{crons.length} tâches · fenêtre de 7 jours</p>
        </div>
        <TableScroll>
          <table className="w-full whitespace-nowrap text-left text-sm">
            <thead className="text-xs uppercase tracking-wider text-zinc-500">
              <tr>
                <th className="px-4 py-2 font-medium">Tâche</th>
                <th className="px-4 py-2 font-medium">Fréquence<InfoTip text={help('health.cronCadence')} /></th>
                <th className="px-4 py-2 font-medium">Dernier passage<InfoTip text={help('health.lastRun')} /></th>
                <th className="px-4 py-2 font-medium">Passages (7 j)<InfoTip text={help('health.cronRuns')} /></th>
                <th className="px-4 py-2 font-medium">État</th>
              </tr>
            </thead>
            <tbody>
              {crons.map((cron) => (
                <tr key={cron.slug} className="border-t border-white/5">
                  <td className="px-4 py-3">
                    <p className="font-medium text-zinc-100">{cron.label}</p>
                    <p className="text-xs text-zinc-500">{cron.slug}</p>
                  </td>
                  <td className="px-4 py-3 text-zinc-400">{cron.cadence}</td>
                  <td className="px-4 py-3 text-zinc-300">
                    {cron.lastRunAt ? (
                      <span title={frDateTimeFull(cron.lastRunAt)}>{formatRelative(cron.lastRunAt)}</span>
                    ) : (
                      <span className="text-zinc-500">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3 tabular-nums text-zinc-300">
                    {cron.unscheduled ? '—' : cron.runs7d}
                    {cron.failedRuns7d > 0 && (
                      <span className="ml-2 text-xs text-amber-400">{cron.failedRuns7d} avec échecs</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span className="inline-flex items-center"><Badge tone={STATUS_TONE[cron.status]}>{STATUS_LABEL[cron.status]}</Badge><InfoTip label={cron.label} text={<>{help('health.cronState')}<span className="mt-2 block">{cron.lastRunAt ? frDateTimeFull(cron.lastRunAt) : '—'}</span></>} /></span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableScroll>
        {failingCrons.length > 0 && (
          <p className="border-t border-white/5 px-4 py-3 text-xs text-amber-300">
            {failingCrons.length} tâche{failingCrons.length > 1 ? 's' : ''} a tourné mais avec des
            échecs sur son dernier passage — le détail est dans le{' '}
            <Link href="/admin/audit-logs?action=cron.run" className="underline">
              journal d’audit
            </Link>
            .
          </p>
        )}
      </Panel>

      <Panel className="mt-6">
        <div className="border-b border-white/5 px-4 py-3">
          <h2 className="text-sm font-semibold text-zinc-100">
            Canaux
            <InfoTip
              label="Explication — canaux"
              text="Chaque ligne est un flux qui doit produire quelque chose en continu. La date du dernier signal est ce qui compte : un canal coupé garde des chiffres flatteurs sur 7 jours pendant un jour ou deux, mais sa date, elle, se fige tout de suite."
            />
          </h2>
        </div>
        <TableScroll>
          <table className="w-full text-left text-sm">
            <thead className="text-xs uppercase tracking-wider text-zinc-500">
              <tr>
                <th className="px-4 py-2 font-medium">Canal</th>
                <th className="px-4 py-2 font-medium">Sur 7 jours<InfoTip text={help('health.channelVolume')} /></th>
                <th className="px-4 py-2 font-medium">Dernier signal<InfoTip text={help('health.channelLast')} /></th>
                <th className="px-4 py-2 font-medium">État</th>
              </tr>
            </thead>
            <tbody>
              <ChannelRow
                now={now}
                name="E-mails envoyés"
                explanation="Envois confirmés par le fournisseur, comptés depuis le journal d'audit. Si ce chiffre tombe à zéro alors que les tâches d'envoi tournent, c'est le fournisseur qui est en panne, pas le produit."
                volume={`${emailsSent7d} envoyés`}
                lastAt={lastEmailSent?.createdAt ?? null}
                staleAfterDays={2}
              />
              <ChannelRow
                now={now}
                name="E-mails en échec"
                explanation="Échecs définitifs et mises en file de reprise. Ici, un canal SILENCIEUX est une bonne nouvelle : c'est le seul de la page où l'absence de signal est le résultat souhaité."
                volume={`${emailsFailed7d} en échec`}
                lastAt={lastEmailFailed?.createdAt ?? null}
                staleAfterDays={2}
                silenceIsGood
              />
              <ChannelRow
                now={now}
                name="Inscriptions"
                explanation="Comptes réellement créés dans notre base — le chiffre de référence auquel comparer ce que chaque régie publicitaire prétend avoir vu. C'est l'écart entre les deux qui a révélé le trou Google Ads."
                volume={`${signups7d} inscrits`}
                lastAt={lastSignup?.createdAt ?? null}
                staleAfterDays={7}
              />
            </tbody>
          </table>
        </TableScroll>
      </Panel>

    </>
  );
}
