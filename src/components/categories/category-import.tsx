"use client";

import { useMemo, useState, useTransition, type ChangeEvent } from "react";
import { importCategoriesAction } from "@/app/(app)/categories/actions";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { ImportFileError, readTable, type Table } from "@/lib/import-table";
import {
  guessMapping,
  IMPORT_FIELDS,
  planImport,
  type ImportContext,
  type ImportField,
  type ImportPlan,
  type Mapping,
} from "@/modules/purchases/category-import";
import type { Option } from "./category-form";

const FIELD_LABELS: Record<ImportField, string> = {
  name: "Category name (required)",
  parent: "Parent category",
  description: "Description",
  account: "Expense account (code or name)",
};

const SOURCE_ROWS = 6;
const selectClass = "h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm";
const columnLetter = (i: number): string => (i >= 26 ? columnLetter(Math.floor(i / 26) - 1) : "") + String.fromCharCode(65 + (i % 26));

/** Upload, preview, map columns, check, and import a category list. */
export function CategoryImport({ ctx, accounts }: { ctx: ImportContext; accounts: Option[] }) {
  const [table, setTable] = useState<Table | null>(null);
  const [mapping, setMapping] = useState<Mapping | null>(null);
  const [defaultAccountId, setDefaultAccountId] = useState(accounts[0]?.value ?? "");
  const [fileError, setFileError] = useState<string | null>(null);
  const [serverErrors, setServerErrors] = useState<ImportPlan["errors"] | null>(null);
  const [pending, startTransition] = useTransition();

  const plan = useMemo(
    () => (table && mapping && mapping.name !== null ? planImport(table, mapping, defaultAccountId || null, ctx) : null),
    [table, mapping, defaultAccountId, ctx],
  );
  const errors = serverErrors ?? plan?.errors ?? [];
  const accountLabel = (id: string) => accounts.find((a) => a.value === id)?.label;

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    setTable(null);
    setFileError(null);
    setServerErrors(null);
    if (!file) return;
    try {
      const read = await readTable(file.name, await file.arrayBuffer());
      setTable(read);
      setMapping(guessMapping(read[0]));
    } catch (err) {
      setFileError(err instanceof ImportFileError ? err.message : "This file could not be read. Is it a valid .csv or .xlsx file?");
    }
  }

  function onImport() {
    startTransition(async () => {
      const result = await importCategoriesAction({ table: table!, mapping: mapping!, defaultAccountId: defaultAccountId || null });
      setServerErrors(result.errors);
    });
  }

  return (
    <div className="flex max-w-4xl flex-col gap-8">
      <section className="flex flex-col gap-2">
        <Label htmlFor="file">1. Choose a .csv or .xlsx file (first sheet, header row first)</Label>
        <input id="file" type="file" accept=".csv,.xlsx" onChange={onFile} className="text-sm" />
        {fileError && (
          <p role="alert" className="text-sm text-destructive">
            {fileError}
          </p>
        )}
      </section>

      {table && mapping && (
        <>
          <section className="flex flex-col gap-2">
            <h2 className="font-medium">
              2. Source file <span className="font-normal text-muted-foreground">({table.length - 1} data rows)</span>
            </h2>
            <div className="overflow-x-auto">
              <table className="text-sm">
                <thead className="border-b text-left text-muted-foreground">
                  <tr>
                    <th className="py-1 pr-4 font-medium">Line</th>
                    {table[0].map((_, i) => (
                      <th key={i} className="py-1 pr-4 font-medium">
                        {columnLetter(i)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {table.slice(0, SOURCE_ROWS).map((row, r) => (
                    <tr key={r} className={r === 0 ? "border-b font-medium" : "border-b"}>
                      <td className="py-1 pr-4 text-muted-foreground">{r + 1}</td>
                      {table[0].map((_, i) => (
                        <td key={i} className="py-1 pr-4">
                          {row[i]}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="grid gap-4 sm:grid-cols-2">
            <h2 className="font-medium sm:col-span-2">3. Match the columns</h2>
            {IMPORT_FIELDS.map((field) => (
              <div key={field} className="flex flex-col gap-2">
                <Label htmlFor={`map-${field}`}>{FIELD_LABELS[field]}</Label>
                <select
                  id={`map-${field}`}
                  className={selectClass}
                  value={mapping[field] ?? ""}
                  onChange={(e) => {
                    setServerErrors(null);
                    setMapping({ ...mapping, [field]: e.target.value === "" ? null : Number(e.target.value) });
                  }}
                >
                  <option value="">(none)</option>
                  {table[0].map((header, i) => (
                    <option key={i} value={i}>
                      {columnLetter(i)}: {header || "(no header)"}
                    </option>
                  ))}
                </select>
              </div>
            ))}
            <div className="flex flex-col gap-2">
              <Label htmlFor="default-account">Account for rows without one</Label>
              <select
                id="default-account"
                className={selectClass}
                value={defaultAccountId}
                onChange={(e) => {
                  setServerErrors(null);
                  setDefaultAccountId(e.target.value);
                }}
              >
                {accounts.map((a) => (
                  <option key={a.value} value={a.value}>
                    {a.label}
                  </option>
                ))}
              </select>
            </div>
          </section>

          <section className="flex flex-col gap-3">
            <h2 className="font-medium">4. Check and import</h2>
            {mapping.name === null && <p className="text-sm text-destructive">Choose the column with category names.</p>}
            {errors.length > 0 && (
              <div role="alert" className="flex flex-col gap-1 text-sm text-destructive">
                <p className="font-medium">
                  {errors.length} {errors.length === 1 ? "problem" : "problems"} to fix in the file or the column choices. Nothing has been imported.
                </p>
                <ul className="list-disc pl-5">
                  {errors.map((e, i) => (
                    <li key={i}>{e.line > 0 ? `Line ${e.line}: ${e.message}` : e.message}</li>
                  ))}
                </ul>
              </div>
            )}
            {plan && plan.categories.length > 0 && (
              <table className="text-sm">
                <thead className="border-b text-left text-muted-foreground">
                  <tr>
                    <th className="py-1 pr-4 font-medium">Line</th>
                    <th className="py-1 pr-4 font-medium">Category</th>
                    <th className="py-1 pr-4 font-medium">Expense account</th>
                    <th className="py-1 pr-4 font-medium">Description</th>
                  </tr>
                </thead>
                <tbody>
                  {plan.categories.map((c) => (
                    <tr key={`${c.parentName}/${c.name}`} className="border-b">
                      <td className="py-1 pr-4 text-muted-foreground">{c.line ?? "added"}</td>
                      <td className="py-1 pr-4">{c.parentName ? `${c.parentName} > ${c.name}` : c.name}</td>
                      <td className="py-1 pr-4">{accountLabel(c.ledgerAccountId)}</td>
                      <td className="py-1 pr-4 text-muted-foreground">{c.description}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <div>
              <Button type="button" onClick={onImport} disabled={pending || !plan || errors.length > 0 || plan.categories.length === 0}>
                {pending ? "Importing..." : `Import ${plan?.categories.length ?? 0} categories`}
              </Button>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
