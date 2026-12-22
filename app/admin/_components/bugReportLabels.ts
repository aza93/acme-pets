// Labels and badge tones for bug reports. The Prisma enum value stays
// the canonical one in the database — this mapping only drives what operators
// see in the admin, exactly like ACTION_LABELS does for audit actions.
//
// Both the list (/admin/bug-reports) and the detail (/admin/bug-reports/[id])
// render the same two badges for the same report. They used to carry their own
// copy of these four symbols, so a status renamed on one screen would keep its
// old label on the other.
import { BugReportSeverity, BugReportStatus } from '@/lib/generated/prisma/client';

// Mirrors the `tone` prop of the shared Badge, kept local so this module does
// not depend on a feature-scoped type.
type BugReportTone = 'danger' | 'info' | 'success' | 'warning' | 'neutral';

export const STATUS_LABELS: Record<BugReportStatus, string> = {
  new: 'new',
  triaged: 'triaged',
  in_progress: 'in progress',
  waiting_user: 'waiting for customer',
  fixed: 'fixed',
  duplicate: 'duplicate',
  closed: 'closed',
};

export const SEVERITY_LABELS: Record<BugReportSeverity, string> = {
  low: 'minor',
  medium: 'annoying',
  high: 'major',
  critical: 'blocking',
};

export function statusTone(status: BugReportStatus): BugReportTone {
  if (status === 'new' || status === 'waiting_user') return 'warning';
  if (status === 'in_progress' || status === 'triaged') return 'info';
  if (status === 'fixed') return 'success';
  // Explicit rather than left to the fallback: "triaged away" and "unknown
  // status" both render grey, and only one of them is intentional.
  if (status === 'duplicate' || status === 'closed') return 'neutral';
  return 'neutral';
}

export function severityTone(severity: BugReportSeverity): BugReportTone {
  if (severity === 'critical') return 'danger';
  if (severity === 'high') return 'warning';
  if (severity === 'medium') return 'info';
  return 'neutral';
}
