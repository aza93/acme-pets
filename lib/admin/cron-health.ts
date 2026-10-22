import { prisma } from '@/lib/prisma';
import { Prisma } from '@/lib/generated/prisma/client';

// The declared schedule, mirrored from vercel.json, and the freshness verdict
// that turns "this job left no trace" into a red line on /admin/sante.
//
// WHY A MIRROR AND NOT A vercel.json IMPORT. The page must keep working when
// the deployment bundle does not carry vercel.json, and — more importantly —
// a human-readable label and a tolerance are judgement calls that do not
// belong in a platform config file. `cron-health.test.ts` asserts this
// registry and vercel.json agree in BOTH directions, so a cron added to one
// and forgotten in the other fails the test suite instead of quietly never
// appearing on the health page.

// Tolerance before a silent job is called late. Deliberately generous — this
// screen answers "has it stopped?", not "was it punctual". Vercel schedules
// drift by minutes on the Hobby plan, and a single missed daily run is not
// worth a false alarm; two consecutive ones are.
const HOURLY_TOLERANCE_H = 3;
const DAILY_TOLERANCE_H = 26;
const WEEKLY_TOLERANCE_H = 24 * 8;
const MONTHLY_TOLERANCE_H = 24 * 33;

export interface CronDefinition {
  /** Folder name under app/api/crons — the slug written into the audit trace. */
  slug: string;
  /** What it does, in the founder's words. */
  label: string;
  translationKey?: string;
  cadenceTranslationKey?: string;
  /** Cron expression, identical to vercel.json. */
  schedule: string;
  /** Human reading of `schedule`. */
  cadence: string;
  /** Silence past this many hours = the job is considered stopped. */
  maxSilenceHours: number;
  /**
   * Deliberately absent from vercel.json. Such a job must never be reported as
   * broken — it is not scheduled, so of course it leaves no trace.
   */
  unscheduled?: true;
}

