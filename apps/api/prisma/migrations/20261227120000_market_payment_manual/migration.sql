-- CreateTable
CREATE TABLE "market_payment_methods" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "label" TEXT,
    "bank_name" TEXT,
    "account_number" TEXT,
    "account_holder" TEXT,
    "qris_image_url" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "market_payment_methods_pkey" PRIMARY KEY ("id")
);
-- CreateTable
CREATE TABLE "market_payments" (
    "id" TEXT NOT NULL,
    "deal_id" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "method_kind" TEXT NOT NULL,
    "method_label" TEXT,
    "proof_url" TEXT,
    "note" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DIAJUKAN',
    "marked_by_id" TEXT NOT NULL,
    "marked_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "confirmed_at" TIMESTAMP(3),
    "reject_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "market_payments_pkey" PRIMARY KEY ("id")
);
-- CreateIndex
CREATE INDEX "market_payment_methods_user_id_active_idx" ON "market_payment_methods"("user_id", "active");
-- CreateIndex
CREATE UNIQUE INDEX "market_payments_deal_id_key" ON "market_payments"("deal_id");
-- AddForeignKey
ALTER TABLE "market_payment_methods" ADD CONSTRAINT "market_payment_methods_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "market_payments" ADD CONSTRAINT "market_payments_deal_id_fkey" FOREIGN KEY ("deal_id") REFERENCES "market_deals"("id") ON DELETE CASCADE ON UPDATE CASCADE;
