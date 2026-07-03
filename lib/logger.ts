import pino from 'pino';
import * as Sentry from '@sentry/nextjs';

// Determine if we're in development or running on client
const isDev = process.env.NODE_ENV !== 'production';
const isClient = typeof window !== 'undefined';
// Production browser console must stay silent for informational logs: they
// leak internals (cache keys, module names) and add noise. Warnings and
// errors stay visible for debuggability.
const isSilentClient = isClient && !isDev;

// Helper to get ISO timestamp
const getTimestamp = () => new Date().toISOString();

export function maskEmail(email: string | null | undefined): string {
  if (!email) return 'unknown';
  const [localPart, domain] = email.split('@');
  if (!localPart || !domain) return '[invalid-email]';
  const visible = localPart.slice(0, 3);
  return `${visible}${localPart.length > 3 ? '***' : '*'}@${domain}`;
}

const IP_CONTEXT_KEY_RE = /^(ip|clientIp|ipAddress|remoteAddress|x-forwarded-for|x-real-ip)$/i;
const LOG_IPV4_RE = /\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b/g;
const LOG_IPV6_RE = /\b(?=(?:[^:]*:){3,}|[A-Fa-f0-9:]*::)(?:[A-Fa-f0-9]{1,4}:){2,7}[A-Fa-f0-9]{0,4}\b/g;

function scrubLogMessage(message: string): string {
  return message
    .replace(LOG_IPV4_RE, '[redacted-ip]')
    .replace(LOG_IPV6_RE, '[redacted-ip]');
}

function truncateIpForLog(ip: string): string | null {
  const trimmed = ip.trim();
  if (!trimmed) return null;
  if (trimmed.includes('.')) {
    const parts = trimmed.split('.');
    if (parts.length !== 4) return null;
    return `${parts[0]}.${parts[1]}.${parts[2]}.0`;
  }
  if (trimmed.includes(':')) {
    const parts = trimmed.split(':');
    return parts.slice(0, 3).join(':') + '::';
  }
  return null;
}

function sanitizeLogValue(value: unknown, key?: string): unknown {
  if (key && IP_CONTEXT_KEY_RE.test(key)) {
    return typeof value === 'string' ? truncateIpForLog(value) ?? '[redacted-ip]' : '[redacted-ip]';
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeLogValue(item));
  }
  if (value && typeof value === 'object' && !(value instanceof Error)) {
    return Object.fromEntries(
      Object.entries(value).map(([entryKey, entryValue]) => [entryKey, sanitizeLogValue(entryValue, entryKey)]),
    );
  }
  return value;
}

function sanitizeLogContext(context?: Record<string, unknown>): Record<string, unknown> | undefined {
  if (!context) return undefined;
  return sanitizeLogValue(context) as Record<string, unknown>;
}

// In development or client: Use simple console logging (no Pino on browser)
// In production server: Use Pino for structured JSON logging
const pinoLogger = (isDev || isClient) ? null : pino({
  level: 'info',
  formatters: {
    level: (label) => {
      return { level: label.toUpperCase() };
    },
  },
  timestamp: pino.stdTimeFunctions.isoTime,
  base: {
    env: process.env.NODE_ENV,
  },
});

/**
 * Application logger wrapper
 * - Development: Console logs with timestamps (readable, no worker issues)
 * - Production: Pino structured JSON logs (parseable, fast)
 */
