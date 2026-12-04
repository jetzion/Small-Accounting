"use client";

import { useActionState, useState } from "react";
import { Field, SelectField } from "@/components/forms/field";
import { Button } from "@/components/ui/button";
import type { MoneyFormState } from "@/lib/money-action";

/** A server action bound to its record ids, as used with useActionState. */
export type MoneyAction = (prev: MoneyFormState, formData: FormData) => Promise<MoneyFormState>;

export interface AccountOption {
  id: string;
  name: string;
}

const METHODS = [
  { value: "check", label: "Check" },
  { value: "ach", label: "ACH" },
  { value: "wire", label: "Wire" },
  { value: "card", label: "Card" },
  { value: "cash", label: "Cash" },
  { value: "other", label: "Other" },
];

const INITIAL: MoneyFormState = {};

/** Field props that show the submitted value again after an error (React resets the form). */
function useFieldProps(state: MoneyFormState) {
  return (name: string, fallback = "") => ({ name, defaultValue: state.values?.[name] ?? fallback, errors: state.fieldErrors });
}

function Submit({ label, pending, state }: { label: string; pending: boolean; state: MoneyFormState }) {
  return (
    <div className="flex items-center gap-4 sm:col-span-full">
      <Button type="submit" disabled={pending}>
        {pending ? "Saving..." : label}
      </Button>
      {(state.formError || state.fieldErrors) && (
        <p role="alert" className="text-sm text-destructive">
          {state.formError ?? "Please correct the highlighted fields."}
        </p>
      )}
    </div>
  );
}

function AccountSelect(props: { label: string; state: MoneyFormState; accounts: AccountOption[]; defaultAccountId: string }) {
  return (
    <SelectField
      name="bankAccountId"
      label={props.label}
      defaultValue={props.state.values?.bankAccountId ?? props.defaultAccountId}
      options={props.accounts.map((a) => ({ value: a.id, label: a.name }))}
    />
  );
}

export interface PaymentLabels {
  /** "Deposit to" for money received, "Paid from" for money paid. */
  paymentAccount: string;
  /** Where refunded money left from or arrived in. */
  refundAccount: string;
}

/** A payment's form values: a new one starts from today and the balance; an edit from the payment. */
export interface PaymentValues {
  paymentDate: string;
  amount: string;
  method: string;
  bankAccountId: string;
  reference: string;
  notes: string;
}

/** Record a new payment, or edit one when given its values and an edit action. */
export function PaymentForm(props: { action: MoneyAction; values: PaymentValues; accounts: AccountOption[]; accountLabel: string; submitLabel: string }) {
  const [state, action, pending] = useActionState(props.action, INITIAL);
  const field = useFieldProps(state);
  const { values } = props;
  return (
    <form action={action} className="grid gap-4 rounded-lg border p-4 sm:grid-cols-3">
      <Field {...field("paymentDate", values.paymentDate)} label="Payment date" type="date" required />
      <Field {...field("amount", values.amount)} label="Amount" required />
      <SelectField name="method" label="Method" defaultValue={state.values?.method ?? values.method} options={METHODS} />
      <AccountSelect label={props.accountLabel} state={state} accounts={props.accounts} defaultAccountId={values.bankAccountId} />
      <Field {...field("reference", values.reference)} label="Reference (check no., etc.)" />
      <Field {...field("notes", values.notes)} label="Notes" />
      <Submit label={props.submitLabel} pending={pending} state={state} />
    </form>
  );
}

/** Refund date, amount, account, and reason. */
export function RefundForm(props: { action: MoneyAction; refundable: string; today: string; accounts: AccountOption[]; defaultAccountId: string; label: string }) {
  const [state, action, pending] = useActionState(props.action, INITIAL);
  const field = useFieldProps(state);
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-4">
      <Field {...field("refundDate", props.today)} label="Refund date" type="date" required />
      <Field {...field("amount", props.refundable)} label="Amount" required />
      <AccountSelect label={props.label} state={state} accounts={props.accounts} defaultAccountId={props.defaultAccountId} />
      <Field {...field("reason")} label="Reason" required />
      <Submit label="Record refund" pending={pending} state={state} />
    </form>
  );
}

/** Void date (the reversal posts on it) and reason. */
export function VoidForm({ action: boundAction, today, label }: { action: MoneyAction; today: string; label: string }) {
  const [state, action, pending] = useActionState(boundAction, INITIAL);
  const field = useFieldProps(state);
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-3">
      <Field {...field("date", today)} label="Void date (reversal posts on this date)" type="date" required />
      <Field {...field("reason")} label="Reason" required />
      <Submit label={label} pending={pending} state={state} />
    </form>
  );
}

type RowForm = "edit" | "refund" | "void";

/** Edit (when `edit` is given), Refund, and Void buttons for one payment, each opening its form below. */
export function PaymentRowActions(props: {
  edit?: { action: MoneyAction; values: PaymentValues; accountLabel: string };
  refundAction: MoneyAction;
  voidAction: MoneyAction;
  refundable: string;
  canRefund: boolean;
  today: string;
  accounts: AccountOption[];
  defaultAccountId: string;
  refundAccountLabel: string;
}) {
  const [open, setOpen] = useState<RowForm | null>(null);
  const toggle = (form: RowForm) => setOpen((o) => (o === form ? null : form));
  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-2">
        {props.edit && (
          <Button type="button" variant="outline" size="sm" onClick={() => toggle("edit")}>
            Edit payment
          </Button>
        )}
        {props.canRefund && (
          <Button type="button" variant="outline" size="sm" onClick={() => toggle("refund")}>
            Refund
          </Button>
        )}
        <Button type="button" variant="outline" size="sm" onClick={() => toggle("void")}>
          Void payment
        </Button>
      </div>
      {open === "edit" && props.edit && (
        <PaymentForm action={props.edit.action} values={props.edit.values} accounts={props.accounts} accountLabel={props.edit.accountLabel} submitLabel="Save changes" />
      )}
      {open === "refund" && (
        <RefundForm
          action={props.refundAction}
          refundable={props.refundable}
          today={props.today}
          accounts={props.accounts}
          defaultAccountId={props.defaultAccountId}
          label={props.refundAccountLabel}
        />
      )}
      {open === "void" && <VoidForm action={props.voidAction} today={props.today} label="Void payment" />}
    </div>
  );
}

export function RefundRowActions({ voidAction, today }: { voidAction: MoneyAction; today: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-col gap-3">
      <Button type="button" variant="outline" size="sm" className="self-start" onClick={() => setOpen((o) => !o)}>
        Void refund
      </Button>
      {open && <VoidForm action={voidAction} today={today} label="Void refund" />}
    </div>
  );
}
