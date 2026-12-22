import type { BugReportSeverity, BugReportStatus } from '@/lib/generated/prisma/client';

export const BUG_REPORT_LIMITS = {
  reporterNameMax: 100,
  titleMin: 5,
  titleMax: 140,
  descriptionMin: 20,
  descriptionMax: 5000,
  detailMax: 2000,
  pageUrlMax: 2048,
  pathnameMax: 512,
  userAgentMax: 512,
  timezoneMax: 100,
  viewportMax: 10000,
} as const;

/** What an admin changed on a report, as the audit log keeps it. Of the note,
 *  only that it changed: the audit log outlives the report by years. */
export type BugReportChanges = {
  status?: { from: BugReportStatus; to: BugReportStatus };
  severity?: { from: BugReportSeverity; to: BugReportSeverity };
  adminNote?: 'changed';
};
