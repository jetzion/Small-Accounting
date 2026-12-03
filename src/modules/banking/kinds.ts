import type { BankAccountKind } from "@/generated/prisma/client";

/** Accounts customer payments are deposited to: money held, not cards or loans. */
export const DEPOSIT_KINDS: BankAccountKind[] = ["checking", "savings", "cash", "other"];

/** Accounts money can be paid from, and vendor refunds returned to: every kind but loans. */
export const PAYING_KINDS: BankAccountKind[] = [...DEPOSIT_KINDS, "credit_card"];
