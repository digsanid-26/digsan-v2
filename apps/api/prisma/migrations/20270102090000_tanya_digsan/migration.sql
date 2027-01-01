-- AlterTable
ALTER TABLE "ai_knowledge_chunks" ADD COLUMN     "anchor" TEXT,
ADD COLUMN     "audience" TEXT NOT NULL DEFAULT 'member',
ADD COLUMN     "char_end" INTEGER,
ADD COLUMN     "char_start" INTEGER,
ADD COLUMN     "content_hash" TEXT,
ADD COLUMN     "doc_title" TEXT,
ADD COLUMN     "url" TEXT;

-- CreateTable
CREATE TABLE "ai_qa_logs" (
    "id" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "config_key" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "answer" TEXT NOT NULL,
    "rewritten_query" TEXT,
    "retrieved_ids" JSONB NOT NULL DEFAULT '[]',
    "relevant_ids" JSONB NOT NULL DEFAULT '[]',
    "sources" JSONB NOT NULL DEFAULT '[]',
    "citation_verified" BOOLEAN NOT NULL,
    "latency_ms" INTEGER NOT NULL,
    "cost_usd" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "trace" JSONB NOT NULL DEFAULT '[]',
    "ip_hash" TEXT,
    "eval_run_id" TEXT,
    "eval_item_id" TEXT,
    "doc_hit" BOOLEAN,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_qa_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_qa_eval_items" (
    "id" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "answerable" BOOLEAN NOT NULL,
    "expected_doc" TEXT,
    "reference_answer" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_qa_eval_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ai_qa_logs_created_at_idx" ON "ai_qa_logs"("created_at");

-- CreateIndex
CREATE INDEX "ai_qa_logs_ip_hash_created_at_idx" ON "ai_qa_logs"("ip_hash", "created_at");

-- CreateIndex
CREATE INDEX "ai_qa_logs_channel_created_at_idx" ON "ai_qa_logs"("channel", "created_at");

-- CreateIndex
CREATE INDEX "ai_qa_logs_eval_run_id_idx" ON "ai_qa_logs"("eval_run_id");

-- CreateIndex
CREATE INDEX "ai_knowledge_chunks_audience_idx" ON "ai_knowledge_chunks"("audience");

