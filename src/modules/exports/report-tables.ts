import { formatDate, toISODate } from "@/lib/dates";
import { sum } from "@/lib/money";
import { BUCKET_LABELS, type AgingSchedule } from "@/modules/reporting/aging";
import { percentChange, type Breakdown } from "@/modules/reporting/breakdown";
import type { ExpenseLine } from "@/modules/reporting/expense-lines";
import type { IncomeLine } from "@/modules/reporting/income-lines";
import type { ScheduleC } from "@/modules/reporting/schedule-c";
import { BALANCE_GROUPS, type BalanceGroup, type BalanceRow, type BalanceSheet, type ProfitAndLoss } from "@/modules/reporting/reports";
import type { ReportTable, TableRow } from "./table";

/** P&L rows: each account, its expense categories as details under it, and the totals the page shows. */
export function profitAndLossTable(pl: ProfitAndLoss, periodLabel: string): ReportTable {
  const rows: TableRow[] = [
    { cells: ["Income", null, null], style: "section" },
    ...pl.income.map((r) => ({ cells: [r.name, null, r.amount] })),
    { cells: ["Total income", null, pl.totalIncome], style: "total" },
    { cells: ["Expenses", null, null], style: "section" },
    ...pl.expenses.flatMap((r) => [
      { cells: [r.name, null, r.amount] },
      ...r.categories.map((c): TableRow => ({ cells: [r.name, c.name, c.amount], style: "detail" })),
    ]),
    { cells: ["Total expenses", null, pl.totalExpenses], style: "total" },
    { cells: ["Net income", null, pl.netIncome], style: "total" },
  ];
  return { title: "Profit & Loss (cash basis)", subtitle: periodLabel, columns: ["Account", "Category", "Amount"], rows };
}

/** Each non-empty group's accounts and subtotal, as the Balance Sheet page shows them. */
function groupRows(rows: BalanceRow[], groups: BalanceGroup[]): TableRow[] {
  return groups.flatMap((g) => {
    const inGroup = rows.filter((r) => r.group === g);
    if (inGroup.length === 0) return [];
    return [
      ...inGroup.map((r): TableRow => ({ cells: [BALANCE_GROUPS[g], r.name, r.amount] })),
      { cells: [BALANCE_GROUPS[g], `Total ${BALANCE_GROUPS[g].toLowerCase()}`, sum(inGroup.map((r) => r.amount))], style: "detail" },
    ];
  });
}

/** Balance Sheet rows by section and group, ending with total liabilities and equity. */
export function balanceSheetTable(bs: BalanceSheet, asOf: Date): ReportTable {
  const rows: TableRow[] = [
    { cells: ["Assets", null, null], style: "section" },
    ...groupRows(bs.assets, ["cash", "other_assets"]),
    { cells: ["Total assets", null, bs.totalAssets], style: "total" },
    { cells: ["Liabilities", null, null], style: "section" },
    ...groupRows(bs.liabilities, ["credit_cards", "loans_other"]),
    { cells: ["Total liabilities", null, bs.totalLiabilities], style: "total" },
    { cells: ["Equity", null, null], style: "section" },
    ...bs.equity.map((r): TableRow => ({ cells: ["Equity", r.name, r.amount] })),
    { cells: ["Equity", "Retained earnings (prior years)", bs.retainedEarnings] },
    { cells: ["Equity", `Net income, ${asOf.getUTCFullYear()} to date`, bs.currentYearNetIncome] },
    { cells: ["Total equity", null, bs.totalEquity], style: "total" },
    { cells: ["Total liabilities and equity", null, bs.totalLiabilities.plus(bs.totalEquity)], style: "total" },
  ];
  return { title: "Balance Sheet (Cash Basis)", subtitle: `As of ${formatDate(asOf)}`, columns: ["Section", "Account", "Amount"], rows };
}

