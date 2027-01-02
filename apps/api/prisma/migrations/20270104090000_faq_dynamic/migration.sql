-- CreateTable
CREATE TABLE "faq_items" (
    "id" TEXT NOT NULL,
    "group_title" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "answer" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_published" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "faq_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "faq_suggestions" (
    "id" TEXT NOT NULL,
    "representative" TEXT NOT NULL,
    "examples" JSONB NOT NULL DEFAULT '[]',
    "question_count" INTEGER NOT NULL DEFAULT 1,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "draft_answer" TEXT,
    "draft_sources" JSONB,
    "faq_item_id" TEXT,
    "admin_note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "faq_suggestions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "faq_items_is_published_sort_order_idx" ON "faq_items"("is_published", "sort_order");

-- CreateIndex
CREATE INDEX "faq_suggestions_status_question_count_idx" ON "faq_suggestions"("status", "question_count");

