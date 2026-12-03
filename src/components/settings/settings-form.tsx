"use client";

import { useActionState } from "react";
import { saveSettings, type SaveSettingsState } from "@/app/(app)/settings/actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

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

interface FieldProps {
  name: keyof SettingsValues;
  label: string;
  values: SettingsValues;
  errors?: Record<string, string[] | undefined>;
  multiline?: boolean;
  type?: string;
  required?: boolean;
}

function Field({ name, label, values, errors, multiline, type = "text", required }: FieldProps) {
  const error = errors?.[name]?.[0];
  const shared = { id: name, name, defaultValue: values[name], required, "aria-invalid": error ? true : undefined };
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={name}>{label}</Label>
      {multiline ? <Textarea {...shared} rows={3} /> : <Input {...shared} type={type} />}
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}

const INITIAL: SaveSettingsState = { status: "idle" };

export function SettingsForm({ values, bankAccounts }: { values: SettingsValues; bankAccounts: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState(saveSettings, INITIAL);
  const props = { values, errors: state.fieldErrors };

  return (
    <form action={action} className="flex max-w-2xl flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Business profile</CardTitle>
          <CardDescription>Shown on invoices and in the top bar.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <Field name="legalName" label="Legal business name" required {...props} />
          <Field name="dbaName" label="DBA name" {...props} />
          <div className="sm:col-span-2">
            <Field name="address" label="Address" multiline {...props} />
          </div>
          <Field name="phone" label="Phone" type="tel" {...props} />
          <Field name="email" label="Email" type="email" {...props} />
          <Field name="website" label="Website" type="url" {...props} />
          <Field name="taxId" label="Tax ID (optional)" {...props} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Invoices and payments</CardTitle>
          <CardDescription>Defaults for new invoices.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <Field name="invoicePrefix" label="Invoice number prefix" required {...props} />
          <Field name="defaultTermsDays" label="Default payment terms (days)" type="number" required {...props} />
          <div className="flex flex-col gap-2 sm:col-span-2">
            <Label htmlFor="defaultBankAccountId">Default deposit account</Label>
            <select
              id="defaultBankAccountId"
              name="defaultBankAccountId"
              defaultValue={values.defaultBankAccountId}
              className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm"
            >
              <option value="">None</option>
              {bankAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <Field name="paymentInstructions" label="Payment instructions" multiline {...props} />
          </div>
          <div className="sm:col-span-2">
            <Field name="invoiceFooter" label="Invoice footer" multiline {...props} />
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
