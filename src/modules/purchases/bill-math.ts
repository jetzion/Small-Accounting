import type { Decimal } from "@/lib/money";

export type BillDisplayStatus = "draft" | "open" | "partially_paid" | "paid" | "overdue" | "void";

/** Status shown to the user, from the stored status and the net amount paid. */
export function billStatus(bill: { status: "draft" | "open" | "void"; total: Decimal; dueDate: Date }, paid: Decimal, today: Date): BillDisplayStatus {
  if (bill.status !== "open") return bill.status;
  if (bill.total.minus(paid).lessThanOrEqualTo(0)) return "paid";
  if (bill.dueDate < today) return "overdue";
  return paid.greaterThan(0) ? "partially_paid" : "open";
}
