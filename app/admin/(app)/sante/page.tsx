import { STREAK_OFFER_TRIAL_DAYS } from '@/lib/streak-offer';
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
import { logger } from '@/lib/logger';
import {
  HOME_ICON_ADOPTION_WINDOW_DAYS,
  HOME_ICON_HEALTH_WINDOW_DAYS,
  homeIconAdoption,
  homeIconHealth,
} from './home-icon-health';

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
// The ad channels (Meta / Google spend vs first-party signups) already have
// their own comparison on /admin/pubs — this page links to it rather than
// duplicating a second, divergent answer.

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
    stripeDlqCount,
    stripeDlqOldest,
    tiktokPending,
    lastEmailSent,
    emailsSent7d,
    lastEmailFailed,
    emailsFailed7d,
    lastStripeWebhook,
    stripeWebhooks7d,
    lastResendWebhook,
    resendWebhooks7d,
    lastSignup,
    signups7d,
    lastCalculation,
    calculations7d,
  ] = await Promise.all([
    Promise.all([getCronHealth(now), getTranslations({ locale: 'fr', namespace: 'adminConversion.crons' })]).then(([rows, t]) =>
      rows.map((row) => row.translationKey ? { ...row, label: t(row.translationKey, { days: STREAK_OFFER_TRIAL_DAYS }), cadence: t(row.cadenceTranslationKey ?? 'daily') } : row),
    ),
    prisma.emailDeadLetter.count(),
    prisma.emailDeadLetter.findFirst({ orderBy: { createdAt: 'asc' }, select: { createdAt: true } }),
    prisma.stripeCancellationDeadLetter.count(),
    prisma.stripeCancellationDeadLetter.findFirst({ orderBy: { createdAt: 'asc' }, select: { createdAt: true } }),
    prisma.tikTokEventDelivery.count({ where: { authorizedAt: { not: null } } }),
    prisma.auditLog.findFirst({ where: { action: 'email.sent' }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } }),
    prisma.auditLog.count({ where: { action: 'email.sent', createdAt: { gte: since } } }),
    prisma.auditLog.findFirst({ where: { action: { in: ['email.failed', 'email.queued_dlq'] } }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } }),
    prisma.auditLog.count({ where: { action: { in: ['email.failed', 'email.queued_dlq'] }, createdAt: { gte: since } } }),
    prisma.stripeWebhookEvent.findFirst({ orderBy: { processedAt: 'desc' }, select: { processedAt: true } }),
    prisma.stripeWebhookEvent.count({ where: { processedAt: { gte: since } } }),
    prisma.resendWebhookEvent.findFirst({ orderBy: { processedAt: 'desc' }, select: { processedAt: true } }),
    prisma.resendWebhookEvent.count({ where: { processedAt: { gte: since } } }),
    // Same scope as /admin and /admin/pubs: counting WITHOUT the statistics
    // exclusion made this page contradict the two others by a handful of
    // signups (review 28/08).
    prisma.user.findFirst({ where: COUNTED_USER, orderBy: { createdAt: 'desc' }, select: { createdAt: true } }),
    prisma.user.count({ where: { createdAt: { gte: since }, ...COUNTED_USER } }),
    prisma.calculationEvent.findFirst({ orderBy: { createdAt: 'desc' }, select: { createdAt: true } }),
    prisma.calculationEvent.count({ where: { createdAt: { gte: since } } }),
  ]);

  // « Product sur l'écran d'accueil »: does an icon still open the space,
  // on each phone? Read after the block above, its reads one after the other.
  // A failed read is logged and shows dashes: the tile never takes the page
  // that watches every other channel down with it.
  const homeIcon = await homeIconHealth(now).catch((error: unknown) => {
    logger.error('HOME_ICON:health', 'Could not read the home-screen icon health', error instanceof Error ? error : new Error(String(error)));
    return null;
  });
  // The adoption on the accounts created lately (17/11), read after the
  // tile, same rule on failure.
  const adoption = await homeIconAdoption(now).catch((error: unknown) => {
    logger.error('HOME_ICON:adoption', 'Could not read the home-screen icon adoption', error instanceof Error ? error : new Error(String(error)));
    return null;
  });
  const homeIconText = await getTranslations({ locale: 'fr', namespace: 'homeIcon.admin' });
  // The guide's own button words, never typed twice.
  const homeIconGuideText = await getTranslations({ locale: 'fr', namespace: 'homeIcon.guide' });
  const homeIconDate = (value: Date | null | undefined) => value
    ? <span title={frDateTimeFull(value)}>{formatRelative(value)}</span>
    : <span className="text-zinc-500">{homeIcon ? homeIconText('never') : '—'}</span>;
  const homeIconCount = (value: number | undefined) => value ?? '—';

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

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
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
        <StatCard
          label="Résiliations Stripe en file"
          value={stripeDlqCount}
          hint={
            stripeDlqOldest
              ? `Le plus ancien attend depuis ${formatRelative(stripeDlqOldest.createdAt)}`
              : 'Aucune résiliation en attente'
          }
          info="Une résiliation d'abonnement que Stripe a refusée au moment de l'effacement du compte. Tant que la ligne est là, le client peut continuer d'être débité alors que son compte n'existe plus — c'est la file la plus coûteuse de la page."
        />
        <StatCard
          label="Conversions TikTok en attente"
          value={tiktokPending}
          hint={tiktokPending ? `${tiktokPending.toLocaleString('fr-FR')} à renvoyer` : 'Rien en attente de renvoi'}
          info={`Achats autorisés à être remontés à TikTok mais pas encore acceptés par leur API. Un chiffre qui ne redescend jamais signifie que la remontée échoue à chaque tentative — exactement ce qui est arrivé à Google Ads.${tiktokPending ? ' Le renvoi passe par la tâche quotidienne.' : ''}`}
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
              text={
                <>
                  <span className="block">
                    Chaque ligne est un flux qui doit produire quelque chose en continu. La date du dernier signal est ce qui compte : un canal coupé garde des chiffres flatteurs sur 7 jours pendant un jour ou deux, mais sa date, elle, se fige tout de suite.
                  </span>
                  <span className="mt-2 block">
                    Les régies publicitaires (dépense Meta et Google face aux inscrits de notre base) ont leur
                    propre comparaison sur{' '}
                    <Link href="/admin/pubs" className="underline">
                      Pubs
                    </Link>
                    .
                  </span>
                </>
              }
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
                name="Webhooks Stripe"
                explanation="Événements Stripe reçus et traités (paiements, résiliations, factures). Un silence prolongé alors qu'il y a des abonnements actifs signifie que Stripe n'arrive plus à nous joindre : les paiements passent chez eux, mais notre base ne le sait plus."
                volume={`${stripeWebhooks7d} reçus`}
                lastAt={lastStripeWebhook?.processedAt ?? null}
                staleAfterDays={14}
              />
              <ChannelRow
                now={now}
                name="Webhooks Resend"
                explanation="Retours du fournisseur d'e-mails (rebonds, plaintes). S'ils s'arrêtent, la liste de suppression cesse d'être alimentée et on continue d'écrire à des adresses mortes — ce qui dégrade la réputation d'envoi de tout le domaine."
                volume={`${resendWebhooks7d} reçus`}
                lastAt={lastResendWebhook?.processedAt ?? null}
                staleAfterDays={30}
              />
              <ChannelRow
                now={now}
                name="Inscriptions"
                explanation="Comptes réellement créés dans notre base — le chiffre de référence auquel comparer ce que chaque régie publicitaire prétend avoir vu. C'est l'écart entre les deux qui a révélé le trou Google Ads."
                volume={`${signups7d} inscrits`}
                lastAt={lastSignup?.createdAt ?? null}
                staleAfterDays={7}
              />
              <ChannelRow
                now={now}
                name="Calculs de ration"
                explanation="Le geste d'entrée du produit. S'il se tarit alors que la publicité tourne, le problème est en amont de l'inscription : la page de résultat, le mur, ou le calculateur lui-même."
                volume={`${calculations7d} calculs`}
                lastAt={lastCalculation?.createdAt ?? null}
                staleAfterDays={3}
              />
            </tbody>
          </table>
        </TableScroll>
      </Panel>

      {/* « Product sur l'écran d'accueil »: two dates (the last opening
          that worked, per phone) and three counts over the window. One
          column on a phone, never a row to swipe. */}
      <Panel className="mt-6">
        <div className="border-b border-white/5 px-4 py-3">
          <h2 className="text-sm font-semibold text-zinc-100">{homeIconText('healthTitle')}</h2>
        </div>
        <dl className="grid grid-cols-1 gap-x-6 gap-y-4 px-4 py-4 sm:grid-cols-2 lg:grid-cols-5">
          {[
            { key: 'healthLastIos', value: homeIconDate(homeIcon?.lastIosAt) },
            { key: 'healthLastAndroid', value: homeIconDate(homeIcon?.lastAndroidAt) },
            { key: 'healthFirst7d', value: homeIconCount(homeIcon?.firstOpened) },
            { key: 'healthFirstFailed7d', value: homeIconCount(homeIcon?.firstFailed) },
            { key: 'healthExpired7d', value: homeIconCount(homeIcon?.expired) },
          ].map((item) => (
            <div key={item.key} className="min-w-0">
              <dt className="text-xs text-zinc-500 [overflow-wrap:anywhere]">{homeIconText(item.key, { days: HOME_ICON_HEALTH_WINDOW_DAYS })}</dt>
              <dd className="mt-1 text-sm font-semibold tabular-nums text-zinc-100">{item.value}</dd>
            </div>
          ))}
        </dl>
        {/* Adoption on the accounts created over 30 days: same grid, one
            column on a phone. */}
        <div className="border-t border-white/5 px-4 pt-3">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-400">
            {homeIconText('adoptionTitle', { days: HOME_ICON_ADOPTION_WINDOW_DAYS })}
          </h3>
        </div>
        <dl className="grid grid-cols-1 gap-x-6 gap-y-4 px-4 py-4 sm:grid-cols-2 lg:grid-cols-3" data-home-icon-adoption="">
          {[
            { label: homeIconText('adoptionCreated'), value: homeIconCount(adoption?.created) },
            { label: homeIconText('adoptionSawScreen'), value: homeIconCount(adoption?.sawScreen) },
            { label: homeIconText('adoptionLater', { later: homeIconGuideText('later') }), value: homeIconCount(adoption?.later) },
            { label: homeIconText('adoptionDone', { done: homeIconGuideText('done') }), value: homeIconCount(adoption?.done) },
            { label: homeIconText('adoptionInstalled'), value: homeIconCount(adoption?.installed) },
            {
              label: homeIconText('adoptionOpened'),
              value: adoption
                ? `${adoption.opened}${adoption.openedPercent === null ? '' : ` (${adoption.openedPercent} %)`}`
                : '—',
            },
            { label: homeIconText('adoptionPush'), value: homeIconCount(adoption?.iconPush) },
          ].map((item) => (
            <div key={item.label} className="min-w-0">
              <dt className="text-xs text-zinc-500 [overflow-wrap:anywhere]">{item.label}</dt>
              <dd className="mt-1 text-sm font-semibold tabular-nums text-zinc-100">{item.value}</dd>
            </div>
          ))}
        </dl>
      </Panel>
    </>
  );
}
