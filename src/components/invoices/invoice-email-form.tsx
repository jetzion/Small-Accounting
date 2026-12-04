"use client";

import { createContext, use, useActionState, useState } from "react";
import { emailInvoiceAction, type EmailInvoiceState } from "@/app/(app)/invoices/email-action";
import { Field } from "@/components/forms/field";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

const INITIAL: EmailInvoiceState = {};

const EmailFormOpen = createContext<[open: boolean, setOpen: (open: boolean) => void]>([false, () => {}]);

/** Shares whether the email form is open between the button at the top of the invoice and the form below it. */
export function EmailInvoiceProvider({ children }: { children: React.ReactNode }) {
  const state = useState(false);
  return <EmailFormOpen value={state}>{children}</EmailFormOpen>;
}

/** Opens the email form. */
export function EmailInvoiceButton() {
  const [open, setOpen] = use(EmailFormOpen);
  return (
    <Button type="button" variant="outline" disabled={open} onClick={() => setOpen(true)}>
      Email invoice
    </Button>
  );
}

/** The email form for the recipients, subject, and message, shown while open; the PDF is attached. */
export function InvoiceEmailForm({ id, defaults }: { id: string; defaults: { to: string; subject: string; message: string } }) {
  const [open, setOpen] = use(EmailFormOpen);
  const [state, action, pending] = useActionState(async (prev: EmailInvoiceState, formData: FormData) => {
    const next = await emailInvoiceAction(id, prev, formData);
    if (next.sentTo) setOpen(false);
    return next;
  }, INITIAL);
  const value = (name: keyof typeof defaults) => state.values?.[name] ?? defaults[name];
  const error = state.fieldErrors?.message?.[0];

  if (!open) return null;
  return (
    <form ref={(el) => el?.scrollIntoView({ behavior: "smooth", block: "nearest" })} action={action} className="flex max-w-2xl flex-col gap-4 rounded-md border p-4">
      <Field name="to" label="To" defaultValue={value("to")} errors={state.fieldErrors} required />
      <Field name="subject" label="Subject" defaultValue={value("subject")} errors={state.fieldErrors} required />
      <div className="flex flex-col gap-2">
        <Label htmlFor="message">Message</Label>
        <Textarea id="message" name="message" defaultValue={value("message")} rows={9} required aria-invalid={error ? true : undefined} />
        {error && <p className="text-sm text-destructive">{error}</p>}
      </div>
      <p className="text-sm text-muted-foreground">The invoice PDF is attached. Replies go to the business email in Settings.</p>
      <div className="flex items-center gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Sending..." : "Send email"}
        </Button>
        <Button type="button" variant="outline" onClick={() => setOpen(false)}>
          Cancel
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
