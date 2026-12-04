"use client";

import { useActionState, useState } from "react";
import { renumberInvoiceAction, type InvoiceActionState } from "@/app/(app)/invoices/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const INITIAL: InvoiceActionState = {};

/** "Change number" for administrators: opens a field holding the current number. */
export function InvoiceNumberForm({ id, number }: { id: string; number: string }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(renumberInvoiceAction.bind(null, id), INITIAL);
  if (!open) {
    return (
      <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(true)}>
        Change number
      </Button>
    );
  }
  return (
    <form action={action} className="flex flex-col items-end gap-2">
      <div className="flex gap-2">
        <Input name="number" defaultValue={number} aria-label="Invoice number" maxLength={50} required className="w-48" />
        <Button type="submit" disabled={pending}>
          Save number
        </Button>
        <Button type="button" variant="outline" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
      {state.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
    </form>
  );
}
