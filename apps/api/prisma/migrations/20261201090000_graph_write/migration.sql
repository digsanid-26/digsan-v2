-- F3-08a: relationships asserted directly in the graph (by a user, not a
-- legacy tree) and per-user editor positions. Additive only.

-- AlterTable
ALTER TABLE "graph_assertions" ADD COLUMN     "user_id" TEXT,
ALTER COLUMN "tree_id" DROP NOT NULL;

-- Exactly one source per assertion.
ALTER TABLE "graph_assertions" ADD CONSTRAINT "graph_assertions_one_source"
  CHECK (("tree_id" IS NULL) <> ("user_id" IS NULL));

-- CreateTable
CREATE TABLE "tree_views" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "positions" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tree_views_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "tree_views_user_id_key" ON "tree_views"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "graph_assertions_user_id_kind_target_id_key" ON "graph_assertions"("user_id", "kind", "target_id");

-- AddForeignKey
ALTER TABLE "graph_assertions" ADD CONSTRAINT "graph_assertions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tree_views" ADD CONSTRAINT "tree_views_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
