-- CreateTable
CREATE TABLE "family_units" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "union_id" TEXT,
    "single_person_id" TEXT,
    "tree_id" TEXT,
    "description" TEXT,
    "cover_image" TEXT,
    "family_image" TEXT,
    "family_bio" TEXT,
    "marriage_date" TIMESTAMP(3),
    "marriage_status" TEXT,
    "head_name" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "family_units_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "family_slug_aliases" (
    "slug" TEXT NOT NULL,
    "unit_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "family_slug_aliases_pkey" PRIMARY KEY ("slug")
);

-- CreateIndex
CREATE UNIQUE INDEX "family_units_slug_key" ON "family_units"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "family_units_union_id_key" ON "family_units"("union_id");

-- CreateIndex
CREATE UNIQUE INDEX "family_units_single_person_id_key" ON "family_units"("single_person_id");

-- CreateIndex
CREATE INDEX "family_units_tree_id_idx" ON "family_units"("tree_id");

-- CreateIndex
CREATE INDEX "family_slug_aliases_unit_id_idx" ON "family_slug_aliases"("unit_id");

-- AddForeignKey
ALTER TABLE "family_units" ADD CONSTRAINT "family_units_union_id_fkey" FOREIGN KEY ("union_id") REFERENCES "unions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_units" ADD CONSTRAINT "family_units_single_person_id_fkey" FOREIGN KEY ("single_person_id") REFERENCES "persons"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_units" ADD CONSTRAINT "family_units_tree_id_fkey" FOREIGN KEY ("tree_id") REFERENCES "family_trees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_slug_aliases" ADD CONSTRAINT "family_slug_aliases_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "family_units"("id") ON DELETE CASCADE ON UPDATE CASCADE;

