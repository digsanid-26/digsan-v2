-- CreateEnum
CREATE TYPE "InviteStatus" AS ENUM ('PENDING', 'ACCEPTED', 'CANCELLED', 'EXPIRED');

-- CreateTable
CREATE TABLE "person_invites" (
    "id" TEXT NOT NULL,
    "person_id" TEXT NOT NULL,
    "inviter_id" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "message" TEXT,
    "token" TEXT NOT NULL,
    "status" "InviteStatus" NOT NULL DEFAULT 'PENDING',
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "person_invites_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "person_invites_token_key" ON "person_invites"("token");

-- CreateIndex
CREATE INDEX "person_invites_email_idx" ON "person_invites"("email");

-- CreateIndex
CREATE INDEX "person_invites_status_idx" ON "person_invites"("status");

-- AddForeignKey
ALTER TABLE "person_invites" ADD CONSTRAINT "person_invites_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "person_invites" ADD CONSTRAINT "person_invites_inviter_id_fkey" FOREIGN KEY ("inviter_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

