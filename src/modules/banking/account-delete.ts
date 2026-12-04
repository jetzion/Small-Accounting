import type { PrismaClient } from "@/generated/prisma/client";
import { audit } from "@/lib/audit";
import { BankAccountError } from "./accounts";

/**
 * Delete a bank account created by mistake, with its ledger account, its opening balance entry, and
 * any opening balance corrections. The one exception to "posted entries are never deleted", limited to
 * setup mistakes: administrators only; refused when the account was used (any other ledger line, or a
 * draft expense), is the default deposit account, or its opening entries are in closed books.
 * The audit log keeps a full copy of what was deleted.
 */
export async function deleteBankAccount(db: PrismaClient, id: string, user: { id: string; role: string }): Promise<void> {
  if (user.role !== "admin") throw new BankAccountError("Only an administrator can delete a bank account.");
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM bank_accounts WHERE id = ${id}::uuid FOR UPDATE`;
    const [settings] = await tx.$queryRaw<{ closed: Date | null; defaultId: string | null }[]>`
      SELECT books_closed_through AS closed, default_bank_account_id AS "defaultId" FROM business_settings WHERE id = 1 FOR SHARE`;
    const account = await tx.bankAccount.findUniqueOrThrow({ where: { id } });
    if (settings?.defaultId === id) throw new BankAccountError("This is the default deposit account in Settings; choose another default first.");

    const corrections = await tx.manualTransaction.findMany({
      where: { type: "opening_balance_correction", OR: [{ fromBankAccountId: id }, { toBankAccountId: id }] },
    });
    const opening = [
      { sourceType: "opening_balance" as const, sourceId: id },
      ...corrections.map((c) => ({ sourceType: "manual_transaction" as const, sourceId: c.id })),
    ];
    const entries = await tx.journalEntry.findMany({ where: { OR: opening }, include: { lines: true } });
    const used = await tx.journalEntryLine.count({ where: { ledgerAccountId: account.ledgerAccountId, journalEntryId: { notIn: entries.map((e) => e.id) } } });
    const drafts = await tx.expense.count({ where: { bankAccountId: id } });
    if (used > 0 || drafts > 0) throw new BankAccountError("This account has transactions, so it cannot be deleted. Deactivate it instead.");
    if (settings?.closed && entries.some((e) => e.date.getTime() <= settings.closed!.getTime())) {
      throw new BankAccountError(`Its opening balance is in closed books (closed through ${settings.closed.toISOString().slice(0, 10)}). Reopen them first, or deactivate it instead.`);
    }

    const entryIds = entries.map((e) => e.id);
    await tx.journalEntryLine.deleteMany({ where: { journalEntryId: { in: entryIds } } });
    await tx.journalEntry.deleteMany({ where: { id: { in: entryIds } } });
    await tx.manualTransaction.deleteMany({ where: { id: { in: corrections.map((c) => c.id) } } });
    await tx.bankAccount.delete({ where: { id } });
    await tx.ledgerAccount.delete({ where: { id: account.ledgerAccountId } });
    await audit(tx, {
      userId: user.id,
      action: "delete",
      recordType: "bank_account",
      recordId: id,
      before: { account, corrections, entries },
      reason: "Created by mistake",
    });
  });
}
