"use client";

import Link from "next/link";
import { useActionState } from "react";
import { saveExpense, type ExpenseFormState } from "@/app/(app)/expenses/actions";
import { Field, SelectField } from "@/components/forms/field";
import { Button } from "@/components/ui/button";

export interface ExpenseValues {
  expenseDate: string;
  vendorId: string;
  description: string;
  categoryId: string;
  amount: string;
  method: string;
  bankAccountId: string;
  reference: string;
  notes: string;
}

export type Option = { value: string; label: string };

export interface ExpenseOptions {
  vendors: Option[];
  categories: Option[];
  accounts: Option[];
}

const METHODS: Option[] = [
  { value: "card", label: "Card" },
  { value: "check", label: "Check" },
  { value: "ach", label: "ACH" },
  { value: "wire", label: "Wire" },
  { value: "cash", label: "Cash" },
  { value: "other", label: "Other" },
];

const INITIAL: ExpenseFormState = {};

interface ExpenseFormProps {
  id: string | null;
  values: ExpenseValues;
  options: ExpenseOptions;
  /** Another save action, e.g. approving a receipt; default saves the expense `id`. */
  save?: (prev: ExpenseFormState, formData: FormData) => Promise<ExpenseFormState>;
  /** The buttons' verb: "Save" or "Approve". */
  verb?: string;
  /** Shown above the buttons, e.g. a confirmation box. */
  extra?: React.ReactNode;
  /** A posted expense: one button saves the correction in place. */
  posted?: boolean;
}

/** New, draft, or posted expense. Saves as a draft or posts (a posted one is corrected in place); warns first about possible duplicates. */
export function ExpenseForm({ id, values, options, save, verb = "Save", extra, posted }: ExpenseFormProps) {
  const [state, action, pending] = useActionState(save ?? saveExpense.bind(null, id), INITIAL);
  const current = { ...values, ...state.values } as ExpenseValues;
  const field = (name: keyof ExpenseValues) => ({ name, defaultValue: current[name], errors: state.fieldErrors });
  const anyway = state.duplicates ? " anyway" : "";

  return (
    <form action={action} className="grid max-w-3xl gap-4 sm:grid-cols-2">
      <Field {...field("expenseDate")} label="Date paid" type="date" required />
      <Field {...field("amount")} label="Amount" required />
      <Field {...field("description")} label="Description" required />
      <SelectField {...field("vendorId")} label="Vendor (optional)" options={[{ value: "", label: "No vendor" }, ...options.vendors]} />
      <SelectField {...field("categoryId")} label="Category" options={[{ value: "", label: "Choose a category" }, ...options.categories]} />
      {options.accounts.length > 0 ? (
        <SelectField {...field("bankAccountId")} label="Paid from" options={options.accounts} />
      ) : (
        <div className="flex flex-col gap-2 text-sm">
          <span className="font-medium">Paid from</span>
          <p role="alert">
            No account to pay from.{" "}
            <Link href="/bank-accounts/new" className="underline">
              Add a bank account first
            </Link>
            .
          </p>
        </div>
      )}
      <SelectField {...field("method")} label="Method" options={METHODS} />
      <Field {...field("reference")} label="Reference (check no., etc.)" />
      <div className="sm:col-span-2">
        <Field {...field("notes")} label="Notes" multiline />
      </div>

      {state.duplicates && (
        <div role="alert" className="flex flex-col gap-1 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 sm:col-span-2 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100">
          <p className="font-medium">This may be a duplicate. Other expenses with the same vendor, date, and amount:</p>
          <ul className="list-disc pl-5">
            {state.duplicates.lines.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
          <p>Save it anyway, or change it.</p>
          <input type="hidden" name="confirmDuplicate" value={state.duplicates.confirmKey} />
        </div>
      )}

      {extra && <div className="sm:col-span-2">{extra}</div>}

      <div className="flex items-center gap-4 sm:col-span-2">
        {posted ? (
          <Button type="submit" name="intent" value="correct" disabled={pending}>
            {pending ? "Saving..." : `Save correction${anyway}`}
          </Button>
        ) : (
          <>
            <Button type="submit" name="intent" value="post" disabled={pending}>
              {pending ? "Saving..." : `${verb} and post${anyway}`}
            </Button>
            <Button type="submit" name="intent" value="draft" variant="outline" disabled={pending}>
              {`${verb === "Save" ? "Save draft" : `${verb} as draft`}${anyway}`}
            </Button>
          </>
        )}
        {(state.formError || state.fieldErrors) && (
          <p role="alert" className="text-sm text-destructive">
            {state.formError ?? "Please correct the highlighted fields."}
          </p>
        )}
      </div>
    </form>
  );
}
