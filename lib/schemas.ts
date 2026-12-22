import { z } from 'zod/v4';
import { BUG_REPORT_LIMITS } from '@/lib/bug-report-constants';
import { APP_LOCALES, DEFAULT_APP_LOCALE } from '@/lib/locales';
import { emailError, isPasswordValid, normalizeEmail } from '@/lib/validation';

// ============================================
// ACCOUNT SCHEMAS
// ============================================

export const RegisterSchema = z.object({
  // The same function as the form: what it accepts, the server accepts.
  email: z.string().max(200).refine((value) => emailError(value) === null, 'Invalid e-mail').transform(normalizeEmail),
  locale: z.enum(APP_LOCALES).default(DEFAULT_APP_LOCALE),
  plan: z.enum(['essential', 'premium']).default('premium'),
});

export const ChoosePasswordSchema = z.object({
  token: z.string().min(1).max(200),
  password: z.string().max(200).refine(isPasswordValid, 'Password refused'),
});

// ============================================
// BUG REPORT SCHEMAS
// ============================================

const bugReportSeveritySchema = z.enum(['low', 'medium', 'high', 'critical']);
const bugReportStatusSchema = z.enum(['new', 'triaged', 'in_progress', 'waiting_user', 'fixed', 'duplicate', 'closed']);

const BugReportContextSchema = z.object({
  // http(s) only: the admin turns this value into a link, and `javascript:` is a valid URL.
  pageUrl: z.string().url('Invalid URL').max(BUG_REPORT_LIMITS.pageUrlMax, 'URL too long').refine((value) => /^https?:\/\//i.test(value), 'Invalid URL').optional().or(z.literal('')),
  pathname: z.string().trim().max(BUG_REPORT_LIMITS.pathnameMax, 'Path too long').optional().or(z.literal('')),
  userAgent: z.string().trim().max(BUG_REPORT_LIMITS.userAgentMax, 'Browser too long').optional().or(z.literal('')),
  viewportWidth: z.number().int().min(0).max(BUG_REPORT_LIMITS.viewportMax).optional(),
  viewportHeight: z.number().int().min(0).max(BUG_REPORT_LIMITS.viewportMax).optional(),
  colorScheme: z.enum(['light', 'dark', 'system']).optional(),
  timezone: z.string().trim().max(BUG_REPORT_LIMITS.timezoneMax, 'Time zone too long').optional().or(z.literal('')),
  sentryEventId: z.string().trim().max(BUG_REPORT_LIMITS.sentryEventIdMax, 'Event id too long').optional().or(z.literal('')),
}).optional();

export const BugReportCreateSchema = z.object({
  reporterName: z.string().trim().max(BUG_REPORT_LIMITS.reporterNameMax, 'Name too long').optional().or(z.literal('')),
  reporterEmail: z.string().trim().max(BUG_REPORT_LIMITS.reporterEmailMax, 'E-mail too long').email('Invalid e-mail').optional().or(z.literal('')),
  title: z.string().trim().min(BUG_REPORT_LIMITS.titleMin, 'Title too short').max(BUG_REPORT_LIMITS.titleMax, 'Title too long'),
  description: z.string().trim().min(BUG_REPORT_LIMITS.descriptionMin, 'Description too short').max(BUG_REPORT_LIMITS.descriptionMax, 'Description too long'),
  stepsToReproduce: z.string().trim().max(BUG_REPORT_LIMITS.detailMax, 'Steps too long').optional().or(z.literal('')),
  expectedBehavior: z.string().trim().max(BUG_REPORT_LIMITS.detailMax, 'Expected result too long').optional().or(z.literal('')),
  actualBehavior: z.string().trim().max(BUG_REPORT_LIMITS.detailMax, 'Actual result too long').optional().or(z.literal('')),
  severity: bugReportSeveritySchema.default('medium'),
  contextIncluded: z.boolean().default(true),
  context: BugReportContextSchema,
});

export const AdminBugReportUpdateSchema = z.object({
  status: bugReportStatusSchema,
  severity: bugReportSeveritySchema,
  adminNote: z.string().trim().max(5000, 'Note too long').optional().or(z.literal('')),
  // What the admin had on screen: see the route.
  loaded: z.object({
    status: bugReportStatusSchema,
    severity: bugReportSeveritySchema,
    adminNote: z.string(),
  }),
});

/**
 * Parse and validate request body with Zod schema.
 * Returns { success: true, data } or { success: false, error }.
 *
 * The error is the first Zod validation issue. It goes in the API response but
 * is NOT displayed to customers: the form has its own translated messages.
 */
export function parseBody<T>(
  schema: z.ZodType<T>,
  body: unknown
): { success: true; data: T } | { success: false; error: string } {
  const result = schema.safeParse(body);

  if (result.success) {
    return { success: true, data: result.data };
  }

  const firstError = result.error.issues[0];
  return { success: false, error: firstError.message };
}
