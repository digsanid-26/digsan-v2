-- AlterTable
ALTER TABLE "coop_meetings" ADD COLUMN     "concluded_at" TIMESTAMP(3),
ADD COLUMN     "minutes_url" TEXT;

-- AlterTable
ALTER TABLE "coop_resolutions" ADD COLUMN     "closed_at" TIMESTAMP(3),
ADD COLUMN     "outcome" TEXT,
ADD COLUMN     "voting_closes_at" TIMESTAMP(3),
ALTER COLUMN "status" SET DEFAULT 'DRAF';

-- CreateTable
CREATE TABLE "coop_attendances" (
    "id" TEXT NOT NULL,
    "meeting_id" TEXT NOT NULL,
    "member_id" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "coop_attendances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "coop_vetoes" (
    "id" TEXT NOT NULL,
    "member_id" TEXT NOT NULL,
    "role_id" TEXT NOT NULL,
    "subject_kind" TEXT NOT NULL,
    "subject_id" TEXT,
    "subject_label" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "coop_vetoes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "coop_attendances_meeting_id_member_id_key" ON "coop_attendances"("meeting_id", "member_id");

-- CreateIndex
CREATE INDEX "coop_vetoes_subject_kind_subject_id_idx" ON "coop_vetoes"("subject_kind", "subject_id");

-- AddForeignKey
ALTER TABLE "coop_attendances" ADD CONSTRAINT "coop_attendances_meeting_id_fkey" FOREIGN KEY ("meeting_id") REFERENCES "coop_meetings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coop_attendances" ADD CONSTRAINT "coop_attendances_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "coop_members"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coop_vetoes" ADD CONSTRAINT "coop_vetoes_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "coop_members"("id") ON DELETE CASCADE ON UPDATE CASCADE;

