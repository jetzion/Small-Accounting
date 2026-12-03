-- CreateEnum
CREATE TYPE "BillStatus" AS ENUM ('draft', 'open', 'void');

-- CreateTable
CREATE TABLE "vendor_bills" (
    "id" UUID NOT NULL,
    "vendor_id" UUID NOT NULL,
    "bill_number" TEXT,
    "bill_date" DATE NOT NULL,
    "due_date" DATE NOT NULL,
    "description" TEXT,
    "total" DECIMAL(19,4) NOT NULL,
    "prior_paid" DECIMAL(19,4) NOT NULL DEFAULT 0,
    "status" "BillStatus" NOT NULL DEFAULT 'draft',
    "opened_at" TIMESTAMP(3),
    "voided_at" TIMESTAMP(3),
    "void_reason" TEXT,
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "vendor_bills_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vendor_bill_items" (
    "id" UUID NOT NULL,
    "bill_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "description" TEXT NOT NULL,
    "category_id" UUID NOT NULL,
    "amount" DECIMAL(19,4) NOT NULL,

    CONSTRAINT "vendor_bill_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "vendor_bills_due_date_idx" ON "vendor_bills"("due_date");

-- CreateIndex
CREATE UNIQUE INDEX "vendor_bills_vendor_id_bill_number_key" ON "vendor_bills"("vendor_id", "bill_number");

-- CreateIndex
CREATE INDEX "vendor_bill_items_category_id_idx" ON "vendor_bill_items"("category_id");

-- CreateIndex
CREATE UNIQUE INDEX "vendor_bill_items_bill_id_position_key" ON "vendor_bill_items"("bill_id", "position");

-- AddForeignKey
ALTER TABLE "vendor_bills" ADD CONSTRAINT "vendor_bills_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_bill_items" ADD CONSTRAINT "vendor_bill_items_bill_id_fkey" FOREIGN KEY ("bill_id") REFERENCES "vendor_bills"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_bill_items" ADD CONSTRAINT "vendor_bill_items_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "expense_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hand-written checks. Line amounts are positive: payments are split pro rata by them.
ALTER TABLE "vendor_bills" ADD CONSTRAINT "vendor_bills_amounts_check"
  CHECK ("total" > 0 AND "prior_paid" >= 0 AND "prior_paid" <= "total");
ALTER TABLE "vendor_bills" ADD CONSTRAINT "vendor_bills_dates_check" CHECK ("due_date" >= "bill_date");
ALTER TABLE "vendor_bills" ADD CONSTRAINT "vendor_bills_opened_check" CHECK (("status" = 'draft') = ("opened_at" IS NULL));
ALTER TABLE "vendor_bills" ADD CONSTRAINT "vendor_bills_void_check" CHECK (("status" = 'void') = ("void_reason" IS NOT NULL));
ALTER TABLE "vendor_bill_items" ADD CONSTRAINT "vendor_bill_items_amount_check" CHECK ("amount" > 0);
