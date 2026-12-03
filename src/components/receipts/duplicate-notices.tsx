import Link from "next/link";
import { formatDate, formatTimestamp } from "@/lib/dates";
import { formatUSD } from "@/lib/money";
import type { sameFileReceipts, similarExpenses } from "@/modules/receipts/receipts";
import { SIMILAR_WINDOW_DAYS } from "@/modules/receipts/receipts";

type Copies = Awaited<ReturnType<typeof sameFileReceipts>>;
type Similar = Awaited<ReturnType<typeof similarExpenses>>;

/** Possible duplicates: the same file uploaded before, and expenses that may be this purchase. Nothing is blocked. */
export function DuplicateNotices({ copies, similar = [] }: { copies: Copies; similar?: Similar }) {
  if (copies.length === 0 && similar.length === 0) return null;
  return (
    <div role="status" className="flex flex-col gap-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">
      {copies.length > 0 && (
        <div>
          <p className="font-medium">The same file was uploaded before:</p>
          <ul className="list-disc pl-5">
            {copies.map((c) => (
              <li key={c.id}>
                <Link href={`/receipts/${c.id}`} className="underline">
                  {c.fileName}
                </Link>{" "}
                ({formatTimestamp(c.createdAt)}){" - "}
                {c.expense ? (
                  <>
                    attached to{" "}
                    <Link href={`/expenses/${c.expense.id}`} className="underline">
                      {c.expense.description}, {formatDate(c.expense.expenseDate)}, {formatUSD(c.expense.amount)}
                    </Link>
                    {c.expense.status === "void" && " (void)"}
                  </>
                ) : c.rejectedAt ? (
                  "rejected"
                ) : (
                  "not attached"
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {similar.length > 0 && (
        <div>
          <p className="font-medium">Expenses of the same amount within {SIMILAR_WINDOW_DAYS} days, which may be this purchase:</p>
          <ul className="list-disc pl-5">
            {similar.map((e) => (
              <li key={e.id}>
                <Link href={`/expenses/${e.id}`} className="underline">
                  {formatDate(e.expenseDate)} - {e.description}
                  {e.vendor && ` - ${e.vendor.name}`} - {formatUSD(e.amount)}
                </Link>{" "}
                ({e.status})
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
