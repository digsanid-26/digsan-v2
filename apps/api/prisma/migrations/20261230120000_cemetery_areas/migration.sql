-- CreateEnum
CREATE TYPE "CemeteryAreaStatus" AS ENUM ('PROPOSED', 'IN_REVIEW', 'VERIFIED', 'REJECTED');

-- AlterTable
ALTER TABLE "burials" ADD COLUMN     "cemetery_area_id" TEXT;

-- CreateTable
CREATE TABLE "cemetery_areas" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "village" TEXT,
    "district" TEXT,
    "latitude" DECIMAL(9,6),
    "longitude" DECIMAL(9,6),
    "boundary" JSONB,
    "status" "CemeteryAreaStatus" NOT NULL DEFAULT 'PROPOSED',
    "proposed_by_id" TEXT NOT NULL,
    "reviewed_by_id" TEXT,
    "review_note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cemetery_areas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cemetery_clarifications" (
    "id" TEXT NOT NULL,
    "area_id" TEXT NOT NULL,
    "author_id" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cemetery_clarifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cemetery_area_photos" (
    "id" TEXT NOT NULL,
    "area_id" TEXT NOT NULL,
    "file_path" TEXT NOT NULL,
    "caption" TEXT,
    "blueprint_candidate" BOOLEAN NOT NULL DEFAULT false,
    "uploaded_by_id" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cemetery_area_photos_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "cemetery_areas" ADD CONSTRAINT "cemetery_areas_proposed_by_id_fkey" FOREIGN KEY ("proposed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cemetery_areas" ADD CONSTRAINT "cemetery_areas_reviewed_by_id_fkey" FOREIGN KEY ("reviewed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cemetery_clarifications" ADD CONSTRAINT "cemetery_clarifications_area_id_fkey" FOREIGN KEY ("area_id") REFERENCES "cemetery_areas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cemetery_clarifications" ADD CONSTRAINT "cemetery_clarifications_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cemetery_area_photos" ADD CONSTRAINT "cemetery_area_photos_area_id_fkey" FOREIGN KEY ("area_id") REFERENCES "cemetery_areas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cemetery_area_photos" ADD CONSTRAINT "cemetery_area_photos_uploaded_by_id_fkey" FOREIGN KEY ("uploaded_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "burials" ADD CONSTRAINT "burials_cemetery_area_id_fkey" FOREIGN KEY ("cemetery_area_id") REFERENCES "cemetery_areas"("id") ON DELETE SET NULL ON UPDATE CASCADE;

