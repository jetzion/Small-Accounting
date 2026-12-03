-- CreateEnum
CREATE TYPE "ManualTransactionType" AS ENUM ('transfer', 'card_payment', 'loan_received', 'loan_payment', 'owner_contribution', 'owner_distribution', 'other_income');

-- CreateTable
CREATE TABLE "manual_transactions" (
    "id" UUID NOT NULL,
    "type" "ManualTransactionType" NOT NULL,
    "txn_date" DATE NOT NULL,
    "amount" DECIMAL(19,4) NOT NULL,
    "interest_amount" DECIMAL(19,4) NOT NULL DEFAULT 0,
    "from_bank_account_id" UUID,
    "to_bank_account_id" UUID,
    "memo" TEXT,
    "voided_at" TIMESTAMP(3),
    "void_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "manual_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "manual_transactions_txn_date_idx" ON "manual_transactions"("txn_date");

-- AddForeignKey
ALTER TABLE "manual_transactions" ADD CONSTRAINT "manual_transactions_from_bank_account_id_fkey" FOREIGN KEY ("from_bank_account_id") REFERENCES "bank_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "manual_transactions" ADD CONSTRAINT "manual_transactions_to_bank_account_id_fkey" FOREIGN KEY ("to_bank_account_id") REFERENCES "bank_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hand-written: positive amounts, interest within the amount.
ALTER TABLE "manual_transactions" ADD CONSTRAINT "manual_transactions_amount_check"
  CHECK ("amount" > 0 AND "interest_amount" >= 0 AND "interest_amount" <= "amount");
