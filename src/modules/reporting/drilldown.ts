import type { PrismaClient } from "@/generated/prisma/client";
import type { Decimal } from "@/lib/money";
import { sourceLinks } from "@/modules/banking/history";

export interface DrilldownRow {
  entryId: string;
  date: Date;
  memo: string;
  /** Page of the record behind the entry, when it has one. */
  href: string | null;
  /** In the account's normal direction: positive adds to the income or expense. */
  amount: Decimal;
}

/**
 * The ledger lines behind one P&L figure: an income or expense account within
 * [from, to], oldest first. `categoryId` narrows an expense account to one
 * category; null means lines with no category; undefined means all.
 */
export async function accountEntries(
  db: PrismaClient,
  f: { ledgerAccountId: string; from: Date; to: Date; categoryId?: string | null },
): Promise<{ account: { code: string; name: string; type: string }; rows: DrilldownRow[] }> {
  const account = await db.ledgerAccount.findUniqueOrThrow({ where: { id: f.ledgerAccountId }, select: { code: true, name: true, type: true } });
  const lines = await db.journalEntryLine.findMany({
    where: { ledgerAccountId: f.ledgerAccountId, categoryId: f.categoryId, journalEntry: { date: { gte: f.from, lte: f.to } } },
    include: { journalEntry: true },
    orderBy: [{ journalEntry: { date: "asc" } }, { journalEntry: { createdAt: "asc" } }],
  });
  const links = await sourceLinks(db, lines.map((l) => l.journalEntry));
  const expense = account.type === "EXPENSE";
  return {
    account,
    rows: lines.map((l) => ({
      entryId: l.journalEntryId,
      date: l.journalEntry.date,
      memo: l.journalEntry.memo,
      href: links.get(l.journalEntry.sourceId) ?? null,
      amount: expense ? l.debit.minus(l.credit) : l.credit.minus(l.debit),
    })),
  };
}
