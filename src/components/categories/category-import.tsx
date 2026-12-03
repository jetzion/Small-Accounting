"use client";

import { useMemo, useState, useTransition } from "react";
import { importCategoriesAction } from "@/app/(app)/categories/actions";
import { ChoiceSelect, ColumnSelect, FilePicker, ImportErrors, PlanTable, SourcePreview } from "@/components/import/import-parts";
import { Button } from "@/components/ui/button";
import { withBlankHeader, type ImportProblem, type Table } from "@/lib/import-table";
import { guessMapping, IMPORT_FIELDS, planImport, type ImportContext, type ImportField, type Mapping } from "@/modules/purchases/category-import";
import type { Option } from "./category-form";

const FIELD_LABELS: Record<ImportField, string> = {
  name: "Category name (required)",
  parent: "Parent category",
  description: "Description",
  account: "Expense account (code or name)",
};

/** Upload, preview, map columns, check, and import a category list. */
export function CategoryImport({ ctx, accounts }: { ctx: ImportContext; accounts: Option[] }) {
  const [file, setFile] = useState<Table | null>(null);
  const [hasHeader, setHasHeader] = useState(true);
  const table = useMemo(() => (file && !hasHeader ? withBlankHeader(file) : file), [file, hasHeader]);
  const [mapping, setMapping] = useState<Mapping | null>(null);
  const [defaultAccountId, setDefaultAccountId] = useState(accounts[0]?.value ?? "");
  const [fileError, setFileError] = useState<string | null>(null);
  const [serverErrors, setServerErrors] = useState<ImportProblem[] | null>(null);
  const [pending, startTransition] = useTransition();

  const plan = useMemo(
    () => (table && mapping && mapping.name !== null ? planImport(table, mapping, defaultAccountId || null, ctx, hasHeader) : null),
    [table, mapping, defaultAccountId, ctx, hasHeader],
  );
  const errors = serverErrors ?? plan?.errors ?? [];
  const accountLabel = (id: string) => accounts.find((a) => a.value === id)?.label;

  function onTable(read: Table | null, error: string | null) {
    setFile(read);
    setHasHeader(true);
    setMapping(read && guessMapping(read[0]));
    setFileError(error);
    setServerErrors(null);
  }

  function onImport() {
    startTransition(async () => {
      const result = await importCategoriesAction({ table: table!, mapping: mapping!, defaultAccountId: defaultAccountId || null, hasHeader });
      setServerErrors(result.errors);
    });
  }

  return (
    <div className="flex max-w-4xl flex-col gap-8">
      <FilePicker onTable={onTable} error={fileError} />

      {table && mapping && (
        <>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={hasHeader}
              onChange={(e) => {
                setHasHeader(e.target.checked);
                setMapping(guessMapping(e.target.checked ? file![0] : withBlankHeader(file!)[0]));
                setServerErrors(null);
              }}
            />
            The first row holds column names (uncheck if it is already a category)
          </label>
          <SourcePreview table={table} hasHeader={hasHeader} />

          <section className="grid gap-4 sm:grid-cols-2">
            <h2 className="font-medium sm:col-span-2">3. Match the columns</h2>
            {IMPORT_FIELDS.map((field) => (
              <ColumnSelect
                key={field}
                id={`map-${field}`}
                label={FIELD_LABELS[field]}
                header={table[0]}
                value={mapping[field]}
                onChange={(value) => {
                  setServerErrors(null);
                  setMapping({ ...mapping, [field]: value });
                }}
              />
            ))}
            <ChoiceSelect
              id="default-account"
              label="Account for rows without one"
              value={defaultAccountId}
              options={accounts}
              onChange={(value) => {
                setServerErrors(null);
                setDefaultAccountId(value);
              }}
            />
          </section>

          <section className="flex flex-col gap-3">
            <h2 className="font-medium">4. Check and import</h2>
            {mapping.name === null && <p className="text-sm text-destructive">Choose the column with category names.</p>}
            <ImportErrors errors={errors} />
            {plan && plan.categories.length > 0 && (
              <PlanTable headers={["Line", "Category", "Expense account", "Description"]}>
                {plan.categories.map((c) => (
                  <tr key={`${c.parentName}/${c.name}`} className="border-b">
                    <td className="py-1 pr-4 text-muted-foreground">{c.line ?? "added"}</td>
                    <td className="py-1 pr-4">{c.parentName ? `${c.parentName} > ${c.name}` : c.name}</td>
                    <td className="py-1 pr-4">{accountLabel(c.ledgerAccountId)}</td>
                    <td className="py-1 pr-4 text-muted-foreground">{c.description}</td>
                  </tr>
                ))}
              </PlanTable>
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
