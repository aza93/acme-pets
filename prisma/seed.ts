import 'dotenv/config';
import { DEMO_ADMIN_EMAIL, DEMO_CUSTOMER_EMAIL } from '@/constants/demo';
import type { BugReportChanges } from '@/lib/bug-report-constants';
import { renderVerificationMail } from '@/lib/email-templates/account';
import { EMAIL_FONT_STACK, emailFooter, emailHeading, renderEmailCta, renderEmailShell } from '@/lib/email-templates/layout';
import { htmlToPlainText } from '@/lib/email-templates/plain-text';
import { buildTrackedContent } from '@/lib/email/audit';
import { EMAIL_DLQ_MAX_ATTEMPTS, type EmailTrackingContext } from '@/lib/email/types';
import type { Prisma } from '@/lib/generated/prisma/client';
import { canonicalInboxKey } from '@/lib/inbox-key';
import type { AppLocale } from '@/lib/locales';
import { TRIAL_DAYS } from '@/lib/pricing';
import { prisma } from '@/lib/prisma';
import { VERIFICATION_LINK_DAYS } from '@/lib/signup-link';

// Demo data, invented from end to end. Dates are relative to now, so the
// screens look the same whatever the day. Running it again starts afresh.
// Some reports are about pages that stayed in the product: the shopping list,
// the reminders, the sheet for the vet.

const HOUR_MS = 60 * 60 * 1000;
const now = Date.now();
const ago = (hours: number) => new Date(now - hours * HOUR_MS);
const DAY = 24;
const SITE = 'https://www.example.com';

function mail(lang: AppLocale, title: string, paragraph: string, action: { path: string; label: string }): string {
  return renderEmailShell({
    lang,
    title,
    bodyHtml: `
      ${emailHeading(title)}
      <p style="margin: 0; color: #5b6069; font-family: ${EMAIL_FONT_STACK}; font-size: 14.5px; line-height: 1.7;">${paragraph}</p>
      ${renderEmailCta(`${SITE}/${lang}${action.path}`, action.label)}`,
    footerLines: emailFooter(lang),
  });
}

async function empty(): Promise<void> {
  await prisma.$transaction([
    prisma.auditLog.deleteMany(),
    prisma.emailDeadLetter.deleteMany(),
    prisma.bugReport.deleteMany(),
    prisma.statsExclusion.deleteMany(),
    prisma.pendingUser.deleteMany(),
    prisma.user.deleteMany(),
  ]);
}

async function createUsers() {
  const admin = await prisma.user.create({
    data: {
      email: DEMO_ADMIN_EMAIL,
      canonicalEmail: canonicalInboxKey(DEMO_ADMIN_EMAIL),
      name: 'Demo Admin',
      emailVerified: ago(300 * DAY),
      lastSeenAt: ago(1),
      createdAt: ago(300 * DAY),
      adminMembership: { create: {} },
      // Every admin page and route asks for a VERIFIED second factor. The demo
      // sign-in skips the code, so the row has to exist for the check to pass.
      twoFactorSecret: { create: { encryptedSecret: 'demo', verifiedAt: ago(299 * DAY) } },
    },
  });

  const customer = async (
    email: string,
    name: string,
    locale: AppLocale,
    plan: 'essential' | 'premium',
    status: 'trialing' | 'active' | 'canceled',
    signedUpHoursAgo: number,
    lastSeenHoursAgo: number,
  ) => {
    const { id, subscription } = await prisma.user.create({
      data: {
        email,
        canonicalEmail: canonicalInboxKey(email),
        name,
        locale,
        emailVerified: ago(signedUpHoursAgo),
        createdAt: ago(signedUpHoursAgo),
        lastSeenAt: ago(lastSeenHoursAgo),
        subscription: { create: { plan, status, trialEndsAt: ago(signedUpHoursAgo - TRIAL_DAYS * DAY) } },
        settings: { create: {} },
      },
      include: { subscription: true },
    });
    return { id, email, name, locale, plan, status: subscription!.status, signedUpHoursAgo };
  };

  const emma = await customer(DEMO_CUSTOMER_EMAIL, 'Emma Clarke', 'en', 'premium', 'active', 60 * DAY, 2);
  const daniel = await customer('daniel.brooks@example.com', 'Daniel Brooks', 'en', 'essential', 'active', 41 * DAY, 5);
  const olivia = await customer('olivia.reed@example.com', 'Olivia Reed', 'en', 'premium', 'canceled', 126 * DAY, 12 * DAY);
  const hugo = await customer('hugo.martin@example.com', 'Hugo Martin', 'fr', 'essential', 'active', 33 * DAY, 5);
  const giulia = await customer('giulia.conti@example.com', 'Giulia Conti', 'it', 'premium', 'trialing', 4 * DAY, 9);
  const sofia = await customer('sofia.almeida@example.com', 'Sofia Almeida', 'pt', 'premium', 'trialing', 2 * DAY, 20);
  const tom = await customer('tom.baker@example.com', 'Tom Baker', 'en', 'premium', 'active', 120 * DAY, 11);

  // Tom tries things out for the team: his reports stay in the list, and out
  // of the counters above it.
  await prisma.statsExclusion.create({
    data: { email: tom.email, userId: tom.id, reason: 'friendly tester', createdById: admin.id },
  });

  return { admin, emma, daniel, olivia, hugo, giulia, sofia, tom };
}

