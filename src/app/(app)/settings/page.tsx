import { Suspense } from "react";
import { PeriodForm } from "@/components/settings/period-form";
import { SettingsForm } from "@/components/settings/settings-form";
import { formatDate, formatTimestamp, toISODate } from "@/lib/dates";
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

async function PeriodSection() {
  const { user } = await requireSession();
  const [settings, history] = await Promise.all([
    getSettings(prisma),
    prisma.auditLog.findMany({ where: { action: { in: ["close_period", "reopen_period"] } }, include: { user: { select: { name: true } } }, orderBy: { createdAt: "desc" }, take: 10 }),
  ]);
  const closed = settings.booksClosedThrough;
  const day = (v: unknown) => (typeof v === "string" ? formatDate(new Date(v)) : "none");
  return (
    <section className="flex flex-col gap-4 border-t pt-6">
      <h2 className="text-lg font-semibold">Closed periods</h2>
      <p className="text-sm">{closed ? `The books are closed through ${formatDate(closed)}.` : "No period is closed."}</p>
      {user.role === "admin" ? <PeriodForm closedThrough={closed ? toISODate(closed) : ""} /> : <p className="text-sm text-muted-foreground">Only an administrator can close or reopen periods.</p>}
      {history.length > 0 && (
        <ul className="flex max-w-xl flex-col divide-y text-sm">
          {history.map((h) => (
            <li key={h.id} className="py-1.5">
              {formatTimestamp(h.createdAt)}: {h.action === "close_period" ? "Closed" : "Reopened"} by {h.user.name}, {day((h.before as { booksClosedThrough?: string } | null)?.booksClosedThrough)} to {day((h.after as { booksClosedThrough?: string } | null)?.booksClosedThrough)}. {h.reason}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function SettingsPage() {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Settings</h1>
      <Suspense>
        <SettingsLoader />
      </Suspense>
      <Suspense>
        <PeriodSection />
      </Suspense>
    </div>
  );
}
