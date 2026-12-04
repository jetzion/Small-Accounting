import "server-only";
import type { ExpenseOptions } from "@/components/expenses/expense-form";
import { prisma } from "@/lib/db";
import { PAYING_KINDS } from "@/modules/banking/kinds";
import { isUsable, listCategories } from "@/modules/purchases/categories";
import { PAID_BY_OWNER, PAID_BY_OWNER_LABEL } from "@/modules/purchases/paid-by-owner";
import { getSettings } from "@/modules/settings/settings";

/**
 * Choices for the expense form: active vendors, categories, and paying
 * accounts (then "Paid by owner"), plus the expense's own ones even if
 * inactive since. Also the default paying account.
 */
export async function expenseFormData(own?: { vendorId: string | null; categoryId: string; bankAccountId: string | null }): Promise<{ options: ExpenseOptions; defaultAccountId: string }> {
  const [vendors, categories, accounts, settings] = await Promise.all([
    prisma.vendor.findMany({ where: { OR: [{ archivedAt: null }, ...(own?.vendorId ? [{ id: own.vendorId }] : [])] }, orderBy: { name: "asc" } }),
    listCategories(prisma),
    prisma.bankAccount.findMany({ where: { OR: [{ isActive: true, kind: { in: PAYING_KINDS } }, ...(own?.bankAccountId ? [{ id: own.bankAccountId }] : [])] }, orderBy: { name: "asc" } }),
    getSettings(prisma),
  ]);
  return {
    options: {
      vendors: vendors.map((v) => ({ value: v.id, label: v.name })),
      categories: categories
        .filter((c) => isUsable(c) || c.id === own?.categoryId)
        .map((c) => ({ value: c.id, label: c.parent ? `${c.parent.name} > ${c.name}` : c.name })),
      accounts: [...accounts.map((a) => ({ value: a.id, label: a.name })), { value: PAID_BY_OWNER, label: PAID_BY_OWNER_LABEL }],
    },
    defaultAccountId: accounts.find((a) => a.id === settings.defaultBankAccountId)?.id ?? accounts[0]?.id ?? "",
  };
}