type Users = Awaited<ReturnType<typeof createUsers>>;
type Customer = Users['emma'];

const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.1 Mobile/15E148 Safari/604.1';
const COMPUTER = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36';
const TIME_ZONES: Partial<Record<AppLocale, string>> = { en: 'Europe/London', fr: 'Europe/Paris', it: 'Europe/Rome', pt: 'Europe/Lisbon' };

async function createReports(users: Users): Promise<void> {
  const { admin, emma, daniel, olivia, hugo, giulia, tom } = users;

  type Report = Omit<Prisma.BugReportUncheckedCreateInput, 'emailSnapshot' | 'createdAt'> & {
    user: Customer | null;
    email?: string;
    hoursAgo: number;
  };
  const reports: Report[] = [
    {
      user: emma, hoursAgo: 3, severity: 'high', pathname: '/en/vet-sheet',
      title: 'The sheet for my vet is blank on my phone',
      description: 'I tap “Veterinary PDF” for Biscuit, the file opens, and both pages are white. It works on my computer.',
      stepsToReproduce: '1. Open Biscuit’s page\n2. Tap “Veterinary PDF”\n3. Open the file',
      expectedBehavior: 'The same sheet as on my computer.',
      actualBehavior: 'Two white pages.',
      viewportWidth: 390, viewportHeight: 844, userAgent: PHONE,
    },
    {
      user: null, email: 'paul@example.org', hoursAgo: 7, severity: 'medium', pathname: '/en/register', locale: 'en',
      nameSnapshot: 'Paul', timezone: 'America/New_York',
      title: 'The activation e-mail never arrived',
      description: 'I signed up twice this morning and I still have no e-mail, not even in the spam folder.',
      viewportWidth: 1440, viewportHeight: 900, userAgent: COMPUTER,
    },
    {
      user: tom, hoursAgo: 11, severity: 'low', pathname: '/en/pricing',
      title: 'The two prices are not on the same line',
      description: 'On my small laptop, the Premium price sits a little lower than the Essential one.',
      viewportWidth: 1280, viewportHeight: 720, userAgent: COMPUTER,
    },
    {
      user: hugo, hoursAgo: 26, severity: 'critical', status: 'in_progress', pathname: '/fr/courses',
      title: 'Ma liste de courses ne s’ouvre plus',
      description: 'Depuis hier soir, la liste de courses affiche une erreur. Je cuisine demain pour la semaine.',
      adminNote: 'Diagnosis: one recipe without a name breaks the whole list.\nNext step: show the others, log the broken one.',
      viewportWidth: 1512, viewportHeight: 945, userAgent: COMPUTER,
    },
    {
      user: daniel, hoursAgo: 30, severity: 'low', status: 'triaged', pathname: '/en/weight',
      title: 'The Save button hides behind the keyboard',
      description: 'When I type a new weight on my phone, the keyboard covers the Save button and I cannot scroll to it.',
      viewportWidth: 320, viewportHeight: 640, userAgent: PHONE,
    },
    {
      user: giulia, hoursAgo: 50, severity: 'medium', status: 'waiting_user', pathname: '/it/promemoria',
      title: 'Il promemoria del peso arriva due volte',
      description: 'Ogni lunedì ricevo due volte lo stesso promemoria, a pochi secondi di distanza.',
      adminNote: 'Asked for a screenshot of both e-mails.',
      viewportWidth: 412, viewportHeight: 915, userAgent: PHONE,
    },
    {
      user: olivia, hoursAgo: 14 * DAY, severity: 'high', status: 'fixed', pathname: '/en/shopping-list',
      title: 'The list still asks for the salmon I replaced',
      description: 'I swapped the salmon for chicken. The shopping list keeps the salmon until I reload the page.',
      adminNote: 'The list was built once, when the page opened.',
      resolvedAt: ago(12 * DAY),
      viewportWidth: 1366, viewportHeight: 768, userAgent: COMPUTER,
    },
    {
      user: emma, hoursAgo: 20 * DAY, severity: 'medium', status: 'duplicate', pathname: '/en/shopping-list',
      title: 'Wrong shopping list after I change a recipe',
      description: 'The list does not follow when I pick another recipe for the week.',
      resolvedAt: ago(13 * DAY),
      viewportWidth: 1440, viewportHeight: 900, userAgent: COMPUTER,
    },
    // Fixed 92 days ago: it should have been deleted at 90 days, but the purge
    // has stopped (see createJobTraces).
    {
      user: olivia, hoursAgo: 95 * DAY, severity: 'low', status: 'fixed', pathname: '/en/my-pets',
      title: 'My cat’s birth date moves back one day',
      description: 'I save Mimi’s page and her birth date goes back one day.',
      adminNote: 'The date was stored in UTC: midnight in London was still the day before.',
      resolvedAt: ago(92 * DAY),
      viewportWidth: 390, viewportHeight: 844, userAgent: PHONE,
    },
  ];

  for (const { user, email, hoursAgo, ...data } of reports) {
    const open = data.status === undefined || data.status === 'new';
    const report = await prisma.bugReport.create({
      data: {
        locale: user?.locale,
        nameSnapshot: user?.name,
        colorScheme: 'light',
        timezone: user && TIME_ZONES[user.locale],
        planSnapshot: user?.plan,
        subscriptionStatusSnapshot: user?.status,
        pageUrl: `${SITE}${data.pathname}`,
        ...data,
        userId: user?.id ?? null,
        emailSnapshot: user?.email ?? email!,
        createdAt: ago(hoursAgo),
        adminSeenAt: open ? null : ago(hoursAgo - 1),
        triagedAt: open ? null : ago(hoursAgo - 1),
      },
    });
    await prisma.auditLog.create({
      data: {
        userId: report.userId,
        action: 'bug_report.created',
        createdAt: ago(hoursAgo),
        metadata: { bugReportId: report.id, severity: report.severity, pathname: report.pathname, reporterType: user ? 'authenticated' : 'public', ip: '203.0.113.0' },
      },
    });
    if (open) continue;
    await prisma.auditLog.create({
      data: {
        userId: report.userId,
        action: 'admin.bug_report.updated',
        createdAt: data.resolvedAt ?? ago(hoursAgo - 1),
        metadata: {
          adminUserId: admin.id,
          adminEmail: admin.email,
          bugReportId: report.id,
          changedFields: { status: { from: 'new', to: report.status } } satisfies BugReportChanges,
        },
      },
    });
  }
}

