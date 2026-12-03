import { formatUSD, type Decimal } from "@/lib/money";

interface Month {
  month: Date;
  income: Decimal;
  expenses: Decimal;
}

const monthName = (d: Date) => d.toLocaleDateString("en-US", { timeZone: "UTC", month: "short" });

/** Income and expense bars per month. Each month's amounts are in its tooltip and in text for screen readers. */
export function MonthlyChart({ months }: { months: Month[] }) {
  const largest = Math.max(1, ...months.flatMap((m) => [m.income.toNumber(), m.expenses.toNumber()]));
  const height = (v: Decimal) => `${Math.max(0, (v.toNumber() / largest) * 100)}%`;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-1">
          <span className="size-3 rounded-sm bg-emerald-600" /> Income
        </span>
        <span className="flex items-center gap-1">
          <span className="size-3 rounded-sm bg-rose-500" /> Expenses
        </span>
      </div>
      <ol className="flex items-end gap-2 overflow-x-auto">
        {months.map((m) => (
          <li key={m.month.toISOString()} className="flex min-w-12 flex-1 flex-col items-center gap-1" title={`${monthName(m.month)}: income ${formatUSD(m.income)}, expenses ${formatUSD(m.expenses)}`}>
            <div className="flex h-32 w-full items-end justify-center gap-0.5" aria-hidden>
              <div className="w-1/3 rounded-t bg-emerald-600" style={{ height: height(m.income) }} />
              <div className="w-1/3 rounded-t bg-rose-500" style={{ height: height(m.expenses) }} />
            </div>
            <span className="text-xs font-medium">{monthName(m.month)}</span>
            <span className="sr-only">
              Income {formatUSD(m.income)}, expenses {formatUSD(m.expenses)}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
