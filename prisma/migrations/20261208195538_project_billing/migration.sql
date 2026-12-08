-- AlterTable
ALTER TABLE "projects" ADD COLUMN     "customer_id" UUID,
ADD COLUMN     "hourly_rate" DECIMAL(19,4);

-- AlterTable
ALTER TABLE "time_entries" ADD COLUMN     "invoice_id" UUID;

-- CreateIndex
CREATE INDEX "time_entries_invoice_id_idx" ON "time_entries"("invoice_id");

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "time_entries" ADD CONSTRAINT "time_entries_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE SET NULL ON UPDATE CASCADE;
