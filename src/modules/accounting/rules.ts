import type { BankAccountKind } from "@/generated/prisma/client";
import type { Decimal } from "@/lib/money";
import { LedgerError, type PostingLine } from "./engine";
import { TRANSACTION_LABELS, type EnteredTransactionType } from "@/modules/banking/labels";

/** A money account as seen by posting rules. */
export interface RuleAccount {
  ledgerAccountId: string;
  kind: BankAccountKind;
}

export interface ManualTransactionInput {
  type: EnteredTransactionType;
  amount: Decimal;
  interestAmount: Decimal;
  from?: RuleAccount;
  to?: RuleAccount;
}

/** Ledger ids of the fixed accounts manual transactions post to. */
export interface ManualSystemAccounts {
  ownerContributions: string;
  ownerDistributions: string;
  otherIncome: string;
  interestExpense: string;
}

type Side = "asset" | "credit_card" | "loan" | "none";

/** Which kind of account each type takes as its source (from) and destination (to). */
const SIDES: Record<EnteredTransactionType, { from: Side; to: Side }> = {
  transfer: { from: "asset", to: "asset" },
  card_payment: { from: "asset", to: "credit_card" },
  loan_received: { from: "loan", to: "asset" },
  loan_payment: { from: "asset", to: "loan" },
  owner_contribution: { from: "none", to: "asset" },
  owner_distribution: { from: "asset", to: "none" },
  other_income: { from: "none", to: "asset" },
};

const LABELS: Record<Side, string> = {
  asset: "a bank or cash account",
  credit_card: "a credit card",
  loan: "a loan",
  none: "no account",
};

function sideOf(account?: RuleAccount): Side {
  if (!account) return "none";
  if (account.kind === "credit_card" || account.kind === "loan") return account.kind;
  return "asset";
}

function checkAccounts(input: ManualTransactionInput): void {
  const expected = SIDES[input.type];
  for (const end of ["from", "to"] as const) {
    if (sideOf(input[end]) !== expected[end]) {
      throw new LedgerError(`A ${TRANSACTION_LABELS[input.type].toLowerCase()} needs ${LABELS[expected[end]]} as its "${end}" account.`);
    }
  }
  if (input.from && input.from.ledgerAccountId === input.to?.ledgerAccountId) {
    throw new LedgerError("The from and to accounts must be different.");
  }
  if (!input.interestAmount.isZero() && input.type !== "loan_payment") {
    throw new LedgerError("Only a loan payment can include interest.");
  }
}

/**
 * Journal lines for a manual transaction. Money leaves `from` (credit) and
 * arrives at `to` (debit); owner and income types use a fixed account for
 * the missing side. A loan payment splits into principal and interest.
 */
export function manualTransactionLines(input: ManualTransactionInput, system: ManualSystemAccounts): PostingLine[] {
  checkAccounts(input);
  const { amount } = input;

  switch (input.type) {
    case "owner_contribution":
      return [{ accountId: input.to!.ledgerAccountId, debit: amount }, { accountId: system.ownerContributions, credit: amount }];
    case "other_income":
      return [{ accountId: input.to!.ledgerAccountId, debit: amount }, { accountId: system.otherIncome, credit: amount }];
    case "owner_distribution":
      return [{ accountId: system.ownerDistributions, debit: amount }, { accountId: input.from!.ledgerAccountId, credit: amount }];
    case "loan_payment": {
      const principal = amount.minus(input.interestAmount);
      const lines: PostingLine[] = [];
      if (!principal.isZero()) lines.push({ accountId: input.to!.ledgerAccountId, debit: principal });
      if (!input.interestAmount.isZero()) lines.push({ accountId: system.interestExpense, debit: input.interestAmount });
      lines.push({ accountId: input.from!.ledgerAccountId, credit: amount });
      return lines;
    }
    default:
      return [{ accountId: input.to!.ledgerAccountId, debit: amount }, { accountId: input.from!.ledgerAccountId, credit: amount }];
  }
}
