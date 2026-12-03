import "server-only";
import { prisma } from "@/lib/db";

/** Years a report can pick: from the first journal entry's year (or this year) through next year. */
export async function reportYears(today: Date): Promise<number[]> {
  const first = await prisma.journalEntry.aggregate({ _min: { date: true } });
  const start = Math.min(first._min.date?.getUTCFullYear() ?? today.getUTCFullYear(), today.getUTCFullYear());
  return Array.from({ length: today.getUTCFullYear() + 2 - start }, (_, i) => start + i).reverse();
}
