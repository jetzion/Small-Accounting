-- CreateTable
CREATE TABLE "vendor_payments" (
    "id" UUID NOT NULL,
    "bill_id" UUID NOT NULL,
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

    CONSTRAINT "vendor_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vendor_refunds" (
    "id" UUID NOT NULL,
    "vendor_payment_id" UUID NOT NULL,
    "refund_date" DATE NOT NULL,
    "amount" DECIMAL(19,4) NOT NULL,
    "bank_account_id" UUID NOT NULL,
    "reason" TEXT NOT NULL,
    "voided_at" TIMESTAMP(3),
    "void_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "vendor_refunds_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "vendor_payments_bill_id_idx" ON "vendor_payments"("bill_id");

-- CreateIndex
CREATE INDEX "vendor_refunds_vendor_payment_id_idx" ON "vendor_refunds"("vendor_payment_id");

-- AddForeignKey
ALTER TABLE "vendor_payments" ADD CONSTRAINT "vendor_payments_bill_id_fkey" FOREIGN KEY ("bill_id") REFERENCES "vendor_bills"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_payments" ADD CONSTRAINT "vendor_payments_bank_account_id_fkey" FOREIGN KEY ("bank_account_id") REFERENCES "bank_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_refunds" ADD CONSTRAINT "vendor_refunds_vendor_payment_id_fkey" FOREIGN KEY ("vendor_payment_id") REFERENCES "vendor_payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_refunds" ADD CONSTRAINT "vendor_refunds_bank_account_id_fkey" FOREIGN KEY ("bank_account_id") REFERENCES "bank_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hand-written checks.
ALTER TABLE "vendor_payments" ADD CONSTRAINT "vendor_payments_amount_check" CHECK ("amount" > 0);
ALTER TABLE "vendor_payments" ADD CONSTRAINT "vendor_payments_void_check"
  CHECK (("voided_at" IS NULL) = ("void_reason" IS NULL));
ALTER TABLE "vendor_refunds" ADD CONSTRAINT "vendor_refunds_amount_check" CHECK ("amount" > 0);
ALTER TABLE "vendor_refunds" ADD CONSTRAINT "vendor_refunds_void_check"
  CHECK (("voided_at" IS NULL) = ("void_reason" IS NULL));