/** One row per open invoice or bill, most overdue first, then the total. */
export function agingTable(schedule: AgingSchedule, title: string, labels: { doc: string; party: string }, today: Date): ReportTable {
  const rows: TableRow[] = schedule.items.map((i) => ({
    cells: [i.number ?? "", i.partyName, toISODate(i.date), toISODate(i.dueDate), `${i.daysPastDue}`, BUCKET_LABELS[i.bucket], i.total, i.paid, i.balance],
  }));
  rows.push({ cells: ["Total", null, null, null, null, null, null, null, schedule.total], style: "total" });
  return {
    title,
    subtitle: `As of ${formatDate(today)}`,
    columns: [labels.doc, labels.party, "Date", "Due", "Days overdue", "Aging", "Total", "Paid", "Balance"],
    numberColumns: [4],
    rows,
  };
}

const percent = (amount: Breakdown["total"], prior: Breakdown["total"]) => {
  const p = percentChange(amount, prior);
  return p === null ? "" : `${p.toFixed(1)}%`;
};

/** Grouped totals beside the same period a year earlier, with the change in dollars and percent. */
export function breakdownTable(title: string, b: Breakdown, heading: string, labels: { period: string; prior: string }): ReportTable {
  const row = (name: string, amount: Breakdown["total"], prior: Breakdown["total"]): TableRow["cells"] => [name, amount, prior, amount.minus(prior), percent(amount, prior)];
  return {
    title,
    subtitle: `${labels.period}, by ${heading.toLowerCase()}, compared with ${labels.prior}`,
    columns: [heading, labels.period, labels.prior, "Change", "Change %"],
    numberColumns: [4],
    rows: [...b.groups.map((g) => ({ cells: row(g.name, g.amount, g.prior) })), { cells: row("Total", b.total, b.priorTotal), style: "total" }],
  };
}

/** Every expense line in the period, oldest first, then the total. */
export function expenseLinesTable(lines: ExpenseLine[], periodLabel: string): ReportTable {
  return {
    title: "Expenses",
    subtitle: `${periodLabel}, every line`,
    columns: ["Date", "Vendor", "Category", "Paid from", "Memo", "Amount"],
    rows: [
      ...lines.map((l) => ({ cells: [toISODate(l.date), l.vendor, l.category, l.paidFrom, l.memo, l.amount] })),
      { cells: ["Total", null, null, null, null, sum(lines.map((l) => l.amount))], style: "total" },
    ],
  };
}

/** Every income line in the period, oldest first, then the total. */
export function incomeLinesTable(lines: IncomeLine[], periodLabel: string): ReportTable {
  return {
    title: "Income",
    subtitle: `${periodLabel}, every line`,
    columns: ["Date", "Customer", "Invoice", "Method", "Account", "Memo", "Amount"],
    rows: [
      ...lines.map((l) => ({ cells: [toISODate(l.date), l.customer, l.invoice, l.method, l.account, l.memo, l.amount] })),
      { cells: ["Total", null, null, null, null, null, sum(lines.map((l) => l.amount))], style: "total" },
    ],
  };
}

/** Schedule C summary: each category by payer with its total, income received, the column totals, then net. */
export function scheduleCTable(s: ScheduleC, periodLabel: string): ReportTable {
  // As on the page: expenses red, income green, net income green or red by its sign.
  const colors: TableRow["colors"] = [null, "red", "red", "red", "green"];
  const rows: TableRow[] = [
    ...s.rows.map((r): TableRow => ({ cells: [r.category, r.business, r.owner, r.business.plus(r.owner), null], colors })),
    { cells: ["Income received", null, null, null, s.income], colors },
    { cells: ["Totals", s.totalBusiness, s.totalOwner, s.totalExpenses, s.income], style: "total", colors },
    { cells: ["Net income", null, null, null, s.net], style: "total", colors: [null, null, null, null, s.net.isNegative() ? "red" : "green"] },
  ];
  return {
    title: "Schedule C summary (cash basis)",
    subtitle: periodLabel,
    columns: ["Schedule C category", "Company", "Owner", "Total expenses", "Income received"],
    group: { label: "Expenses paid by", first: 1, span: 2 },
    rows,
  };
}
