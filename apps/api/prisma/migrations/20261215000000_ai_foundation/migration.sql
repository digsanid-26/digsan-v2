-- CreateTable
CREATE TABLE "ai_providers" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "base_url" TEXT NOT NULL,
    "key_env_admin" TEXT NOT NULL,
    "key_env_member" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "ai_providers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_models" (
    "id" TEXT NOT NULL,
    "provider_id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "input_kinds" JSONB NOT NULL,
    "output_kind" TEXT NOT NULL,
    "pricing" JSONB,
    "context_length" INTEGER,
    "supports_zdr" BOOLEAN NOT NULL DEFAULT false,
    "is_enabled" BOOLEAN NOT NULL DEFAULT false,
    "is_stale" BOOLEAN NOT NULL DEFAULT false,
    "synced_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_models_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_tasks" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "modality" TEXT NOT NULL,
    "audience" TEXT NOT NULL,
    "primary_model_slug" TEXT NOT NULL,
    "fallback_models" JSONB NOT NULL DEFAULT '[]',
    "prompt_version_id" TEXT,
    "params" JSONB,
    "output_schema" JSONB,
    "privacy" TEXT NOT NULL DEFAULT 'standard',
    "credit_cost" INTEGER,
    "credit_formula" TEXT,
    "limits" JSONB,
    "budget_monthly_usd" DOUBLE PRECISION,
    "min_tier" TEXT,
    "is_enabled" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_tasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_prompt_versions" (
    "id" TEXT NOT NULL,
    "task_id" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "system_template" TEXT NOT NULL,
    "user_template" TEXT NOT NULL,
    "note" TEXT,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_prompt_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_brand_kits" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL DEFAULT 'default',
    "tone" TEXT NOT NULL,
    "palette" JSONB,
    "fonts" JSONB,
    "avoid_words" JSONB,
    "taglines" JSONB,
    "logo_asset_id" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_brand_kits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_generations" (
    "id" TEXT NOT NULL,
    "task_id" TEXT,
    "task_key" TEXT NOT NULL,
    "audience" TEXT NOT NULL,
    "model_slug" TEXT NOT NULL,
    "actor_user_id" TEXT,
    "status" TEXT NOT NULL,
    "prompt_tokens" INTEGER,
    "completion_tokens" INTEGER,
    "cost_usd" DOUBLE PRECISION,
    "duration_ms" INTEGER,
    "openrouter_id" TEXT,
    "input_summary" TEXT,
    "feedback" INTEGER,
    "error" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_generations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_jobs" (
    "id" TEXT NOT NULL,
    "task_id" TEXT,
    "task_key" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "input" JSONB NOT NULL,
    "result" JSONB,
    "error" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "actor_user_id" TEXT,
    "run_after" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_assets" (
    "id" TEXT NOT NULL,
    "media_asset_id" TEXT,
    "url" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "task_key" TEXT NOT NULL,
    "prompt" TEXT,
    "model_slug" TEXT,
    "cost_usd" DOUBLE PRECISION,
    "created_by_id" TEXT,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "meta" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_assets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_asset_usages" (
    "id" TEXT NOT NULL,
    "asset_id" TEXT NOT NULL,
    "ref_type" TEXT NOT NULL,
    "ref_id" TEXT NOT NULL,

    CONSTRAINT "ai_asset_usages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_budgets" (
    "id" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "scope_key" TEXT NOT NULL DEFAULT '',
    "monthly_limit_usd" DOUBLE PRECISION NOT NULL,
    "warn_notified_at" TIMESTAMP(3),
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_budgets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_settings" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_settings_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE UNIQUE INDEX "ai_providers_key_key" ON "ai_providers"("key");

-- CreateIndex
CREATE INDEX "ai_models_output_kind_is_enabled_idx" ON "ai_models"("output_kind", "is_enabled");

-- CreateIndex
CREATE UNIQUE INDEX "ai_models_provider_id_slug_key" ON "ai_models"("provider_id", "slug");

-- CreateIndex
CREATE UNIQUE INDEX "ai_tasks_key_key" ON "ai_tasks"("key");

-- CreateIndex
CREATE UNIQUE INDEX "ai_tasks_prompt_version_id_key" ON "ai_tasks"("prompt_version_id");

-- CreateIndex
CREATE INDEX "ai_tasks_audience_is_enabled_idx" ON "ai_tasks"("audience", "is_enabled");

-- CreateIndex
CREATE UNIQUE INDEX "ai_prompt_versions_task_id_version_key" ON "ai_prompt_versions"("task_id", "version");

-- CreateIndex
CREATE UNIQUE INDEX "ai_brand_kits_key_key" ON "ai_brand_kits"("key");

-- CreateIndex
CREATE INDEX "ai_generations_created_at_idx" ON "ai_generations"("created_at");

-- CreateIndex
CREATE INDEX "ai_generations_task_key_created_at_idx" ON "ai_generations"("task_key", "created_at");

-- CreateIndex
CREATE INDEX "ai_generations_audience_created_at_idx" ON "ai_generations"("audience", "created_at");

-- CreateIndex
CREATE INDEX "ai_jobs_status_run_after_idx" ON "ai_jobs"("status", "run_after");

-- CreateIndex
CREATE INDEX "ai_assets_status_created_at_idx" ON "ai_assets"("status", "created_at");

-- CreateIndex
CREATE INDEX "ai_assets_task_key_idx" ON "ai_assets"("task_key");

-- CreateIndex
CREATE UNIQUE INDEX "ai_asset_usages_asset_id_ref_type_ref_id_key" ON "ai_asset_usages"("asset_id", "ref_type", "ref_id");

-- CreateIndex
CREATE UNIQUE INDEX "ai_budgets_scope_scope_key_key" ON "ai_budgets"("scope", "scope_key");

-- AddForeignKey
ALTER TABLE "ai_models" ADD CONSTRAINT "ai_models_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "ai_providers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_tasks" ADD CONSTRAINT "ai_tasks_prompt_version_id_fkey" FOREIGN KEY ("prompt_version_id") REFERENCES "ai_prompt_versions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_prompt_versions" ADD CONSTRAINT "ai_prompt_versions_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "ai_tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_prompt_versions" ADD CONSTRAINT "ai_prompt_versions_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_generations" ADD CONSTRAINT "ai_generations_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "ai_tasks"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_generations" ADD CONSTRAINT "ai_generations_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_jobs" ADD CONSTRAINT "ai_jobs_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "ai_tasks"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_jobs" ADD CONSTRAINT "ai_jobs_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_assets" ADD CONSTRAINT "ai_assets_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_asset_usages" ADD CONSTRAINT "ai_asset_usages_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "ai_assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

