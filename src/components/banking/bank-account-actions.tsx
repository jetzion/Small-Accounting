"use client";

import Link from "next/link";
import { useActionState } from "react";
import { setBankAccountActiveAction, type BankAccountActionState } from "@/app/(app)/bank-accounts/actions";
import { Button, buttonVariants } from "@/components/ui/button";

const INITIAL: BankAccountActionState = {};

/** Edit, and deactivate or reactivate. A refusal from the server shows below. */
export function BankAccountActions({ id, isActive }: { id: string; isActive: boolean }) {
  const [state, toggle, pending] = useActionState(setBankAccountActiveAction.bind(null, id, !isActive), INITIAL);
  return (
    <div className="flex flex-col items-end gap-2">
      <div className="flex gap-2">
        <Link href={`/bank-accounts/${id}/edit`} className={buttonVariants({ variant: "outline" })}>
          Edit
        </Link>
        <form action={toggle}>
          <Button type="submit" variant="outline" disabled={pending}>
            {isActive ? "Deactivate" : "Reactivate"}
          </Button>
        </form>
      </div>
      {state.error && (
        <p role="alert" className="max-w-sm text-right text-sm text-destructive">
          {state.error}
        </p>
      )}
    </div>
  );
}
