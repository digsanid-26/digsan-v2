-- CreateTable
CREATE TABLE "coop_members" (
    "id" TEXT NOT NULL,
    "member_no" TEXT,
    "user_id" TEXT NOT NULL,
    "roleGroup" TEXT NOT NULL DEFAULT 'KONSUMEN',
    "status" TEXT NOT NULL DEFAULT 'CALON',
    "declared_wni" BOOLEAN NOT NULL DEFAULT false,
    "heir_name" TEXT,
    "heir_relation" TEXT,
    "heir_phone" TEXT,
    "joined_at" TIMESTAMP(3),
    "approved_by_id" TEXT,
    "stopped_at" TIMESTAMP(3),
    "stop_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "coop_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "coop_saving_entries" (
    "id" TEXT NOT NULL,
    "member_id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "direction" TEXT NOT NULL,
    "amount" DECIMAL(16,2) NOT NULL,
    "proof_url" TEXT,
    "note" TEXT,
    "period" TEXT,
    "status" TEXT NOT NULL DEFAULT 'MENUNGGU',
    "confirmed_by_id" TEXT,
    "confirmed_at" TIMESTAMP(3),
    "reject_note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "coop_saving_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "coop_units" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "status" TEXT NOT NULL DEFAULT 'AKTIF',
    "legal_doc_url" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "coop_units_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "coop_roles" (
    "id" TEXT NOT NULL,
    "member_id" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "period_start" TIMESTAMP(3) NOT NULL,
    "period_end" TIMESTAMP(3),
    "sk_url" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "coop_roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "coop_meetings" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'RAT',
    "title" TEXT NOT NULL,
    "scheduled_at" TIMESTAMP(3) NOT NULL,
    "agenda" JSONB NOT NULL DEFAULT '[]',
    "status" TEXT NOT NULL DEFAULT 'DIJADWALKAN',
    "quorum_percent" INTEGER NOT NULL DEFAULT 50,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "coop_meetings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "coop_resolutions" (
    "id" TEXT NOT NULL,
    "meeting_id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DIBUKA',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "coop_resolutions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "coop_votes" (
    "id" TEXT NOT NULL,
    "resolution_id" TEXT NOT NULL,
    "member_id" TEXT NOT NULL,
    "choice" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "coop_votes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "coop_participations" (
    "id" TEXT NOT NULL,
    "unit_id" TEXT NOT NULL,
    "member_id" TEXT NOT NULL,
    "amount" DECIMAL(16,2) NOT NULL,
    "nisbah_percent" DECIMAL(5,2) NOT NULL,
    "akad_date" TIMESTAMP(3) NOT NULL,
    "akad_doc_url" TEXT,
    "status" TEXT NOT NULL DEFAULT 'AKTIF',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "coop_participations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "coop_distributions" (
    "id" TEXT NOT NULL,
    "member_id" TEXT NOT NULL,
    "unit_id" TEXT,
    "kind" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "amount" DECIMAL(16,2) NOT NULL,
    "confirmed_by_id" TEXT,
    "note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "coop_distributions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "coop_events" (
    "id" TEXT NOT NULL,
    "actor_id" TEXT,
    "kind" TEXT NOT NULL,
    "data" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "coop_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "coop_settings" (
    "id" TEXT NOT NULL DEFAULT 'main',
    "pokok_amount" DECIMAL(16,2) NOT NULL DEFAULT 100000,
    "wajib_amount" DECIMAL(16,2) NOT NULL DEFAULT 50000,
    "quorum_percent" INTEGER NOT NULL DEFAULT 50,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "coop_settings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "coop_members_member_no_key" ON "coop_members"("member_no");

-- CreateIndex
CREATE UNIQUE INDEX "coop_members_user_id_key" ON "coop_members"("user_id");

-- CreateIndex
CREATE INDEX "coop_members_status_idx" ON "coop_members"("status");

-- CreateIndex
CREATE INDEX "coop_saving_entries_member_id_kind_idx" ON "coop_saving_entries"("member_id", "kind");

-- CreateIndex
CREATE INDEX "coop_saving_entries_status_idx" ON "coop_saving_entries"("status");

-- CreateIndex
CREATE UNIQUE INDEX "coop_units_slug_key" ON "coop_units"("slug");

-- CreateIndex
CREATE INDEX "coop_roles_role_period_end_idx" ON "coop_roles"("role", "period_end");

-- CreateIndex
CREATE UNIQUE INDEX "coop_votes_resolution_id_member_id_key" ON "coop_votes"("resolution_id", "member_id");

-- CreateIndex
CREATE INDEX "coop_participations_unit_id_status_idx" ON "coop_participations"("unit_id", "status");

-- CreateIndex
CREATE INDEX "coop_distributions_member_id_period_idx" ON "coop_distributions"("member_id", "period");

-- CreateIndex
CREATE INDEX "coop_events_kind_created_at_idx" ON "coop_events"("kind", "created_at");

-- AddForeignKey
ALTER TABLE "coop_members" ADD CONSTRAINT "coop_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coop_saving_entries" ADD CONSTRAINT "coop_saving_entries_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "coop_members"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coop_roles" ADD CONSTRAINT "coop_roles_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "coop_members"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coop_resolutions" ADD CONSTRAINT "coop_resolutions_meeting_id_fkey" FOREIGN KEY ("meeting_id") REFERENCES "coop_meetings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coop_votes" ADD CONSTRAINT "coop_votes_resolution_id_fkey" FOREIGN KEY ("resolution_id") REFERENCES "coop_resolutions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coop_votes" ADD CONSTRAINT "coop_votes_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "coop_members"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coop_participations" ADD CONSTRAINT "coop_participations_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "coop_units"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coop_participations" ADD CONSTRAINT "coop_participations_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "coop_members"("id") ON DELETE CASCADE ON UPDATE CASCADE;

