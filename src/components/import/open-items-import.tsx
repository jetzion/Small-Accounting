"use client";

import Decimal from "decimal.js";
import { useMemo, useState, useTransition } from "react";
import { importOpenItemsAction } from "@/app/(app)/open-items/actions";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/dates";
import type { ImportProblem, Table } from "@/lib/import-table";
import {
  guessOpenItemMapping,
  OPEN_ITEM_FIELDS,
  planOpenItems,
  type OpenItemContext,
  type OpenItemField,
  type OpenItemMapping,
} from "@/modules/golive/open-items-import";
import { ChoiceSelect, ColumnSelect, FilePicker, ImportErrors, PlanTable, SourcePreview } from "./import-parts";

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const money = (amount: string) => usd.format(amount as Intl.StringNumericLiteral);
const date = (iso: string) => formatDate(new Date(iso));

function fieldLabels(kind: OpenItemContext["kind"]): Partial<Record<OpenItemField, string>> {
  const invoice = kind === "invoice";
  return {
    party: invoice ? "Customer name (required)" : "Vendor name (required)",
    number: invoice ? "Invoice number (required)" : "Vendor's bill number",
    date: invoice ? "Invoice date (required)" : "Bill date (required)",
    dueDate: "Due date (blank: from payment terms)",
    total: "Total (required)",
    paid: "Amount already paid",
    ...(invoice ? {} : { category: "Category (name or Parent > Child)" }),
    description: "Description",
  };
}

/** Upload, preview, map columns, check, and import invoices or bills still open at go-live. */
export function OpenItemsImport({ ctx }: { ctx: OpenItemContext }) {
  const invoice = ctx.kind === "invoice";
  const labels = fieldLabels(ctx.kind);
  const required: OpenItemField[] = invoice ? ["party", "number", "date", "total"] : ["party", "date", "total"];
  const [table, setTable] = useState<Table | null>(null);
  const [mapping, setMapping] = useState<OpenItemMapping | null>(null);
  const [defaultCategoryId, setDefaultCategoryId] = useState("");
  const [fileError, setFileError] = useState<string | null>(null);
  const [serverErrors, setServerErrors] = useState<ImportProblem[] | null>(null);
  const [pending, startTransition] = useTransition();

  const missing = mapping ? required.filter((f) => mapping[f] === null) : [];
  const ready = missing.length === 0;
  const plan = useMemo(
    () => (table && mapping && ready ? planOpenItems(table, mapping, defaultCategoryId || null, ctx) : null),
    [table, mapping, ready, defaultCategoryId, ctx],
  );
  const errors = serverErrors ?? plan?.errors ?? [];
  const partyName = (id: string) => ctx.parties.find((p) => p.id === id)?.name;
  const categoryLabel = (id: string | null) => ctx.categories.find((c) => c.id === id)?.label;
  const count = plan?.items.length ?? 0;
  const noun = invoice ? (count === 1 ? "invoice" : "invoices") : count === 1 ? "bill" : "bills";

  function onTable(read: Table | null, error: string | null) {
    setTable(read);
    setMapping(read && guessOpenItemMapping(read[0]));
    setFileError(error);
    setServerErrors(null);
  }

  function onImport() {
    startTransition(async () => {
      const result = await importOpenItemsAction({ kind: ctx.kind, table: table!, mapping: mapping!, defaultCategoryId: defaultCategoryId || null });
      setServerErrors(result.errors);
    });
  }

  return (
    <div className="flex max-w-5xl flex-col gap-8">
      <FilePicker onTable={onTable} error={fileError} />

      {table && mapping && (
        <>
          <SourcePreview table={table} />

          <section className="grid gap-4 sm:grid-cols-2">
            <h2 className="font-medium sm:col-span-2">3. Match the columns</h2>
            {OPEN_ITEM_FIELDS.filter((f) => labels[f]).map((field) => (
              <ColumnSelect
                key={field}
                id={`map-${field}`}
                label={labels[field]!}
                header={table[0]}
                value={mapping[field]}
                onChange={(value) => {
                  setServerErrors(null);
                  setMapping({ ...mapping, [field]: value });
                }}
              />
            ))}
            {!invoice && (
              <ChoiceSelect
                id="default-category"
                label="Category for rows without one"
                value={defaultCategoryId}
                options={[{ value: "", label: "(none)" }, ...ctx.categories.map((c) => ({ value: c.id, label: c.label }))]}
                onChange={(value) => {
                  setServerErrors(null);
                  setDefaultCategoryId(value);
                }}
              />
            )}
          </section>

          <section className="flex flex-col gap-3">
            <h2 className="font-medium">4. Check and import</h2>
            <p className="text-sm text-muted-foreground">
              Each row becomes one {invoice ? "sent invoice" : "open bill"} for its whole total. The amount already paid is not posted to the
              books; payments you record from now on are.
            </p>
            {missing.length > 0 && <p className="text-sm text-destructive">Choose the columns for: {missing.map((f) => labels[f]!.replace(" (required)", "")).join(", ")}.</p>}
            <ImportErrors errors={errors} />
            {plan && count > 0 && (
              <PlanTable
                headers={["Line", invoice ? "Customer" : "Vendor", "Number", "Date", "Due", "Total", "Already paid", "Balance", ...(invoice ? [] : ["Category"]), "Description"]}
              >
                {plan.items.map((item) => (
                  <tr key={item.line} className="border-b">
                    <td className="py-1 pr-4 text-muted-foreground">{item.line}</td>
                    <td className="py-1 pr-4">{partyName(item.partyId)}</td>
                    <td className="py-1 pr-4">{item.number}</td>
                    <td className="py-1 pr-4 whitespace-nowrap">{date(item.date)}</td>
                    <td className="py-1 pr-4 whitespace-nowrap">{date(item.dueDate)}</td>
                    <td className="py-1 pr-4 text-right tabular-nums">{money(item.total)}</td>
                    <td className="py-1 pr-4 text-right tabular-nums">{money(item.paid)}</td>
                    <td className="py-1 pr-4 text-right tabular-nums">{money(new Decimal(item.total).minus(item.paid).toFixed(2))}</td>
                    {!invoice && <td className="py-1 pr-4">{categoryLabel(item.categoryId)}</td>}
                    <td className="py-1 pr-4 text-muted-foreground">{item.description}</td>
                  </tr>
                ))}
              </PlanTable>
            )}
            <div>
              <Button type="button" onClick={onImport} disabled={pending || !plan || errors.length > 0 || count === 0}>
                {pending ? "Importing..." : `Import ${count} ${noun}`}
              </Button>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
