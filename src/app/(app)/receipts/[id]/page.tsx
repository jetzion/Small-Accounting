import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { DuplicateNotices } from "@/components/receipts/duplicate-notices";
import { ExtractionPanel } from "@/components/receipts/extraction-panel";
import { buttonVariants } from "@/components/ui/button";
import { ReceiptAttach, ReceiptDelete, ReceiptExtractButton, ReceiptReject, type OptionGroup } from "@/components/receipts/receipt-forms";
import { ReceiptPreview } from "@/components/receipts/receipt-preview";
import { formatTimestamp } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { latestExtraction } from "@/modules/receipts/extraction";
import { isAttached, sameFileReceipts, targetValue } from "@/modules/receipts/receipts";
import { expenseLabel, transactionLabel } from "@/modules/receipts/target-labels";

const sizeLabel = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

async function ReceiptDetail({ params }: { params: PageProps<"/receipts/[id]">["params"] }) {
  await requireSession();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const receipt = await prisma.receipt.findUnique({ where: { id }, include: { uploadedBy: { select: { name: true } } } });
  if (!receipt) notFound();
  const [copies, recent, recentTxns, attached, attachedTxn, extraction] = await Promise.all([
    sameFileReceipts(prisma, receipt),
    prisma.expense.findMany({ where: { status: { not: "void" } }, orderBy: [{ expenseDate: "desc" }, { createdAt: "desc" }], take: 200 }),
    prisma.manualTransaction.findMany({ where: { voidedAt: null }, orderBy: [{ txnDate: "desc" }, { createdAt: "desc" }], take: 200 }),
    receipt.expenseId ? prisma.expense.findUnique({ where: { id: receipt.expenseId } }) : null,
    receipt.manualTransactionId ? prisma.manualTransaction.findUnique({ where: { id: receipt.manualTransactionId } }) : null,
    latestExtraction(prisma, receipt.id),
  ]);
  // What it is attached to stays selectable even when older than the recent ones.
  const withCurrent = <T extends { id: string }>(list: T[], current: T | null) => (current && !list.some((x) => x.id === current.id) ? [current, ...list] : list);
  const groups: OptionGroup[] = [
    { label: "Expenses", options: withCurrent(recent, attached).map((e) => ({ value: `expense:${e.id}`, label: expenseLabel(e) })) },
    { label: "Transactions", options: withCurrent(recentTxns, attachedTxn).map((t) => ({ value: `transaction:${t.id}`, label: transactionLabel(t) })) },
  ];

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
      <DuplicateNotices copies={copies} />
      {(attached || attachedTxn) && (
        <p className="text-sm">
          Attached to{" "}
          <Link href={attached ? `/expenses/${attached.id}` : `/transactions/${attachedTxn!.id}`} className="font-medium underline">
            {attached ? expenseLabel(attached) : transactionLabel(attachedTxn!)}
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
          {!isAttached(receipt) && (
            <Link href={`/receipts/${receipt.id}/review`} className={buttonVariants({ variant: extraction?.status === "succeeded" ? "default" : "outline" })}>
              Review and create expense
            </Link>
          )}
        </div>
        {extraction && <ExtractionPanel extraction={extraction} />}
      </div>
      <ReceiptAttach id={receipt.id} value={targetValue(receipt)} groups={groups} />
      {!isAttached(receipt) && !receipt.rejectedAt && <ReceiptReject id={receipt.id} />}
      <ReceiptDelete id={receipt.id} />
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
