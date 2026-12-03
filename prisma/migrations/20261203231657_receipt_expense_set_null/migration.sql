-- DropForeignKey
ALTER TABLE "receipts" DROP CONSTRAINT "receipts_expense_id_fkey";

-- AddForeignKey
ALTER TABLE "receipts" ADD CONSTRAINT "receipts_expense_id_fkey" FOREIGN KEY ("expense_id") REFERENCES "expenses"("id") ON DELETE SET NULL ON UPDATE CASCADE;
