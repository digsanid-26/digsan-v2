-- AlterTable
ALTER TABLE "cemetery_areas" ADD COLUMN     "blueprint_height" INTEGER,
ADD COLUMN     "blueprint_photo_id" TEXT,
ADD COLUMN     "blueprint_width" INTEGER,
ADD COLUMN     "georef" JSONB;

-- CreateIndex
CREATE UNIQUE INDEX "cemetery_areas_blueprint_photo_id_key" ON "cemetery_areas"("blueprint_photo_id");

-- AddForeignKey
ALTER TABLE "cemetery_areas" ADD CONSTRAINT "cemetery_areas_blueprint_photo_id_fkey" FOREIGN KEY ("blueprint_photo_id") REFERENCES "cemetery_area_photos"("id") ON DELETE SET NULL ON UPDATE CASCADE;

