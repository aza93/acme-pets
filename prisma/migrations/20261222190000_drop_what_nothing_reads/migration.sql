-- Columns of screens that stayed in the product.
ALTER TABLE "AdminMembership" DROP CONSTRAINT "AdminMembership_invitedBy_fkey";
ALTER TABLE "AdminMembership" DROP COLUMN "invitedBy", DROP COLUMN "invitedAt", DROP COLUMN "acceptedAt";
ALTER TABLE "BugReport" DROP COLUMN "metadata", DROP COLUMN "sentryEventId";

-- Five, on every row. The queue, the purge and the health page share the
-- constant (lib/email/types.ts): with two sources, one would end up wrong.
ALTER TABLE "EmailDeadLetter" DROP COLUMN "maxAttempts";

-- The unique key on the same column already does the work.
DROP INDEX "AdminMembership_userId_idx";
DROP INDEX "StatsExclusion_userId_idx";

-- No query here can use them. The search looks for a text inside the page, and
-- Prisma compares a field of a JSON column with #>, which this kind of index
-- (jsonb_path_ops) does not answer.
DROP INDEX "BugReport_pathname_idx";
DROP INDEX "AuditLog_metadata_idx";
