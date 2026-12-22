// Shared admin formatter. Server-safe, no client-only deps.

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
