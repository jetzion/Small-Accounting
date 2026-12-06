import { ArrowDown, ArrowUp } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { StatusBadge } from "@/components/status-badge";
import { ClearFilter, RememberFilter } from "@/components/sticky-filter";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { YearSelect } from "@/components/expenses/year-select";
import { formatDate, today } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { formatUSD, sum } from "@/lib/money";
import { requireSession } from "@/lib/session";
import { savedFilter } from "@/lib/sticky-filters";
import { PAID_BY_OWNER, paidFromName } from "@/modules/purchases/paid-by-owner";
import { categoryLabel, DEFAULT_SORT, SORT_KEYS, sortExpenses, type ExpenseSort, type SortKey } from "@/modules/purchases/expense-sort";
import { listExpenses, type ExpenseFilter } from "@/modules/purchases/expenses";
import { reportYears } from "../reports/report-years";
import { expenseFormData } from "./form-data";

type Params = Awaited<PageProps<"/expenses">["searchParams"]>;

/** The filter from the query string; malformed values are ignored. */
function readFilter(params: Params): ExpenseFilter {
  const text = (key: string) => (typeof params[key] === "string" ? (params[key] as string).trim() : "");
  const date = (key: string) => (z.iso.date().safeParse(text(key)).success ? new Date(text(key)) : undefined);
  const id = (key: string) => (z.uuid().safeParse(text(key)).success ? text(key) : undefined);
  const bankAccountId = text("account") === PAID_BY_OWNER ? null : id("account");
  return { from: date("from"), to: date("to"), vendorId: id("vendor"), categoryId: id("category"), bankAccountId, q: text("q") || undefined };
}

/** The sort from the query string; anything else means newest first. */
function readSort(params: Params): ExpenseSort {
  const key = SORT_KEYS.find((k) => k === params.sort);
  if (!key) return DEFAULT_SORT;
  return { key, dir: params.dir === "asc" ? "asc" : "desc" };
}

/**
 * A column header that sorts by its column, keeping the filters. Clicking the
 * sorted column flips its direction; another column starts A to Z (dates newest first).
 */
function SortHeader({ label, column, sort, params, className = "" }: { label: string; column: SortKey; sort: ExpenseSort; params: Params; className?: string }) {
  const active = sort.key === column;
  const dir = active ? (sort.dir === "asc" ? "desc" : "asc") : column === "date" ? "desc" : "asc";
  const query = new URLSearchParams(Object.entries(params).filter((e): e is [string, string] => typeof e[1] === "string"));
  query.set("sort", column);
  query.set("dir", dir);
  const Arrow = sort.dir === "asc" ? ArrowUp : ArrowDown;
  return (
    <th className={`py-2 font-medium ${className}`} aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}>
      <Link href={`/expenses?${query}`} className={active ? "inline-flex items-center gap-1 text-foreground" : "inline-flex items-center gap-1 hover:text-foreground"}>
        {label}
        {active && <Arrow className="size-3.5" aria-hidden />}
      </Link>
    </th>
  );
}

const selectClass = "h-8 rounded-lg border border-input bg-card px-2.5 text-sm";

