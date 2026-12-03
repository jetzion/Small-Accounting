"use client";

import { useActionState } from "react";
import { saveVendor, type SaveVendorState } from "@/app/(app)/vendors/actions";
import { Field } from "@/components/forms/field";
import { Button } from "@/components/ui/button";

/** Current values, as plain strings, for the form's defaults. */
export interface VendorValues {
  name: string;
  contactName: string;
  email: string;
  phone: string;
  address: string;
  taxId: string;
  termsDays: string;
  notes: string;
}

export const EMPTY_CUSTOMER: VendorValues = {
  name: "",
  contactName: "",
  email: "",
  phone: "",
  address: "",
  taxId: "",
  termsDays: "",
  notes: "",
};

const INITIAL: SaveVendorState = {};

export function VendorForm({ id, values, defaultTermsDays }: { id: string | null; values: VendorValues; defaultTermsDays: number }) {
  const [state, action, pending] = useActionState(saveVendor.bind(null, id), INITIAL);
  const props = (name: keyof VendorValues) => ({ name, defaultValue: state.values?.[name] ?? values[name], errors: state.fieldErrors });

  return (
    <form action={action} className="grid max-w-2xl gap-4 sm:grid-cols-2">
      <Field {...props("name")} label="Name" required />
      <Field {...props("contactName")} label="Contact name" />
      <Field {...props("email")} label="Email" type="email" />
      <Field {...props("phone")} label="Phone" type="tel" />
      <Field {...props("taxId")} label="Tax ID (optional)" />
      <div className="sm:col-span-2">
        <Field {...props("address")} label="Address" multiline />
      </div>
      <Field {...props("termsDays")} label={`Payment terms in days (blank: default ${defaultTermsDays})`} type="number" />
      <div className="sm:col-span-2">
        <Field {...props("notes")} label="Notes" multiline />
      </div>
      <div className="flex items-center gap-4 sm:col-span-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving..." : "Save vendor"}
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
