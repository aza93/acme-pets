import { PrismaPg } from '@prisma/adapter-pg';
import { Prisma, PrismaClient } from '@/lib/generated/prisma/client';
import { logger } from '@/lib/logger';

type DecimalToNumber<T> =
  T extends Prisma.Decimal ? number :
  T extends Date ? Date :
  T extends Uint8Array ? Uint8Array :
  T extends Array<infer U> ? Array<DecimalToNumber<U>> :
  T extends object ? { [K in keyof T]: DecimalToNumber<T[K]> } :
  T;

function convertDecimalsToNumbers<T>(value: T): DecimalToNumber<T> {
  if (value instanceof Prisma.Decimal) {
    return value.toNumber() as DecimalToNumber<T>;
  }

  if (Array.isArray(value)) {
    return value.map((item) => convertDecimalsToNumbers(item)) as DecimalToNumber<T>;
  }

  if (
    value === null ||
    typeof value !== 'object' ||
    value instanceof Date ||
    value instanceof Uint8Array
  ) {
    return value as DecimalToNumber<T>;
  }

  return Object.fromEntries(
    Object.entries(value).map(([key, nestedValue]) => [
      key,
      convertDecimalsToNumbers(nestedValue),
    ])
  ) as DecimalToNumber<T>;
}

function createPrismaClient() {
  // `max` is pg-pool's own default, restated so the timeout below reads
  // against a visible pool size: the admin pages fire ~50 queries in one
  // Promise.all, so requests DO queue for a connection by design. Note that
  // a `connection_limit` in DATABASE_URL does NOT govern this pool — that
  // parameter is read by Prisma's own engine, which the driver adapter
  // replaces. The pool size is only what is written here.
  //
  // The bound that matters is connectionTimeoutMillis: left unset, pg-pool
  // waits FOREVER for a free connection, so any pooler stall becomes a
  // request that never answers and never errors. This is a guard against
  // that shape of failure, not the fix for an observed incident. It applies
  // to every route, public ones included — failing eventually beats an
  // endless spinner, and the flows where a retry matters are safe (Stripe
  // redelivers failed webhooks; the client beacons are fire-and-forget).
  // 30 s, not less: the admin pages deliberately queue ~50 queries over
  // these 10 connections, so on a cold pooler the LAST wave legitimately
  // waits several seconds times several waves — a tight bound would turn a
  // slow-but-successful render into an error page.
  const adapter = new PrismaPg({
    connectionString: process.env.DATABASE_URL,
    max: 10,
    connectionTimeoutMillis: 30_000,
  });
  return new PrismaClient({ adapter }).$extends({
    query: {
      $allOperations: async ({ args, query }) => {
        const result = await query(args);
        return convertDecimalsToNumbers(result);
      },
    },
  });
}

type ExtendedPrismaClient = ReturnType<typeof createPrismaClient>;

const globalForPrisma = globalThis as unknown as {
  prisma: ExtendedPrismaClient | undefined;
  prismaClientClass: typeof PrismaClient | undefined;
};

// Regenerating Prisma after a schema change replaces the constructor. Reusing
// the previous dev singleton would keep its old enums and validation schema.
const previousPrisma = globalForPrisma.prisma;
const canReuseClient = globalForPrisma.prismaClientClass === PrismaClient;
export const prisma = canReuseClient && previousPrisma ? previousPrisma : createPrismaClient();

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
  globalForPrisma.prismaClientClass = PrismaClient;
  if (previousPrisma && previousPrisma !== prisma) {
    void previousPrisma.$disconnect().catch((error: unknown) => {
      logger.warn('PRISMA', 'Failed to disconnect the previous development client', error instanceof Error ? error : new Error(String(error)));
    });
  }
}
