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

interface Sender {
  from: string;
  replyTo: string;
  myEmail: string;
}

interface Preview {
  to: string[];
  cc: string[];
  subject: string;
  message: string;
}

/** The email form for the recipients, subject, and message, shown while open. Send is only offered from the preview; the PDF is attached. */
export function InvoiceEmailForm({ id, sender, pdfName, defaults }: { id: string; sender: Sender; pdfName: string; defaults: { to: string; subject: string; message: string } }) {
  const [open, setOpen] = use(EmailFormOpen);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [state, action, pending] = useActionState(async (prev: EmailInvoiceState, formData: FormData) => {
    const next = await emailInvoiceAction(id, prev, formData);
    setPreview(null);
    if (next.sentTo) setOpen(false);
    return next;
  }, INITIAL);
  const value = (name: keyof typeof defaults) => state.values?.[name] ?? defaults[name];
  const error = state.fieldErrors?.message?.[0];

  function showPreview(form: HTMLFormElement | null) {
    if (!form?.reportValidity()) return;
    const data = new FormData(form);
    const text = (name: string) => String(data.get(name) ?? "");
    setPreview({ to: text("to").split(/[\s,;]+/).filter(Boolean), cc: data.get("ccMe") ? [sender.myEmail] : [], subject: text("subject"), message: text("message") });
  }

  if (!open) return null;
  return (
    <form ref={(el) => el?.scrollIntoView({ behavior: "smooth", block: "nearest" })} action={action} className="flex max-w-2xl flex-col gap-4 rounded-md border p-4">
      <div hidden={preview !== null} className="flex flex-col gap-4">
        <Field name="to" label="To" defaultValue={value("to")} errors={state.fieldErrors} required />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="ccMe" defaultChecked={state.values?.ccMe === "on"} />
          CC me ({sender.myEmail})
        </label>
        <Field name="subject" label="Subject" defaultValue={value("subject")} errors={state.fieldErrors} required />
        <div className="flex flex-col gap-2">
          <Label htmlFor="message">Message</Label>
          <Textarea id="message" name="message" defaultValue={value("message")} rows={9} required aria-invalid={error ? true : undefined} />
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        <p className="text-sm text-muted-foreground">The invoice PDF is attached. Replies go to the business email in Settings.</p>
        <div className="flex items-center gap-2">
          <Button type="button" onClick={(e) => showPreview(e.currentTarget.form)}>
            Preview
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
      </div>
      {preview && (
        <>
          <EmailPreview preview={preview} sender={sender} pdfName={pdfName} pdfHref={`/invoices/${id}/pdf`} />
          <div className="flex items-center gap-2">
            <Button type="submit" disabled={pending}>
              {pending ? "Sending..." : "Send email"}
            </Button>
            <Button type="button" variant="outline" disabled={pending} onClick={() => setPreview(null)}>
              Edit
            </Button>
          </div>
        </>
      )}
    </form>
  );
}

/** The email as the customer will see it. */
function EmailPreview({ preview, sender, pdfName, pdfHref }: { preview: Preview; sender: Sender; pdfName: string; pdfHref: string }) {
  const rows: [string, string][] = [
    ["From", sender.from],
    ["To", preview.to.join(", ")],
    ...(preview.cc.length > 0 ? [["CC", preview.cc.join(", ")] as [string, string]] : []),
    ...(sender.replyTo ? [["Reply-To", sender.replyTo] as [string, string]] : []),
    ["Subject", preview.subject],
  ];
  return (
    <section aria-label="Email preview" className="flex flex-col gap-3">
      <h3 className="font-medium">Preview</h3>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        {rows.map(([label, text]) => (
          <div key={label} className="contents">
            <dt className="text-muted-foreground">{label}</dt>
            <dd>{text}</dd>
          </div>
        ))}
      </dl>
      <div className="whitespace-pre-wrap rounded-md bg-muted p-3 text-sm">{preview.message}</div>
      <p className="text-sm">
        Attachment:{" "}
        <a href={pdfHref} target="_blank" rel="noopener">
          {pdfName}
        </a>
      </p>
    </section>
  );
}
