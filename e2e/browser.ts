import { afterAll, beforeAll } from 'vitest';
import { chromium, type Browser, type BrowserContextOptions, type Page } from 'playwright';
import { APP_URL, MAILPIT_URL } from './setup';

let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(() => browser.close());

/** In a context of its own: no cookie survives from one test to the next. */
export async function newPage(options?: BrowserContextOptions): Promise<Page> {
  const page = await (await browser.newContext(options)).newPage();
  page.setDefaultTimeout(15_000);
  return page;
}

/** The mails that left for this address, newest first. */
export async function mailsTo(address: string): Promise<Array<{ ID: string; Subject: string }>> {
  const response = await fetch(`${MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:${address}`)}`);
  return (await response.json()).messages;
}

export async function mailHtml(id: string): Promise<string> {
  return (await (await fetch(`${MAILPIT_URL}/api/v1/message/${id}`)).json()).HTML;
}

export async function signInAsCustomer(page: Page): Promise<void> {
  await page.goto(`${APP_URL}/en/login`);
  await page.getByRole('button', { name: 'Sign in as a customer' }).click();
  await page.getByRole('button', { name: 'User menu' }).waitFor();
}

export async function signInAsAdmin(page: Page): Promise<void> {
  await page.goto(`${APP_URL}/admin/login`);
  await page.getByRole('button', { name: 'Sign in as the demo admin' }).click();
  await page.getByRole('heading', { level: 1, name: 'Bug reports' }).waitFor();
}
