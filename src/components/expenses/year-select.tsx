"use client";

import { Label } from "@/components/ui/label";

/**
 * Picks a whole year by filling the form's `from` and `to` dates (Jan 1 to Dec 31).
 * Shows the year when the dates already span exactly one calendar year.
 */
export function YearSelect({ years, from, to }: { years: number[]; from: string; to: string }) {
  const year = from.endsWith("-01-01") && to === `${from.slice(0, 4)}-12-31` ? from.slice(0, 4) : "";

  function pick(e: React.ChangeEvent<HTMLSelectElement>) {
    const form = e.currentTarget.form!;
    const y = e.currentTarget.value;
    (form.elements.namedItem("from") as HTMLInputElement).value = y ? `${y}-01-01` : "";
    (form.elements.namedItem("to") as HTMLInputElement).value = y ? `${y}-12-31` : "";
  }

  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor="f-year">Year</Label>
      <select id="f-year" key={year} defaultValue={year} onChange={pick} className="h-8 rounded-lg border border-input bg-card px-2.5 text-sm">
        <option value="">Any</option>
        {years.map((y) => (
          <option key={y} value={y}>
            {y}
          </option>
        ))}
      </select>
    </div>
  );
}
