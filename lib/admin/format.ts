// The back office is operated from Paris: every date is shown in Paris time,
// and the top bar says so once. In the database they stay in UTC.
const ADMIN_TZ = 'Europe/Paris';

/** "22 Dec 2026, 17:45:12", the only date format of the back office. The month
 *  is in letters: 04/05 is April for some readers and May for others. */
export function formatAdminDate(date: Date | null): string {
  if (!date) return '-';
  return date.toLocaleString('en-GB', { timeZone: ADMIN_TZ, dateStyle: 'medium', timeStyle: 'medium' });
}

/** "5 min ago". */
export function formatRelative(date: Date): string {
  const minutes = Math.floor((Date.now() - date.getTime()) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.floor(hours / 24)} d ago`;
}
