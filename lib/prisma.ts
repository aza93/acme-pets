import { PrismaPg } from '@prisma/adapter-pg';
import { Prisma, PrismaClient } from '@/lib/generated/prisma/client';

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
  const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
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
};

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;
