"use client";

import { useActionState } from "react";
import { setCategoryActiveAction, type CategoryActiveState } from "@/app/(app)/categories/actions";
import { Button } from "@/components/ui/button";

const INITIAL: CategoryActiveState = {};

/** Deactivate or reactivate; a refusal from the server shows below the button. */
export function CategoryActiveButton({ id, isActive }: { id: string; isActive: boolean }) {
  const [state, action, pending] = useActionState(setCategoryActiveAction.bind(null, id, !isActive), INITIAL);
  return (
    <div className="flex flex-col items-end gap-2">
      <form action={action}>
        <Button type="submit" variant="outline" disabled={pending}>
          {isActive ? "Deactivate" : "Reactivate"}
        </Button>
      </form>
      {state.error && (
        <p role="alert" className="max-w-xs text-right text-sm text-destructive">
          {state.error}
        </p>
      )}
    </div>
  );
}
