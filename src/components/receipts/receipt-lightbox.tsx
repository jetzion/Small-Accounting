"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { previewable, ReceiptPreview } from "./receipt-preview";

/**
 * A small receipt preview that opens a large one over the page when clicked. The button covers the
 * thumbnail because a PDF frame would otherwise take the click. Escape, Close, or the backdrop closes it.
 */
export function ReceiptLightbox({ id, contentType, fileName }: { id: string; contentType: string; fileName: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const show = () => {
    setOpen(true);
    dialog.current!.showModal();
  };

  if (!previewable(contentType)) return <ReceiptPreview id={id} contentType={contentType} fileName={fileName} small />;

  return (
    <div className="relative">
      <ReceiptPreview id={id} contentType={contentType} fileName={fileName} small />
      <button type="button" aria-label={`Enlarge ${fileName}`} onClick={show} className="absolute inset-0 cursor-zoom-in rounded-lg focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none" />
      <dialog
        ref={dialog}
        aria-label={fileName}
        onClose={() => setOpen(false)}
        onClick={(e) => e.target === dialog.current && dialog.current.close()}
        className="m-auto w-[min(56rem,92vw)] rounded-xl bg-card p-4 shadow-xl backdrop:bg-black/60"
      >
        <div className="mb-3 flex items-center justify-between gap-4">
          <p className="truncate font-medium">{fileName}</p>
          <div className="flex shrink-0 gap-2">
            <Link href={`/receipts/${id}`} className="text-sm underline">
              Open receipt page
            </Link>
            <Button type="button" variant="outline" size="sm" onClick={() => dialog.current!.close()}>
              Close
            </Button>
          </div>
        </div>
        {open && (
          <div className="flex justify-center">
            <ReceiptPreview id={id} contentType={contentType} fileName={fileName} />
          </div>
        )}
      </dialog>
    </div>
  );
}
