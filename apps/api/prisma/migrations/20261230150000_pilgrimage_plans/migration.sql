-- CreateTable
CREATE TABLE "pilgrimage_plans" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "stops" JSONB NOT NULL,
    "share_token" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pilgrimage_plans_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "pilgrimage_plans_share_token_key" ON "pilgrimage_plans"("share_token");

-- AddForeignKey
ALTER TABLE "pilgrimage_plans" ADD CONSTRAINT "pilgrimage_plans_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

