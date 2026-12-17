// Shared, stateless formatters for the admin backoffice. The admin UI is
// French-only by design (not internationalized), so these bypass next-intl.

// The founder reads these dashboards in Paris time; every wall-clock label is
// rendered in this zone, independent of the server's timezone.
export const PARIS_TZ = 'Europe/Paris';

// "HH:MM" Paris wall-clock, e.g. "14:37".
export function frClock(date: Date): string {
  return date.toLocaleTimeString('fr-FR', { timeZone: PARIS_TZ, hour: '2-digit', minute: '2-digit' });
}

// Full Paris date + time for hover titles, e.g. "13 juil. 2026, 14:37".
export function frDateTimeFull(date: Date): string {
  return date.toLocaleString('fr-FR', { timeZone: PARIS_TZ, dateStyle: 'medium', timeStyle: 'short' });
}

// A calendar DAY, for the values that carry no hour (a served day, a cooking
// evening): "21 sept. 2026". Read in UTC because those values are stored as
// UTC-midnight anchors of the owner's own calendar — rendering them in Paris
// would print the day before for half the world.
export function frDay(date: Date): string {
  return date.toLocaleDateString('fr-FR', { timeZone: 'UTC', dateStyle: 'medium' });
}

// "il y a 5 min" style relative time. Epoch-based (Date.now() minus the
// timestamp), so it is timezone-agnostic and safe to render server-side.
export function formatRelative(date: Date): string {
  const diffMs = Date.now() - date.getTime();
  const minutes = Math.floor(diffMs / 60000);
  if (minutes < 1) return "à l'instant";
  if (minutes < 60) return `il y a ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `il y a ${hours} h`;
  const days = Math.floor(hours / 24);
  return `il y a ${days} j`;
}
