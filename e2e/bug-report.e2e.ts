import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { Page } from 'playwright';
import { prisma } from '@/lib/prisma';
import { mailsTo, newPage, signInAsAdmin, signInAsCustomer } from './browser';
import { APP_URL } from './setup';

let page: Page;
beforeEach(async () => {
  page = await newPage();
  return () => page.context().close();
});
afterAll(() => prisma.$disconnect());

const heading = (name: string | RegExp) => page.getByRole('heading', { level: 1, name });

const runJob = (job: string, secret = 'local-cron-secret') =>
  fetch(`${APP_URL}/api/crons/${job}`, { headers: { authorization: `Bearer ${secret}` } });

const subjectsSentTo = async (address: string) => (await mailsTo(address)).map((mail) => mail.Subject);

describe('a report, from the customer to the audit log', () => {
  it('is sent, answered by mail, worked on, and leaves a trace', async () => {
    const title = `The export is empty ${Date.now()}`;

    // The customer.
    await signInAsCustomer(page);
    await page.getByRole('button', { name: 'User menu' }).click();
    await page.getByRole('button', { name: 'Report a problem' }).first().click();
    const dialog = page.getByRole('dialog');
    // The account already says who is writing: no name, no address to type.
    expect(await dialog.getByLabel('Contact email').count()).toBe(0);
    await dialog.getByLabel('Issue title').fill(title);
    await dialog.getByLabel('Impact').selectOption('critical');
    await dialog.getByLabel('Description', { exact: true }).fill('I exported the week twice and both files were empty.');
    await dialog.getByRole('button', { name: 'Send' }).click();
    const toast = await page.getByText(/BUG-[0-9A-F]{8}/).textContent();
    const reference = toast!.match(/BUG-[0-9A-F]{8}/)![0];

    // Two mails: one for the team, one receipt.
    await expect.poll(() => subjectsSentTo('support@example.com')).toContain(`[Bug] ${reference} - ${title}`);
    await expect.poll(() => subjectsSentTo('emma.clarke@example.com')).toContain(`Report received — ${reference}`);

    // The team.
    await signInAsAdmin(page);
    await page.getByRole('link', { name: title }).click();
    await heading(title).waitFor();
    const otherTab = await page.context().newPage();
    await otherTab.goto(page.url());
    await page.getByRole('button', { name: 'Mark as fixed' }).click();
    await page.getByRole('button', { name: 'Save' }).click();
    await page.getByText('Report updated.').waitFor();

    // The other tab still shows the report as new: its save is refused.
    await otherTab.getByRole('textbox', { name: 'Internal note' }).fill('Could not reproduce');
    await otherTab.getByRole('button', { name: 'Save' }).click();
    await otherTab.getByText('This report changed while it was open here').waitFor();

    // The trace.
    await page.goto(`${APP_URL}/admin/audit-logs?action=admin.bug_report.updated`);
    await page.getByRole('link', { name: 'Details →' }).first().click();
    await heading('Bug report updated').waitFor();
    const row = (label: string) => page.getByRole('listitem').filter({ hasText: label });
    expect(await row('Done by').textContent()).toContain('admin@example.com');
    expect(await row('Status').textContent()).toContain('new → fixed');
    // Only what changed: the severity did not, and the note was never saved.
    expect(await row('Severity').count() + await row('Internal note').count()).toBe(0);
  });
});

