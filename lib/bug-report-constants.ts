import type { BugReportSeverity, BugReportStatus } from '@/lib/generated/prisma/client';

export const BUG_REPORT_LIMITS = {
  reporterNameMax: 100,
  reporterEmailMax: 100,
  titleMin: 5,
  titleMax: 140,
  descriptionMin: 20,
  descriptionMax: 5000,
  detailMax: 2000,
  pageUrlMax: 2048,
  pathnameMax: 512,
  userAgentMax: 512,
  timezoneMax: 100,
  sentryEventIdMax: 120,
  viewportMax: 10000,
} as const;

// Strict shape for BugReport.metadata. Prisma column is `Json?` (open) but the
// codebase only ever writes this object — never raw query strings, headers,
// or referrer data. Adding a key here requires a privacy review (any new
// value type must be declared in messages/*/legal.json section 6).
export type BugReportMetadata = {
  source: 'in_app';
  contextConsent: boolean;
};

/** What an admin changed on a report, as the audit log keeps it. Of the note,
 *  only that it changed: the audit log outlives the report by years. */
export type BugReportChanges = {
  status?: { from: BugReportStatus; to: BugReportStatus };
  severity?: { from: BugReportSeverity; to: BugReportSeverity };
  adminNote?: 'changed';
};
