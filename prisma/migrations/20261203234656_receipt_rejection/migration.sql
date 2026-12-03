-- AlterTable
ALTER TABLE "receipts" ADD COLUMN     "reject_reason" TEXT,
ADD COLUMN     "rejected_at" TIMESTAMP(3);

-- Checks: a reason only with a rejection; a rejected receipt is not attached.
ALTER TABLE "receipts" ADD CONSTRAINT "receipts_reject_reason" CHECK (reject_reason IS NULL OR rejected_at IS NOT NULL);
ALTER TABLE "receipts" ADD CONSTRAINT "receipts_rejected_unattached" CHECK (rejected_at IS NULL OR expense_id IS NULL);
