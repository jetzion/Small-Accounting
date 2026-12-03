"use client";

import { useActionState } from "react";
import { saveSettings, type SaveSettingsState } from "@/app/(app)/settings/actions";
import { Field, SelectField } from "@/components/forms/field";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

/** Current values, as plain strings, for the form's defaults. */
export interface SettingsValues {
  legalName: string;
  dbaName: string;
  address: string;
  phone: string;
  email: string;
  website: string;
  taxId: string;
  invoicePrefix: string;
  defaultTermsDays: string;
  invoiceFooter: string;
  paymentInstructions: string;
  defaultBankAccountId: string;
}

const INITIAL: SaveSettingsState = { status: "idle" };

export function SettingsForm({ values, bankAccounts }: { values: SettingsValues; bankAccounts: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState(saveSettings, INITIAL);
  const props = (name: keyof SettingsValues) => ({ name, defaultValue: state.values?.[name] ?? values[name], errors: state.fieldErrors });

  return (
    <form action={action} className="flex max-w-2xl flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Business profile</CardTitle>
          <CardDescription>Shown on invoices and in the top bar.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <Field {...props("legalName")} label="Legal business name" required />
          <Field {...props("dbaName")} label="DBA name" />
          <div className="sm:col-span-2">
            <Field {...props("address")} label="Address" multiline />
          </div>
          <Field {...props("phone")} label="Phone" type="tel" />
          <Field {...props("email")} label="Email" type="email" />
          <Field {...props("website")} label="Website" type="url" />
          <Field {...props("taxId")} label="Tax ID (optional)" />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Invoices and payments</CardTitle>
          <CardDescription>Defaults for new invoices.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <Field {...props("invoicePrefix")} label="Invoice number prefix" required />
          <Field {...props("defaultTermsDays")} label="Default payment terms (days)" type="number" required />
          <div className="sm:col-span-2">
            <SelectField
              name="defaultBankAccountId"
              label="Default deposit account"
              defaultValue={state.values?.defaultBankAccountId ?? values.defaultBankAccountId}
              options={[{ value: "", label: "None" }, ...bankAccounts.map((a) => ({ value: a.id, label: a.name }))]}
              errors={state.fieldErrors}
            />
          </div>
          <div className="sm:col-span-2">
            <Field {...props("paymentInstructions")} label="Payment instructions" multiline />
          </div>
          <div className="sm:col-span-2">
            <Field {...props("invoiceFooter")} label="Invoice footer" multiline />
          </div>
        </CardContent>
      </Card>

      <div className="flex items-center gap-4">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving..." : "Save settings"}
        </Button>
        <p role="status" className="text-sm text-muted-foreground">
          {state.status === "saved" && "Settings saved."}
          {state.status === "invalid" && "Please correct the highlighted fields."}
        </p>
      </div>
    </form>
  );
}
