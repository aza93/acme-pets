import type { BugReportSeverity, BugReportStatus } from '@/lib/generated/prisma/client';

export interface Triage {
  status: BugReportStatus;
  severity: BugReportSeverity;
  adminNote: string;
}

export const sameTriage = (a: Triage, b: Triage) =>
  a.status === b.status && a.severity === b.severity && a.adminNote === b.adminNote;

// A note is often written in two goes, with a look at another report in
// between. Kept in this tab only: it may quote a customer.
const key = (reportId: string) => `triage:${reportId}`;

/** Remembers what is typed and not saved; forgets it once it says nothing new. */
export function keepDraft(reportId: string, loaded: Triage, triage: Triage): void {
  try {
    if (sameTriage(loaded, triage)) window.sessionStorage.removeItem(key(reportId));
    else window.sessionStorage.setItem(key(reportId), JSON.stringify({ loaded, triage }));
  } catch {
    // Without storage the note lives as long as the page: it used to.
  }
}

/** Only if the report is still as it was: over someone else's change, the
 *  draft would look like the current state. */
export function readDraft(reportId: string, loaded: Triage): Triage | null {
  try {
    const draft = JSON.parse(window.sessionStorage.getItem(key(reportId)) ?? 'null') as { loaded: Triage; triage: Triage } | null;
    return draft && sameTriage(draft.loaded, loaded) ? draft.triage : null;
  } catch {
    return null;
  }
}
