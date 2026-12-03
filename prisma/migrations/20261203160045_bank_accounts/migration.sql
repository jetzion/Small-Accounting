-- CreateEnum
CREATE TYPE "BankAccountKind" AS ENUM ('checking', 'savings', 'cash', 'credit_card', 'loan', 'other');

-- CreateTable
CREATE TABLE "bank_accounts" (
    "id" UUID NOT NULL,
    "ledger_account_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "BankAccountKind" NOT NULL,
    "institution" TEXT,
    "description" TEXT,
    "opening_balance" DECIMAL(19,4) NOT NULL DEFAULT 0,
    "opening_balance_date" DATE NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "bank_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "bank_accounts_ledger_account_id_key" ON "bank_accounts"("ledger_account_id");

-- AddForeignKey
ALTER TABLE "bank_accounts" ADD CONSTRAINT "bank_accounts_ledger_account_id_fkey" FOREIGN KEY ("ledger_account_id") REFERENCES "ledger_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
