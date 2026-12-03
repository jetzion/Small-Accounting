-- AlterTable
ALTER TABLE "vendor_refunds" ADD COLUMN     "expense_id" UUID,
ALTER COLUMN "vendor_payment_id" DROP NOT NULL;

-- CreateIndex
CREATE INDEX "vendor_refunds_expense_id_idx" ON "vendor_refunds"("expense_id");

-- AddForeignKey
ALTER TABLE "vendor_refunds" ADD CONSTRAINT "vendor_refunds_expense_id_fkey" FOREIGN KEY ("expense_id") REFERENCES "expenses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hand-written check: a refund is against one bill payment or one expense.
ALTER TABLE "vendor_refunds" ADD CONSTRAINT "vendor_refunds_source_check" CHECK (num_nonnulls("vendor_payment_id", "expense_id") = 1);