export const CRON_REGISTRY: readonly CronDefinition[] = [
  { slug: 'streak-offer', label: 'streak-offer', translationKey: 'streakOffer', cadenceTranslationKey: 'hourly', schedule: '0 * * * *', cadence: 'hourly', maxSilenceHours: HOURLY_TOLERANCE_H },
  { slug: 'referral-credits', label: 'referral-credits', translationKey: 'referralCredits', schedule: '30 3 * * *', cadence: 'daily', maxSilenceHours: DAILY_TOLERANCE_H },
  { slug: 'conversion-scores', label: 'conversion-scores', translationKey: 'conversionScores', schedule: '15 4 * * *', cadence: 'daily', maxSilenceHours: DAILY_TOLERANCE_H },
  { slug: 'meal-reminder', label: 'Rappel de repas', schedule: '0 * * * *', cadence: 'Toutes les heures', maxSilenceHours: HOURLY_TOLERANCE_H },
  { slug: 'meal-reminder-evening', label: 'Rappel du soir (décongélation)', schedule: '30 * * * *', cadence: 'Toutes les heures', maxSilenceHours: HOURLY_TOLERANCE_H },
  { slug: 'product-news', label: 'Nouveautés produit programmées', schedule: '0 * * * *', cadence: 'Toutes les heures', maxSilenceHours: HOURLY_TOLERANCE_H },
  { slug: 'email-campaigns', label: 'email-campaigns', translationKey: 'emailCampaigns', cadenceTranslationKey: 'quarterHourly', schedule: '*/15 * * * *', cadence: 'quarterHourly', maxSilenceHours: HOURLY_TOLERANCE_H },
  { slug: 'google-ads-events', label: 'Renvoi des conversions Google Ads', schedule: '15 * * * *', cadence: 'Toutes les heures', maxSilenceHours: HOURLY_TOLERANCE_H },
  { slug: 'tiktok-events', label: 'Renvoi des conversions TikTok', schedule: '30 2 * * *', cadence: 'Chaque jour', maxSilenceHours: DAILY_TOLERANCE_H },
  { slug: 'data-purge', label: 'Purge RGPD', schedule: '0 3 * * *', cadence: 'Chaque jour', maxSilenceHours: DAILY_TOLERANCE_H },
  { slug: 'stripe-cancellation-dlq', label: 'Reprise des résiliations Stripe', schedule: '15 3 * * *', cadence: 'Chaque jour', maxSilenceHours: DAILY_TOLERANCE_H },
  { slug: 'email-dlq', label: 'Reprise des e-mails en échec', schedule: '30 7 * * *', cadence: 'Chaque jour', maxSilenceHours: DAILY_TOLERANCE_H },
  // This sub-hourly job recovers a recipe or a guest
  // dossier that was PAID FOR and never delivered, so the wait is a customer's
  // wait. It runs empty almost every time — a run with 0 candidate is the
  // normal, healthy state, not a sign it is doing nothing. HOURLY tolerance:
  // a quarter-hourly job silent for 3 h has stopped, no doubt about it.
  { slug: 'purchase-delivery', label: 'Livraison des achats payés', schedule: '*/15 * * * *', cadence: 'Toutes les 15 min', maxSilenceHours: HOURLY_TOLERANCE_H },
  { slug: 'keepalive', label: 'Ping base de données', schedule: '0 6 * * *', cadence: 'Chaque jour', maxSilenceHours: DAILY_TOLERANCE_H },
  { slug: 'indexnow-blog', label: 'Indexation du blog', schedule: '0 7 * * *', cadence: 'Chaque jour', maxSilenceHours: DAILY_TOLERANCE_H },
  { slug: 'beta-transition', label: 'Sortie de bêta', schedule: '0 8 * * *', cadence: 'Chaque jour', maxSilenceHours: DAILY_TOLERANCE_H },
  { slug: 'trial-expiration-warnings', label: 'Fin d’essai — relances', schedule: '5 8 * * *', cadence: 'Chaque jour', maxSilenceHours: DAILY_TOLERANCE_H },
  { slug: 'beta-ending-warning', label: 'Fin de bêta — prévenance', schedule: '10 8 * * *', cadence: 'Chaque jour', maxSilenceHours: DAILY_TOLERANCE_H },
  { slug: 'comeback-reminders', label: 'Rappels « revenez plus tard »', schedule: '15 8 * * *', cadence: 'Chaque jour', maxSilenceHours: DAILY_TOLERANCE_H },
  { slug: 'win-back', label: 'Reconquête (essai perdu)', schedule: '20 8 * * *', cadence: 'Chaque jour', maxSilenceHours: DAILY_TOLERANCE_H },
  { slug: 'activation-reminder', label: 'Relance d’activation', schedule: '25 8 * * *', cadence: 'Chaque jour', maxSilenceHours: DAILY_TOLERANCE_H },
  { slug: 'win-back-paid', label: 'Reconquête (client parti)', schedule: '30 8 * * *', cadence: 'Chaque jour', maxSilenceHours: DAILY_TOLERANCE_H },
  { slug: 'verification-reminder', label: 'Relance de vérification e-mail', schedule: '35 8 * * *', cadence: 'Chaque jour', maxSilenceHours: DAILY_TOLERANCE_H },
  { slug: 'calculator-nurture', label: 'Kit de démarrage (calculateur)', schedule: '40 8 * * *', cadence: 'Chaque jour', maxSilenceHours: DAILY_TOLERANCE_H },
  { slug: 'trial-start-reminder', label: 'trial-start-reminder', translationKey: 'trialStartReminder', schedule: '45 9 * * *', cadence: 'daily', maxSilenceHours: DAILY_TOLERANCE_H },
  // Hourly on purpose: both of its e-mails are gated on the household's own
  // evening, so a daily run would serve one timezone and silence the others.
  { slug: 'first-batch-reminder', label: 'Fait maison — rappels', schedule: '45 * * * *', cadence: 'Toutes les heures', maxSilenceHours: HOURLY_TOLERANCE_H },
  // Hourly for the same reason: « dernier jour demain » of the gift week
  // leaves in the reader's own daytime (lib/gift-week-reminder).
  { slug: 'gift-week-reminder', label: 'Semaine offerte — dernier jour', schedule: '50 * * * *', cadence: 'Toutes les heures', maxSilenceHours: HOURLY_TOLERANCE_H },
  // Hourly too: the automatic week leaves at the first hour of the reader's
  // own daytime, 24 h after the address was verified (lib/gift-week-auto).
  { slug: 'gift-week-auto', label: 'Semaine offerte automatique', schedule: '20 * * * *', cadence: 'Toutes les heures', maxSilenceHours: HOURLY_TOLERANCE_H },
  // Hourly too: the weekly weigh-in reminder and the report of the
  // « Programme poids de forme » leave in the reader's own daytime.
  { slug: 'weight-program', label: 'Programme poids de forme — pesée et bilan', schedule: '55 * * * *', cadence: 'Toutes les heures', maxSilenceHours: HOURLY_TOLERANCE_H },
  // Hourly too: « Sa ration vous attend » leaves in the reader's own daytime,
  // J+1 and J+3 after the address of a locked bowl was verified.
  { slug: 'locked-bowl-reminder', label: 'Sa ration vous attend (gamelle verrouillée)', schedule: '35 * * * *', cadence: 'Toutes les heures', maxSilenceHours: HOURLY_TOLERANCE_H },
  // Hourly too: the test photo's J+1 and J+3 leave in the reader's own
  // daytime, after an address was left on a verdict 6-7 — and the next-day
  // « pas de photo sous la main » reminder rides the same run.
  { slug: 'test-photo-reminder', label: 'Test photo — relances J+1 et J+3, rappel photo', schedule: '40 * * * *', cadence: 'Toutes les heures', maxSilenceHours: HOURLY_TOLERANCE_H },
  { slug: 'weekly-menus', label: 'Menus de la semaine', schedule: '0 7 * * 0', cadence: 'Chaque dimanche', maxSilenceHours: WEEKLY_TOLERANCE_H },
  { slug: 'reminders', label: 'Rappel de pesée', schedule: '30 7 * * 3', cadence: 'Chaque mercredi', maxSilenceHours: WEEKLY_TOLERANCE_H },
  { slug: 'inactivity-warning', label: 'Compte dormant — prévenance', schedule: '0 4 1 * *', cadence: 'Le 1er du mois', maxSilenceHours: MONTHLY_TOLERANCE_H },
  { slug: 'inactivity-purge', label: 'Compte dormant — suppression', schedule: '0 4 2 * *', cadence: 'Le 2 du mois', maxSilenceHours: MONTHLY_TOLERANCE_H },
  // Built, tested, and deliberately not scheduled (see the header of its
  // route). Listed so it reads as "off on purpose" rather than "missing".
  { slug: 'pricing-nudge', label: 'Offre de rétention (tarifs revus)', schedule: '—', cadence: 'Désactivé volontairement', maxSilenceHours: 0, unscheduled: true },
];

