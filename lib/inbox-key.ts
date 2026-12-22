import { createHash } from 'node:crypto';
import { normalizeEmail } from '@/lib/validation';

// Mailbox providers where `alice+1@` and `alice@` are the same inbox.
const FREE_EMAIL_DOMAINS = new Set([
  'gmail.com', 'googlemail.com',
  'yahoo.com', 'yahoo.fr', 'yahoo.co.uk',
  'hotmail.com', 'hotmail.fr', 'hotmail.co.uk',
  'outlook.com', 'outlook.fr', 'live.com', 'live.fr', 'msn.com',
  'icloud.com', 'me.com', 'mac.com',
  'aol.com',
  'protonmail.com', 'proton.me', 'pm.me',
  'gmx.com', 'gmx.fr', 'gmx.de',
  'fastmail.com', 'zoho.com',
  'free.fr', 'orange.fr', 'wanadoo.fr', 'sfr.fr', 'laposte.net',
]);

const GMAIL_DOMAINS = new Set(['gmail.com', 'googlemail.com']);

/**
 * Stable identity of the PHYSICAL inbox behind an address, whatever the
 * spelling: the one rule that sign-up, sign-in and their limits share.
 * Without it alice+1@, alice+2@ and a.lice@gmail.com were three free trials
 * and three separate budgets of password guesses.
 *
 * Business domains keep their alias: `team+billing@acme.com` can be a mailbox
 * of its own. Never throws: an address that cannot be parsed is its own key.
 */
export function canonicalInboxKey(email: string): string {
  const address = normalizeEmail(email);
  const at = address.lastIndexOf('@');
  const domain = address.slice(at + 1);
  if (at <= 0 || !FREE_EMAIL_DOMAINS.has(domain)) return address;

  const local = address.slice(0, at);
  const plus = local.indexOf('+');
  const base = plus > 0 ? local.slice(0, plus) : local;
  // Gmail alone ignores dots, and googlemail.com is the same mailbox.
  return GMAIL_DOMAINS.has(domain) ? `${base.replaceAll('.', '')}@gmail.com` : `${base}@${domain}`;
}

/** The same identity for a Redis key: stable, and nothing readable about the address. */
export function inboxHash(email: string): string {
  return createHash('sha256').update(canonicalInboxKey(email)).digest('hex').slice(0, 32);
}

/**
 * For the limit on the mails one mailbox receives. A company's `ann+1@` and
 * `ann+2@` may be two accounts, but their mails usually land in one place.
 */
export function mailboxHash(email: string): string {
  return inboxHash(email.replace(/\+[^@]*(?=@)/, ''));
}
