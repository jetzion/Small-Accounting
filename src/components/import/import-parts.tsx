"use client";

import type { ChangeEvent, ReactNode } from "react";
import { Label } from "@/components/ui/label";
import { ImportFileError, readTable, type ImportProblem, type Table } from "@/lib/import-table";

/** Pieces shared by the file import screens: choose a file, see it, match columns, see problems. */

export const selectClass = "h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm";
const SOURCE_ROWS = 6;
const columnLetter = (i: number): string => (i >= 26 ? columnLetter(Math.floor(i / 26) - 1) : "") + String.fromCharCode(65 + (i % 26));

/** File input that reads the file in the browser and reports a table or a readable error. */
export function FilePicker({ onTable, error }: { onTable: (table: Table | null, error: string | null) => void; error: string | null }) {
  async function onChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    onTable(null, null);
    if (!file) return;
    try {
      onTable(await readTable(file.name, await file.arrayBuffer()), null);
    } catch (err) {
      onTable(null, err instanceof ImportFileError ? err.message : "This file could not be read. Is it a valid .csv or .xlsx file?");
    }
  }
  return (
    <section className="flex flex-col gap-2">
      <Label htmlFor="file">1. Choose a .csv or .xlsx file (first sheet is used)</Label>
      <input id="file" type="file" accept=".csv,.xlsx" onChange={onChange} className="text-sm" />
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}

/** The first rows of the file, with line numbers and column letters. Without a header, row 0 is a blank added one and is not shown. */
export function SourcePreview({ table, hasHeader = true }: { table: Table; hasHeader?: boolean }) {
  const shown = hasHeader ? table : table.slice(1);
  return (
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
            {shown.slice(0, SOURCE_ROWS).map((row, r) => (
              <tr key={r} className={r === 0 && hasHeader ? "border-b font-medium" : "border-b"}>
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
  );
}

/** Select which file column holds one field; empty means none. */
export function ColumnSelect(props: { id: string; label: string; header: string[]; value: number | null; onChange: (value: number | null) => void }) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={props.id}>{props.label}</Label>
      <select
        id={props.id}
        className={selectClass}
        value={props.value ?? ""}
        onChange={(e) => props.onChange(e.target.value === "" ? null : Number(e.target.value))}
      >
        <option value="">(none)</option>
        {props.header.map((header, i) => (
          <option key={i} value={i}>
            {columnLetter(i)}: {header || "(no header)"}
          </option>
        ))}
      </select>
    </div>
  );
}

/** Labeled select for a choice that is not a column, such as a default account. */
export function ChoiceSelect(props: { id: string; label: string; value: string; options: { value: string; label: string }[]; onChange: (value: string) => void }) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={props.id}>{props.label}</Label>
      <select id={props.id} className={selectClass} value={props.value} onChange={(e) => props.onChange(e.target.value)}>
        {props.options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

/** Problems found in the file; nothing is imported while any remain. */
export function ImportErrors({ errors }: { errors: ImportProblem[] }) {
  if (!errors.length) return null;
  return (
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
  );
}

/** Simple table for the planned rows. */
export function PlanTable({ headers, children }: { headers: string[]; children: ReactNode }) {
  return (
    <table className="text-sm">
      <thead className="border-b text-left text-muted-foreground">
        <tr>
          {headers.map((h) => (
            <th key={h} className="py-1 pr-4 font-medium">
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>{children}</tbody>
    </table>
  );
}
