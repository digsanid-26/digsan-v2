-- AlterTable
ALTER TABLE "users" ADD COLUMN     "ai_consents" JSONB;

-- AlterTable
ALTER TABLE "point_types" ADD COLUMN     "exchangeable" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "ai_credit_ledger" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "ref_key" TEXT,
    "task_key" TEXT,
    "generation_id" TEXT,
    "meta" JSONB,
    "expires_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_credit_ledger_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ai_credit_ledger_ref_key_key" ON "ai_credit_ledger"("ref_key");

-- CreateIndex
CREATE INDEX "ai_credit_ledger_user_id_created_at_idx" ON "ai_credit_ledger"("user_id", "created_at");

-- AddForeignKey
ALTER TABLE "ai_credit_ledger" ADD CONSTRAINT "ai_credit_ledger_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

