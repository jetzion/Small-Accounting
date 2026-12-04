"use client";

import { useActionState } from "react";
import { correctOpeningBalanceAction, updateBankAccountAction, type SaveBankAccountState } from "@/app/(app)/bank-accounts/actions";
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

/** The corrected opening balance; the difference is posted on the opening date. */
export function OpeningBalanceForm({ id, current, owed }: { id: string; current: string; owed: boolean }) {
  const [state, action, pending] = useActionState(correctOpeningBalanceAction.bind(null, id), INITIAL);
  return (
    <form action={action} className="flex max-w-2xl flex-col gap-4">
      <div className="max-w-xs">
        <Field
          name="openingBalance"
          defaultValue={state.values?.openingBalance ?? current}
          errors={state.fieldErrors}
          label={owed ? "Correct opening balance (owed)" : "Correct opening balance"}
          required
        />
      </div>
      <div className="flex items-center gap-4">
        <Button type="submit" variant="outline" disabled={pending}>
          {pending ? "Correcting..." : "Correct opening balance"}
        </Button>
        {state.formError && (
          <p role="alert" className="text-sm text-destructive">
            {state.formError}
          </p>
        )}
      </div>
    </form>
  );
}
