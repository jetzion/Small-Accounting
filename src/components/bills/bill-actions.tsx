"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { deleteBillAction, openBillAction, voidBillAction, type BillActionState } from "@/app/(app)/bills/actions";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const INITIAL: BillActionState = {};

/** Buttons for the bill's current status. Refusals from the server show below them. */
export function BillActions({ id, status }: { id: string; status: "draft" | "open" | "void" }) {
  const [openState, open, opening] = useActionState(openBillAction.bind(null, id), INITIAL);
  const [deleteState, remove, deleting] = useActionState(deleteBillAction.bind(null, id), INITIAL);
  const [voidState, voidAction, voiding] = useActionState(voidBillAction.bind(null, id), INITIAL);
  const [showVoid, setShowVoid] = useState(false);
  const error = openState.error ?? deleteState.error ?? voidState.error;

  return (
    <div className="flex flex-col items-end gap-2">
      <div className="flex flex-wrap gap-2">
        {status === "draft" && (
          <>
            <Link href={`/bills/${id}/edit`} className={buttonVariants({ variant: "outline" })}>
              Edit
            </Link>
            <form action={remove} onSubmit={(e) => confirm("Delete this draft?") || e.preventDefault()}>
              <Button type="submit" variant="outline" disabled={deleting}>
                Delete
              </Button>
            </form>
            <form action={open}>
              <Button type="submit" disabled={opening}>
                {opening ? "Saving..." : "Mark as open"}
              </Button>
            </form>
          </>
        )}
        {status === "open" && !showVoid && (
          <Button type="button" variant="outline" onClick={() => setShowVoid(true)}>
            Void
          </Button>
        )}
      </div>
      {showVoid && (
        <form action={voidAction} className="flex gap-2">
          <Input name="reason" placeholder="Reason for voiding" aria-label="Reason for voiding" required className="w-72" />
          <Button type="submit" variant="destructive" disabled={voiding}>
            Void bill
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