export type CronHealthStatus =
  /** Ran recently, last run clean. */
  | 'ok'
  /** Ran recently, but the last run reported item failures. */
  | 'failing'
  /** Silent for longer than its tolerance — this is the Google Ads shape. */
  | 'late'
  /** Never left a single trace. */
  | 'never'
  /** Not scheduled on purpose. */
  | 'off';

export interface CronHealthRow extends CronDefinition {
  lastRunAt: Date | null;
  lastRunOk: boolean | null;
  lastRunFailed: number;
  runs7d: number;
  failedRuns7d: number;
  status: CronHealthStatus;
  hoursSinceLastRun: number | null;
}

function statusFor(
  definition: CronDefinition,
  lastRunAt: Date | null,
  lastRunOk: boolean | null,
  hoursSince: number | null,
): CronHealthStatus {
  if (definition.unscheduled) return 'off';
  if (!lastRunAt || hoursSince === null) return 'never';
  if (hoursSince > definition.maxSilenceHours) return 'late';
  return lastRunOk === false ? 'failing' : 'ok';
}

function readNumber(metadata: Prisma.JsonValue | null, key: string): number {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return 0;
  const value = (metadata as Record<string, unknown>)[key];
  return typeof value === 'number' ? value : 0;
}

function readBoolean(metadata: Prisma.JsonValue | null, key: string): boolean | null {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return null;
  const value = (metadata as Record<string, unknown>)[key];
  return typeof value === 'boolean' ? value : null;
}

