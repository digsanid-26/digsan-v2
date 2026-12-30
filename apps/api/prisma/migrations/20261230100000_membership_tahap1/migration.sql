-- CreateEnum
CREATE TYPE "MembershipStatus" AS ENUM ('ACTIVE', 'GRACE', 'EXPIRED', 'REVOKED');

-- CreateEnum
CREATE TYPE "CommissionStatus" AS ENUM ('PENDING', 'AVAILABLE', 'PAID', 'VOID');

-- CreateEnum
CREATE TYPE "PayoutStatus" AS ENUM ('REQUESTED', 'APPROVED', 'PAID', 'REJECTED');

-- CreateEnum
CREATE TYPE "MembershipPaymentStatus" AS ENUM ('PENDING', 'PAID', 'EXPIRED', 'FAILED', 'REFUNDED');

-- CreateTable
CREATE TABLE "membership_tiers" (
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "price_monthly" INTEGER,
    "price_yearly" INTEGER,
    "benefits" JSONB,
    "grants_roles" TEXT[],
    "is_paid_by_digsan" BOOLEAN NOT NULL DEFAULT false,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "membership_tiers_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "memberships" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "tier_key" TEXT NOT NULL DEFAULT 'GENERAL',
    "status" "MembershipStatus" NOT NULL DEFAULT 'ACTIVE',
    "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMP(3),
    "grace_ends_at" TIMESTAMP(3),
    "source" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "memberships_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "membership_events" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "from_tier" TEXT,
    "to_tier" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "actor_id" TEXT,
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "membership_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "referrals" (
    "id" TEXT NOT NULL,
    "referrer_id" TEXT NOT NULL,
    "referred_user_id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "qualified_at" TIMESTAMP(3),
    "fraud_flags" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "referrals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "commission_entries" (
    "id" TEXT NOT NULL,
    "beneficiary_id" TEXT NOT NULL,
    "source_kind" TEXT NOT NULL,
    "source_id" TEXT NOT NULL,
    "level" INTEGER NOT NULL,
    "amount" INTEGER NOT NULL,
    "status" "CommissionStatus" NOT NULL DEFAULT 'PENDING',
    "available_at" TIMESTAMP(3) NOT NULL,
    "payout_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "commission_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payouts" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "method" TEXT,
    "status" "PayoutStatus" NOT NULL DEFAULT 'REQUESTED',
    "tax_withheld" INTEGER NOT NULL DEFAULT 0,
    "reference" TEXT,
    "npwp_validated" BOOLEAN NOT NULL DEFAULT false,
    "reviewed_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payouts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "membership_payments" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "tier_key" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "gateway" TEXT,
    "gateway_ref" TEXT,
    "status" "MembershipPaymentStatus" NOT NULL DEFAULT 'PENDING',
    "paid_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "membership_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kpi_snapshots" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "metrics" JSONB NOT NULL,
    "monetization_score" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "kpi_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "memberships_user_id_key" ON "memberships"("user_id");

-- CreateIndex
CREATE INDEX "memberships_status_expires_at_idx" ON "memberships"("status", "expires_at");

-- CreateIndex
CREATE INDEX "membership_events_user_id_created_at_idx" ON "membership_events"("user_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "referrals_referred_user_id_key" ON "referrals"("referred_user_id");

-- CreateIndex
CREATE INDEX "referrals_referrer_id_created_at_idx" ON "referrals"("referrer_id", "created_at");

-- CreateIndex
CREATE INDEX "commission_entries_beneficiary_id_status_idx" ON "commission_entries"("beneficiary_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "commission_entries_source_kind_source_id_beneficiary_id_lev_key" ON "commission_entries"("source_kind", "source_id", "beneficiary_id", "level");

-- CreateIndex
CREATE INDEX "payouts_user_id_status_idx" ON "payouts"("user_id", "status");

-- CreateIndex
CREATE INDEX "membership_payments_user_id_status_idx" ON "membership_payments"("user_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "kpi_snapshots_user_id_period_key" ON "kpi_snapshots"("user_id", "period");

-- AddForeignKey
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_tier_key_fkey" FOREIGN KEY ("tier_key") REFERENCES "membership_tiers"("key") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Seed 4 tier (idempoten) — build-fitur-keanggotaan.md §2
INSERT INTO "membership_tiers" ("key", "name", "price_monthly", "price_yearly", "benefits", "grants_roles", "is_paid_by_digsan", "sort_order", "updated_at")
VALUES
  ('GENERAL', 'Anggota', NULL, NULL, '["Silsilah keluarga penuh tanpa batas","Chat","Market dalam keluarga","Kerja sebagai pelanggan","Gamifikasi"]', '{}', false, 0, CURRENT_TIMESTAMP),
  ('AGEN', 'Agen Digsan', NULL, NULL, '["Semua manfaat Anggota","Tautan referal","Early access & lingkaran tak terbatas","Komisi level-1 dari pendapatan nyata","Market lingkaran terverifikasi"]', '{"super_user"}', false, 1, CURRENT_TIMESTAMP),
  ('SUPERAGEN', 'Superagen Digsan', NULL, NULL, '["Semua manfaat Agen","Komisi lebih tinggi + override level-2","Dasbor jaringan","Kuota iklan lokal","Tampilan bebas/ringan iklan","Prioritas dukungan"]', '{"super_user"}', false, 2, CURRENT_TIMESTAMP),
  ('FAMILY', 'Digsan Family', NULL, NULL, '["Semua manfaat Superagen","Bagi hasil iklan halaman keluarga","Honor kemitraan","Akses program permodalan"]', '{"super_user"}', true, 3, CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO NOTHING;

-- Setiap user lama otomatis GENERAL (MB-01 DoD)
INSERT INTO "memberships" ("id", "user_id", "tier_key", "status", "started_at", "source", "created_at", "updated_at")
SELECT 'mig-mb-' || u."id", u."id", 'GENERAL', 'ACTIVE', CURRENT_TIMESTAMP, 'migrasi', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "users" u
WHERE NOT EXISTS (SELECT 1 FROM "memberships" m WHERE m."user_id" = u."id");

-- MB-04: pemegang super_user lama menjadi AGEN (role-nya tetap — AGEN memang memberi super_user)
UPDATE "memberships" m SET "tier_key" = 'AGEN', "source" = 'migrasi-super-user', "updated_at" = CURRENT_TIMESTAMP
WHERE EXISTS (
  SELECT 1 FROM "user_roles" ur JOIN "roles" r ON r."id" = ur."role_id"
  WHERE ur."user_id" = m."user_id" AND r."name" = 'super_user'
);

-- Jejak audit migrasi
INSERT INTO "membership_events" ("id", "user_id", "from_tier", "to_tier", "reason", "created_at")
SELECT 'mig-ev-' || m."user_id", m."user_id", NULL, m."tier_key", 'migrasi', CURRENT_TIMESTAMP
FROM "memberships" m
WHERE m."source" IN ('migrasi', 'migrasi-super-user')
  AND NOT EXISTS (SELECT 1 FROM "membership_events" e WHERE e."id" = 'mig-ev-' || m."user_id");
