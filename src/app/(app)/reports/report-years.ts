import "server-only";
import { prisma } from "@/lib/db";

/** Years a report can pick: from the first journal entry's year (or this year) through next year, and always `selected`. Newest first. */
export async function reportYears(today: Date, selected: number): Promise<number[]> {
  const first = await prisma.journalEntry.aggregate({ _min: { date: true } });
  const start = Math.min(first._min.date?.getUTCFullYear() ?? today.getUTCFullYear(), today.getUTCFullYear(), selected);
  const end = Math.max(today.getUTCFullYear() + 1, selected);
  return Array.from({ length: end + 1 - start }, (_, i) => end - i);
}