export const logger = {
  /**
   * Log informational message
   * @param module - Module/component name (e.g., 'PatternMatcher', 'API:analyze')
   * @param message - Log message
   * @param context - Optional context object
   */
  info: (module: string, message: string, context?: Record<string, unknown>) => {
    if (isSilentClient) return;
    const safeContext = sanitizeLogContext(context);
    const safeMessage = scrubLogMessage(message);
    if (isDev || isClient) {
      const ctx = safeContext ? ` ${JSON.stringify(safeContext)}` : '';
      console.log('[%s] [%s] %s%s', getTimestamp(), module, safeMessage, ctx);
    } else {
      pinoLogger!.info({ module, ...safeContext }, safeMessage);
      Sentry.logger.info(`[${module}] ${safeMessage}`, safeContext);
    }
  },

  /**
   * Log error message
   * @param module - Module/component name
   * @param message - Error message, Error object, or unknown (from catch blocks)
   * @param errorOrContext - Optional Error object, context object, or unknown
   *
   * ⚠️ INSIDE CRON HANDLERS: use `logger.cronError(cronName, message, error)`
   * instead. This `error()` method enqueues a Sentry log without flushing,
   * and Vercel cron lambdas freeze the moment the response is returned —
   * which routinely drops the Sentry event before the queue drains.
   */
  error: (module: string, message: string | Error | unknown, errorOrContext?: Error | Record<string, unknown> | unknown) => {
    // Normalize message from catch blocks
    const normalizedMessage = message instanceof Error
      ? message
      : typeof message === 'string'
        ? message
        : new Error(String(message));

    // Normalize context from catch blocks
    const normalizedContext = errorOrContext instanceof Error
      ? errorOrContext
      : errorOrContext && typeof errorOrContext === 'object'
        ? errorOrContext as Record<string, unknown>
        : errorOrContext
          ? new Error(String(errorOrContext))
          : undefined;
    const safeContext = normalizedContext && !(normalizedContext instanceof Error)
      ? sanitizeLogContext(normalizedContext)
      : normalizedContext;
    const safeMessage = typeof normalizedMessage === 'string'
      ? scrubLogMessage(normalizedMessage)
      : normalizedMessage;

    if (isDev || isClient) {
      if (safeMessage instanceof Error) {
        console.error('[%s] [%s] ERROR:', getTimestamp(), module, safeMessage);
      } else if (safeContext instanceof Error) {
        console.error('[%s] [%s] ERROR: %s', getTimestamp(), module, safeMessage, safeContext);
      } else {
        const ctx = safeContext ? ` ${JSON.stringify(safeContext)}` : '';
        console.error('[%s] [%s] ERROR: %s%s', getTimestamp(), module, safeMessage, ctx);
      }
    } else {
      // Production: Pino
      if (safeMessage instanceof Error) {
        pinoLogger!.error({ module, err: safeMessage, ...(safeContext && !(safeContext instanceof Error) ? safeContext : {}) }, safeMessage.message);
        Sentry.logger.error(`[${module}] ${safeMessage.message}`);
      } else if (safeContext instanceof Error) {
        pinoLogger!.error({ module, err: safeContext }, safeMessage);
        Sentry.logger.error(`[${module}] ${safeMessage}: ${safeContext.message}`);
      } else {
        pinoLogger!.error({ module, ...safeContext }, safeMessage);
        Sentry.logger.error(`[${module}] ${safeMessage}`);
      }
    }
  },

  /**
   * Log warning message
   * @param module - Module/component name
   * @param message - Warning message
   * @param context - Optional context object
   */
  warn: (module: string, message: string, context?: Record<string, unknown> | Error) => {
    const safeContext = context instanceof Error ? context : sanitizeLogContext(context);
    const safeMessage = scrubLogMessage(message);
    if (isDev || isClient) {
      if (safeContext instanceof Error) {
        console.warn('[%s] [%s] WARN: %s', getTimestamp(), module, safeMessage, safeContext);
      } else {
        const ctx = safeContext ? ` ${JSON.stringify(safeContext)}` : '';
        console.warn('[%s] [%s] WARN: %s%s', getTimestamp(), module, safeMessage, ctx);
      }
    } else if (safeContext instanceof Error) {
      pinoLogger!.warn({ module, err: safeContext }, safeMessage);
      Sentry.logger.warn(`[${module}] ${safeMessage}: ${safeContext.message}`);
    } else {
      pinoLogger!.warn({ module, ...safeContext }, safeMessage);
      Sentry.logger.warn(`[${module}] ${safeMessage}`, safeContext);
    }
  },

  /**
   * Cron-failure helper: writes a structured pino error AND captures a
   * Sentry exception with `tags: { component: 'cron', cron }` so the Issue
   * shows up in the cron filter. Calls `Sentry.flush()` before returning
   * because cron lambdas freeze the moment the response goes out — without
   * the flush the exception never reaches Sentry. Replaces the 12+ inline
   * `Sentry.captureException(err, { tags: { component: 'cron', cron: '...' } })`
   * callsites that bypassed the logger wrapper.
   * @param cronName - Cron job slug (e.g. `'data-purge'`, `'monthly-recap'`)
   * @param message - Human-readable failure summary
   * @param error - The caught exception or unknown payload
   */
  cronError: async (cronName: string, message: string, error: unknown): Promise<void> => {
    const normalized =
      error instanceof Error ? error : new Error(typeof error === 'string' ? error : String(error));
    const module = `CRON:${cronName}`;
    if (isDev || isClient) {
      console.error('[%s] [%s] ERROR: %s', getTimestamp(), module, message, normalized);
      return;
    }
    pinoLogger!.error({ module, err: normalized }, scrubLogMessage(message));
    Sentry.captureException(normalized, {
      tags: { component: 'cron', cron: cronName },
    });
    await Sentry.flush(2000).catch(() => undefined);
  },

  /**
   * Warn-level event that MUST survive a Vercel Lambda freeze. `warn()`
   * relies on the async Sentry-logs transport, which silently drops events
   * when NextAuth (or any caller) throws and the Lambda freezes immediately
   * after — the queue never flushes. This method mirrors the warning to
   * `Sentry.captureMessage()`, whose Issue transport is flushed on a higher
   * priority path and survives the freeze, so security-relevant rejections
   * (2FA challenge, webhook signature, etc.) stay observable in production.
   * @param module - Module/component name
   * @param message - Warning message
   * @param tags - Sentry tags for filtering (e.g. `{ reason: 'rate_limited' }`)
   * @param context - Optional structured context object
   */
  warnIssue: async (
    module: string,
    message: string,
    tags?: Record<string, string>,
    context?: Record<string, unknown>,
  ): Promise<void> => {
    const safeContext = sanitizeLogContext(context);
    const safeMessage = scrubLogMessage(message);
    if (isDev || isClient) {
      const ctx = safeContext ? ` ${JSON.stringify(safeContext)}` : '';
      console.warn('[%s] [%s] WARN: %s%s', getTimestamp(), module, safeMessage, ctx);
      return;
    }
    pinoLogger!.warn({ module, ...safeContext }, safeMessage);
    // Belt-and-braces: scrub each tag value locally before sending, so we
    // never rely solely on the global `beforeSend` hook (`lib/sentry-scrub.ts`)
    // to redact a future caller's tag payload.
    const safeTags = tags
      ? Object.fromEntries(Object.entries(tags).map(([k, v]) => [k, scrubLogMessage(String(v))]))
      : undefined;
    Sentry.captureMessage(`[${module}] ${safeMessage}`, {
      level: 'warning',
      // Spread caller tags first so the canonical `module` argument always
      // wins — prevents a stray `tags: { module: 'other' }` from splitting
      // Sentry grouping.
      tags: { ...safeTags, module },
      extra: safeContext,
    });
    // `captureMessage` only queues; Vercel Lambda may freeze before the
    // transport HTTP call completes. Force a bounded flush so the Issue
    // actually reaches Sentry. 2 s is generous for Vercel→Sentry RTT while
    // capping the rejection-branch latency. Swallow timeouts — losing the
    // Issue here is better than blocking the user response indefinitely.
    await Sentry.flush(2000).catch(() => undefined);
  },

  /**
   * Log debug message (only in development)
   * @param module - Module/component name
   * @param message - Debug message
   * @param context - Optional context object
   */
  debug: (module: string, message: string, context?: Record<string, unknown>) => {
    if (isSilentClient) return;
    const safeContext = sanitizeLogContext(context);
    const safeMessage = scrubLogMessage(message);
    if (isDev || isClient) {
      const ctx = safeContext ? ` ${JSON.stringify(safeContext)}` : '';
      console.debug('[%s] [%s] DEBUG: %s%s', getTimestamp(), module, safeMessage, ctx);
    } else {
      pinoLogger!.debug({ module, ...safeContext }, safeMessage);
    }
  },

  /**
   * Log trace message (very verbose, only in development)
   * @param module - Module/component name
   * @param message - Trace message
   * @param context - Optional context object
   */
  trace: (module: string, message: string, context?: Record<string, unknown>) => {
    if (isSilentClient) return;
    const safeContext = sanitizeLogContext(context);
    const safeMessage = scrubLogMessage(message);
    if (isDev || isClient) {
      const ctx = safeContext ? ` ${JSON.stringify(safeContext)}` : '';
      console.debug('[%s] [%s] TRACE: %s%s', getTimestamp(), module, safeMessage, ctx);
    }
    // Note: Pino trace not used in production (too verbose)
  },

  /**
   * Log fatal error (application-breaking errors)
   * @param module - Module/component name
   * @param message - Fatal error message or Error object
   * @param context - Optional context object
   */
  fatal: (module: string, message: string | Error, context?: Record<string, unknown>) => {
    const safeContext = sanitizeLogContext(context);
    if (isDev || isClient) {
      if (message instanceof Error) {
        console.error('[%s] [%s] FATAL:', getTimestamp(), module, message);
      } else {
        const safeMessage = scrubLogMessage(message);
        const ctx = safeContext ? ` ${JSON.stringify(safeContext)}` : '';
        console.error('[%s] [%s] FATAL: %s%s', getTimestamp(), module, safeMessage, ctx);
      }
    } else {
      if (message instanceof Error) {
        pinoLogger!.fatal({ module, err: message, ...safeContext }, message.message);
      } else {
        pinoLogger!.fatal({ module, ...safeContext }, scrubLogMessage(message));
      }
    }
  },

  /**
   * Create a child logger with persistent context
   * Not supported in dev mode (returns same logger)
   * @param bindings - Context to include in all logs from this child
   */
  child: (bindings: Record<string, unknown>) => {
    if (isDev || isClient) {
      return logger; // Dev mode: just return same logger
    }
    return pinoLogger!.child(bindings);
  },
};

/**
 * Helper to measure execution time
 * Usage:
 *   const timer = startTimer();
 *   // ... do work ...
 *   logger.info('MyModule', `Operation completed in ${timer()}ms`);
 */
export const startTimer = () => {
  const start = Date.now();
  return () => Date.now() - start;
};
