import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { approveReceiptAction } from "@/app/(app)/receipts/actions";
import { expenseFormData } from "@/app/(app)/expenses/form-data";
import { ExpenseForm } from "@/components/expenses/expense-form";
import { DuplicateNotices } from "@/components/receipts/duplicate-notices";
import { ReceiptPreview } from "@/components/receipts/receipt-preview";
import { todayISO } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { latestExtraction } from "@/modules/receipts/extraction";
import { sameFileReceipts, similarExpenses } from "@/modules/receipts/receipts";
import { needsReview, prefill } from "@/modules/receipts/review";

/** The confirmation `approveReceipt` requires when the reading has warnings or failed. */
function CheckedBox({ warnings, failed }: { warnings: string[]; failed: boolean }) {
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">
      <p className="font-medium">{failed ? "The AI could not read this receipt: enter the expense from the receipt." : "Check these before approving:"}</p>
      {warnings.length > 0 && (
        <ul className="list-disc pl-5">
          {warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
      <label className="flex items-center gap-2 font-medium">
        <input type="checkbox" name="checked" value="yes" required />I checked every field against the receipt
      </label>
    </div>
  );
}

async function Review({ params }: { params: PageProps<"/receipts/[id]/review">["params"] }) {
  await requireSession();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const receipt = await prisma.receipt.findUnique({ where: { id } });
  if (!receipt) notFound();
  if (receipt.expenseId) {
    return (
      <p>
        This receipt is already attached to{" "}
        <Link href={`/expenses/${receipt.expenseId}`} className="underline">
          an expense
        </Link>
        .
      </p>
    );
  }
  const [reading, { options, defaultAccountId }] = await Promise.all([latestExtraction(prisma, id), expenseFormData()]);
  const values = { ...prefill(reading, todayISO(), new Set(options.categories.map((c) => c.value))), bankAccountId: defaultAccountId, reference: "", notes: "" };
  // Compared with what the receipt shows; without a reading there is nothing to compare but the file.
  const shown = reading?.status === "succeeded" ? values : null;
  const [copies, similar] = await Promise.all([sameFileReceipts(prisma, receipt), similarExpenses(prisma, shown?.expenseDate ?? null, shown?.amount || null)]);
  const extra = needsReview(reading) ? <CheckedBox warnings={reading!.warnings} failed={reading!.status === "failed"} /> : undefined;

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="lg:sticky lg:top-4 lg:self-start">
        <ReceiptPreview id={receipt.id} contentType={receipt.contentType} fileName={receipt.fileName} />
      </div>
      <div className="flex flex-col gap-4">
        <p className="text-sm text-muted-foreground">
          {reading?.status === "succeeded" ? "Filled in from the AI reading. Correct anything that differs from the receipt." : "Enter the expense from the receipt."}
        </p>
        <DuplicateNotices copies={copies} similar={similar} />
        <ExpenseForm id={null} values={values} options={options} save={approveReceiptAction.bind(null, receipt.id)} verb="Approve" extra={extra} />
      </div>
    </div>
  );
}

export default function ReviewPage({ params }: PageProps<"/receipts/[id]/review">) {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Review receipt</h1>
      <Suspense>
        <Review params={params} />
      </Suspense>
    </div>
  );
}
