"use client";

import { useActionState } from "react";
import { setPeriodAction, type PeriodState } from "@/app/(app)/settings/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const INITIAL: PeriodState = { status: "idle" };

/** Change the closing date, with a reason for the audit log. Blank reopens all periods. */
export function PeriodForm({ closedThrough }: { closedThrough: string }) {
  const [state, action, pending] = useActionState(setPeriodAction, INITIAL);
  const v = state.values;
  return (
    <form action={action} className="flex max-w-xl flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor="closedThrough">Books closed through</Label>
        <Input id="closedThrough" name="closedThrough" type="date" defaultValue={v?.closedThrough ?? closedThrough} key={`d-${closedThrough}-${state.status}`} className="w-48" />
        <p className="text-sm text-muted-foreground">Payments, expenses, transactions and voids cannot be dated on or before this day. Pick an earlier date, or clear it, to reopen.</p>
        {state.fieldErrors?.closedThrough && <p className="text-sm text-destructive">{state.fieldErrors.closedThrough[0]}</p>}
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="reason">Reason</Label>
        <Input id="reason" name="reason" defaultValue={v?.reason ?? ""} key={`r-${state.status}`} maxLength={500} />
        {state.fieldErrors?.reason && <p className="text-sm text-destructive">{state.fieldErrors.reason[0]}</p>}
      </div>
      {state.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
      {state.status === "saved" && <p className="text-sm text-muted-foreground">Saved.</p>}
      <div>
        <Button type="submit" disabled={pending}>
          Save closing date
        </Button>
      </div>
    </form>
  );
}
