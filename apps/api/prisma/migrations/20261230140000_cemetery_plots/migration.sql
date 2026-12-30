-- CreateEnum
CREATE TYPE "CemeteryPlotStatus" AS ENUM ('UNIDENTIFIED', 'IDENTIFIED');

-- CreateEnum
CREATE TYPE "PlotIdentificationStatus" AS ENUM ('PENDING', 'CONFIRMED', 'REJECTED');

-- AlterTable
ALTER TABLE "burials" ADD COLUMN     "cemetery_plot_id" TEXT;

-- CreateTable
CREATE TABLE "cemetery_plots" (
    "id" TEXT NOT NULL,
    "area_id" TEXT NOT NULL,
    "polygon" JSONB NOT NULL,
    "label" TEXT,
    "status" "CemeteryPlotStatus" NOT NULL DEFAULT 'UNIDENTIFIED',
    "created_by_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cemetery_plots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "plot_identifications" (
    "id" TEXT NOT NULL,
    "plot_id" TEXT NOT NULL,
    "burial_id" TEXT NOT NULL,
    "note" TEXT,
    "status" "PlotIdentificationStatus" NOT NULL DEFAULT 'PENDING',
    "proposed_by_id" TEXT NOT NULL,
    "confirmed_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decided_at" TIMESTAMP(3),

    CONSTRAINT "plot_identifications_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "cemetery_plots" ADD CONSTRAINT "cemetery_plots_area_id_fkey" FOREIGN KEY ("area_id") REFERENCES "cemetery_areas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cemetery_plots" ADD CONSTRAINT "cemetery_plots_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plot_identifications" ADD CONSTRAINT "plot_identifications_plot_id_fkey" FOREIGN KEY ("plot_id") REFERENCES "cemetery_plots"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plot_identifications" ADD CONSTRAINT "plot_identifications_burial_id_fkey" FOREIGN KEY ("burial_id") REFERENCES "burials"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plot_identifications" ADD CONSTRAINT "plot_identifications_proposed_by_id_fkey" FOREIGN KEY ("proposed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plot_identifications" ADD CONSTRAINT "plot_identifications_confirmed_by_id_fkey" FOREIGN KEY ("confirmed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "burials" ADD CONSTRAINT "burials_cemetery_plot_id_fkey" FOREIGN KEY ("cemetery_plot_id") REFERENCES "cemetery_plots"("id") ON DELETE SET NULL ON UPDATE CASCADE;

