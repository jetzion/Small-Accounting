"use client";

import Decimal from "decimal.js";
import { useActionState, useState } from "react";
import { saveInvoice, type InvoiceFormState } from "@/app/(app)/invoices/actions";
import { cn } from "@/lib/utils";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ImportFileError, readTable, type ImportProblem } from "@/lib/import-table";
import { invoiceLinesFromTable } from "@/modules/sales/invoice-csv";
import { ITEM_UNITS } from "@/modules/sales/item-units";

interface Item {
  key: number;
  /** The product or service picked for this line, if any; only fills the fields below. */
  itemId?: string;
  description: string;
  quantity: string;
  unitPrice: string;
  unit: string;
}

export interface InvoiceValues {
  customerId: string;
  invoiceDate: string;
  dueDate: string;
  description: string;
  discount: string;
  notes: string;
  items: Omit<Item, "key">[];
}

/** A product or service, as strings, to fill an invoice line. */
export interface ProductOption {
  id: string;
  name: string;
  description: string;
  unitPrice: string;
  unit: string;
}

export interface CustomerOption {
  id: string;
  name: string;
  termsDays: number | null;
}

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

/** Exact preview of a decimal expression, or null while the input is incomplete. The server recomputes on save. */
function preview(compute: () => Decimal): string | null {
  try {
    const value = compute();
    return value.isFinite() ? usd.format(value.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2) as Intl.StringNumericLiteral) : null;
  } catch {
    return null;
  }
}

const lineAmount = (i: Omit<Item, "key">) => new Decimal(i.quantity).times(i.unitPrice).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

function addDays(isoDate: string, days: number): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return "";
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

const INITIAL: InvoiceFormState = {};
let nextKey = 0;
const withKey = (item: Omit<Item, "key">): Item => ({ ...item, key: nextKey++ });
const blankItem = () => withKey({ description: "", quantity: "1", unitPrice: "", unit: "" });
const isBlank = (i: Item) => !i.itemId && !i.description && !i.unitPrice;

