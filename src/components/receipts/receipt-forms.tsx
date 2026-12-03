"use client";

import { useActionState } from "react";
import { attachReceiptAction, extractReceiptAction, rejectReceiptAction, uploadReceiptAction, type ReceiptActionState } from "@/app/(app)/receipts/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const INITIAL: ReceiptActionState = {};
const ACCEPT = ".pdf,.jpg,.jpeg,.png,.heic,.heif,application/pdf,image/jpeg,image/png,image/heic,image/heif";

function Refusal({ error }: { error?: string }) {
  return error ? (
    <p role="alert" className="text-sm text-destructive">
      {error}
    </p>
  ) : null;
}

/** Upload one receipt; with expenseId it is attached to that expense. */
export function ReceiptUpload({ expenseId = null }: { expenseId?: string | null }) {
  const [state, action, pending] = useActionState(uploadReceiptAction.bind(null, expenseId), INITIAL);
  return (
    <form action={action} className="flex flex-col gap-2">
      <Label htmlFor="receipt-file">Receipt file</Label>
      <div className="flex flex-wrap items-center gap-2">
        <Input id="receipt-file" name="file" type="file" accept={ACCEPT} required className="max-w-sm" />
        <Button type="submit" disabled={pending}>
          {pending ? "Uploading..." : "Upload"}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">PDF, JPG, PNG or HEIC, up to 4 MB.</p>
      <Refusal error={state.error} />
    </form>
  );
}

/** Choose the expense this receipt belongs to, or none. */
export function ReceiptAttach({ id, expenseId, expenses }: { id: string; expenseId: string | null; expenses: { value: string; label: string }[] }) {
  const [state, action, pending] = useActionState(attachReceiptAction.bind(null, id), INITIAL);
  return (
    <form action={action} className="flex flex-col gap-2">
      <Label htmlFor="expenseId">Expense</Label>
      <div className="flex flex-wrap items-center gap-2">
        <select key={expenseId ?? ""} id="expenseId" name="expenseId" defaultValue={expenseId ?? ""} className="h-8 max-w-md rounded-lg border border-input bg-transparent px-2.5 text-sm">
          <option value="">Not attached</option>
          {expenses.map((e) => (
            <option key={e.value} value={e.value}>
              {e.label}
            </option>
          ))}
        </select>
        <Button type="submit" variant="outline" disabled={pending}>
          Save
        </Button>
      </div>
      <Refusal error={state.error} />
    </form>
  );
}

/** Read (or read again) the receipt with AI. */
export function ReceiptExtractButton({ id, again }: { id: string; again: boolean }) {
  const [, action, pending] = useActionState(extractReceiptAction.bind(null, id), INITIAL);
  return (
    <form action={action}>
      <Button type="submit" variant={again ? "outline" : "default"} disabled={pending}>
        {pending ? "Reading..." : again ? "Read again" : "Read with AI"}
      </Button>
    </form>
  );
}

/** Reject the receipt (e.g. personal, or not a receipt), with an optional reason. */
export function ReceiptReject({ id }: { id: string }) {
  const [state, action, pending] = useActionState(rejectReceiptAction.bind(null, id), INITIAL);
  return (
    <form action={action} className="flex flex-col gap-2">
      <Label htmlFor="reject-reason">Reason for rejecting (optional)</Label>
      <div className="flex flex-wrap items-center gap-2">
        <Input id="reject-reason" name="reason" maxLength={500} className="max-w-sm" />
        <Button type="submit" variant="outline" disabled={pending}>
          Reject
        </Button>
      </div>
      <Refusal error={state.error} />
    </form>
  );
}
