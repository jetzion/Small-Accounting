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

/** Types entered on the transaction form; an opening balance correction comes from its bank account. */
export type EnteredTransactionType = Exclude<ManualTransactionType, "opening_balance_correction">;

/** Display names for the types entered on the transaction form. */
export const ENTERED_TRANSACTION_LABELS: Record<EnteredTransactionType, string> = {
  transfer: "Transfer between accounts",
  card_payment: "Credit card payment",
  loan_received: "Loan received",
  loan_payment: "Loan payment",
  owner_contribution: "Owner contribution",
  owner_distribution: "Owner draw",
  other_income: "Other income",
};

/** Display names for every manual transaction type. */
export const TRANSACTION_LABELS: Record<ManualTransactionType, string> = {
  ...ENTERED_TRANSACTION_LABELS,
  opening_balance_correction: "Opening balance correction",
};
