// Shared admin formatters. Server-safe, no client-only deps.

// Backoffice is French-only by design (commit b5b24d9). Centralize the
// locale here so any future i18n migration only touches one constant.
const ADMIN_LOCALE = 'fr-FR';

// Format a date as "YYYY-MM-DD HH:MM:SS" (UTC). Used across admin tables.
// Pass `withTzSuffix: true` to append " UTC" — convenient on detail pages
// where the column header does not already say UTC.
export function formatAdminDate(
  date: Date | null,
  options?: { withTzSuffix?: boolean; nullPlaceholder?: string },
): string {
  if (!date) return options?.nullPlaceholder ?? '-';
  const base = date.toISOString().slice(0, 19).replace('T', ' ');
  return options?.withTzSuffix ? `${base} UTC` : base;
}

// Locale-aware human-friendly admin date ("28 mai 2026, 14:30"). Used in
// interactive controls (trial actions, notification dropdowns) where a
// readable format outweighs UTC precision.
export function formatAdminLocaleDate(date: Date): string {
  return new Intl.DateTimeFormat(ADMIN_LOCALE, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

// Compact variant for notification timestamps ("28 mai, 14:30"). Drops the
// year because notifications are short-lived and the year is implicit.
export function formatAdminNotificationDate(value: Date | string): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(ADMIN_LOCALE, {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}
