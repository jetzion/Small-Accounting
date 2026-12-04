import { describe, expect, it } from "vitest";
import { money } from "@/lib/money";
import { toCsv } from "@/modules/exports/csv";
import { agingTable, balanceSheetTable, breakdownTable, expenseLinesTable, incomeLinesTable, profitAndLossTable } from "@/modules/exports/report-tables";
import { BUCKETS } from "@/modules/reporting/aging";

const lines = (csv: string) => csv.replace(/^\uFEFF/, "").split("\r\n");

describe("toCsv", () => {
  it("starts with a byte order mark, ends lines with CRLF, and writes amounts as plain numbers", () => {
    const csv = toCsv({ title: "T", subtitle: "2026", columns: ["Name", "Amount"], rows: [{ cells: ["Rent", money("-1200.5")] }, { cells: [null, money("3")] }] });
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(lines(csv)).toEqual(["T", "2026", "", "Name,Amount", "Rent,-1200.50", ",3.00", ""]);
  });

  it("quotes commas, quotes, and line breaks, and stops text from being read as a formula", () => {
    const csv = toCsv({ title: "T", subtitle: "", columns: ["Name"], rows: ["Smith, Jones", 'The "Best"', "a\nb", "=HYPERLINK(1)", "-2+3", "@SUM(A1)"].map((t) => ({ cells: [t] })) });
    expect(lines(csv).slice(4, 10)).toEqual(['"Smith, Jones"', '"The ""Best"""', '"a\nb"', "'=HYPERLINK(1)", "'-2+3", "'@SUM(A1)"]);
  });
});

describe("profitAndLossTable", () => {
  it("lists accounts with their categories as details, and the page's totals", () => {
    const pl = {
      income: [{ accountId: "i", code: "4000", name: "Sales", amount: money("500") }],
      expenses: [
        {
          accountId: "e",
          code: "6000",
          name: "Operating expenses",
          amount: money("120"),
          categories: [
            { categoryId: "c", name: "Office > Supplies", amount: money("100") },
            { categoryId: null, name: "Uncategorized", amount: money("20") },
          ],
        },
      ],
      totalIncome: money("500"),
      totalExpenses: money("120"),
      netIncome: money("380"),
    };
    const table = profitAndLossTable(pl, "2026");
    expect(table.subtitle).toBe("2026");
    expect(table.rows.map((r) => [...r.cells.map((c) => (c === null ? null : `${c}`)), r.style ?? ""])).toEqual([
      ["Income", null, null, "section"],
      ["Sales", null, "500", ""],
      ["Total income", null, "500", "total"],
      ["Expenses", null, null, "section"],
      ["Operating expenses", null, "120", ""],
      ["Operating expenses", "Office > Supplies", "100", "detail"],
      ["Operating expenses", "Uncategorized", "20", "detail"],
      ["Total expenses", null, "120", "total"],
      ["Net income", null, "380", "total"],
    ]);
  });
});

const texts = (table: ReturnType<typeof profitAndLossTable>) => table.rows.map((r) => r.cells.map((c) => (c === null ? "" : `${c}`)).join("|"));

describe("balanceSheetTable", () => {
  it("groups accounts with subtotals and ends with liabilities plus equity", () => {
    const row = (name: string, amount: string, group: "cash" | "credit_cards" | "loans_other") => ({ accountId: name, code: "", name, amount: money(amount), group, bankAccountId: null });
    const bs = {
      assets: [row("Checking", "900", "cash"), row("Savings", "100", "cash")],
      liabilities: [row("Visa", "50", "credit_cards"), row("Truck loan", "400", "loans_other")],
      equity: [{ accountId: "o", code: "", name: "Owner contributions", amount: money("300") }],
      retainedEarnings: money("200"),
      currentYearNetIncome: money("50"),
      totalAssets: money("1000"),
      totalLiabilities: money("450"),
      totalEquity: money("550"),
    };
    const table = balanceSheetTable(bs, new Date("2026-06-30"));
    expect(table.subtitle).toBe("As of Jun 30, 2026");
    expect(texts(table)).toEqual([
      "Assets||",
      "Cash and bank|Checking|900",
      "Cash and bank|Savings|100",
      "Cash and bank|Total cash and bank|1000",
      "Total assets||1000",
      "Liabilities||",
      "Credit cards|Visa|50",
      "Credit cards|Total credit cards|50",
      "Loans and other liabilities|Truck loan|400",
      "Loans and other liabilities|Total loans and other liabilities|400",
      "Total liabilities||450",
      "Equity||",
      "Equity|Owner contributions|300",
      "Equity|Retained earnings (prior years)|200",
      "Equity|Net income, 2026 to date|50",
      "Total equity||550",
      "Total liabilities and equity||1000",
    ]);
  });
});

