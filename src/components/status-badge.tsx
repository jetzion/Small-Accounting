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
  posted: "bg-primary/10 text-primary",
  partially_paid: "bg-brass/20 text-amber-900",
  paid: "bg-primary/10 text-primary",
  overdue: "bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200",
  void: "bg-muted text-muted-foreground line-through",
};

/** Status of an invoice, bill, or expense. */
export function StatusBadge({ status }: { status: Status }) {
  return <span className={cn("rounded-md px-2 py-0.5 text-xs font-medium", STYLES[status])}>{LABELS[status]}</span>;
}
