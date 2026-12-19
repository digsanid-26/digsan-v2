-- CreateTable
CREATE TABLE "religions" (
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "religions_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "worship_templates" (
    "id" TEXT NOT NULL,
    "religion_key" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "default_weight" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "unit" TEXT,
    "schedule_hint" JSONB,
    "approved_by_board_at" TIMESTAMP(3),
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "worship_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_worship_settings" (
    "user_id" TEXT NOT NULL,
    "religion_key" TEXT,
    "minus_enabled" BOOLEAN NOT NULL DEFAULT false,
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Jakarta',
    "lat" DOUBLE PRECISION,
    "lng" DOUBLE PRECISION,
    "quiet_start" TEXT,
    "quiet_end" TEXT,
    "device_only" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_worship_settings_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "user_worship_items" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "template_id" TEXT,
    "custom_name" TEXT,
    "kind" TEXT NOT NULL DEFAULT 'PLUS',
    "weight" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "target" DOUBLE PRECISION,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_worship_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "worship_schedules" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "item_id" TEXT NOT NULL,
    "rule" JSONB NOT NULL,
    "reminder" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "worship_schedules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "worship_logs" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "item_id" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL,
    "quantity" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "weight" DOUBLE PRECISION NOT NULL,
    "note" TEXT,
    "verified_by" TEXT,
    "verifier_ref" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "worship_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "worship_templates_religion_key_idx" ON "worship_templates"("religion_key");

-- CreateIndex
CREATE UNIQUE INDEX "worship_templates_religion_key_key_version_key" ON "worship_templates"("religion_key", "key", "version");

-- CreateIndex
CREATE INDEX "user_worship_items_user_id_hidden_idx" ON "user_worship_items"("user_id", "hidden");

-- CreateIndex
CREATE INDEX "worship_schedules_user_id_idx" ON "worship_schedules"("user_id");

-- CreateIndex
CREATE INDEX "worship_logs_user_id_at_idx" ON "worship_logs"("user_id", "at");

-- CreateIndex
CREATE INDEX "worship_logs_item_id_at_idx" ON "worship_logs"("item_id", "at");

-- AddForeignKey
ALTER TABLE "worship_templates" ADD CONSTRAINT "worship_templates_religion_key_fkey" FOREIGN KEY ("religion_key") REFERENCES "religions"("key") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_worship_settings" ADD CONSTRAINT "user_worship_settings_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_worship_items" ADD CONSTRAINT "user_worship_items_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "worship_schedules" ADD CONSTRAINT "worship_schedules_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "worship_schedules" ADD CONSTRAINT "worship_schedules_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "user_worship_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "worship_logs" ADD CONSTRAINT "worship_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "worship_logs" ADD CONSTRAINT "worship_logs_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "user_worship_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

