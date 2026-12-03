import type { BankAccountKind, ManualTransactionType } from "@/generated/prisma/enums";

/** Display names for account types. */
export const KIND_LABELS: Record<BankAccountKind, string> = {
  checking: "Checking",
  savings: "Savings",
  cash: "Cash",
  credit_card: "Credit card",
  loan: "Loan",
  other: "Other",
};

/** Display names for manual transaction types. */
export const TRANSACTION_LABELS: Record<ManualTransactionType, string> = {
  transfer: "Transfer between accounts",
  card_payment: "Credit card payment",
  loan_received: "Loan received",
  loan_payment: "Loan payment",
  owner_contribution: "Owner contribution",
  owner_distribution: "Owner draw",
  other_income: "Other income",
};
