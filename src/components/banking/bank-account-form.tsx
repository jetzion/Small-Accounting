"use client";

import { useActionState } from "react";
import { saveBankAccount, type SaveBankAccountState } from "@/app/(app)/bank-accounts/actions";
import { Field, SelectField } from "@/components/forms/field";
import { Button } from "@/components/ui/button";
import { KIND_LABELS } from "@/modules/banking/labels";

const INITIAL: SaveBankAccountState = {};

export function BankAccountForm({ today }: { today: string }) {
  const [state, action, pending] = useActionState(saveBankAccount, INITIAL);
  const value = (name: string, fallback = "") => state.values?.[name] ?? fallback;
  const props = (name: string, fallback = "") => ({ name, defaultValue: value(name, fallback), errors: state.fieldErrors });

  return (
    <form action={action} className="grid max-w-2xl gap-4 sm:grid-cols-2">
      <Field {...props("name")} label="Name" required />
      <SelectField
        name="kind"
        label="Type"
        defaultValue={value("kind", "checking")}
        options={Object.entries(KIND_LABELS).map(([v, label]) => ({ value: v, label }))}
      />
      <Field {...props("institution")} label="Bank or lender (optional)" />
      <Field {...props("description")} label="Description (optional)" />
      <Field {...props("openingBalance")} label="Opening balance (owed, for cards and loans)" />
      <Field {...props("openingBalanceDate", today)} label="Opening balance date" type="date" required />
      <div className="flex items-center gap-4 sm:col-span-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving..." : "Save account"}
        </Button>
        {(state.formError || state.fieldErrors) && (
          <p role="status" className="text-sm text-destructive">
            {state.formError ?? "Please correct the highlighted fields."}
          </p>
        )}
      </div>
    </form>
  );
}