async function createAuditTrail(users: Users): Promise<void> {
  const { admin, emma, daniel, olivia, hugo, giulia, sofia } = users;

  // The same code as a real send decides what is kept of the body.
  const sent = (user: Customer, subject: string, html: string, tracking: EmailTrackingContext, extra: Prisma.InputJsonObject = {}) => ({
    emailType: tracking.emailType, locale: user.locale, status: 'sent', to: user.email, subject, providerMessageId: null, error: null, dlqId: null,
    ...buildTrackedContent({ html, text: htmlToPlainText(html), tracking }), ...extra,
  });
  type Row = [hoursAgo: number, userId: string | null, action: string, metadata: Prisma.InputJsonObject];

  /** The mail with the link, then the account it opened. */
  const signUp = (user: Customer): Row[] => {
    const token = 'c2f1a9d47b';
    const { subject, html } = renderVerificationMail(user.locale, `${SITE}/${user.locale}/verify-email/${token}`, VERIFICATION_LINK_DAYS);
    return [
      // No account yet when it left.
      [user.signedUpHoursAgo + 0.1, null, 'email.sent', sent(user, subject, html, { emailType: 'verification', contentMode: 'redacted', redactValues: [token] })],
      [user.signedUpHoursAgo, user.id, 'account.activated', { provider: 'credentials', plan: user.plan }],
    ];
  };
  const trialEnding = mail('it', 'La prova finisce tra 3 giorni', 'Dopo, la ciotola del giorno resta nel tuo spazio, all’ultimo peso salvato.', { path: '/pricing', label: 'Vedi i piani' });
  const weighIn = mail('en', 'Time to weigh Biscuit', 'One minute on the scales, and the portions follow.', { path: '/weight', label: 'Save the weight' });
  const overdue = mail('en', 'Your trial ends in 3 days', 'After that, the daily bowl stays in your space, at the last saved weight.', { path: '/pricing', label: 'See the plans' });

  const rows: Row[] = [
    [1, admin.id, 'account.logged_in', { provider: 'credentials' }],
    [2, emma.id, 'account.logged_in', { provider: 'credentials' }],
    [5, hugo.id, 'account.logged_in', { provider: 'credentials' }],
    [5.02, hugo.id, 'account.login_failed', { provider: 'credentials', reason: 'invalid_password', ip: '192.0.2.0' }],
    [9, giulia.id, 'email.sent', sent(giulia, 'La prova finisce tra 3 giorni', trialEnding, { emailType: 'trial_ending', contentMode: 'exact' })],
    [28, emma.id, 'email.sent', sent(emma, 'Time to weigh Biscuit', weighIn, { emailType: 'reminders', contentMode: 'exact' })],
    ...signUp(sofia),
    ...signUp(giulia),
    [12 * DAY, olivia.id, 'email.suppressed', { to: olivia.email, reason: 'Transient' }],
    // Kept 90 days: also overdue.
    [92 * DAY, olivia.id, 'email.sent', sent(olivia, 'Your trial ends in 3 days', overdue, { emailType: 'trial_ending', contentMode: 'exact' })],
  ];
  await prisma.auditLog.createMany({
    data: rows.map(([hoursAgo, userId, action, metadata]) => ({ userId, action, metadata, createdAt: ago(hoursAgo) })),
  });

  // A mail that kept failing: given up, and kept until the purge.
  const lost = mail('en', 'Time to weigh Mimi', 'One minute on the scales, and the portions follow.', { path: '/weight', label: 'Save the weight' });
  await prisma.emailDeadLetter.create({
    data: {
      to: olivia.email, subject: 'Time to weigh Mimi', html: lost, text: htmlToPlainText(lost), userId: olivia.id, emailType: 'reminders',
      attempts: EMAIL_DLQ_MAX_ATTEMPTS, lastError: 'Mailbox unavailable', nextRetryAt: ago(-345 * DAY), createdAt: ago(20 * DAY),
    },
  });
  // One e-mail the mail server refused: `yarn job:retry` sends it.
  const html = mail('en', 'Time to weigh Rufus', 'One minute on the scales, and the portions follow.', { path: '/weight', label: 'Save the weight' });
  const queued = await prisma.emailDeadLetter.create({
    data: {
      to: daniel.email, subject: 'Time to weigh Rufus', html, text: htmlToPlainText(html), userId: daniel.id, emailType: 'reminders',
      lastError: 'Connection timeout', nextRetryAt: ago(8), createdAt: ago(10),
    },
  });
  await prisma.auditLog.create({
    data: {
      userId: daniel.id, action: 'email.queued_dlq', createdAt: ago(10),
      metadata: sent(daniel, queued.subject, html, { emailType: 'reminders', contentMode: 'exact' }, { status: 'queued_dlq', error: 'Connection timeout', dlqId: queued.id }),
    },
  });
}