export function InvoiceForm({
  id,
  values,
  customers,
  products,
  defaultTermsDays,
}: {
  id: string | null;
  values: InvoiceValues;
  customers: CustomerOption[];
  products: ProductOption[];
  defaultTermsDays: number;
}) {
  const [state, action, pending] = useActionState(saveInvoice.bind(null, id), INITIAL);
  const [form, setForm] = useState({ ...values, items: values.items.length ? values.items.map(withKey) : [blankItem()] });
  const [csvProblems, setCsvProblems] = useState<ImportProblem[]>([]);
  const errors = state.fieldErrors ?? {};

  // Lines from a CSV replace the blank lines and follow the filled ones.
  const importCsv = async (file: File) => {
    try {
      const { lines, problems } = invoiceLinesFromTable(await readTable(file.name, await file.arrayBuffer()), products);
      setCsvProblems(problems);
      if (lines.length) setForm((f) => ({ ...f, items: [...f.items.filter((i) => !isBlank(i)), ...lines.map(withKey)] }));
    } catch (e) {
      if (!(e instanceof ImportFileError)) throw e;
      setCsvProblems([{ line: 0, message: e.message }]);
    }
  };

  const termsFor = (customerId: string) => customers.find((c) => c.id === customerId)?.termsDays ?? defaultTermsDays;
  const set = (field: keyof Omit<InvoiceValues, "items">, value: string) =>
    setForm((f) => {
      const next = { ...f, [field]: value };
      // Changing the customer or invoice date recomputes the due date from the payment terms.
      if (field === "customerId" || field === "invoiceDate") next.dueDate = addDays(next.invoiceDate, termsFor(next.customerId));
      return next;
    });
  const setItem = (key: number, field: keyof Omit<Item, "key">, value: string) =>
    setForm((f) => ({ ...f, items: f.items.map((i) => (i.key === key ? { ...i, [field]: value } : i)) }));

  // Picking a product fills the line; each field can still be changed by hand.
  const pickProduct = (key: number, productId: string) => {
    const p = products.find((x) => x.id === productId);
    setForm((f) => ({
      ...f,
      items: f.items.map((i) =>
        i.key !== key ? i : p ? { ...i, itemId: p.id, description: p.description ? `${p.name} - ${p.description}` : p.name, unitPrice: p.unitPrice, unit: p.unit } : { ...i, itemId: "" },
      ),
    }));
  };

  const subtotal = () => form.items.reduce((total, i) => total.plus(lineAmount(i)), new Decimal(0));
  const items = JSON.stringify(form.items.map(({ description, quantity, unitPrice, unit }) => ({ description, quantity, unitPrice, unit })));
  const fieldError = (name: string) => errors[name]?.[0] && <p className="text-sm text-destructive">{errors[name]![0]}</p>;

  return (
    <form action={action} className="flex max-w-4xl flex-col gap-6">
      <input type="hidden" name="items" value={items} />
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="flex flex-col gap-2">
          <Label htmlFor="customerId">Customer</Label>
          <select
            id="customerId"
            name="customerId"
            value={form.customerId}
            onChange={(e) => set("customerId", e.target.value)}
            className="h-8 rounded-lg border border-input bg-card px-2.5 text-sm"
          >
            <option value="">Choose a customer</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          {fieldError("customerId")}
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="invoiceDate">Invoice date</Label>
          <Input id="invoiceDate" name="invoiceDate" type="date" value={form.invoiceDate} onChange={(e) => set("invoiceDate", e.target.value)} />
          {fieldError("invoiceDate")}
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="dueDate">Due date</Label>
          <Input id="dueDate" name="dueDate" type="date" value={form.dueDate} onChange={(e) => set("dueDate", e.target.value)} />
          {fieldError("dueDate")}
        </div>
        <div className="flex flex-col gap-2 sm:col-span-3">
          <Label htmlFor="description">Description</Label>
          <Input id="description" name="description" value={form.description} onChange={(e) => set("description", e.target.value)} />
        </div>
      </div>

      <table className="w-full text-sm">
        <thead className="border-b text-left text-muted-foreground">
          <tr>
            <th className="w-44 py-2 font-medium">Product or service</th>
            <th className="py-2 font-medium">Description</th>
            <th className="w-28 py-2 font-medium">Quantity</th>
            <th className="w-20 py-2 font-medium">Units</th>
            <th className="w-36 py-2 font-medium">Unit price</th>
            <th className="w-32 py-2 text-right font-medium">Amount</th>
            <th className="w-10" />
          </tr>
        </thead>
        <tbody>
          {form.items.map((item, row) => (
            <tr key={item.key} className="border-b align-top">
              <td className="py-2 pr-2">
                <select
                  aria-label={`Item ${row + 1} product or service`}
                  value={item.itemId ?? ""}
                  onChange={(e) => pickProduct(item.key, e.target.value)}
                  className="h-8 w-full rounded-lg border border-input bg-card px-2.5 text-sm"
                >
                  <option value="">{products.length ? "Choose..." : "No items yet"}</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </td>
              <td className="py-2 pr-2">
                <Input aria-label={`Item ${row + 1} description`} value={item.description} onChange={(e) => setItem(item.key, "description", e.target.value)} />
                {state.itemErrors?.[row] && <p className="mt-1 text-sm text-destructive">{state.itemErrors[row]}</p>}
              </td>
              <td className="py-2 pr-2">
                <Input aria-label={`Item ${row + 1} quantity`} inputMode="decimal" value={item.quantity} onChange={(e) => setItem(item.key, "quantity", e.target.value)} />
              </td>
              <td className="py-2 pr-2">
                <select
                  aria-label={`Item ${row + 1} units`}
                  value={item.unit}
                  onChange={(e) => setItem(item.key, "unit", e.target.value)}
                  className="h-8 w-full rounded-lg border border-input bg-card px-2 text-sm"
                >
                  <option value="">-</option>
                  {ITEM_UNITS.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </td>
              <td className="py-2 pr-2">
                <Input aria-label={`Item ${row + 1} unit price`} inputMode="decimal" value={item.unitPrice} onChange={(e) => setItem(item.key, "unitPrice", e.target.value)} />
              </td>
              <td className="py-2 text-right tabular-nums">{preview(() => lineAmount(item)) ?? "-"}</td>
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
      {csvProblems.length > 0 && (
        <ul className="text-sm text-destructive">
          {csvProblems.map((p) => (
            <li key={p.line}>{p.line ? `CSV line ${p.line}: ${p.message}` : p.message}</li>
          ))}
        </ul>
      )}

      <div className="flex items-start justify-between gap-8">
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={() => setForm((f) => ({ ...f, items: [...f.items, blankItem()] }))}>
            Add item
          </Button>
          <label className={cn(buttonVariants({ variant: "outline" }), "cursor-pointer")}>
            Import CSV
            <input
              type="file"
              accept=".csv"
              aria-label="Import CSV"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) importCsv(file);
              }}
            />
          </label>
          <Button
            type="button"
            variant="outline"
            disabled={form.items.length === 1 && isBlank(form.items[0])}
            onClick={() => {
              if (!confirm("Remove all items from this invoice?")) return;
              setCsvProblems([]);
              setForm((f) => ({ ...f, items: [blankItem()] }));
            }}
          >
            Remove all items
          </Button>
        </div>
        <dl className="grid w-72 grid-cols-2 gap-2 text-sm">
          <dt className="text-muted-foreground">Subtotal</dt>
          <dd className="text-right tabular-nums">{preview(subtotal) ?? "-"}</dd>
          <dt className="self-center text-muted-foreground">
            <Label htmlFor="discount">Discount</Label>
          </dt>
          <dd>
            <Input id="discount" name="discount" inputMode="decimal" className="text-right" value={form.discount} onChange={(e) => set("discount", e.target.value)} />
          </dd>
          <dt className="font-medium">Total</dt>
          <dd className="text-right font-medium tabular-nums">{preview(() => subtotal().minus(form.discount || 0)) ?? "-"}</dd>
        </dl>
      </div>
      {fieldError("discount")}

      <div className="flex flex-col gap-2">
        <Label htmlFor="notes">Notes (shown on the invoice)</Label>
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
