-- CreateTable
CREATE TABLE "ai_prompt_presets" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "fragment" TEXT NOT NULL DEFAULT '',
    "brief_patch" JSONB,
    "example_url" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_prompt_presets_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ai_prompt_presets_key_key" ON "ai_prompt_presets"("key");

-- CreateIndex
CREATE INDEX "ai_prompt_presets_category_is_active_idx" ON "ai_prompt_presets"("category", "is_active");

