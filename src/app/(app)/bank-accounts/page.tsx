import Link from "next/link";
import { Suspense } from "react";
import { KIND_LABELS } from "@/modules/banking/labels";
import { buttonVariants } from "@/components/ui/button";
import { today } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { formatUSD } from "@/lib/money";
import { requireSession } from "@/lib/session";
import { ledgerTypeFor } from "@/modules/banking/accounts";
import { accountBalances } from "@/modules/banking/history";

async function BankAccountList() {
  await requireSession();
  const accounts = await accountBalances(prisma, today());
  if (accounts.length === 0) return <p className="text-muted-foreground">No bank accounts yet. Add one to record payments.</p>;
  return (
    <table className="w-full max-w-4xl text-sm">
      <thead className="border-b text-left text-muted-foreground">
        <tr>
          <th className="py-2 font-medium">Name</th>
          <th className="py-2 font-medium">Type</th>
          <th className="py-2 font-medium">Institution</th>
          <th className="py-2 text-right font-medium">Balance today</th>
        </tr>
      </thead>
      <tbody>
        {accounts.map((a) => (
          <tr key={a.id} className="border-b">
            <td className="py-2">
              <Link href={`/bank-accounts/${a.id}`} className="font-medium hover:underline">
                {a.name}
              </Link>
              {!a.isActive && <span className="ml-2 text-xs text-muted-foreground">(inactive)</span>}
            </td>
            <td className="py-2">{KIND_LABELS[a.kind]}</td>
            <td className="py-2">{a.institution}</td>
            <td className="py-2 text-right tabular-nums">
              {formatUSD(a.balance)}
              {ledgerTypeFor(a.kind) === "LIABILITY" && <span className="ml-1 text-xs text-muted-foreground">owed</span>}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function BankAccountsPage() {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex max-w-4xl items-center justify-between">
        <h1 className="text-2xl font-semibold">Bank accounts</h1>
        <Link href="/bank-accounts/new" className={buttonVariants()}>
          New account
        </Link>
      </div>
      <Suspense>
        <BankAccountList />
      </Suspense>
    </div>
  );
}
