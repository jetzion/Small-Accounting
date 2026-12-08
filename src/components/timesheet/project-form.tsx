"use client";

import { useActionState } from "react";
import { saveProjectAction, type FormState } from "@/app/(app)/timesheet/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

const INITIAL: FormState = {};

interface ProjectValues {
  name: string;
  customerId: string;
  hourlyRate: string;
}

/** A project's name, customer, and hourly rate on one row: a new project when `id` is null, otherwise an edit with its labels hidden. */
export function ProjectForm({ id, defaults, customers }: { id: string | null; defaults: ProjectValues; customers: { value: string; label: string }[] }) {
  const [state, action, pending] = useActionState(saveProjectAction.bind(null, id), INITIAL);
  const value = (name: keyof ProjectValues) => state.values?.[name] ?? defaults[name];
  const error = (name: keyof ProjectValues) => state.fieldErrors?.[name]?.[0];
  const fieldId = (name: keyof ProjectValues) => `${id ?? "new"}-${name}`;
  const field = (name: keyof ProjectValues, label: string, input: React.ReactNode, className: string) => (
    <div className={cn("flex flex-col gap-2", className)}>
      <Label htmlFor={fieldId(name)} className={cn(id && "sr-only")}>
        {label}
      </Label>
      {input}
      {error(name) && <p className="text-sm text-destructive">{error(name)}</p>}
    </div>
  );
  const shared = (name: keyof ProjectValues) => ({ id: fieldId(name), name, "aria-invalid": error(name) ? true : undefined });

  return (
    <form key={state.savedAt} action={action} aria-label={id ? `Project ${defaults.name}` : "New project"} className="flex flex-wrap items-start gap-4">
      {field("name", "Project name", <Input {...shared("name")} defaultValue={value("name")} required />, "w-60")}
      {field(
        "customerId",
        "Customer",
        // Keyed by the value: a select applies defaultValue only on mount.
        <select key={value("customerId")} {...shared("customerId")} defaultValue={value("customerId")} className="h-8 rounded-lg border border-input bg-card px-2.5 text-sm">
          <option value="">Choose a customer</option>
          {customers.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>,
        "w-60",
      )}
      {field("hourlyRate", "Hourly rate", <Input {...shared("hourlyRate")} inputMode="decimal" placeholder="e.g. 95" defaultValue={value("hourlyRate")} />, "w-32")}
      <Button type="submit" variant={id ? "outline" : "default"} disabled={pending} className={cn(!id && "mt-[1.375rem]")}>
        {id ? "Save" : "Add project"}
      </Button>
    </form>
  );
}
