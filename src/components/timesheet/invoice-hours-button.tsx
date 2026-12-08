"use client";

import { useActionState } from "react";
import { invoiceHoursAction, type FormState } from "@/app/(app)/timesheet/actions";
import { Button } from "@/components/ui/button";

/** Makes a draft invoice from the project's unbilled hours; a refusal shows beside it. */
export function InvoiceHoursButton({ projectId, label }: { projectId: string; label: string }) {
  const [state, action, pending] = useActionState(invoiceHoursAction.bind(null, projectId), {} as FormState);
  return (
    <form action={action} className="flex items-center gap-3">
      <Button type="submit" disabled={pending}>
        {pending ? "Creating invoice..." : label}
      </Button>
      {state.formError && (
        <p role="alert" className="text-sm text-destructive">
          {state.formError}
        </p>
      )}
    </form>
  );
}
