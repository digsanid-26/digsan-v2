-- PS-19 — buku kenangan/doa persemayaman dengan moderasi keluarga.
-- Aditif murni: satu enum + satu tabel baru, tanpa menyentuh data yang ada.

CREATE TYPE "MemorialMessageStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

CREATE TABLE "memorial_messages" (
    "id" TEXT NOT NULL,
    "burial_id" TEXT NOT NULL,
    "author_name" TEXT,
    "body" TEXT NOT NULL,
    "status" "MemorialMessageStatus" NOT NULL DEFAULT 'PENDING',
    "moderated_by_id" TEXT,
    "moderated_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "memorial_messages_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "memorial_messages_burial_id_status_idx" ON "memorial_messages"("burial_id", "status");

ALTER TABLE "memorial_messages" ADD CONSTRAINT "memorial_messages_burial_id_fkey" FOREIGN KEY ("burial_id") REFERENCES "burials"("id") ON DELETE CASCADE ON UPDATE CASCADE;
