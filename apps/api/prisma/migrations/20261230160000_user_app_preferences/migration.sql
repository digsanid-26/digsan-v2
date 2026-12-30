-- CreateTable
CREATE TABLE "user_app_preferences" (
    "user_id" TEXT NOT NULL,
    "app_key" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_app_preferences_pkey" PRIMARY KEY ("user_id","app_key")
);

-- AddForeignKey
ALTER TABLE "user_app_preferences" ADD CONSTRAINT "user_app_preferences_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

