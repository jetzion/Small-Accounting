import Link from "next/link";
import { ReceiptUpload } from "./receipt-forms";
import { ReceiptPreview } from "./receipt-preview";

/**
 * The receipts attached to an expense or transaction, as small previews, and an upload box that
 * attaches to it. `target` is "expense:<id>" or "transaction:<id>"; no upload box when `canUpload` is false.
 */
export function AttachedReceipts({
  receipts,
  target,
  canUpload,
}: {
  receipts: { id: string; contentType: string; fileName: string }[];
  target: string;
  canUpload: boolean;
}) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold">Receipts</h2>
      {receipts.length > 0 && (
        <ul className="flex flex-wrap gap-4 text-sm">
          {receipts.map((r) => (
            <li key={r.id} className="flex max-w-44 flex-col gap-1">
              <ReceiptPreview id={r.id} contentType={r.contentType} fileName={r.fileName} small />
              <Link href={`/receipts/${r.id}`} className="truncate hover:underline">
                {r.fileName}
              </Link>
            </li>
          ))}
        </ul>
      )}
      {receipts.length === 0 && !canUpload && <p className="text-sm text-muted-foreground">No receipts.</p>}
      {canUpload && <ReceiptUpload target={target} />}
    </section>
  );
}
