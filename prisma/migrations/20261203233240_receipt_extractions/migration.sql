-- CreateEnum
CREATE TYPE "ExtractionStatus" AS ENUM ('succeeded', 'failed');

-- CreateTable
CREATE TABLE "receipt_extractions" (
    "id" UUID NOT NULL,
    "receipt_id" UUID NOT NULL,
    "model" TEXT NOT NULL,
    "status" "ExtractionStatus" NOT NULL,
    "raw" JSONB,
    "result" JSONB,
    "warnings" TEXT[],
    "confidence" DECIMAL(3,2),
    "error" TEXT,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "receipt_extractions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "receipt_extractions_receipt_id_created_at_idx" ON "receipt_extractions"("receipt_id", "created_at");

-- AddForeignKey
ALTER TABLE "receipt_extractions" ADD CONSTRAINT "receipt_extractions_receipt_id_fkey" FOREIGN KEY ("receipt_id") REFERENCES "receipts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receipt_extractions" ADD CONSTRAINT "receipt_extractions_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Checks
ALTER TABLE "receipt_extractions" ALTER COLUMN "warnings" SET NOT NULL;
ALTER TABLE "receipt_extractions" ADD CONSTRAINT "receipt_extractions_outcome" CHECK (
  (status = 'succeeded' AND result IS NOT NULL AND error IS NULL) OR
  (status = 'failed' AND result IS NULL AND error IS NOT NULL));
ALTER TABLE "receipt_extractions" ADD CONSTRAINT "receipt_extractions_confidence" CHECK (confidence BETWEEN 0 AND 1);
