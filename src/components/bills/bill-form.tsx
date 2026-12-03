"use client";

import Decimal from "decimal.js";
import { useActionState, useState } from "react";
import { saveBill, type BillFormState } from "@/app/(app)/bills/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

interface Item {
  key: number;
  description: string;
  categoryId: string;
  amount: string;
}

export interface BillValues {
  vendorId: string;
  billNumber: string;
  billDate: string;
  dueDate: string;
  description: string;
  notes: string;
  items: Omit<Item, "key">[];
}

export interface VendorOption {
  id: string;
  name: string;
  termsDays: number | null;
}

export interface CategoryOption {
  id: string;
  label: string;
}

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

/** Exact total of the amounts typed so far, or null while one is incomplete. The server recomputes on save. */
function totalOf(items: Omit<Item, "key">[]): string | null {
  try {
    const total = items.reduce((sum, i) => sum.plus(i.amount), new Decimal(0));
    return total.isFinite() ? usd.format(total.toFixed(2) as Intl.StringNumericLiteral) : null;
  } catch {
    return null;
  }
}

function addDays(isoDate: string, days: number): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return "";
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

const INITIAL: BillFormState = {};
const selectClass = "h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm";
let nextKey = 0;
const withKey = (item: Omit<Item, "key">): Item => ({ ...item, key: nextKey++ });
const blankItem = () => withKey({ description: "", categoryId: "", amount: "" });

export function BillForm(props: { id: string | null; values: BillValues; vendors: VendorOption[]; categories: CategoryOption[]; defaultTermsDays: number }) {
  const { vendors, categories, defaultTermsDays } = props;
  const [state, action, pending] = useActionState(saveBill.bind(null, props.id), INITIAL);
  const [form, setForm] = useState({ ...props.values, items: props.values.items.length ? props.values.items.map(withKey) : [blankItem()] });
  const errors = state.fieldErrors ?? {};

  const termsFor = (vendorId: string) => vendors.find((v) => v.id === vendorId)?.termsDays ?? defaultTermsDays;
  const set = (field: keyof Omit<BillValues, "items">, value: string) =>
    setForm((f) => {
      const next = { ...f, [field]: value };
      // Changing the vendor or bill date recomputes the due date from the payment terms.
      if (field === "vendorId" || field === "billDate") next.dueDate = addDays(next.billDate, termsFor(next.vendorId));
      return next;
    });
  const setItem = (key: number, field: keyof Omit<Item, "key">, value: string) =>
    setForm((f) => ({ ...f, items: f.items.map((i) => (i.key === key ? { ...i, [field]: value } : i)) }));

  const items = JSON.stringify(form.items.map(({ description, categoryId, amount }) => ({ description, categoryId, amount })));
  const fieldError = (name: string) => errors[name]?.[0] && <p className="text-sm text-destructive">{errors[name]![0]}</p>;

  return (
    <form action={action} className="flex max-w-4xl flex-col gap-6">
      <input type="hidden" name="items" value={items} />
      <div className="grid gap-4 sm:grid-cols-4">
        <div className="flex flex-col gap-2 sm:col-span-2">
          <Label htmlFor="vendorId">Vendor</Label>
          <select id="vendorId" name="vendorId" value={form.vendorId} onChange={(e) => set("vendorId", e.target.value)} className={selectClass}>
            <option value="">Choose a vendor</option>
            {vendors.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </select>
          {fieldError("vendorId")}
        </div>
        <div className="flex flex-col gap-2 sm:col-span-2">
          <Label htmlFor="billNumber">Vendor&apos;s bill number (optional)</Label>
          <Input id="billNumber" name="billNumber" value={form.billNumber} onChange={(e) => set("billNumber", e.target.value)} />
          {fieldError("billNumber")}
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="billDate">Bill date</Label>
          <Input id="billDate" name="billDate" type="date" value={form.billDate} onChange={(e) => set("billDate", e.target.value)} />
          {fieldError("billDate")}
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="dueDate">Due date</Label>
          <Input id="dueDate" name="dueDate" type="date" value={form.dueDate} onChange={(e) => set("dueDate", e.target.value)} />
          {fieldError("dueDate")}
        </div>
        <div className="flex flex-col gap-2 sm:col-span-2">
          <Label htmlFor="description">Description</Label>
          <Input id="description" name="description" value={form.description} onChange={(e) => set("description", e.target.value)} />
        </div>
      </div>

      <table className="w-full text-sm">
        <thead className="border-b text-left text-muted-foreground">
          <tr>
            <th className="py-2 font-medium">Item</th>
            <th className="w-64 py-2 font-medium">Category</th>
            <th className="w-36 py-2 font-medium">Amount</th>
            <th className="w-10" />
          </tr>
        </thead>
        <tbody>
          {form.items.map((item, row) => (
            <tr key={item.key} className="border-b align-top">
              <td className="py-2 pr-2">
                <Input aria-label={`Item ${row + 1} description`} value={item.description} onChange={(e) => setItem(item.key, "description", e.target.value)} />
                {state.itemErrors?.[row] && <p className="mt-1 text-sm text-destructive">{state.itemErrors[row]}</p>}
              </td>
              <td className="py-2 pr-2">
                <select
                  aria-label={`Item ${row + 1} category`}
                  value={item.categoryId}
                  onChange={(e) => setItem(item.key, "categoryId", e.target.value)}
                  className={selectClass}
                >
                  <option value="">Choose a category</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </td>
              <td className="py-2 pr-2">
                <Input aria-label={`Item ${row + 1} amount`} inputMode="decimal" value={item.amount} onChange={(e) => setItem(item.key, "amount", e.target.value)} />
              </td>
              <td className="py-2 text-right">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={`Remove item ${row + 1}`}
                  disabled={form.items.length === 1}
                  onClick={() => setForm((f) => ({ ...f, items: f.items.filter((i) => i.key !== item.key) }))}
                >
                  x
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {fieldError("items")}

      <div className="flex items-start justify-between gap-8">
        <Button type="button" variant="outline" onClick={() => setForm((f) => ({ ...f, items: [...f.items, blankItem()] }))}>
          Add item
        </Button>
        <dl className="grid w-72 grid-cols-2 gap-2 text-sm">
          <dt className="font-medium">Total</dt>
          <dd className="text-right font-medium tabular-nums">{totalOf(form.items) ?? "-"}</dd>
        </dl>
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="notes">Notes</Label>
        <Textarea id="notes" name="notes" rows={3} value={form.notes} onChange={(e) => set("notes", e.target.value)} />
      </div>

      <div className="flex items-center gap-4">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving..." : "Save draft"}
        </Button>
        {(state.formError || state.fieldErrors) && (
          <p role="status" className="text-sm text-destructive">
            {state.formError ?? "Please correct the highlighted fields."}
          </p>
        )}
      </div>
    </form>
  );
}
