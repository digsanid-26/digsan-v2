-- CreateTable
CREATE TABLE "market_categories" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "parent_id" TEXT,
    "forbidden" BOOLEAN NOT NULL DEFAULT false,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "market_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "market_listings" (
    "id" TEXT NOT NULL,
    "owner_id" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "object_kind" TEXT NOT NULL DEFAULT 'BARANG',
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "category_id" TEXT,
    "price" DECIMAL(14,2),
    "price_unit" TEXT,
    "deposit" DECIMAL(14,2),
    "condition" TEXT,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "circle" TEXT NOT NULL DEFAULT 'BESAR',
    "circle_depth" INTEGER,
    "district" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAF',
    "expires_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "market_listings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "market_photos" (
    "id" TEXT NOT NULL,
    "listing_id" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "market_photos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "market_deals" (
    "id" TEXT NOT NULL,
    "listing_id" TEXT NOT NULL,
    "requester_id" TEXT NOT NULL,
    "owner_id" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DIAJUKAN',
    "agreed_price" DECIMAL(14,2),
    "start_at" TIMESTAMP(3),
    "due_at" TIMESTAMP(3),
    "swap_listing_id" TEXT,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "chat_room_id" TEXT,
    "serial_no" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "market_deals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "market_deal_revisions" (
    "id" TEXT NOT NULL,
    "deal_id" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "terms" JSONB NOT NULL,
    "proposed_by_id" TEXT NOT NULL,
    "accepted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "market_deal_revisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "market_handovers" (
    "id" TEXT NOT NULL,
    "deal_id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "confirmed_by_owner_at" TIMESTAMP(3),
    "confirmed_by_requester_at" TIMESTAMP(3),
    "photos" JSONB NOT NULL DEFAULT '[]',
    "note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "market_handovers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "market_thanks" (
    "id" TEXT NOT NULL,
    "deal_id" TEXT NOT NULL,
    "from_id" TEXT NOT NULL,
    "to_id" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "is_public" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "market_thanks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "market_reports" (
    "id" TEXT NOT NULL,
    "target_kind" TEXT NOT NULL,
    "target_id" TEXT NOT NULL,
    "reporter_id" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'BARU',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "market_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "family_ledgers" (
    "id" TEXT NOT NULL,
    "creditor_id" TEXT NOT NULL,
    "debtor_id" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "note" TEXT,
    "due_at" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'DIAJUKAN',
    "confirmed_by_debtor_at" TIMESTAMP(3),
    "settled_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "family_ledgers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "market_categories_slug_key" ON "market_categories"("slug");

-- CreateIndex
CREATE INDEX "market_listings_status_mode_circle_idx" ON "market_listings"("status", "mode", "circle");

-- CreateIndex
CREATE INDEX "market_listings_owner_id_idx" ON "market_listings"("owner_id");

-- CreateIndex
CREATE INDEX "market_photos_listing_id_idx" ON "market_photos"("listing_id");

-- CreateIndex
CREATE UNIQUE INDEX "market_deals_serial_no_key" ON "market_deals"("serial_no");

-- CreateIndex
CREATE INDEX "market_deals_listing_id_status_idx" ON "market_deals"("listing_id", "status");

-- CreateIndex
CREATE INDEX "market_deals_requester_id_status_idx" ON "market_deals"("requester_id", "status");

-- CreateIndex
CREATE INDEX "market_deals_owner_id_status_idx" ON "market_deals"("owner_id", "status");

-- CreateIndex
CREATE INDEX "market_deal_revisions_deal_id_revision_idx" ON "market_deal_revisions"("deal_id", "revision");

-- CreateIndex
CREATE INDEX "market_handovers_deal_id_kind_idx" ON "market_handovers"("deal_id", "kind");

-- CreateIndex
CREATE INDEX "market_thanks_deal_id_idx" ON "market_thanks"("deal_id");

-- CreateIndex
CREATE INDEX "market_thanks_to_id_is_public_idx" ON "market_thanks"("to_id", "is_public");

-- CreateIndex
CREATE INDEX "market_reports_status_idx" ON "market_reports"("status");

-- CreateIndex
CREATE INDEX "family_ledgers_creditor_id_status_idx" ON "family_ledgers"("creditor_id", "status");

-- CreateIndex
CREATE INDEX "family_ledgers_debtor_id_status_idx" ON "family_ledgers"("debtor_id", "status");

-- AddForeignKey
ALTER TABLE "market_listings" ADD CONSTRAINT "market_listings_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "market_listings" ADD CONSTRAINT "market_listings_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "market_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "market_photos" ADD CONSTRAINT "market_photos_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "market_listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "market_deals" ADD CONSTRAINT "market_deals_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "market_listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "market_deals" ADD CONSTRAINT "market_deals_requester_id_fkey" FOREIGN KEY ("requester_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "market_deals" ADD CONSTRAINT "market_deals_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "market_deals" ADD CONSTRAINT "market_deals_swap_listing_id_fkey" FOREIGN KEY ("swap_listing_id") REFERENCES "market_listings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "market_deal_revisions" ADD CONSTRAINT "market_deal_revisions_deal_id_fkey" FOREIGN KEY ("deal_id") REFERENCES "market_deals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "market_handovers" ADD CONSTRAINT "market_handovers_deal_id_fkey" FOREIGN KEY ("deal_id") REFERENCES "market_deals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "market_thanks" ADD CONSTRAINT "market_thanks_deal_id_fkey" FOREIGN KEY ("deal_id") REFERENCES "market_deals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_ledgers" ADD CONSTRAINT "family_ledgers_creditor_id_fkey" FOREIGN KEY ("creditor_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_ledgers" ADD CONSTRAINT "family_ledgers_debtor_id_fkey" FOREIGN KEY ("debtor_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

