import { Suspense } from "react";
import { TransactionForm, type AccountChoice } from "@/components/banking/transaction-form";
import { todayISO } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { ENTERED_TRANSACTION_LABELS, type EnteredTransactionType } from "@/modules/banking/labels";
import { getSettings } from "@/modules/settings/settings";

const sideOf = (kind: string): AccountChoice["side"] => (kind === "credit_card" || kind === "loan" ? kind : "asset");

async function NewTransaction({ searchParams }: { searchParams: PageProps<"/transactions/new">["searchParams"] }) {
  await requireSession();
  const { type } = await searchParams;
  const [accounts, settings] = await Promise.all([
    prisma.bankAccount.findMany({ where: { isActive: true }, orderBy: { name: "asc" } }),
    getSettings(prisma),
  ]);
  const defaultType = typeof type === "string" && type in ENTERED_TRANSACTION_LABELS ? (type as EnteredTransactionType) : "transfer";
  return (
    <TransactionForm
      accounts={accounts.map((a) => ({ value: a.id, label: a.name, side: sideOf(a.kind) }))}
      defaultAccountId={settings.defaultBankAccountId ?? ""}
      defaultType={defaultType}
      today={todayISO()}
    />
  );
}

export default function NewTransactionPage({ searchParams }: PageProps<"/transactions/new">) {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">New transaction</h1>
      <p className="max-w-2xl text-sm text-muted-foreground">
        For money that moves without an invoice, bill, or expense: transfers, credit card and loan payments, loans, owner money in and out, and other income.
      </p>
      <Suspense>
        <NewTransaction searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
