-- AlterTable
ALTER TABLE "receipts" ADD COLUMN     "manual_transaction_id" UUID;

-- CreateIndex
CREATE INDEX "receipts_manual_transaction_id_idx" ON "receipts"("manual_transaction_id");

-- AddForeignKey
ALTER TABLE "receipts" ADD CONSTRAINT "receipts_manual_transaction_id_fkey" FOREIGN KEY ("manual_transaction_id") REFERENCES "manual_transactions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Raw SQL: attached to an expense or a transaction, never both; a rejected receipt is attached to neither.
ALTER TABLE "receipts" ADD CONSTRAINT "receipts_one_attachment" CHECK (expense_id IS NULL OR manual_transaction_id IS NULL);
ALTER TABLE "receipts" DROP CONSTRAINT "receipts_rejected_unattached";
ALTER TABLE "receipts" ADD CONSTRAINT "receipts_rejected_unattached" CHECK (rejected_at IS NULL OR (expense_id IS NULL AND manual_transaction_id IS NULL));
