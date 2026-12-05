import Link from "next/link";

const REPORTS = [{ href: "/reports/profit-and-loss", name: "Profit & Loss", about: "Income and expenses for a year, quarter, month, or custom range, with expenses by category." },
  { href: "/reports/income", name: "Income report", about: "Income by customer, month, invoice, or payment method, beside the same period last year; or every income line." },
  { href: "/reports/expenses", name: "Expense report", about: "Expenses by category, vendor, month, or account paid from, beside the same period last year; or every expense line." },
  { href: "/reports/schedule-c", name: "Schedule C summary", about: "Expenses by Schedule C category, split into paid from business accounts and paid by the owner, with income received and net." },
  { href: "/reports/balance-sheet", name: "Balance Sheet", about: "What the business has and owes on a date: cash and bank, cards and loans, and owner's equity." },
  { href: "/reports/receivables", name: "Accounts Receivable", about: "Unpaid invoices, customer balances, and aging." },
  { href: "/reports/payables", name: "Accounts Payable", about: "Unpaid bills, vendor balances, and aging." },
];

export default function ReportsPage() {
  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <h1 className="text-2xl font-semibold">Reports</h1>
      <ul className="flex flex-col divide-y border-y">
        {REPORTS.map((r) => (
          <li key={r.href} className="py-3">
            <Link href={r.href} className="font-medium hover:underline">
              {r.name}
            </Link>
            <p className="text-sm text-muted-foreground">{r.about}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
