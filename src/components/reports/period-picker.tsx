"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const selectClass = "h-8 rounded-lg border border-input bg-card px-2.5 text-sm";
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export interface PeriodValues {
  kind: "year" | "quarter" | "month" | "custom";
  year: number;
  quarter: number;
  month: number;
  from: string;
  to: string;
}

/**
 * GET form choosing a report period; only the fields the chosen kind uses are shown and sent, plus `keep` (other report choices).
 * Without `years`, the year is typed in, so any year can be chosen.
 */
export function PeriodPicker({ values, years, keep = {} }: { values: PeriodValues; years?: number[]; keep?: Record<string, string> }) {
  const [kind, setKind] = useState(values.kind);
  const select = (name: string, label: string, value: number, options: [number, string][]) => (
    <div className="flex flex-col gap-1">
      <Label htmlFor={`p-${name}`}>{label}</Label>
      <select id={`p-${name}`} name={name} defaultValue={value} className={selectClass}>
        {options.map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <form className="flex flex-wrap items-end gap-3">
      {Object.entries(keep).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <div className="flex flex-col gap-1">
        <Label htmlFor="p-period">Period</Label>
        <select id="p-period" name="period" value={kind} onChange={(e) => setKind(e.target.value as PeriodValues["kind"])} className={selectClass}>
          <option value="year">Year</option>
          <option value="quarter">Quarter</option>
          <option value="month">Month</option>
          <option value="custom">Custom range</option>
        </select>
      </div>
      {kind !== "custom" &&
        (years ? (
          select("year", "Year", values.year, years.map((y) => [y, `${y}`]))
        ) : (
          <div className="flex flex-col gap-1">
            <Label htmlFor="p-year">Year</Label>
            <Input id="p-year" name="year" type="number" min={1900} max={2999} required defaultValue={values.year} className="w-24" />
          </div>
        ))}
      {kind === "quarter" && select("quarter", "Quarter", values.quarter, [1, 2, 3, 4].map((q) => [q, `Q${q}`]))}
      {kind === "month" && select("month", "Month", values.month, MONTHS.map((m, i) => [i + 1, m]))}
      {kind === "custom" && (
        <>
          <div className="flex flex-col gap-1">
            <Label htmlFor="p-from">From</Label>
            <Input id="p-from" name="from" type="date" defaultValue={values.from} />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="p-to">To</Label>
            <Input id="p-to" name="to" type="date" defaultValue={values.to} />
          </div>
        </>
      )}
      <Button type="submit" variant="outline">
        Show
      </Button>
    </form>
  );
}
