import { describe, expect, it } from 'vitest';
import { APP_LOCALES } from '@/lib/locales';
import { renderAccountExistsMail, renderVerificationMail } from './account';

const LINK = 'http://localhost:4610/fr/verify-email/a-one-time-link';

describe('the mails of an account', () => {
  it.each(APP_LOCALES)('are complete in %s', (locale) => {
    const mails = [renderVerificationMail(locale, LINK, 7), renderAccountExistsMail(locale, LINK)];
    for (const { subject, html } of mails) {
      expect(html).toContain(`lang="${locale}"`);
      // The button, and the same link again for the clients that hide it.
      expect(html.split(`href="${LINK}"`).length - 1).toBeGreaterThanOrEqual(2);
      expect(subject + html).not.toMatch(/\{\w+\}|undefined/);
    }
    expect(mails[0].html).toMatch(/<strong>7 \p{L}+<\/strong>/u);
  });

  it('do not say the same thing in two languages', () => {
    for (const render of [(locale: (typeof APP_LOCALES)[number]) => renderVerificationMail(locale, LINK, 7), (locale: (typeof APP_LOCALES)[number]) => renderAccountExistsMail(locale, LINK)]) {
      expect(new Set(APP_LOCALES.map((locale) => render(locale).subject)).size).toBe(APP_LOCALES.length);
    }
  });
});
