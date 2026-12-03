import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { ExtractionPanel } from "@/components/receipts/extraction-panel";
import { buttonVariants } from "@/components/ui/button";
import { ReceiptAttach, ReceiptExtractButton, ReceiptReject } from "@/components/receipts/receipt-forms";
import { ReceiptPreview } from "@/components/receipts/receipt-preview";
import { formatDate, formatTimestamp } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { formatUSD } from "@/lib/money";
import { requireSession } from "@/lib/session";
import { latestExtraction } from "@/modules/receipts/extraction";
import { sameFileReceipts } from "@/modules/receipts/receipts";

const sizeLabel = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

async function ReceiptDetail({ params }: { params: PageProps<"/receipts/[id]">["params"] }) {
  await requireSession();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const receipt = await prisma.receipt.findUnique({ where: { id }, include: { uploadedBy: { select: { name: true } } } });
  if (!receipt) notFound();
  const [copies, recent, attached, extraction] = await Promise.all([
    sameFileReceipts(prisma, receipt),
    prisma.expense.findMany({ where: { status: { not: "void" } }, orderBy: [{ expenseDate: "desc" }, { createdAt: "desc" }], take: 200 }),
    receipt.expenseId ? prisma.expense.findUnique({ where: { id: receipt.expenseId } }) : null,
    latestExtraction(prisma, receipt.id),
  ]);
  // The attached expense stays selectable even when it is older than the recent ones.
  const expenses = attached && !recent.some((e) => e.id === attached.id) ? [attached, ...recent] : recent;
  const choices = expenses.map((e) => ({ value: e.id, label: `${formatDate(e.expenseDate)} - ${e.description} - ${formatUSD(e.amount)}` }));

  return (
    <div className="flex max-w-5xl flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold break-all">{receipt.fileName}</h1>
        <p className="text-sm text-muted-foreground">
          Uploaded {formatTimestamp(receipt.createdAt)} by {receipt.uploadedBy.name} - {sizeLabel(receipt.size)} -{" "}
          <a href={`/receipts/${receipt.id}/file`} className="underline">
            Open file
          </a>
        </p>
      </div>
      {copies.length > 0 && (
        <div role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">
          The same file was uploaded before:{" "}
          {copies.map((c, i) => (
            <span key={c.id}>
              {i > 0 && ", "}
              <Link href={`/receipts/${c.id}`} className="underline">
                {c.fileName} ({formatTimestamp(c.createdAt)})
              </Link>
            </span>
          ))}
        </div>
      )}
      {attached && (
        <p className="text-sm">
          Attached to{" "}
          <Link href={`/expenses/${attached.id}`} className="font-medium underline">
            {attached.description} ({formatDate(attached.expenseDate)}, {formatUSD(attached.amount)})
          </Link>
        </p>
      )}
      {receipt.rejectedAt && (
        <p role="status" className="text-sm text-destructive">
          Rejected {formatTimestamp(receipt.rejectedAt)}
          {receipt.rejectReason && `: ${receipt.rejectReason}`}
        </p>
      )}
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-2">
          <ReceiptExtractButton id={receipt.id} again={extraction !== null} />
          {!receipt.expenseId && (
            <Link href={`/receipts/${receipt.id}/review`} className={buttonVariants({ variant: extraction?.status === "succeeded" ? "default" : "outline" })}>
              Review and create expense
            </Link>
          )}
        </div>
        {extraction && <ExtractionPanel extraction={extraction} />}
      </div>
      <ReceiptAttach id={receipt.id} expenseId={receipt.expenseId} expenses={choices} />
      {!receipt.expenseId && !receipt.rejectedAt && <ReceiptReject id={receipt.id} />}
      <ReceiptPreview id={receipt.id} contentType={receipt.contentType} fileName={receipt.fileName} />
    </div>
  );
}

export default function ReceiptPage({ params }: PageProps<"/receipts/[id]">) {
  return (
    <Suspense>
      <ReceiptDetail params={params} />
    </Suspense>
  );
}
