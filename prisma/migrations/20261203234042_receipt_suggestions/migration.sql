-- CreateEnum
CREATE TYPE "CategorySource" AS ENUM ('history', 'ai');

-- AlterTable
ALTER TABLE "receipt_extractions" ADD COLUMN     "category_confidence" DECIMAL(3,2),
ADD COLUMN     "category_id" UUID,
ADD COLUMN     "category_reason" TEXT,
ADD COLUMN     "category_source" "CategorySource",
ADD COLUMN     "vendor_id" UUID;

-- AddForeignKey
ALTER TABLE "receipt_extractions" ADD CONSTRAINT "receipt_extractions_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receipt_extractions" ADD CONSTRAINT "receipt_extractions_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "expense_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Checks
ALTER TABLE "receipt_extractions" ADD CONSTRAINT "receipt_extractions_category_complete" CHECK (
  num_nonnulls(category_id, category_source, category_confidence) IN (0, 3));
ALTER TABLE "receipt_extractions" ADD CONSTRAINT "receipt_extractions_category_confidence" CHECK (category_confidence BETWEEN 0 AND 1);