async function Expenses({ searchParams }: { searchParams: PageProps<"/expenses">["searchParams"] }) {
  await requireSession();
  const params = await searchParams;
  const query = new URLSearchParams(Object.entries(params).filter((e): e is [string, string] => typeof e[1] === "string")).toString();
  const saved = query ? undefined : await savedFilter("/expenses");
  if (saved) redirect(`/expenses${saved}`);
  const filter = readFilter(params);
  const sort = readSort(params);
  const now = today();
  const [listed, { options }, years] = await Promise.all([listExpenses(prisma, filter), expenseFormData(), reportYears(now, now.getUTCFullYear())]);
  const expenses = sortExpenses(listed, sort);
  const header = (label: string, column: SortKey) => <SortHeader label={label} column={column} sort={sort} params={params} />;
  const total = sum(expenses.filter((e) => e.status === "posted").map((e) => e.amount));
  const iso = (d?: Date) => d?.toISOString().slice(0, 10) ?? "";
  const select = (name: string, label: string, value: string | undefined, choices: { value: string; label: string }[]) => (
    <div className="flex flex-col gap-1">
      <Label htmlFor={`f-${name}`}>{label}</Label>
      <select id={`f-${name}`} name={name} defaultValue={value ?? ""} className={selectClass}>
        <option value="">All</option>
        {choices.map((c) => (
          <option key={c.value} value={c.value}>
            {c.label}
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <>
      <RememberFilter path="/expenses" query={query && `?${query}`} />
      <form className="flex max-w-5xl flex-wrap items-end gap-3">
        {sort !== DEFAULT_SORT && (
          <>
            <input type="hidden" name="sort" value={sort.key} />
            <input type="hidden" name="dir" value={sort.dir} />
          </>
        )}
        <YearSelect years={years} from={iso(filter.from)} to={iso(filter.to)} />
        <div className="flex flex-col gap-1">
          <Label htmlFor="f-from">From</Label>
          <Input id="f-from" name="from" type="date" defaultValue={iso(filter.from)} />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="f-to">To</Label>
          <Input id="f-to" name="to" type="date" defaultValue={iso(filter.to)} />
        </div>
        {select("vendor", "Vendor", filter.vendorId, options.vendors)}
        {select("category", "Category", filter.categoryId, options.categories)}
        {select("account", "Paid from", filter.bankAccountId === null ? PAID_BY_OWNER : filter.bankAccountId, options.accounts)}
        <div className="flex flex-col gap-1">
          <Label htmlFor="f-q">Search</Label>
          <Input id="f-q" name="q" defaultValue={filter.q ?? ""} placeholder="Description, reference, notes" />
        </div>
        <Button type="submit" variant="outline">
          Filter
        </Button>
        <ClearFilter path="/expenses" />
      </form>

      {expenses.length === 0 ? (
        <p className="text-muted-foreground">No expenses found.</p>
      ) : (
        <table className="w-full max-w-5xl text-sm [&_:is(th,td)+:is(th,td)]:pl-6">
          <thead className="border-b text-left text-muted-foreground">
            <tr>
              {header("Date", "date")}
              <th className="py-2 font-medium">Description</th>
              {header("Vendor", "vendor")}
              {header("Category", "category")}
              {header("Paid from", "account")}
              <th className="py-2 text-right font-medium">Amount</th>
              <SortHeader label="Status" column="status" sort={sort} params={params} />
            </tr>
          </thead>
          <tbody>
            {expenses.map((e) => (
              <tr key={e.id} className="border-b">
                <td className="py-2 whitespace-nowrap">{formatDate(e.expenseDate)}</td>
                <td className="py-2">
                  <Link href={`/expenses/${e.id}`} className="link">
                    {e.description}
                  </Link>
                </td>
                <td className="py-2">{e.vendor?.name}</td>
                <td className="py-2">{categoryLabel(e.category)}</td>
                <td className="py-2">{paidFromName(e.bankAccount)}</td>
                <td className={e.status === "void" ? "py-2 text-right tabular-nums line-through" : "py-2 text-right tabular-nums"}>{formatUSD(e.amount)}</td>
                <td className="py-2">
                  <StatusBadge status={e.status} />
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={5} className="py-2 font-medium">
                Total posted
              </td>
              <td className="py-2 text-right font-medium tabular-nums">{formatUSD(total)}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      )}
    </>
  );
}

export default function ExpensesPage({ searchParams }: PageProps<"/expenses">) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex max-w-5xl items-center justify-between">
        <h1 className="text-2xl font-semibold">Expenses</h1>
        <Link href="/expenses/new" className={buttonVariants()}>
          New expense
        </Link>
      </div>
      <Suspense>
        <Expenses searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
