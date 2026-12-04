"use client";

import Link from "next/link";
import { useActionState } from "react";
import { deleteBankAccountAction, setBankAccountActiveAction, type BankAccountActionState } from "@/app/(app)/bank-accounts/actions";
import { Button, buttonVariants } from "@/components/ui/button";

const INITIAL: BankAccountActionState = {};

const CONFIRM_DELETE = "Delete this account? Only for an account created by mistake: its opening balance is removed too. An account with transactions cannot be deleted.";

/** Edit, deactivate or reactivate, and delete. A refusal from the server shows below. */
export function BankAccountActions({ id, isActive }: { id: string; isActive: boolean }) {
  const [toggleState, toggle, toggling] = useActionState(setBankAccountActiveAction.bind(null, id, !isActive), INITIAL);
  const [deleteState, remove, deleting] = useActionState(deleteBankAccountAction.bind(null, id), INITIAL);
  const error = toggleState.error ?? deleteState.error;
  return (
    <div className="flex flex-col items-end gap-2">
      <div className="flex gap-2">
        <Link href={`/bank-accounts/${id}/edit`} className={buttonVariants({ variant: "outline" })}>
          Edit
        </Link>
        <form action={toggle}>
          <Button type="submit" variant="outline" disabled={toggling}>
            {isActive ? "Deactivate" : "Reactivate"}
          </Button>
        </form>
        <form action={remove} onSubmit={(e) => confirm(CONFIRM_DELETE) || e.preventDefault()}>
          <Button type="submit" variant="destructive" disabled={deleting}>
            Delete
          </Button>
        </form>
      </div>
      {error && (
        <p role="alert" className="max-w-sm text-right text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
