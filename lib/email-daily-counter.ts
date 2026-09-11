import { prisma } from '@/lib/prisma';
import { isRedisAvailable, redis } from '@/lib/redis';
import { logger } from '@/lib/logger';

// How many emails left today, all kinds together — the figure the campaign
// runner compares to the provider's daily allowance (lib/email-queue).
//
// Two sources, the first one authoritative when it exists:
//   - a Redis counter bumped by the mailer on EVERY accepted send, including
//     the few emails deliberately sent without an audit trail (calculator
//     results, deliveries: their address must not be journaled);
//   - the `email.sent` audit rows, the fallback when Redis is unavailable —
//     they miss those untracked emails, which is why the runner keeps a
//     reserve on top.
// Days are UTC days, like the provider's.

const COUNTER_TTL_SECONDS = 2 * 24 * 60 * 60;

export function utcDayKey(now: Date): string {
  return `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, '0')}${String(now.getUTCDate()).padStart(2, '0')}`;
}

export function startOfUtcDay(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

export function secondsUntilNextUtcDay(now: Date): number {
  const next = startOfUtcDay(now).getTime() + 24 * 60 * 60 * 1000;
  return Math.max(60, Math.ceil((next - now.getTime()) / 1000));
}

/** One accepted send, whatever the email. Best effort: never throws. */
export async function recordEmailSent(now: Date = new Date()): Promise<void> {
  if (!isRedisAvailable() || !redis) return;
  try {
    const key = `email:sent:${utcDayKey(now)}`;
    const total = await redis.incr(key);
    if (total === 1) await redis.expire(key, COUNTER_TTL_SECONDS);
  } catch (error) {
    logger.warn('EMAIL', 'Daily send counter unavailable', error instanceof Error ? error : new Error(String(error)));
  }
}

/** Emails accepted by the mailer since midnight UTC. */
export async function emailsSentToday(now: Date = new Date()): Promise<number> {
  if (isRedisAvailable() && redis) {
    try {
      const value = await redis.get(`email:sent:${utcDayKey(now)}`);
      if (value !== null) return Number(value) || 0;
    } catch (error) {
      logger.warn('EMAIL', 'Daily send counter unreadable, falling back to the audit rows', error instanceof Error ? error : new Error(String(error)));
    }
  }
  return prisma.auditLog.count({ where: { action: 'email.sent', createdAt: { gte: startOfUtcDay(now) } } });
}

/** The provider said no for volume: remembered until the day turns, so no
 *  driver keeps knocking (and dead-lettering one recipient per knock). */
export async function rememberProviderQuotaHit(now: Date = new Date()): Promise<void> {
  if (!isRedisAvailable() || !redis) return;
  try {
    await redis.set(`email:quota-hit:${utcDayKey(now)}`, '1', { ex: secondsUntilNextUtcDay(now) });
  } catch (error) {
    logger.warn('EMAIL', 'Could not remember the provider quota refusal', error instanceof Error ? error : new Error(String(error)));
  }
}

export async function providerQuotaHitToday(now: Date = new Date()): Promise<boolean> {
  if (!isRedisAvailable() || !redis) return false;
  try {
    return (await redis.exists(`email:quota-hit:${utcDayKey(now)}`)) > 0;
  } catch {
    return false;
  }
}
