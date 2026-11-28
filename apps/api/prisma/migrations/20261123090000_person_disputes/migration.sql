-- CreateEnum
CREATE TYPE "DisputeStatus" AS ENUM ('OPEN', 'RESOLVED');

-- CreateTable
CREATE TABLE "person_disputes" (
    "id" TEXT NOT NULL,
    "person_id" TEXT NOT NULL,
    "field" TEXT NOT NULL,
    "versions" JSONB NOT NULL,
    "status" "DisputeStatus" NOT NULL DEFAULT 'OPEN',
    "resolved_by_id" TEXT,
    "resolved_value" JSONB,
    "resolved_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "person_disputes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "person_disputes_person_id_status_idx" ON "person_disputes"("person_id", "status");

-- AddForeignKey
ALTER TABLE "person_disputes" ADD CONSTRAINT "person_disputes_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

