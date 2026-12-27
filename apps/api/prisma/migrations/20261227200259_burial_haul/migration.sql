-- AlterTable
ALTER TABLE "burials" ADD COLUMN     "haul_reminders" JSONB,
ADD COLUMN     "haul_reminders_sent" JSONB;
