import type { JournalEntry, JournalSourceType, Prisma } from "@/generated/prisma/client";
import { Decimal, sum } from "@/lib/money";

/** Prisma client inside an interactive transaction. */
export type Tx = Prisma.TransactionClient;

export interface PostingLine {
  accountId: string;
  debit?: Decimal;
  credit?: Decimal;
  /** Expense category, on expense-account lines. */
  categoryId?: string;
}

export interface PostingInput {
  /** Cash date, as UTC midnight (e.g. `new Date("2026-01-15")`). */
  date: Date;
  memo: string;
  sourceType: JournalSourceType;
  sourceId: string;
  /** User who caused the posting. */
  createdById: string;
  lines: PostingLine[];
}

/** A posting rule was violated. The message is safe to show to the user. */
export class LedgerError extends Error {
  name = "LedgerError";
}

const ZERO = new Decimal(0);

/** Check line shapes and that debits equal credits. */
export function validateLines(lines: PostingLine[]): void {
  if (lines.length < 2) throw new LedgerError("A journal entry needs at least two lines.");
  for (const { debit = ZERO, credit = ZERO } of lines) {
    if (debit.isNegative() || credit.isNegative()) throw new LedgerError("Line amounts cannot be negative.");
    if (debit.isZero() === credit.isZero()) throw new LedgerError("Each line must have either a debit or a credit.");
  }
  const debits = sum(lines.map((l) => l.debit ?? ZERO));
  const credits = sum(lines.map((l) => l.credit ?? ZERO));
  if (!debits.equals(credits)) {
    throw new LedgerError(`Debits ${debits.toFixed(2)} do not equal credits ${credits.toFixed(2)}.`);
  }
}

/**
 * Refuse dates on or before the closing date. The settings row is read FOR SHARE: postings
 * do not block each other, but a close in progress makes them wait and then see its date.
 */
export async function assertPeriodOpen(tx: Tx, date: Date): Promise<void> {
  const [settings] = await tx.$queryRaw<{ closed: Date | null }[]>`SELECT books_closed_through AS closed FROM business_settings WHERE id = 1 FOR SHARE`;
  const closed = settings?.closed;
  if (closed && date.getTime() <= closed.getTime()) {
    throw new LedgerError(`Books are closed through ${closed.toISOString().slice(0, 10)}.`);
  }
}

/** Post a balanced journal entry. The only writer of journal entries. */
export async function post(tx: Tx, input: PostingInput): Promise<JournalEntry> {
  validateLines(input.lines);
  await assertPeriodOpen(tx, input.date);

  const existing = await tx.journalEntry.findFirst({
    where: { sourceType: input.sourceType, sourceId: input.sourceId, reversesId: null },
  });
  if (existing) throw new LedgerError("This record has already been posted.");

  return tx.journalEntry.create({
    data: {
      date: input.date,
      memo: input.memo,
      sourceType: input.sourceType,
      sourceId: input.sourceId,
      createdById: input.createdById,
      lines: {
        create: input.lines.map((l) => ({
          ledgerAccountId: l.accountId,
          debit: l.debit ?? ZERO,
          credit: l.credit ?? ZERO,
          categoryId: l.categoryId,
        })),
      },
    },
  });
}

/** Post the mirror image of an entry, dated `date`, linked to the original. */
export async function reverse(
  tx: Tx,
  entryId: string,
  date: Date,
  reason: string,
  createdById: string,
): Promise<JournalEntry> {
  const original = await tx.journalEntry.findUniqueOrThrow({
    where: { id: entryId },
    include: { lines: true, reversedBy: true },
  });
  if (original.reversedBy) throw new LedgerError("This entry has already been reversed.");
  if (original.reversesId) throw new LedgerError("A reversal entry cannot itself be reversed.");
  await assertPeriodOpen(tx, date);

  return tx.journalEntry.create({
    data: {
      date,
      memo: `Reversal: ${reason}`,
      sourceType: original.sourceType,
      sourceId: original.sourceId,
      reversesId: original.id,
      createdById,
      lines: {
        create: original.lines.map((l) => ({
          ledgerAccountId: l.ledgerAccountId,
          debit: l.credit,
          credit: l.debit,
          categoryId: l.categoryId,
        })),
      },
    },
  });
}

/** A record's ledger entries (its posting and any reversal), refused if any is in closed books. */
export async function openEntries(tx: Tx, sourceType: JournalSourceType, sourceId: string) {
  const entries = await tx.journalEntry.findMany({ where: { sourceType, sourceId }, include: { lines: true } });
  for (const e of entries) await assertPeriodOpen(tx, e.date);
  return entries;
}

/** Remove entries, reversals first (they point to the entry they reverse). Only for in-place corrections and deletes. */
export async function removeEntries(tx: Tx, entries: { id: string; reversesId: string | null }[]): Promise<void> {
  const ids = (list: typeof entries) => list.map((e) => e.id);
  await tx.journalEntryLine.deleteMany({ where: { journalEntryId: { in: ids(entries) } } });
  await tx.journalEntry.deleteMany({ where: { id: { in: ids(entries.filter((e) => e.reversesId)) } } });
  await tx.journalEntry.deleteMany({ where: { id: { in: ids(entries.filter((e) => !e.reversesId)) } } });
}
