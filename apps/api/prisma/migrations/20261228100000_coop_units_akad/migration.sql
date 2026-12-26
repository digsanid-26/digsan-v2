-- CreateTable
CREATE TABLE "coop_unit_managers" (
    "id" TEXT NOT NULL,
    "unit_id" TEXT NOT NULL,
    "member_id" TEXT NOT NULL,
    "role_note" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "coop_unit_managers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "coop_akad_adendums" (
    "id" TEXT NOT NULL,
    "participation_id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "data" JSONB NOT NULL DEFAULT '{}',
    "note" TEXT NOT NULL,
    "doc_url" TEXT,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "coop_akad_adendums_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "coop_unit_managers_unit_id_member_id_key" ON "coop_unit_managers"("unit_id", "member_id");

-- CreateIndex
CREATE INDEX "coop_akad_adendums_participation_id_idx" ON "coop_akad_adendums"("participation_id");

-- AddForeignKey
ALTER TABLE "coop_unit_managers" ADD CONSTRAINT "coop_unit_managers_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "coop_units"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coop_unit_managers" ADD CONSTRAINT "coop_unit_managers_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "coop_members"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coop_akad_adendums" ADD CONSTRAINT "coop_akad_adendums_participation_id_fkey" FOREIGN KEY ("participation_id") REFERENCES "coop_participations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