describe('the form', () => {
  it('keeps what was typed through a stray click and a lost connection', async () => {
    // A visitor this time: the form asks who is writing.
    await page.goto(`${APP_URL}/it`);
    await page.getByRole('button', { name: 'Segnala un problema' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Email di contatto').fill('visitatore@example.com');
    const title = dialog.getByLabel('Titolo del problema');
    await title.fill('La pagina resta bianca');
    await dialog.getByLabel('Descrizione', { exact: true }).fill('Dopo il pagamento la pagina resta bianca.');

    // The title is selected with the mouse, and the button let go outside.
    const { x, y, width, height } = (await title.boundingBox())!;
    await page.mouse.move(x + width / 2, y + height / 2);
    await page.mouse.down();
    await page.mouse.move(5, y + height / 2);
    await page.mouse.up();
    expect(await title.inputValue()).toBe('La pagina resta bianca');

    await page.context().setOffline(true);
    await dialog.getByRole('button', { name: 'Invia' }).click();
    await page.getByText('Impossibile inviare la segnalazione').waitFor();
    await page.context().setOffline(false);
    await dialog.getByRole('button', { name: 'Invia' }).click();
    await page.getByText(/BUG-[0-9A-F]{8}/).waitFor();
  });
});

describe('the back office', () => {
  it('sends a signed-in customer to the login page, with no data in the answer', async () => {
    await signInAsCustomer(page);

    // The raw answer, not the page: the layout redirects, but the page renders
    // in parallel and could have flushed its rows (lib/admin-page-guard.ts).
    for (const path of ['/admin/bug-reports', '/admin/audit-logs', '/admin/health']) {
      const response = await page.request.get(`${APP_URL}${path}`, { maxRedirects: 0 });
      const holdsData = /@example\.(com|org)/.test(await response.text());
      expect(holdsData, `${path} holds an address`).toBe(false);
    }
    await page.goto(`${APP_URL}/admin/bug-reports`);
    await page.getByRole('button', { name: 'Sign in as the demo admin' }).waitFor();
  });

  it('keeps the technical rows shown when a filter changes', async () => {
    await signInAsAdmin(page);
    await page.goto(`${APP_URL}/admin/audit-logs`);
    await page.getByRole('link', { name: 'Show them' }).click();
    await page.getByRole('link', { name: 'Hide them' }).waitFor();
    await page.getByLabel('Action').selectOption('email.sent');
    await page.waitForURL(/action=email\.sent/);
    await page.getByLabel('Action').selectOption('');
    await page.waitForURL((url) => !url.searchParams.has('action'));
    await page.getByRole('link', { name: 'Hide them' }).waitFor();
  });

  it('shows the job that stopped, until it runs again', async () => {
    await signInAsAdmin(page);
    // Fixed 92 days ago, kept 90: it is still there because the purge stopped.
    const overdue = page.getByRole('link', { name: /La fecha de nacimiento cambia sola/ });
    await overdue.waitFor();

    await page.goto(`${APP_URL}/admin/health`);
    const purge = page.getByRole('row', { name: /GDPR purge/ });
    await purge.getByText('Stopped', { exact: true }).waitFor();
    // One mail is still to retry, one never will be: they are not added up.
    await page.getByText('1 given up after 5 tries').waitFor();

    expect((await runJob('data-purge', 'wrong')).status).toBe(401);
    expect((await runJob('data-purge')).status).toBe(200);

    await page.reload();
    await purge.getByText('OK', { exact: true }).waitFor();
    await page.goto(`${APP_URL}/admin/bug-reports`);
    await heading('Bug reports').waitFor();
    expect(await overdue.count()).toBe(0);
  });
});

describe('the purge', () => {
  it('deletes each kind of row after its own delay, one day too old and not before', async () => {
    const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const probe = `purge-${Date.now()}`;
    const log = (action: string, days: number) =>
      prisma.auditLog.create({ data: { action, createdAt: daysAgo(days), metadata: { probe } } });
    const report = (status: 'fixed' | 'in_progress', days: number, dates: { resolvedAt?: Date; updatedAt?: Date }) =>
      prisma.bugReport.create({
        data: { title: `${status} ${days}`, description: probe, emailSnapshot: 'probe@example.com', status, createdAt: daysAgo(500), ...dates },
      });
    const queued = (attempts: number, days: number) =>
      prisma.emailDeadLetter.create({
        data: {
          to: probe, subject: `${attempts} ${days}`, html: '', text: '', attempts, lastError: 'refused',
          nextRetryAt: daysAgo(-1), updatedAt: daysAgo(days),
        },
      });
    const signUp = (name: string, expiresAt: Date) =>
      prisma.pendingUser.create({
        data: { email: name, canonicalEmail: probe, tokenHash: `${name} ${probe}`, locale: 'en', plan: 'premium', expiresAt },
      });

    await Promise.all([
      log('email.sent', 89), log('email.sent', 91),
      // Not a trace of a mail: the list of addresses never to write to again.
      log('email.suppressed', 1000),
      log('cron.run', 89), log('cron.run', 91),
      log('account.login_failed', 364), log('account.login_failed', 366),
      log('2fa.challenge_failed', 366),
      log('cgu.accepted', 1824), log('cgu.accepted', 1826),
      // The delay runs from the day it was fixed, not from the day it was sent.
      report('fixed', 89, { resolvedAt: daysAgo(89) }), report('fixed', 91, { resolvedAt: daysAgo(91) }),
      report('in_progress', 364, { updatedAt: daysAgo(364) }), report('in_progress', 366, { updatedAt: daysAgo(366) }),
      // Given up, then still to retry.
      queued(5, 29), queued(5, 31), queued(1, 59), queued(1, 61),
      // A link that still works, one that no longer does.
      signUp('open', daysAgo(-1)), signUp('expired', daysAgo(1)),
    ]);
    expect((await runJob('data-purge')).status).toBe(200);

    const mine = { metadata: { path: ['probe'], equals: probe } };
    const logs = await prisma.auditLog.findMany({ where: mine, orderBy: { createdAt: 'desc' } });
    const reports = await prisma.bugReport.findMany({ where: { description: probe }, orderBy: { title: 'asc' } });
    const mails = await prisma.emailDeadLetter.findMany({ where: { to: probe }, orderBy: { subject: 'asc' } });
    const signUps = await prisma.pendingUser.findMany({ where: { canonicalEmail: probe } });
    await prisma.$transaction([
      prisma.auditLog.deleteMany({ where: mine }),
      prisma.bugReport.deleteMany({ where: { description: probe } }),
      prisma.emailDeadLetter.deleteMany({ where: { to: probe } }),
      prisma.pendingUser.deleteMany({ where: { canonicalEmail: probe } }),
    ]);

    const age = (date: Date) => Math.round((Date.now() - date.getTime()) / (24 * 60 * 60 * 1000));
    expect(logs.map((row) => `${row.action} ${age(row.createdAt)}`).sort()).toEqual([
      'account.login_failed 364', 'cgu.accepted 1824', 'cron.run 89', 'email.sent 89', 'email.suppressed 1000',
    ]);
    expect(reports.map(({ title }) => title)).toEqual(['fixed 89', 'in_progress 364']);
    expect(mails.map(({ subject }) => subject)).toEqual(['1 59', '5 29']);
    expect(signUps.map(({ email }) => email)).toEqual(['open']);
  });
});
