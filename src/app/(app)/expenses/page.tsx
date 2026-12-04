import Link from "next/link";
import { Suspense } from "react";
import { z } from "zod";
import { StatusBadge } from "@/components/status-badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatDate } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { formatUSD, sum } from "@/lib/money";
import { requireSession } from "@/lib/session";
import { PAID_BY_OWNER, paidFromName } from "@/modules/purchases/paid-by-owner";
import { listExpenses, type ExpenseFilter } from "@/modules/purchases/expenses";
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

const selectClass = "h-8 rounded-lg border border-input bg-card px-2.5 text-sm";

async function Expenses({ searchParams }: { searchParams: PageProps<"/expenses">["searchParams"] }) {
  await requireSession();
  const params = await searchParams;
  const filter = readFilter(params);
  const [expenses, { options }] = await Promise.all([listExpenses(prisma, filter), expenseFormData()]);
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
      <form className="flex max-w-5xl flex-wrap items-end gap-3">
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
        <Link href="/expenses" className="text-sm text-muted-foreground underline">
          Clear
        </Link>
      </form>

      {expenses.length === 0 ? (
        <p className="text-muted-foreground">No expenses found.</p>
      ) : (
        <table className="w-full max-w-5xl text-sm">
          <thead className="border-b text-left text-muted-foreground">
            <tr>
              <th className="py-2 font-medium">Date</th>
              <th className="py-2 font-medium">Description</th>
              <th className="py-2 font-medium">Vendor</th>
              <th className="py-2 font-medium">Category</th>
              <th className="py-2 font-medium">Paid from</th>
              <th className="py-2 text-right font-medium">Amount</th>
              <th className="py-2 pl-4 font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {expenses.map((e) => (
              <tr key={e.id} className="border-b">
                <td className="py-2 whitespace-nowrap">{formatDate(e.expenseDate)}</td>
                <td className="py-2">
                  <Link href={`/expenses/${e.id}`} className="font-medium hover:underline">
                    {e.description}
                  </Link>
                </td>
                <td className="py-2">{e.vendor?.name}</td>
                <td className="py-2">{e.category.parent ? `${e.category.parent.name} > ${e.category.name}` : e.category.name}</td>
                <td className="py-2">{paidFromName(e.bankAccount)}</td>
                <td className={e.status === "void" ? "py-2 text-right tabular-nums line-through" : "py-2 text-right tabular-nums"}>{formatUSD(e.amount)}</td>
                <td className="py-2 pl-4">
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
