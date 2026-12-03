-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('cash', 'check', 'ach', 'wire', 'card', 'other');

-- CreateTable
CREATE TABLE "customer_payments" (
    "id" UUID NOT NULL,
    "invoice_id" UUID NOT NULL,
    "payment_date" DATE NOT NULL,
    "amount" DECIMAL(19,4) NOT NULL,
    "method" "PaymentMethod" NOT NULL,
    "bank_account_id" UUID NOT NULL,
    "reference" TEXT,
    "notes" TEXT,
    "voided_at" TIMESTAMP(3),
    "void_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "customer_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_refunds" (
    "id" UUID NOT NULL,
    "customer_payment_id" UUID NOT NULL,
    "refund_date" DATE NOT NULL,
    "amount" DECIMAL(19,4) NOT NULL,
    "bank_account_id" UUID NOT NULL,
    "reason" TEXT NOT NULL,
    "voided_at" TIMESTAMP(3),
    "void_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "customer_refunds_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "customer_payments_invoice_id_idx" ON "customer_payments"("invoice_id");

-- CreateIndex
CREATE INDEX "customer_refunds_customer_payment_id_idx" ON "customer_refunds"("customer_payment_id");

-- AddForeignKey
ALTER TABLE "customer_payments" ADD CONSTRAINT "customer_payments_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_payments" ADD CONSTRAINT "customer_payments_bank_account_id_fkey" FOREIGN KEY ("bank_account_id") REFERENCES "bank_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_refunds" ADD CONSTRAINT "customer_refunds_customer_payment_id_fkey" FOREIGN KEY ("customer_payment_id") REFERENCES "customer_payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_refunds" ADD CONSTRAINT "customer_refunds_bank_account_id_fkey" FOREIGN KEY ("bank_account_id") REFERENCES "bank_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hand-written: positive amounts; a void carries its reason.
ALTER TABLE "customer_payments" ADD CONSTRAINT "customer_payments_amount_check" CHECK ("amount" > 0);
ALTER TABLE "customer_payments" ADD CONSTRAINT "customer_payments_void_check"
  CHECK (("voided_at" IS NULL) = ("void_reason" IS NULL));
ALTER TABLE "customer_refunds" ADD CONSTRAINT "customer_refunds_amount_check" CHECK ("amount" > 0);
ALTER TABLE "customer_refunds" ADD CONSTRAINT "customer_refunds_void_check"
  CHECK (("voided_at" IS NULL) = ("void_reason" IS NULL));
