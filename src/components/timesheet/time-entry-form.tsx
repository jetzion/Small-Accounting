"use client";

import { useActionState } from "react";
import { addTimeEntryAction, type TimeEntryState } from "@/app/(app)/timesheet/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const INITIAL: TimeEntryState = {};

/** One row of inputs for a project, date, hours, and notes. The project field suggests existing projects; a new name starts a project. */
export function TimeEntryForm({ projects, today }: { projects: string[]; today: string }) {
  const [state, action, pending] = useActionState(addTimeEntryAction, INITIAL);
  const value = (name: string, fallback = "") => state.values?.[name] ?? fallback;
  const error = (name: string) => state.fieldErrors?.[name]?.[0];
  const field = (name: string, label: string, input: React.ReactNode, className = "") => (
    <div className={`flex flex-col gap-2 ${className}`}>
      <Label htmlFor={name}>{label}</Label>
      {input}
      {error(name) && <p className="text-sm text-destructive">{error(name)}</p>}
    </div>
  );
  const invalid = (name: string) => (error(name) ? true : undefined);

  return (
    <form key={state.savedAt} action={action} className="flex max-w-4xl flex-wrap items-start gap-4 rounded-md border p-4">
      {field(
        "project",
        "Project",
        <>
          <Input id="project" name="project" list="project-names" defaultValue={value("project")} required autoComplete="off" aria-invalid={invalid("project")} />
          <datalist id="project-names">
            {projects.map((p) => (
              <option key={p} value={p} />
            ))}
          </datalist>
        </>,
        "w-60",
      )}
      {field("date", "Date", <Input id="date" name="date" type="date" defaultValue={value("date", today)} required aria-invalid={invalid("date")} />, "w-40")}
      {field("hours", "Hours", <Input id="hours" name="hours" type="number" step="0.01" min="0.01" max="24" defaultValue={value("hours")} required aria-invalid={invalid("hours")} />, "w-28")}
      {field("notes", "Notes", <Input id="notes" name="notes" defaultValue={value("notes")} aria-invalid={invalid("notes")} />, "min-w-48 flex-1")}
      <Button type="submit" disabled={pending} className="mt-[1.375rem]">
        {pending ? "Adding..." : "Add hours"}
      </Button>
    </form>
  );
}
