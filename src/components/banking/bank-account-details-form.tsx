"use client";

import { useActionState } from "react";
import { updateBankAccountAction, type SaveBankAccountState } from "@/app/(app)/bank-accounts/actions";
import { Field } from "@/components/forms/field";
import { Button } from "@/components/ui/button";

const INITIAL: SaveBankAccountState = {};

/** Name, institution, and description of an existing account. */
export function BankAccountDetailsForm({ id, values }: { id: string; values: { name: string; institution: string; description: string } }) {
  const [state, action, pending] = useActionState(updateBankAccountAction.bind(null, id), INITIAL);
  const props = (name: keyof typeof values) => ({ name, defaultValue: state.values?.[name] ?? values[name], errors: state.fieldErrors });
  return (
    <form action={action} className="grid max-w-2xl gap-4 sm:grid-cols-2">
      <Field {...props("name")} label="Name" required />
      <Field {...props("institution")} label="Bank or lender (optional)" />
      <div className="sm:col-span-2">
        <Field {...props("description")} label="Description (optional)" />
      </div>
      <div className="flex items-center gap-4 sm:col-span-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving..." : "Save account"}
        </Button>
        {state.fieldErrors && (
          <p role="alert" className="text-sm text-destructive">
            Please correct the highlighted fields.
          </p>
        )}
      </div>
    </form>
  );
}