describe("agingTable", () => {
  it("writes one row per open item with its aging bucket, then the total", () => {
    const zero = Object.fromEntries(BUCKETS.map((b) => [b, money("0")])) as Record<(typeof BUCKETS)[number], ReturnType<typeof money>>;
    const item = { id: "1", number: null, partyId: "v", partyName: "Acme", date: new Date("2026-05-01"), dueDate: new Date("2026-05-31"), total: money("100"), paid: money("40"), balance: money("60"), daysPastDue: 30, bucket: "1-30" as const };
    const schedule = { items: [item], parties: [], totals: zero, total: money("60"), overdue: money("60") };
    const table = agingTable(schedule, "Accounts Payable", { doc: "Bill", party: "Vendor" }, new Date("2026-06-30"));
    expect(table.columns).toEqual(["Bill", "Vendor", "Date", "Due", "Days overdue", "Aging", "Total", "Paid", "Balance"]);
    expect(texts(table)).toEqual(["|Acme|2026-05-01|2026-05-31|30|1-30 days|100|40|60", "Total||||||||60"]);
  });
});

describe("breakdownTable and expenseLinesTable", () => {
  it("shows each group beside last year with the change, and a total", () => {
    const b = { groups: [{ name: "Fuel", amount: money("150"), prior: money("100") }, { name: "Meals", amount: money("0"), prior: money("40") }, { name: "Tools", amount: money("25"), prior: money("0") }], total: money("175"), priorTotal: money("140") };
    const table = breakdownTable("Expenses", b, "Category", { period: "2026", prior: "2025" });
    expect(table.subtitle).toBe("2026, by category, compared with 2025");
    expect(table.columns).toEqual(["Category", "2026", "2025", "Change", "Change %"]);
    expect(table.numberColumns).toEqual([4]);
    expect(texts(table)).toEqual(["Fuel|150|100|50|50.0%", "Meals|0|40|-40|-100.0%", "Tools|25|0|25|", "Total|175|140|35|25.0%"]);
  });

  it("lists every expense line and their total", () => {
    const line = { date: new Date("2026-02-01"), memo: "Expense: Buy", amount: money("60"), category: "Fuel", vendor: "Shell", paidFrom: "Checking", href: null };
    const table = expenseLinesTable([line, { ...line, amount: money("-10") }], "2026");
    expect(texts(table)).toEqual(["2026-02-01|Shell|Fuel|Checking|Expense: Buy|60", "2026-02-01|Shell|Fuel|Checking|Expense: Buy|-10", "Total|||||50"]);
  });

  it("lists every income line with its customer, invoice, method, and account, and their total", () => {
    const line = { date: new Date("2026-02-01"), memo: "Payment", amount: money("300"), account: "Business Revenue", customer: "Acme", invoice: "INV-1", method: "ACH", href: null };
    const table = incomeLinesTable([line, { ...line, amount: money("-100") }], "2026");
    expect(table.columns).toEqual(["Date", "Customer", "Invoice", "Method", "Account", "Memo", "Amount"]);
    expect(texts(table)).toEqual(["2026-02-01|Acme|INV-1|ACH|Business Revenue|Payment|300", "2026-02-01|Acme|INV-1|ACH|Business Revenue|Payment|-100", "Total||||||200"]);
  });
});
