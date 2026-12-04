"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import {
  deleteInvoiceAction,
  duplicateInvoiceAction,
  sendInvoiceAction,
  voidInvoiceAction,
  type InvoiceActionState,
} from "@/app/(app)/invoices/actions";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmailInvoiceButton } from "./invoice-email-form";

const INITIAL: InvoiceActionState = {};

/** Buttons for the invoice's current status. Refusals from the server show below them. */
export function InvoiceActions({ id, status }: { id: string; status: "draft" | "sent" | "void" }) {
  const [sendState, send, sending] = useActionState(sendInvoiceAction.bind(null, id), INITIAL);
  const [deleteState, remove, deleting] = useActionState(deleteInvoiceAction.bind(null, id), INITIAL);
  const [voidState, voidAction, voiding] = useActionState(voidInvoiceAction.bind(null, id), INITIAL);
  const [showVoid, setShowVoid] = useState(false);
  const error = sendState.error ?? deleteState.error ?? voidState.error;

  return (
    <div className="flex flex-col items-end gap-2">
      <div className="flex flex-wrap gap-2">
        {status === "draft" && (
          <>
            <Link href={`/invoices/${id}/edit`} className={buttonVariants({ variant: "outline" })}>
              Edit
            </Link>
            <form action={remove} onSubmit={(e) => confirm("Delete this draft?") || e.preventDefault()}>
              <Button type="submit" variant="outline" disabled={deleting}>
                Delete
              </Button>
            </form>
          </>
        )}
        <a href={`/invoices/${id}/pdf`} target="_blank" rel="noopener" className={buttonVariants({ variant: "outline" })}>
          PDF
        </a>
        {status === "sent" && <EmailInvoiceButton />}
        <form action={duplicateInvoiceAction.bind(null, id)}>
          <Button type="submit" variant="outline">
            Duplicate
          </Button>
        </form>
        {status === "sent" && !showVoid && (
          <Button type="button" variant="outline" onClick={() => setShowVoid(true)}>
            Void
          </Button>
        )}
        {status === "draft" && (
          <form action={send}>
            <Button type="submit" disabled={sending}>
              {sending ? "Sending..." : "Mark as sent"}
            </Button>
          </form>
        )}
      </div>
      {showVoid && (
        <form action={voidAction} className="flex gap-2">
          <Input name="reason" placeholder="Reason for voiding" aria-label="Reason for voiding" required className="w-72" />
          <Button type="submit" variant="destructive" disabled={voiding}>
            Void invoice
          </Button>
        </form>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
