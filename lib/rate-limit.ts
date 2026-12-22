import { NextResponse } from 'next/server';
import * as Sentry from '@sentry/nextjs';
import { redis, isRedisAvailable } from '@/lib/redis';
import { logger } from '@/lib/logger';
import { ONE_HOUR_MS } from '@/lib/constants';

interface RateLimitConfig {
  maxAttempts: number;
  windowMs: number;
}

interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterMs: number;
  // True when Redis is unavailable in production. Callers must surface a 503
  // (rather than 429) so retries land on the right semantics and so that
  // monitoring can distinguish brute-force from infrastructure outage.
  serviceUnavailable?: boolean;
}

// In-memory fallback used ONLY in development. On serverless production
// instances each function invocation has its own memory, so an in-memory
// store provides effectively zero protection — we fail closed instead.
const memoryStore = new Map<string, { count: number; resetAt: number }>();

function checkMemoryRateLimit(key: string, config: RateLimitConfig): RateLimitResult {
  const now = Date.now();
  const entry = memoryStore.get(key);

  if (!entry || now >= entry.resetAt) {
    memoryStore.set(key, { count: 1, resetAt: now + config.windowMs });
    return { allowed: true, remaining: config.maxAttempts - 1, retryAfterMs: 0 };
  }

  entry.count++;
  const remaining = Math.max(0, config.maxAttempts - entry.count);
  const allowed = entry.count <= config.maxAttempts;

  if (!allowed) {
    return { allowed: false, remaining: 0, retryAfterMs: entry.resetAt - now };
  }

  return { allowed: true, remaining, retryAfterMs: 0 };
}

let lastRedisAlertAt = 0;
const REDIS_ALERT_INTERVAL_MS = 5 * 60 * 1000;

function alertRedisUnavailable(key: string, error?: unknown) {
  const now = Date.now();
  if (now - lastRedisAlertAt < REDIS_ALERT_INTERVAL_MS) return;
  lastRedisAlertAt = now;
  const err = error instanceof Error ? error : new Error('Redis rate-limit unavailable');
  // The tag says what THIS module knows — the limiter could not enforce —
  // never what the caller decided to do about it: some callers fail closed
  // (503) and some deliberately fail open, so a hardcoded 'fail-closed' was
  // wrong on half the alerts and hid exactly the ones worth waking up for.
  Sentry.captureException(err, {
    tags: { component: 'rate-limit', impact: 'not-enforced' },
    extra: { sample_key: key },
  });
}

function failClosed(
  key: string,
  config: RateLimitConfig,
  error?: unknown,
): RateLimitResult {
  if (process.env.NODE_ENV !== 'production') {
    logger.info('RATE_LIMIT', `Redis unavailable, dev memory fallback for key: ${key}`);
    return checkMemoryRateLimit(key, config);
  }
  logger.error('RATE_LIMIT', `Redis unavailable - failing closed for key: ${key}`, error);
  alertRedisUnavailable(key, error);
  return {
    allowed: false,
    remaining: 0,
    retryAfterMs: 5_000,
    serviceUnavailable: true,
  };
}

/**
 * Redis-based rate limiter using sliding window counter.
 * Fails closed in production when Redis is unavailable (503 + Sentry alert);
 * uses in-memory fallback only in development.
 */
export async function checkRateLimitRedis(
  key: string,
  config: RateLimitConfig
): Promise<RateLimitResult> {
  if (!isRedisAvailable() || !redis) {
    return failClosed(key, config);
  }

  const redisKey = `ratelimit:${key}`;
  const windowSeconds = Math.ceil(config.windowMs / 1000);

  try {
    // Create the first counter value and TTL in one atomic SET NX EX call.
    // Subsequent requests increment the existing expiring key.
    const created = await redis.set(redisKey, '1', { ex: windowSeconds, nx: true });
    const count = created === 'OK' ? 1 : await redis.incr(redisKey);

    if (created !== 'OK') {
      // Safety net: if the first EXPIRE was missed by a Redis blip between
      // older INCR/EXPIRE code or manual writes, ensure the counter cannot
      // become immortal.
      const ttl = await redis.ttl(redisKey);
      if (ttl < 0) {
        await redis.expire(redisKey, windowSeconds);
      }
    }

    const remaining = Math.max(0, config.maxAttempts - count);
    const allowed = count <= config.maxAttempts;

    if (!allowed) {
      // Get TTL to compute retry delay
      const ttl = await redis.ttl(redisKey);
      const retryAfterMs = ttl > 0 ? ttl * 1000 : config.windowMs;
      return { allowed: false, remaining: 0, retryAfterMs };
    }

    return { allowed: true, remaining, retryAfterMs: 0 };
  } catch (error) {
    return failClosed(key, config, error);
  }
}

/**
 * Convert a RateLimitResult into the appropriate NextResponse, or null when
 * the request is allowed and the caller should proceed.
 */
export function rateLimitResponse(result: RateLimitResult): NextResponse | null {
  if (result.allowed) return null;

  const retrySeconds = Math.max(1, Math.ceil(result.retryAfterMs / 1000));

  if (result.serviceUnavailable) {
    return NextResponse.json(
      { error: 'Service temporarily unavailable, please retry shortly', errorCode: 'SERVICE_UNAVAILABLE' },
      {
        status: 503,
        headers: {
          'Retry-After': String(retrySeconds),
        },
      }
    );
  }

  const retryMinutes = Math.ceil(result.retryAfterMs / 60000);
  return NextResponse.json(
    { error: 'Too many attempts', errorCode: 'RATE_LIMITED', retryMinutes },
    {
      status: 429,
      headers: {
        'X-RateLimit-Remaining': '0',
        'Retry-After': String(retrySeconds),
      },
    }
  );
}

/**
 * Pre-configured rate limit profiles, one per route family. The product has
 * 76 of them; these are the two the extract needs.
 */
export const RATE_LIMIT_PROFILES = {
  bugReport: { maxAttempts: 5, windowMs: ONE_HOUR_MS },
  // Typing in the audit log's account filter: one call per debounced keystroke.
  adminUserSearch: { maxAttempts: 600, windowMs: ONE_HOUR_MS },
} as const;

/**
 * Extract client IP from request headers.
 * Works in both Edge and Node.js runtimes.
 *
 * Re-exported from `lib/client-ip` so server-side rate-limit helpers and the
 * Edge-runtime `proxy.ts` share the exact same trust order without each
 * dragging the Redis client into the Edge bundle.
 */
export { getClientIpFromRequest } from './client-ip';
