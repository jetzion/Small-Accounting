import type { Expense, ManualTransaction } from "@/generated/prisma/client";
import { formatDate } from "@/lib/dates";
import { formatUSD } from "@/lib/money";
import { TRANSACTION_LABELS } from "@/modules/banking/labels";

/** How an expense is named where a receipt is attached, e.g. "Dec 3, 2026 - Parking - $12.00". */
export const expenseLabel = (e: Pick<Expense, "expenseDate" | "description" | "amount">) => `${formatDate(e.expenseDate)} - ${e.description} - ${formatUSD(e.amount)}`;

/** The same for a transaction, e.g. "Feb 1, 2026 - Owner contribution - $500.00". */
export const transactionLabel = (t: Pick<ManualTransaction, "txnDate" | "type" | "amount">) => `${formatDate(t.txnDate)} - ${TRANSACTION_LABELS[t.type]} - ${formatUSD(t.amount)}`;
