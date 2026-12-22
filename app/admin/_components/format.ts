// Shared, stateless formatters for the admin backoffice. The admin speaks one
// language by design (not internationalized), so these bypass next-intl.

// The founder reads these dashboards in Paris time; every wall-clock label is
// rendered in this zone, independent of the server's timezone.
const PARIS_TZ = 'Europe/Paris';

// Full Paris date + time for hover titles, e.g. "13 Jul 2026, 14:37".
export function parisDateTimeFull(date: Date): string {
  return date.toLocaleString('en-GB', { timeZone: PARIS_TZ, dateStyle: 'medium', timeStyle: 'short' });
}

// "5 min ago" style relative time. Epoch-based (Date.now() minus the
// timestamp), so it is timezone-agnostic and safe to render server-side.
export function formatRelative(date: Date): string {
  const diffMs = Date.now() - date.getTime();
  const minutes = Math.floor(diffMs / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  return `${days} d ago`;
}
