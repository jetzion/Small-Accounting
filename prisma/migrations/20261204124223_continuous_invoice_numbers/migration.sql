-- AlterTable
ALTER TABLE "business_settings" ADD COLUMN     "next_invoice_number" INTEGER NOT NULL DEFAULT 1001;

-- DropTable
DROP TABLE "invoice_sequences";


-- Start past any existing number already in the new PREFIX-NUMBER form (e.g. an imported INV-1005).
UPDATE "business_settings" s SET "next_invoice_number" = GREATEST(1001, COALESCE((
  SELECT MAX((substring(i."number" FROM '^' || s."invoice_prefix" || '-(\d+)$'))::int) + 1 FROM "invoices" i
), 0));
