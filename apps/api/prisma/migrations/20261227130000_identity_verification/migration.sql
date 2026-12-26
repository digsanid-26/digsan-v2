-- AlterTable
ALTER TABLE "users" ADD COLUMN     "identity_verified_at" TIMESTAMP(3);
-- CreateTable
CREATE TABLE "identity_verifications" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'MENUNGGU',
    "full_name" TEXT NOT NULL,
    "nik_last4" TEXT,
    "ktp_path" TEXT,
    "selfie_path" TEXT,
    "phone_otp_ok_at" TIMESTAMP(3),
    "reviewer_id" TEXT,
    "review_note" TEXT,
    "submitted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewed_at" TIMESTAMP(3),
    "expires_at" TIMESTAMP(3) NOT NULL,
    "files_purged_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "identity_verifications_pkey" PRIMARY KEY ("id")
);
-- CreateIndex
CREATE INDEX "identity_verifications_user_id_status_idx" ON "identity_verifications"("user_id", "status");
-- CreateIndex
CREATE INDEX "identity_verifications_status_submitted_at_idx" ON "identity_verifications"("status", "submitted_at");
-- AddForeignKey
ALTER TABLE "identity_verifications" ADD CONSTRAINT "identity_verifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
