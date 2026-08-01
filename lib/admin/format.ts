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
