"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { saveManualTransaction } from "@/app/(app)/transactions/actions";
import { Field, SelectField } from "@/components/forms/field";
import { Button } from "@/components/ui/button";
import type { MoneyFormState } from "@/lib/money-action";
import { ENTERED_TRANSACTION_LABELS, type EnteredTransactionType } from "@/modules/banking/labels";

export type Side = "asset" | "credit_card" | "loan";
export type AccountChoice = { value: string; label: string; side: Side };
type TxnType = EnteredTransactionType;

/** The accounts each type uses, with their labels. The server checks the same rules. */
const FIELDS: Record<TxnType, { from?: [Side, string]; to?: [Side, string]; interest?: boolean }> = {
  transfer: { from: ["asset", "From account"], to: ["asset", "To account"] },
  card_payment: { from: ["asset", "Paid from"], to: ["credit_card", "Credit card"] },
  loan_received: { from: ["loan", "Loan"], to: ["asset", "Deposited to"] },
  loan_payment: { from: ["asset", "Paid from"], to: ["loan", "Loan"], interest: true },
  owner_contribution: { to: ["asset", "Deposited to"] },
  owner_distribution: { from: ["asset", "Paid from"] },
  other_income: { to: ["asset", "Deposited to"] },
};

const SIDE_NAMES: Record<Side, string> = { asset: "bank or cash account", credit_card: "credit card", loan: "loan" };
const INITIAL: MoneyFormState = {};

/** New manual transaction. Changing the type changes which account fields show. */
export function TransactionForm(props: { accounts: AccountChoice[]; defaultAccountId: string; defaultType: TxnType; today: string }) {
  const [state, action, pending] = useActionState(saveManualTransaction, INITIAL);
  const [type, setType] = useState<TxnType>((state.values?.type as TxnType) ?? props.defaultType);
  const value = (name: string, fallback = "") => state.values?.[name] ?? fallback;
  const fields = FIELDS[type];

  const accountField = (name: string, [side, label]: [Side, string]) => {
    const options = props.accounts.filter((a) => a.side === side);
    if (options.length === 0) {
      return (
        <p className="text-sm text-muted-foreground">
          {label}: no active {SIDE_NAMES[side]} yet.{" "}
          <Link href="/bank-accounts/new" className="underline">
            Add one
          </Link>
          .
        </p>
      );
    }
    const preferred = options.find((o) => o.value === props.defaultAccountId)?.value ?? options[0].value;
    return <SelectField name={name} label={label} defaultValue={value(name, preferred)} options={options} errors={state.fieldErrors} />;
  };

  return (
    <form action={action} className="grid max-w-2xl gap-4 sm:grid-cols-2">
      <div className="flex flex-col gap-2 sm:col-span-2">
        <label htmlFor="type" className="text-sm font-medium">
          Type
        </label>
        {/* Uncontrolled and keyed by type: React resets a form after its action, which would put a
            controlled select back to its first option while the fields still follow `type`. */}
        <select
          key={type}
          id="type"
          name="type"
          defaultValue={type}
          onChange={(e) => setType(e.target.value as TxnType)}
          className="h-8 max-w-xs rounded-lg border border-input bg-transparent px-2.5 text-sm"
        >
          {Object.entries(ENTERED_TRANSACTION_LABELS).map(([v, label]) => (
            <option key={v} value={v}>
              {label}
            </option>
          ))}
        </select>
      </div>
      <Field name="txnDate" label="Date" type="date" defaultValue={value("txnDate", props.today)} errors={state.fieldErrors} required />
      <Field name="amount" label={fields.interest ? "Total paid (including interest)" : "Amount"} defaultValue={value("amount")} errors={state.fieldErrors} required />
      {/* Keyed by type so the account fields start from their defaults when the type changes. */}
      <div key={type} className="contents">
        {fields.from && accountField("fromBankAccountId", fields.from)}
        {fields.to && accountField("toBankAccountId", fields.to)}
        {fields.interest && <Field name="interestAmount" label="Interest part (optional)" defaultValue={value("interestAmount")} errors={state.fieldErrors} />}
      </div>
      <div className="sm:col-span-2">
        <Field name="memo" label="Memo (optional)" defaultValue={value("memo")} errors={state.fieldErrors} />
      </div>
      <div className="flex items-center gap-4 sm:col-span-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving..." : "Save and post"}
        </Button>
        {(state.formError || state.fieldErrors) && (
          <p role="alert" className="text-sm text-destructive">
            {state.formError ?? "Please correct the highlighted fields."}
          </p>
        )}
      </div>
    </form>
  );
}
