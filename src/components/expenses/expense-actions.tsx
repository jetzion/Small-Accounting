"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import {
  deleteExpenseAction,
  duplicateExpenseAction,
  postExpenseAction,
  voidExpenseAction,
  type ExpenseActionState,
} from "@/app/(app)/expenses/actions";
import { VoidForm } from "@/components/payments/payment-forms";
import { Button, buttonVariants } from "@/components/ui/button";

const INITIAL: ExpenseActionState = {};

/** Buttons for the expense's status. Refusals from the server show below them. */
export function ExpenseActions({ id, status, today }: { id: string; status: "draft" | "posted" | "void"; today: string }) {
  const [postState, postAction, posting] = useActionState(postExpenseAction.bind(null, id), INITIAL);
  const [deleteState, remove, deleting] = useActionState(deleteExpenseAction.bind(null, id), INITIAL);
  const [, duplicate, duplicating] = useActionState(duplicateExpenseAction.bind(null, id), INITIAL);
  const [showVoid, setShowVoid] = useState(false);
  const error = postState.error ?? deleteState.error;

  return (
    <div className="flex flex-col items-end gap-3">
      <div className="flex flex-wrap gap-2">
        <form action={duplicate}>
          <Button type="submit" variant="outline" disabled={duplicating}>
            Duplicate
          </Button>
        </form>
        {status === "draft" && (
          <>
            <Link href={`/expenses/${id}/edit`} className={buttonVariants({ variant: "outline" })}>
              Edit
            </Link>
            <form action={remove} onSubmit={(e) => confirm("Delete this draft?") || e.preventDefault()}>
              <Button type="submit" variant="outline" disabled={deleting}>
                Delete
              </Button>
            </form>
            <form action={postAction}>
              <Button type="submit" disabled={posting}>
                {posting ? "Posting..." : "Post"}
              </Button>
            </form>
          </>
        )}
        {status === "posted" && (
          <Button type="button" variant="outline" onClick={() => setShowVoid((v) => !v)}>
            Void
          </Button>
        )}
      </div>
      {showVoid && <VoidForm action={voidExpenseAction.bind(null, id)} today={today} label="Void expense" />}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
