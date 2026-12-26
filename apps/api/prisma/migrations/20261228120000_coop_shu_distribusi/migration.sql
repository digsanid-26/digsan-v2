-- AlterTable
ALTER TABLE "coop_distributions" ADD COLUMN     "confirmed_at" TIMESTAMP(3),
ADD COLUMN     "profit_report_id" TEXT,
ADD COLUMN     "shu_run_id" TEXT;

-- AlterTable
ALTER TABLE "coop_settings" ADD COLUMN     "shu_params" JSONB;

-- CreateTable
CREATE TABLE "coop_shu_runs" (
    "id" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "total_shu" DECIMAL(16,2) NOT NULL,
    "params" JSONB NOT NULL,
    "snapshot" JSONB NOT NULL,
    "distributed" DECIMAL(16,2) NOT NULL,
    "note" TEXT,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "coop_shu_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "coop_unit_profit_reports" (
    "id" TEXT NOT NULL,
    "unit_id" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "amount" DECIMAL(16,2) NOT NULL,
    "note" TEXT,
    "proof_url" TEXT,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "coop_unit_profit_reports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "coop_shu_runs_year_key" ON "coop_shu_runs"("year");

-- CreateIndex
CREATE UNIQUE INDEX "coop_unit_profit_reports_unit_id_period_key" ON "coop_unit_profit_reports"("unit_id", "period");

-- AddForeignKey
ALTER TABLE "coop_unit_profit_reports" ADD CONSTRAINT "coop_unit_profit_reports_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "coop_units"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coop_distributions" ADD CONSTRAINT "coop_distributions_shu_run_id_fkey" FOREIGN KEY ("shu_run_id") REFERENCES "coop_shu_runs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coop_distributions" ADD CONSTRAINT "coop_distributions_profit_report_id_fkey" FOREIGN KEY ("profit_report_id") REFERENCES "coop_unit_profit_reports"("id") ON DELETE SET NULL ON UPDATE CASCADE;

