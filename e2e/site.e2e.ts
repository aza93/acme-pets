import { beforeEach, describe, expect, it } from 'vitest';
import type { Locator, Page } from 'playwright';
import { APP_LOCALES } from '@/lib/locales';
import { getMessages } from '@/messages';
import { mailHtml, mailsTo, newPage, signInAsCustomer } from './browser';
import { APP_URL } from './setup';

// Most of the visitors of the product are on a phone.
const PHONE = { viewport: { width: 390, height: 844 } };
let page: Page;
beforeEach(async () => {
  page = await newPage(PHONE);
  return () => page.context().close();
});
/** Go on as somebody else, who has none of the cookies of the first person. */
async function inAnotherBrowser(): Promise<void> {
  await page.context().close();
  page = await newPage(PHONE);
}

const heading = (name: string | RegExp) => page.getByRole('heading', { level: 1, name });
const field = (label: string) => page.getByLabel(label, { exact: true });
const button = (name: string) => page.getByRole('button', { name, exact: true });
/** What the next key of the keyboard will act on. */
const hasFocus = (target: Locator) => target.evaluate((element) => element === document.activeElement);

describe('the pages of the site', () => {
  it.each(APP_LOCALES)('speak one language from the header to the footer: %s', async (locale) => {
    const texts = (await getMessages(locale)) as Record<string, Record<string, string>>;
    for (const path of ['', '/pricing', '/kibble-check', '/legal/privacy']) {
      await page.goto(`${APP_URL}/${locale}${path}`);
      expect(await page.locator('html').getAttribute('lang')).toBe(locale);
      await button(texts.nav.openMenu).waitFor();
      await page.locator('footer').getByText(texts.footer.europeanHosting).waitFor();
      // Nothing to scroll sideways, and no key instead of a text.
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
      expect(await page.locator('body').innerText()).not.toMatch(/\b(nav|home|pricing|footer|kibbleCheck)\.\w+/);
    }
  });

  it('change language without losing the page or its filters', async () => {
    await page.goto(`${APP_URL}/en/pricing?plan=essential`);
    await page.getByRole('button', { name: /^EN/ }).click();
    await page.getByRole('option', { name: 'PT' }).click();
    await page.waitForURL(`${APP_URL}/pt/pricing?plan=essential`);
    await heading('Preços simples').waitFor();
  });

  it('answer an unknown address with a 404, in the language of the reader', async () => {
    expect((await page.goto(`${APP_URL}/it/niente/di/niente`))!.status()).toBe(404);
    await heading('Pagina non trovata').waitFor();
    expect(await page.title()).toBe('Pagina non trovata | Acme Pets');
    await page.getByRole('link', { name: 'Torna alla home' }).click();
    await page.waitForURL(`${APP_URL}/it`);

    // No German here: the answer is in the default language.
    expect((await page.goto(`${APP_URL}/de/pricing`))!.status()).toBe(404);
    await heading('Page not found').waitFor();
  });

  it('give the page back when a tablet is turned with the menu open', async () => {
    await page.goto(`${APP_URL}/en`);
    await button('Open menu').click();
    await page.getByRole('dialog').waitFor();
    await page.setViewportSize({ width: 1180, height: 820 });
    await page.getByRole('dialog').waitFor({ state: 'detached' });
    await expect.poll(() => page.evaluate(() => document.body.style.overflow)).toBe('');
  });

  it('do not offer to log in while they look for the session of a customer', async () => {
    await signInAsCustomer(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    let answer = () => {};
    const held = new Promise<void>((resolve) => { answer = resolve; });
    await page.route('**/api/auth/session', async (route) => {
      await held;
      await route.continue();
    });
    await page.goto(`${APP_URL}/en/pricing`);
    await page.getByRole('navigation').getByRole('link', { name: 'Pricing' }).first().waitFor();
    expect(await page.getByRole('link', { name: 'Log in' }).count()).toBe(0);
    answer();
    await page.getByRole('button', { name: 'User menu' }).waitFor();
  });

  it('carry the chosen plan from the prices to the sign-up', async () => {
    await page.goto(`${APP_URL}/en/pricing`);
    await page.getByRole('link', { name: 'Choose Essential' }).click();
    await page.waitForURL(/\/en\/register\?plan=essential/);
    await page.getByText('Essential plan selected').filter({ visible: true }).waitFor();
  });
});

describe('how much kibble a day', () => {
  beforeEach(async () => {
    await page.goto(`${APP_URL}/en/kibble-check`);
  });

  it('compares the bowl of an adult dog with what it needs', async () => {
    await button('Check its bowl').click();
    await page.getByText('Enter a weight between 0.5 and 100 kg.').waitFor();
    // The keyboard is brought to the first answer to correct.
    expect(await hasFocus(field('How much does it weigh?'))).toBe(true);

    await field('How much does it weigh?').fill('10');
    await field('How old is your pet in years?').fill('4');
    await field('How much kibble does it eat each day?').fill('200');
    await button('Check its bowl').click();
    await page.getByText('Above its needs').waitFor();
    // 95 kcal x 10^0.75 = 534 kcal a day, at 360 kcal per 100 g.
    await page.getByText('≈ 148 g / day').waitFor();

    await button('Edit my answers').click();
    expect(await field('How much does it weigh?').inputValue()).toBe('10');
    await expect.poll(() => hasFocus(page.locator('main form'))).toBe(true);
    await field('How much kibble does it eat each day?').fill('150');
    await button('Check its bowl').click();
    await page.getByText('Its portion matches its estimated needs.').waitFor();

    // The answer follows the reader into another language, and what was typed with it.
    await page.getByRole('button', { name: /^EN/ }).click();
    await page.getByRole('option', { name: 'FR' }).click();
    await page.waitForURL(`${APP_URL}/fr/kibble-check`);
    await button('Modifier mes réponses').click();
    expect(await page.locator('#kibble-weight').inputValue()).toBe('10');
  });

  it('asks what a puppy will weigh, and refuses less than today', async () => {
    await button('Under one year? Enter months').click();
    await field('How much does it weigh?').fill('10');
    await field('How old is it in months?').fill('4');
    await field('How much kibble does it eat each day?').fill('200');
    await field('Expected adult weight').fill('9');
    await button('Check its bowl').click();
    await page.getByText("The expected adult weight must be greater than the puppy's current weight.").waitFor();
    await field('Expected adult weight').fill('25');
    await button('Check its bowl').click();
    await page.getByText('Below its needs').waitFor();
    // (254.1 - 135 x 10/25) x 10^0.75 = 1,125 kcal a day.
    await page.getByText('≈ 313 g / day').waitFor();
  });
});

/** Ask for an account, and give back the link of the mail. */
async function signUp(address: string): Promise<string> {
  await page.goto(`${APP_URL}/en/register`);
  await field('Email address').fill(address);
  await button('Create my account').click();
  await heading('Check your email').waitFor();
  const [mail] = await mailsTo(address.toLowerCase());
  expect(mail.Subject).toBe('Activate your Acme Pets account');
  return (await mailHtml(mail.ID)).match(/http[^"]+\/verify-email\/[^"]+/)![0];
}

describe('an account, from the address to the first sign-in', () => {
  it('opens only for the person who reads the mail', async () => {
    const address = `visitor.${Date.now()}@example.com`;
    const userMenu = () => page.getByRole('button', { name: 'User menu' });

    const link = await signUp(address.toUpperCase());
    await page.getByText(address).waitFor();
    expect(page.url()).not.toContain('visitor');
    // What mail filters do before the person sees the message.
    for (let scan = 0; scan < 3; scan += 1) expect((await fetch(link)).status).toBe(200);

    await page.goto(link);
    await field('Password').fill(`Correct-Horse-9${'x'.repeat(60)}`);
    await page.getByText('72 characters at most.').waitFor();
    await field('Password').fill('too weak');
    await button('Save').click();
    await page.getByText(/Use at least 8 characters/).waitFor();
    await field('Password').fill('Correct-Horse-9');
    await button('Save').click();
    await userMenu().waitFor();

    // The language of the account follows the one of the page, which does not
    // wait for the answer: this browser must, before it closes.
    await userMenu().click();
    await page.getByRole('dialog').getByRole('button', { name: /^EN/ }).click();
    const saved = page.waitForResponse('**/api/user/locale');
    await page.getByRole('option', { name: 'IT' }).click();
    expect((await saved).status()).toBe(200);
    await page.waitForURL(`${APP_URL}/it`);
    const session = await (await page.request.get(`${APP_URL}/api/auth/session`)).json();
    expect(session.user.email).toBe(address);

    // The link has done its work: whoever finds it gets nothing.
    await inAnotherBrowser();
    await page.goto(link);
    await heading('Link expired or invalid').waitFor();

    await page.goto(`${APP_URL}/en/login`);
    await field('Email address').fill(address);
    await field('Password').fill('Wrong-Horse-9');
    await button('Log in').click();
    await page.locator('#login-error').waitFor();
    await field('Password').fill('Correct-Horse-9');
    await button('Log in').click();
    await userMenu().waitFor();

    // Same screen for an address that is taken. Only its owner is told, in Italian.
    await inAnotherBrowser();
    await page.goto(`${APP_URL}/en/register`);
    await field('Email address').fill(address);
    await button('Create my account').click();
    await heading('Check your email').waitFor();
    await expect.poll(async () => (await mailsTo(address)).map((sent) => sent.Subject)).toEqual([
      'Tentativo di creazione account - Acme Pets',
      'Activate your Acme Pets account',
    ]);
  });

  it('starts again from the address when it was mistyped', async () => {
    await page.goto(`${APP_URL}/en/register`);
    await button('Create my account').click();
    const missing = page.getByText('Email is required');
    await missing.waitFor();
    await field('Email address').focus();
    await field('Email address').blur();
    expect(await missing.isVisible()).toBe(true);

    await field('Email address').fill('emma@exmaple.com');
    await button('Create my account').click();
    await heading('Check your email').waitFor();
    await expect.poll(() => hasFocus(heading('Check your email'))).toBe(true);
    await button('Start over').click();
    await expect.poll(() => hasFocus(field('Email address'))).toBe(true);
    expect(await field('Email address').inputValue()).toBe('emma@exmaple.com');
  });

  it('exists even when the connection drops before the first sign-in', async () => {
    const address = `tunnel.${Date.now()}@example.com`;
    await page.goto(await signUp(address));
    await page.route('**/api/auth/callback/**', (route) => route.abort());
    await field('Password').fill('Correct-Horse-9');
    await button('Save').click();
    await page.waitForURL(`${APP_URL}/en/login`);

    await page.unroute('**/api/auth/callback/**');
    await field('Email address').fill(address);
    await field('Password').fill('Correct-Horse-9');
    await button('Log in').click();
    await page.getByRole('button', { name: 'User menu' }).waitFor();
  });
});

describe('signing in', () => {
  it('says what happened, and never blames the password for an outage', async () => {
    await page.goto(`${APP_URL}/en/login`);
    const answers = [
      ['CredentialsSignin', 'Incorrect email or password'],
      ['UNAVAILABLE', 'Something went wrong'],
      ['RATE_LIMITED:12', 'Too many attempts. Try again in 12 minutes.'],
    ];
    for (const [error, text] of answers) {
      await page.route('**/api/auth/callback/credentials**', (route) => route.fulfill({ status: 401, json: { url: `${APP_URL}/en/login?error=${error}` } }));
      await field('Email address').fill('emma@example.com');
      await field('Password').fill('Correct-Horse-9');
      await button('Log in').press('Enter');
      await page.locator('#login-error').getByText(text, { exact: true }).waitFor();
      // The answer was awaited without taking the keyboard away from the button.
      expect(await hasFocus(button('Log in'))).toBe(true);
      await page.unroute('**/api/auth/callback/credentials**');
    }
  });

  it('is not asked twice', async () => {
    await signInAsCustomer(page);
    for (const path of ['login', 'register']) {
      await page.goto(`${APP_URL}/en/${path}`);
      await heading('You’re already signed in').waitFor();
      await page.getByText('emma.clarke@example.com').waitFor();
    }
    await button('Log out').click();
    await field('Email address').waitFor();
  });

  it('gives a menu that a keyboard can walk through', async () => {
    await signInAsCustomer(page);
    const trigger = page.getByRole('button', { name: 'User menu' });
    const menu = page.getByRole('dialog', { name: 'User menu' });
    const languages = menu.getByRole('listbox');
    await trigger.click();
    await expect.poll(() => hasFocus(menu)).toBe(true);
    // Tab goes around inside the panel, never to the page behind it.
    await page.keyboard.press('Shift+Tab');
    expect(await hasFocus(menu.getByRole('button', { name: 'Log out' }))).toBe(true);
    await page.keyboard.press('Tab');
    expect(await hasFocus(menu.getByRole('link').first())).toBe(true);

    // Escape closes one thing at a time.
    await menu.getByRole('button', { name: /^EN/ }).click();
    await languages.waitFor();
    await page.keyboard.press('Escape');
    await languages.waitFor({ state: 'detached' });
    expect(await menu.isVisible()).toBe(true);
    await page.keyboard.press('Escape');
    await menu.waitFor({ state: 'detached' });
    expect(await hasFocus(trigger)).toBe(true);

    // And the report window gives the keyboard back to the menu it came from.
    await trigger.press('Enter');
    await expect.poll(() => hasFocus(menu)).toBe(true);
    await menu.getByRole('button', { name: 'Report a problem' }).press('Enter');
    const report = page.getByRole('dialog', { name: 'Report a problem' });
    await report.waitFor();
    await page.keyboard.press('Escape');
    await report.waitFor({ state: 'detached' });
    await expect.poll(() => hasFocus(trigger)).toBe(true);
  });
});
