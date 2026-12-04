"use client";

import { useActionState, useRef, useState, type DragEvent } from "react";
import { attachReceiptAction, deleteReceiptAction, extractReceiptAction, rejectReceiptAction, uploadReceiptAction, type ReceiptActionState } from "@/app/(app)/receipts/actions";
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

/** Upload one receipt, chosen or dragged onto the form; with `target` ("expense:<id>" or "transaction:<id>") it is attached there. */
export function ReceiptUpload({ target = null }: { target?: string | null }) {
  const [state, action, pending] = useActionState(uploadReceiptAction.bind(null, target), INITIAL);
  const formRef = useRef<HTMLFormElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [dropError, setDropError] = useState("");

  const dragOver = (e: DragEvent) => {
    e.preventDefault();
    setOver(true);
  };
  // Ignore leaving into a child element, which would make the highlight flicker.
  const dragLeave = (e: DragEvent) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
  };
  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    if (e.dataTransfer.files.length !== 1) return setDropError("Drop one file at a time.");
    setDropError("");
    inputRef.current!.files = e.dataTransfer.files;
    formRef.current!.requestSubmit();
  };

  return (
    <form
      ref={formRef}
      action={action}
      onDragOver={dragOver}
      onDragLeave={dragLeave}
      onDrop={drop}
      className={`flex flex-col gap-2 rounded-xl border-2 border-dashed p-4 transition-colors ${over ? "border-primary bg-primary/5" : "border-border"}`}
    >
      <Label htmlFor="receipt-file">Receipt file</Label>
      <div className="flex flex-wrap items-center gap-2">
        <Input ref={inputRef} id="receipt-file" name="file" type="file" accept={ACCEPT} required className="max-w-sm" />
        <Button type="submit" disabled={pending}>
          {pending ? "Uploading..." : "Upload"}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">Or drag a receipt here. PDF, JPG, PNG or HEIC, up to 4 MB.</p>
      <Refusal error={dropError || state.error} />
    </form>
  );
}

export type OptionGroup = { label: string; options: { value: string; label: string }[] };

/** Choose the expense or transaction this receipt belongs to, or none. `value` is the current choice. */
export function ReceiptAttach({ id, value, groups }: { id: string; value: string; groups: OptionGroup[] }) {
  const [state, action, pending] = useActionState(attachReceiptAction.bind(null, id), INITIAL);
  return (
    <form action={action} className="flex flex-col gap-2">
      <Label htmlFor="attachTo">Attached to</Label>
      <div className="flex flex-wrap items-center gap-2">
        <select key={value} id="attachTo" name="attachTo" defaultValue={value} className="h-8 max-w-md rounded-lg border border-input bg-card px-2.5 text-sm">
          <option value="">Not attached</option>
          {groups.map((g) => (
            <optgroup key={g.label} label={g.label}>
              {g.options.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </optgroup>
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

/** Delete a receipt uploaded by mistake, e.g. twice. Asks first; a refusal shows below. */
export function ReceiptDelete({ id }: { id: string }) {
  const [state, action, pending] = useActionState(deleteReceiptAction.bind(null, id), INITIAL);
  return (
    <form action={action} onSubmit={(e) => confirm("Delete this receipt? Use this for a receipt uploaded by mistake, e.g. twice.") || e.preventDefault()} className="flex flex-col gap-2">
      <div>
        <Button type="submit" variant="destructive" disabled={pending}>
          {pending ? "Deleting..." : "Delete receipt"}
        </Button>
      </div>
      <Refusal error={state.error} />
    </form>
  );
}
