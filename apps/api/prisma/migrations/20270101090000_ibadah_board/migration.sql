-- IB-10 — dewan peninjau template ibadah. Aditif: satu kolom audit + satu tabel.

ALTER TABLE "worship_templates" ADD COLUMN "approved_by_id" TEXT;

CREATE TABLE "worship_board_members" (
    "id" TEXT NOT NULL,
    "religion_key" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "appointed_by_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_at" TIMESTAMP(3),

    CONSTRAINT "worship_board_members_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "worship_board_members_religion_key_user_id_key" ON "worship_board_members"("religion_key", "user_id");

ALTER TABLE "worship_board_members" ADD CONSTRAINT "worship_board_members_religion_key_fkey" FOREIGN KEY ("religion_key") REFERENCES "religions"("key") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "worship_board_members" ADD CONSTRAINT "worship_board_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
