import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { BankAccountDetailsForm } from "@/components/banking/bank-account-details-form";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";

async function EditAccount({ params }: { params: PageProps<"/bank-accounts/[id]/edit">["params"] }) {
  await requireSession();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const account = await prisma.bankAccount.findUnique({ where: { id } });
  if (!account) notFound();
  return <BankAccountDetailsForm id={id} values={{ name: account.name, institution: account.institution ?? "", description: account.description ?? "" }} />;
}

export default function EditBankAccountPage({ params }: PageProps<"/bank-accounts/[id]/edit">) {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Edit account</h1>
      <p className="max-w-2xl text-sm text-muted-foreground">The type and opening balance are fixed once the account is created.</p>
      <Suspense>
        <EditAccount params={params} />
      </Suspense>
    </div>
  );
}
