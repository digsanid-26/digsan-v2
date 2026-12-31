-- AlterTable
ALTER TABLE "users" ADD COLUMN     "religion" TEXT,
ADD COLUMN     "religion_visibility" "PersonPrivacy" NOT NULL DEFAULT 'PRIVATE';
