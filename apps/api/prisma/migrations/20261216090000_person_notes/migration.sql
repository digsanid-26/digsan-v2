-- CreateTable
CREATE TABLE "person_notes" (
    "id" TEXT NOT NULL,
    "person_id" TEXT NOT NULL,
    "author_user_id" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'oral_history',
    "text" TEXT NOT NULL,
    "audio_url" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "person_notes_pkey" PRIMARY KEY ("id")
);
-- CreateIndex
CREATE INDEX "person_notes_person_id_created_at_idx" ON "person_notes"("person_id", "created_at");
-- AddForeignKey
ALTER TABLE "person_notes" ADD CONSTRAINT "person_notes_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;
