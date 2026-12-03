"use client";

import { useActionState } from "react";
import { saveCustomer, type SaveCustomerState } from "@/app/(app)/customers/actions";
import { Field, SelectField } from "@/components/forms/field";
import { Button } from "@/components/ui/button";

/** Current values, as plain strings, for the form's defaults. */
export interface CustomerValues {
  type: string;
  name: string;
  contactName: string;
  email: string;
  phone: string;
  billingAddress: string;
  taxId: string;
  termsDays: string;
  notes: string;
}

export const EMPTY_CUSTOMER: CustomerValues = {
  type: "company",
  name: "",
  contactName: "",
  email: "",
  phone: "",
  billingAddress: "",
  taxId: "",
  termsDays: "",
  notes: "",
};

const INITIAL: SaveCustomerState = {};

export function CustomerForm({ id, values, defaultTermsDays }: { id: string | null; values: CustomerValues; defaultTermsDays: number }) {
  const [state, action, pending] = useActionState(saveCustomer.bind(null, id), INITIAL);
  const props = (name: keyof CustomerValues) => ({ name, defaultValue: state.values?.[name] ?? values[name], errors: state.fieldErrors });

  return (
    <form action={action} className="grid max-w-2xl gap-4 sm:grid-cols-2">
      <SelectField
        name="type"
        label="Type"
        defaultValue={state.values?.type ?? values.type}
        options={[
          { value: "company", label: "Company" },
          { value: "individual", label: "Individual" },
        ]}
      />
      <Field {...props("name")} label="Name" required />
      <Field {...props("contactName")} label="Contact name" />
      <Field {...props("email")} label="Email" type="email" />
      <Field {...props("phone")} label="Phone" type="tel" />
      <Field {...props("taxId")} label="Tax ID (optional)" />
      <div className="sm:col-span-2">
        <Field {...props("billingAddress")} label="Billing address" multiline />
      </div>
      <Field {...props("termsDays")} label={`Payment terms in days (blank: default ${defaultTermsDays})`} type="number" />
      <div className="sm:col-span-2">
        <Field {...props("notes")} label="Notes" multiline />
      </div>
      <div className="flex items-center gap-4 sm:col-span-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving..." : "Save customer"}
        </Button>
        {state.fieldErrors && (
          <p role="status" className="text-sm text-muted-foreground">
            Please correct the highlighted fields.
          </p>
        )}
      </div>
    </form>
  );
}