function readSlug(metadata: Prisma.JsonValue | null): string | null {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return null;
  const value = (metadata as Record<string, unknown>).cron;
  return typeof value === 'string' ? value : null;
}

/**
 * One row per declared cron, with its last real execution.
 *
 * Reads the whole 7-day window ONCE and groups in memory rather than issuing
 * two queries per cron (23 crons = 46 round trips). The window is bounded by
 * `createdAt` and the table is indexed on `[action, createdAt]`, so this stays
 * a single index range scan.
 */
export async function getCronHealth(now: Date = new Date()): Promise<CronHealthRow[]> {
  const windowStart = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  const rows = await prisma.auditLog.findMany({
    where: { action: 'cron.run', createdAt: { gte: windowStart } },
    select: { metadata: true, createdAt: true },
    orderBy: { createdAt: 'desc' },
  });

  // A cron may have last run BEFORE the 7-day window (weekly and monthly jobs
  // always will). Their latest trace is fetched separately, per slug, so a
  // monthly job is never reported as "never ran" just because the window is
  // shorter than its period.
  const grouped = new Map<string, { latest: Date; latestOk: boolean | null; latestFailed: number; runs: number; failedRuns: number }>();
  for (const row of rows) {
    const slug = readSlug(row.metadata);
    if (!slug) continue;
    const ok = readBoolean(row.metadata, 'ok');
    const failed = readNumber(row.metadata, 'failed');
    const existing = grouped.get(slug);
    if (!existing) {
      // Rows arrive newest-first, so the first one seen for a slug is its last run.
      grouped.set(slug, { latest: row.createdAt, latestOk: ok, latestFailed: failed, runs: 1, failedRuns: ok === false ? 1 : 0 });
      continue;
    }
    existing.runs += 1;
    if (ok === false) existing.failedRuns += 1;
  }

  return Promise.all(
    CRON_REGISTRY.map(async (definition) => {
      let entry = grouped.get(definition.slug) ?? null;

      if (!entry && !definition.unscheduled) {
        const older = await prisma.auditLog.findFirst({
          where: {
            action: 'cron.run',
            metadata: { path: ['cron'], equals: definition.slug },
          },
          select: { metadata: true, createdAt: true },
          orderBy: { createdAt: 'desc' },
        });
        if (older) {
          entry = {
            latest: older.createdAt,
            latestOk: readBoolean(older.metadata, 'ok'),
            latestFailed: readNumber(older.metadata, 'failed'),
            runs: 0,
            failedRuns: 0,
          };
        }
      }

      const lastRunAt = entry?.latest ?? null;
      const hoursSinceLastRun = lastRunAt
        ? (now.getTime() - lastRunAt.getTime()) / (60 * 60 * 1000)
        : null;

      return {
        ...definition,
        lastRunAt,
        lastRunOk: entry?.latestOk ?? null,
        lastRunFailed: entry?.latestFailed ?? 0,
        runs7d: entry?.runs ?? 0,
        failedRuns7d: entry?.failedRuns ?? 0,
        hoursSinceLastRun,
        status: statusFor(definition, lastRunAt, entry?.latestOk ?? null, hoursSinceLastRun),
      };
    }),
  );
}
