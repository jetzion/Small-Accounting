import { Suspense } from "react";
import { SettingsForm } from "@/components/settings/settings-form";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { DEPOSIT_KINDS } from "@/modules/banking/kinds";
import { getSettings } from "@/modules/settings/settings";

async function SettingsLoader() {
  await requireSession();
  const settings = await getSettings(prisma);
  const bankAccounts = await prisma.bankAccount.findMany({
    where: { isActive: true, kind: { in: DEPOSIT_KINDS } },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
  const text = (v: string | null) => v ?? "";
  return (
    <SettingsForm
      bankAccounts={bankAccounts}
      values={{
        legalName: settings.legalName,
        dbaName: text(settings.dbaName),
        address: text(settings.address),
        phone: text(settings.phone),
        email: text(settings.email),
        website: text(settings.website),
        taxId: text(settings.taxId),
        invoicePrefix: settings.invoicePrefix,
        defaultTermsDays: String(settings.defaultTermsDays),
        invoiceFooter: text(settings.invoiceFooter),
        paymentInstructions: text(settings.paymentInstructions),
        defaultBankAccountId: text(settings.defaultBankAccountId),
      }}
    />
  );
}

export default function SettingsPage() {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Settings</h1>
      <Suspense>
        <SettingsLoader />
      </Suspense>
    </div>
  );
}
