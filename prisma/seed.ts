import 'dotenv/config';
import { DEMO_ADMIN_EMAIL, DEMO_CUSTOMER_EMAIL } from '@/constants/demo';
import type { BugReportChanges } from '@/lib/bug-report-constants';
import { EMAIL_FONT_STACK, renderEmailCta, renderEmailShell } from '@/lib/email-templates/layout';
import { htmlToPlainText } from '@/lib/email-templates/plain-text';
import { buildTrackedContent } from '@/lib/email/audit';
import { EMAIL_DLQ_MAX_ATTEMPTS, type EmailTrackingContext } from '@/lib/email/types';
import type { Prisma } from '@/lib/generated/prisma/client';
import { canonicalInboxKey } from '@/lib/inbox-key';
import { prisma } from '@/lib/prisma';

// Demo data, invented from end to end. Dates are relative to now, so the
// screens look the same whatever the day. Running it again starts afresh.

const HOUR_MS = 60 * 60 * 1000;
const now = Date.now();
const ago = (hours: number) => new Date(now - hours * HOUR_MS);
const DAY = 24;

function mail(lang: string, title: string, paragraph: string, action?: { href: string; label: string }): string {
  return renderEmailShell({
    lang,
    title,
    bodyHtml: `
      <h1 style="margin: 0 0 12px 0; color: #16181d; font-family: ${EMAIL_FONT_STACK}; font-size: 21px; font-weight: 650;">${title}</h1>
      <p style="margin: 0; color: #5b6069; font-family: ${EMAIL_FONT_STACK}; font-size: 14.5px; line-height: 1.7;">${paragraph}</p>
      ${action ? renderEmailCta(action.href, action.label) : ''}`,
    footerLines: ['Demo data'],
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

  const customer = (
    email: string,
    name: string,
    locale: string,
    plan: 'essential' | 'premium',
    status: 'trialing' | 'active' | 'canceled',
    signedUpHoursAgo: number,
    lastSeenHoursAgo: number,
  ) =>
    prisma.user.create({
      data: {
        email,
        canonicalEmail: canonicalInboxKey(email),
        name,
        locale,
        emailVerified: ago(signedUpHoursAgo),
        createdAt: ago(signedUpHoursAgo),
        lastSeenAt: ago(lastSeenHoursAgo),
        subscription: { create: { plan, status } },
        settings: { create: {} },
      },
    });

  const emma = await customer(DEMO_CUSTOMER_EMAIL, 'Emma Clarke', 'en', 'premium', 'active', 60 * DAY, 2);
  const hugo = await customer('hugo.martin@example.com', 'Hugo Martin', 'fr', 'essential', 'active', 41 * DAY, 5);
  const giulia = await customer('giulia.conti@example.com', 'Giulia Conti', 'it', 'premium', 'trialing', 4 * DAY, 9);
  const lucia = await customer('lucia.navarro@example.com', 'Lucía Navarro', 'es', 'premium', 'canceled', 96 * DAY, 12 * DAY);
  const sofia = await customer('sofia.almeida@example.com', 'Sofia Almeida', 'pt', 'essential', 'active', 2 * DAY, 20);
  const tom = await customer('tom.baker@example.com', 'Tom Baker', 'en', 'premium', 'active', 120 * DAY, 30);

  // Tom tries things out for the team: his reports stay in the list, and out
  // of the counters above it.
  await prisma.statsExclusion.create({
    data: { email: tom.email, userId: tom.id, reason: 'friendly tester', createdById: admin.id },
  });

  return { admin, emma, hugo, giulia, lucia, sofia, tom };
}

type Users = Awaited<ReturnType<typeof createUsers>>;

const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.1 Mobile/15E148 Safari/604.1';
const COMPUTER = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36';

async function createReports(users: Users): Promise<void> {
  const { admin, emma, hugo, giulia, lucia, sofia, tom } = users;

  type Report = Omit<Prisma.BugReportUncheckedCreateInput, 'emailSnapshot' | 'createdAt'> & {
    user: Users['emma'] | null;
    email?: string;
    hoursAgo: number;
  };
  const reports: Report[] = [
    {
      user: emma, hoursAgo: 3, severity: 'high', pathname: '/reports/weekly',
      title: 'The PDF export stays blank on my phone',
      description: 'I open the weekly report, I tap Export, the PDF opens but every page is white. It works on my computer.',
      stepsToReproduce: '1. Open the weekly report\n2. Tap Export\n3. Open the file',
      expectedBehavior: 'The same report as on the screen.',
      actualBehavior: 'Three white pages.',
      viewportWidth: 390, viewportHeight: 844, userAgent: PHONE,
    },
    {
      user: null, email: 'visitor@example.org', hoursAgo: 7, severity: 'medium', pathname: '/sign-up', locale: 'en',
      nameSnapshot: 'Paul',
      title: 'The confirmation e-mail never arrived',
      description: 'I signed up twice this morning and I still have no confirmation e-mail, not even in the spam folder.',
      viewportWidth: 1440, viewportHeight: 900, userAgent: COMPUTER,
    },
    {
      user: tom, hoursAgo: 11, severity: 'low', pathname: '/settings',
      title: 'Typo in the settings page',
      description: 'The word "receive" is misspelled under the notification settings.',
      viewportWidth: 1280, viewportHeight: 720, userAgent: COMPUTER,
    },
    {
      user: hugo, hoursAgo: 26, severity: 'critical', status: 'in_progress', pathname: '/settings/invoices',
      title: 'La page des factures ne se charge plus',
      description: 'Depuis hier soir, la page des factures affiche une erreur. J’en ai besoin pour ma comptabilité.',
      adminNote: 'Diagnosis: one invoice without a number breaks the whole list.\nNext step: show the others, log the broken one.',
      viewportWidth: 1512, viewportHeight: 945, userAgent: COMPUTER,
    },
    {
      user: giulia, hoursAgo: 50, severity: 'medium', status: 'waiting_user', pathname: '/reminders',
      title: 'Il promemoria arriva due volte',
      description: 'Ogni mattina ricevo due volte lo stesso promemoria, a pochi secondi di distanza.',
      adminNote: 'Asked for a screenshot of both notifications.',
      viewportWidth: 412, viewportHeight: 915, userAgent: PHONE,
    },
    {
      user: sofia, hoursAgo: 30, severity: 'low', status: 'triaged', pathname: '/profile',
      title: 'O botão Guardar fica cortado',
      description: 'No meu telemóvel, o botão Guardar sai do ecrã quando o teclado está aberto.',
      viewportWidth: 320, viewportHeight: 640, userAgent: PHONE,
    },
    {
      user: lucia, hoursAgo: 14 * DAY, severity: 'high', status: 'fixed', pathname: '/shopping-list',
      title: 'El total no cambia al quitar una línea',
      description: 'Si quito un producto de la lista, el total sigue igual hasta que recargo la página.',
      adminNote: 'The total was computed once, when the page opened.',
      resolvedAt: ago(12 * DAY),
      viewportWidth: 1366, viewportHeight: 768, userAgent: COMPUTER,
    },
    {
      user: emma, hoursAgo: 20 * DAY, severity: 'medium', status: 'duplicate', pathname: '/shopping-list',
      title: 'Wrong total on the shopping list',
      description: 'The total at the bottom does not follow when I remove a line from the list.',
      resolvedAt: ago(13 * DAY),
      viewportWidth: 1440, viewportHeight: 900, userAgent: COMPUTER,
    },
    // Fixed 92 days ago: it should have been deleted at 90 days, but the purge
    // has stopped (see createJobTraces).
    {
      user: lucia, hoursAgo: 95 * DAY, severity: 'low', status: 'fixed', pathname: '/profile',
      title: 'La fecha de nacimiento cambia sola',
      description: 'Guardo el perfil y la fecha de nacimiento retrocede un día.',
      adminNote: 'The date was stored in UTC: midnight in Madrid was still the day before.',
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
        timezone: 'Europe/Paris',
        planSnapshot: user ? 'premium' : null,
        subscriptionStatusSnapshot: user ? 'active' : null,
        pageUrl: `https://www.example.com${data.pathname}`,
        metadata: { source: 'in_app', contextConsent: true },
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
        createdAt: ago(hoursAgo - 1),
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
  const { admin, emma, hugo, giulia, lucia, sofia } = users;
  const trialEnding = mail('it', 'La prova finisce tra 3 giorni', 'La tua prova termina venerdì. Dopo, il piano Premium parte da solo.', { href: 'https://www.example.com/it/settings', label: 'Vedi il mio piano' });
  const overdue = mail('es', 'Tu prueba termina en 3 días', 'Después, el plan Premium empieza solo.', { href: 'https://www.example.com/es/settings', label: 'Ver mi plan' });
  const token = 'c2f1a9d47b';
  const reset = mail('fr', 'Réinitialiser votre mot de passe', 'Ce lien est valable une heure.', { href: `https://www.example.com/fr/reset-password?token=${token}`, label: 'Choisir un mot de passe' });
  // The same code as a real send decides what is kept of the body.
  const sent = (user: Users['emma'], subject: string, html: string, tracking: EmailTrackingContext, extra: Prisma.InputJsonObject = {}) => ({
    emailType: tracking.emailType, locale: user.locale, status: 'sent', to: user.email, subject, providerMessageId: null, error: null, dlqId: null,
    ...buildTrackedContent({ html, text: htmlToPlainText(html), tracking }), ...extra,
  });

  const rows: Array<[hoursAgo: number, userId: string | null, action: string, metadata: Prisma.InputJsonObject]> = [
    [1, admin.id, 'account.logged_in', { provider: 'credentials', ip: '198.51.100.0' }],
    [2, emma.id, 'account.logged_in', { provider: 'google', ip: '203.0.113.0' }],
    [4, hugo.id, 'admin.space_view', { adminUserId: admin.id, adminEmail: admin.email }],
    [5, hugo.id, 'account.login_failed', { provider: 'credentials', reason: 'invalid_password', ip: '192.0.2.0' }],
    [6, hugo.id, 'password.reset.requested', { ip: '192.0.2.0' }],
    [6, hugo.id, 'email.sent', sent(hugo, 'Réinitialiser votre mot de passe', reset, { emailType: 'password_reset', contentMode: 'redacted', redactValues: [token] })],
    [9, giulia.id, 'email.sent', sent(giulia, 'La prova finisce tra 3 giorni', trialEnding, { emailType: 'trial_ending', contentMode: 'exact' })],
    [22, emma.id, 'subscription.plan_changed', { from: 'essential', to: 'premium', ip: '203.0.113.0' }],
    [22, emma.id, 'stripe.webhook.processed', { type: 'customer.subscription.updated' }],
    [28, null, 'stripe.webhook.attention', { code: 'paid_without_account', type: 'checkout.session.completed', detail: 'Paid session without a matching account' }],
    // The account is gone: the row survives with its former id and nothing else.
    [31, null, 'gdpr.erasure.completed', { formerUserId: '6f0d3c52-8a1e-4b7f-9c55-2f4be1d07a90' }],
    [33, null, 'gdpr.export.requested', { formerUserId: '6f0d3c52-8a1e-4b7f-9c55-2f4be1d07a90' }],
    [48, sofia.id, 'account.activated', { signupLocale: 'pt', source: 'search', ip: '203.0.113.0' }],
    [48, sofia.id, 'cgu.accepted', { version: '2026-06', locale: 'pt' }],
    [96, giulia.id, 'account.activated', { signupLocale: 'it', source: 'direct', ip: '198.51.100.0' }],
    [288, lucia.id, 'email.suppressed', { to: lucia.email, reason: 'Transient' }],
    // Kept 90 days: also overdue.
    [92 * DAY, lucia.id, 'email.sent', sent(lucia, 'Tu prueba termina en 3 días', overdue, { emailType: 'trial_ending', contentMode: 'exact' })],
    [299 * DAY, admin.id, '2fa.enabled', {}],
  ];
  await prisma.auditLog.createMany({
    data: rows.map(([hoursAgo, userId, action, metadata]) => ({ userId, action, metadata, createdAt: ago(hoursAgo) })),
  });

  // A mail that kept failing: given up, and kept until the purge.
  const lost = mail('es', 'Tu recordatorio', 'Hoy tienes una actividad pendiente.', { href: 'https://www.example.com/es/reminders', label: 'Abrir' });
  await prisma.emailDeadLetter.create({
    data: {
      to: lucia.email, subject: 'Tu recordatorio', html: lost, text: htmlToPlainText(lost), userId: lucia.id, emailType: 'reminders',
      attempts: EMAIL_DLQ_MAX_ATTEMPTS, lastError: 'Mailbox unavailable', nextRetryAt: ago(-345 * DAY), createdAt: ago(20 * DAY),
    },
  });
  // One e-mail the mail server refused: `yarn job:retry` sends it.
  const html = mail('it', 'Il tuo promemoria', 'Oggi hai due attività da completare.', { href: 'https://www.example.com/it/reminders', label: 'Aprire' });
  const queued = await prisma.emailDeadLetter.create({
    data: {
      to: giulia.email, subject: 'Il tuo promemoria', html, text: htmlToPlainText(html), userId: giulia.id, emailType: 'reminders',
      lastError: 'Connection timeout', nextRetryAt: ago(8), createdAt: ago(10),
    },
  });
  await prisma.auditLog.create({
    data: {
      userId: giulia.id, action: 'email.queued_dlq', createdAt: ago(10),
      metadata: sent(giulia, queued.subject, html, { emailType: 'reminders', contentMode: 'exact' }, { status: 'queued_dlq', error: 'Connection timeout', dlqId: queued.id }),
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
