-- CreateTable
CREATE TABLE "legacy_tree_snapshots" (
    "id" TEXT NOT NULL,
    "tree_id" TEXT NOT NULL,
    "user_id" TEXT,
    "tree_name" TEXT,
    "slug" TEXT,
    "layout" JSONB NOT NULL,
    "archived_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "legacy_tree_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "legacy_tree_snapshots_tree_id_key" ON "legacy_tree_snapshots"("tree_id");


-- F3-07 — archive every tree's layoutMembers before the column is dropped.
-- Idempotent: trees already archived keep their first snapshot.
INSERT INTO "legacy_tree_snapshots" ("id", "tree_id", "user_id", "tree_name", "slug", "layout", "archived_at")
SELECT gen_random_uuid()::text, t."id", t."user_id", t."name", t."slug", t."layout_members", NOW()
FROM "family_trees" t
WHERE t."layout_members" IS NOT NULL
  AND t."layout_members"::text NOT IN ('{}', 'null')
ON CONFLICT ("tree_id") DO NOTHING;
