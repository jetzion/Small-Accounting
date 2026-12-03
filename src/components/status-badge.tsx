import type { BillDisplayStatus } from "@/modules/purchases/bill-math";
import type { InvoiceDisplayStatus } from "@/modules/sales/invoice-math";
import { cn } from "@/lib/utils";

type Status = InvoiceDisplayStatus | BillDisplayStatus | "posted";

const LABELS: Record<Status, string> = {
  draft: "Draft",
  sent: "Sent",
  open: "Open",
  posted: "Posted",
  partially_paid: "Partially paid",
  paid: "Paid",
  overdue: "Overdue",
  void: "Void",
};

const STYLES: Record<Status, string> = {
  draft: "bg-muted text-muted-foreground",
  sent: "bg-blue-100 text-blue-900 dark:bg-blue-950 dark:text-blue-200",
  open: "bg-blue-100 text-blue-900 dark:bg-blue-950 dark:text-blue-200",
  posted: "bg-green-100 text-green-900 dark:bg-green-950 dark:text-green-200",
  partially_paid: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  paid: "bg-green-100 text-green-900 dark:bg-green-950 dark:text-green-200",
  overdue: "bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200",
  void: "bg-muted text-muted-foreground line-through",
};

/** Status of an invoice, bill, or expense. */
export function StatusBadge({ status }: { status: Status }) {
  return <span className={cn("rounded-md px-2 py-0.5 text-xs font-medium", STYLES[status])}>{LABELS[status]}</span>;
}
