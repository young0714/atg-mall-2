-- AlterTable (additive, nullable: safe to run before the code is deployed)
ALTER TABLE "SiteSale" ADD COLUMN IF NOT EXISTS "orderByDate" TIMESTAMP(3);
ALTER TABLE "SiteSale" ADD COLUMN IF NOT EXISTS "orderByMessage" TEXT;
ALTER TABLE "SiteSale" ADD COLUMN IF NOT EXISTS "afterOrderByMessage" TEXT;
