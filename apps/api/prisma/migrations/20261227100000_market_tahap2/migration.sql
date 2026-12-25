-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationType" ADD VALUE 'MARKET_DEAL';
ALTER TYPE "NotificationType" ADD VALUE 'MARKET_REMINDER';
ALTER TYPE "NotificationType" ADD VALUE 'LEDGER_REMINDER';
ALTER TYPE "NotificationType" ADD VALUE 'MUSAWARAH';

-- CreateTable
CREATE TABLE "market_mediations" (
    "id" TEXT NOT NULL,
    "deal_id" TEXT NOT NULL,
    "mediator_id" TEXT NOT NULL,
    "opened_by_id" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'BERJALAN',
    "notes" JSONB NOT NULL DEFAULT '[]',
    "resolution" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closed_at" TIMESTAMP(3),

    CONSTRAINT "market_mediations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "market_mediations_deal_id_idx" ON "market_mediations"("deal_id");

-- AddForeignKey
ALTER TABLE "market_mediations" ADD CONSTRAINT "market_mediations_deal_id_fkey" FOREIGN KEY ("deal_id") REFERENCES "market_deals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