// The purge has left no trace for three days, on purpose: this is the case the
// health page exists for. `yarn job:purge` runs it: the line turns green, and
// the overdue report and e-mail are deleted.
async function createJobTraces(): Promise<void> {
  const trace = (cron: string, hoursAgo: number, extra: Prisma.InputJsonObject = {}) => ({
    action: 'cron.run',
    createdAt: ago(hoursAgo),
    metadata: { cron, ok: true, failed: 0, durationMs: 180, ...extra },
  });
  const days = [0, 1, 2, 3, 4, 5, 6];
  await prisma.auditLog.createMany({
    data: [
      ...days.map((day) => trace('keepalive', day * DAY + 6)),
      ...days.map((day) => trace('email-dlq', day * DAY + 5, day === 4 ? { ok: false, failed: 2, sent: 1 } : { sent: 1 })),
      ...days.slice(3).map((day) => trace('data-purge', day * DAY + 4, { emailAuditLogs: 12, bugReports: 1 })),
    ],
  });
}

async function main(): Promise<void> {
  // It empties the tables first, so it refuses anything but a local database.
  const host = new URL(process.env.DATABASE_URL ?? 'postgresql://missing').hostname;
  if (!['localhost', '127.0.0.1'].includes(host)) throw new Error('The seed only runs on a local database');

  await empty();
  const users = await createUsers();
  await createReports(users);
  await createAuditTrail(users);
  await createJobTraces();
  console.log('Demo data ready.');
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
