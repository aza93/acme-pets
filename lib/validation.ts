/**
 * Sanitize a free-text field at WRITE time: trim, and replace control and
 * format characters (zero-width, bidi overrides) by a space. Newlines and tabs
 * stay: a bug description relies on them. HTML is NOT escaped here — escaping belongs at the
 * OUTPUT boundary, done once by the sink that actually emits HTML (React
 * auto-escaping, escapeHtml in the mail templates, serializeJsonLd). Escaping
 * at input too produced a double pass: an apostrophe was stored as `&#x27;`
 * and re-escaped at render, corrupting 100% of French names, the Stripe
 * billing address and every support message. Store the real text; escape it
 * where it is rendered.
 */
export function sanitizeInput(input: string): string {
  // Whitespace runs are NOT collapsed: the text is stored as it was typed.
  return input
    .replace(/[\p{Cc}\p{Cf}]/gu, (ch) => (ch === '\n' || ch === '\t' ? ch : ' '))
    .trim();
}

/** Lower case, and one spelling for an internationalised domain. */
export function normalizeEmail(email: string): string {
  const normalized = email.trim().toLowerCase();
  const separator = normalized.lastIndexOf('@');
  const domain = normalized.slice(separator + 1);
  if (separator < 1 || !/^[\p{L}\p{M}\p{N}.-]+$/u.test(domain)) return normalized;
  try {
    // URL applies IDNA in both browsers and Node, including full-width letters.
    return `${normalized.slice(0, separator)}@${new URL(`http://${domain}`).hostname}`;
  } catch {
    return normalized;
  }
}

const EMAIL_MAX_LENGTH = 100;

// Strict on purpose. A mail library reads "x<someone@example.com>" as a name
// and an address, and a comma as a list: the mail would then prove another
// mailbox than the one the account is created for.
const EMAIL = /^(?!\.)(?!.*\.\.)[a-z0-9_'+.-]*[a-z0-9_+-]@(?:[a-z0-9-]+\.)+[a-z][a-z0-9-]*[a-z0-9]$/;

/** What is wrong with an address, as a key of the `validation` messages. Null when nothing is. */
export function emailError(email: string): 'emailRequired' | 'emailFormatInvalid' | 'emailTooLong' | null {
  const address = normalizeEmail(email);
  if (address === '') return 'emailRequired';
  if (address.length > EMAIL_MAX_LENGTH) return 'emailTooLong';
  return EMAIL.test(address) ? null : 'emailFormatInvalid';
}

/** The four rules a new password must meet, one by one for the form to show. */
export function passwordRules(password: string) {
  return {
    minLength: password.length >= 8,
    uppercase: /[A-Z]/.test(password),
    lowercase: /[a-z]/.test(password),
    number: /\d/.test(password),
  };
}

/** bcrypt reads 72 bytes and silently ignores the rest. */
export function isPasswordTooLong(password: string): boolean {
  return new TextEncoder().encode(password).length > 72;
}

export function isPasswordValid(password: string): boolean {
  return Object.values(passwordRules(password)).every(Boolean) && !isPasswordTooLong(password);
}
