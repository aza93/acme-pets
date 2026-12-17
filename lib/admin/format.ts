// Shared admin formatters. Server-safe, no client-only deps.

// Backoffice is French-only by design (commit b5b24d9). Centralize the
// locale here so any future i18n migration only touches one constant.
const ADMIN_LOCALE = 'fr-FR';

// The admin is operated from Paris; every timestamp is displayed in Paris local
// time. Timestamps stay stored in UTC in Postgres — this only affects display.
const ADMIN_TZ = 'Europe/Paris';

// Format a date as "YYYY-MM-DD HH:MM:SS" in Paris local time. Used across admin
// tables. `sv-SE` yields the ISO-like shape while honouring `timeZone`. The
// `withTzSuffix` option is kept for call-site compatibility but no longer
// appends "UTC" now that the value is local Paris time.
export function formatAdminDate(
  date: Date | null,
  options?: { withTzSuffix?: boolean; nullPlaceholder?: string },
): string {
  if (!date) return options?.nullPlaceholder ?? '-';
  return date.toLocaleString('sv-SE', {
    timeZone: ADMIN_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

// Locale-aware human-friendly admin date ("28 mai 2026, 14:30") in Paris time.
// Used in interactive controls (trial actions, notification dropdowns) where a
// readable format outweighs raw precision.
//
// `dateStyle: 'medium'` (not day: '2-digit'): every other admin timestamp
// renders "5 juil.", and this one alone printed "05 juil." — a fourth
// spelling of the same instant.
export function formatAdminLocaleDate(date: Date): string {
  return new Intl.DateTimeFormat(ADMIN_LOCALE, {
    timeZone: ADMIN_TZ,
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

/**
 * French plural agreement for the "count + label" phrases the admin builds by
 * concatenation. 0 and 1 stay singular (French rule), and EVERY word of the
 * phrase agrees ("vue connectée" → "vues connectées") — a single trailing "s"
 * left the adjective behind.
 *
 * Irregular plurals ("animal" → "animaux") have no rule to derive: pass the
 * plural form explicitly. Without it the naive rule wrote "animalaux", which
 * is exactly how the concatenation was found on the user sheet (25/08).
 *
 * @param count the number the label agrees with.
 * @param singular the singular phrase.
 * @param plural the plural phrase, when it is not the singular + "s".
 */
export function frPlural(count: number, singular: string, plural?: string): string {
  if (Math.abs(count) <= 1) return singular;
  if (plural !== undefined) return plural;
  return singular
    .split(' ')
    // Words already ending in s / x / z are invariable in French ("jours",
    // "prix", "nez") — appending an "s" would corrupt them.
    .map((word) => (/[sxz]$/i.test(word) ? word : `${word}s`))
    .join(' ');
}

// Compact variant for notification timestamps ("28 mai, 14:30") in Paris time.
// Drops the year because notifications are short-lived and the year is implicit.
export function formatAdminNotificationDate(value: Date | string): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(ADMIN_LOCALE, {
    timeZone: ADMIN_TZ,
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

/**
 * Compact active-session duration, from the heartbeat's accumulated ACTIVE
 * counter (User.sessionActiveSeconds) — never the wall-clock span, which
 * contains the away time a visit is allowed to survive. Null until the client
 * has pinged at least once, which renders as an em dash rather than "0 s" —
 * the two mean different things (not measured vs measured at zero).
 */
export function formatSessionDuration(seconds: number | null): string {
  if (seconds === null) return '—';
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rem = minutes % 60;
  if (hours < 24) return rem ? `${hours} h ${String(rem).padStart(2, '0')}` : `${hours} h`;
  return `${Math.floor(hours / 24)} j`;
}
