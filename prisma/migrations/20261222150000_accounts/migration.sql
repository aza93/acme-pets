-- AlterTable
ALTER TABLE "Subscription" ADD COLUMN "trialEndsAt" TIMESTAMP(3);

-- AlterTable: the inbox key is computed by lib/inbox-key.ts, not by SQL. On a
-- table that already holds accounts this stops here, rather than writing keys
-- that no sign-in would find: a script has to fill the column first.
ALTER TABLE "User" ADD COLUMN "canonicalEmail" TEXT NOT NULL,
ADD COLUMN "password" TEXT;

-- CreateTable
CREATE TABLE "PendingUser" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "canonicalEmail" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "locale" TEXT NOT NULL,
    "plan" "PlanType" NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PendingUser_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PendingUser_tokenHash_key" ON "PendingUser"("tokenHash");

-- CreateIndex
CREATE INDEX "PendingUser_canonicalEmail_idx" ON "PendingUser"("canonicalEmail");

-- CreateIndex
CREATE INDEX "PendingUser_expiresAt_idx" ON "PendingUser"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "User_canonicalEmail_key" ON "User"("canonicalEmail");
