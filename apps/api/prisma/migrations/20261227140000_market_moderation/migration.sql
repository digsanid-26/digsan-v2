-- DropIndex
DROP INDEX "market_reports_status_idx";

-- AlterTable
ALTER TABLE "market_reports" DROP COLUMN "target_id",
DROP COLUMN "target_kind",
ADD COLUMN     "listing_id" TEXT NOT NULL,
ADD COLUMN     "note" TEXT,
ADD COLUMN     "review_note" TEXT,
ADD COLUMN     "reviewed_at" TIMESTAMP(3),
ADD COLUMN     "reviewer_id" TEXT,
ALTER COLUMN "status" SET DEFAULT 'MENUNGGU';

-- CreateIndex
CREATE INDEX "market_reports_status_created_at_idx" ON "market_reports"("status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "market_reports_listing_id_reporter_id_key" ON "market_reports"("listing_id", "reporter_id");

-- AddForeignKey
ALTER TABLE "market_reports" ADD CONSTRAINT "market_reports_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "market_listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "market_reports" ADD CONSTRAINT "market_reports_reporter_id_fkey" FOREIGN KEY ("reporter_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

