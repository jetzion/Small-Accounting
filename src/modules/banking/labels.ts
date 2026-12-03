import type { BankAccountKind } from "@/generated/prisma/enums";

/** Display names for account types. */
export const KIND_LABELS: Record<BankAccountKind, string> = {
  checking: "Checking",
  savings: "Savings",
  cash: "Cash",
  credit_card: "Credit card",
  loan: "Loan",
  other: "Other",
};
