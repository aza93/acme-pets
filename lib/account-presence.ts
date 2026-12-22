import { logger } from '@/lib/logger';
import { prisma } from '@/lib/prisma';

const SEEN_THROTTLE_MS = 10 * 60 * 1000;

/** Best effort, and at most one write every ten minutes: every page of a signed-in visitor comes through here. */
export async function touchAccountPresence(userId: string, lastSeenAt: Date | null): Promise<void> {
  const now = new Date();
  if (lastSeenAt && now.getTime() - lastSeenAt.getTime() < SEEN_THROTTLE_MS) return;
  try {
    // updateMany: an account erased meanwhile is no error.
    await prisma.user.updateMany({ where: { id: userId }, data: { lastSeenAt: now } });
  } catch (error) {
    logger.warn('ACCOUNT_PRESENCE', 'Presence not saved', { userId, error });
  }
}
