-- CreateTable
CREATE TABLE "coop_inheritances" (
    "id" TEXT NOT NULL,
    "member_id" TEXT NOT NULL,
    "heir_name" TEXT,
    "heir_relation" TEXT,
    "heir_phone" TEXT,
    "savings_snapshot" JSONB NOT NULL,
    "akad_snapshot" JSONB NOT NULL,
    "total_savings" DECIMAL(16,2) NOT NULL,
    "total_akad" DECIMAL(16,2) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'TERCATAT',
    "heir_member_id" TEXT,
    "note" TEXT,
    "resolution_note" TEXT,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolved_at" TIMESTAMP(3),

    CONSTRAINT "coop_inheritances_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "coop_inheritances_member_id_key" ON "coop_inheritances"("member_id");

-- AddForeignKey
ALTER TABLE "coop_inheritances" ADD CONSTRAINT "coop_inheritances_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "coop_members"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coop_inheritances" ADD CONSTRAINT "coop_inheritances_heir_member_id_fkey" FOREIGN KEY ("heir_member_id") REFERENCES "coop_members"("id") ON DELETE SET NULL ON UPDATE CASCADE;

