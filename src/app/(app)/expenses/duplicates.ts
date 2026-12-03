import "server-only";
import { formatDate } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { formatUSD, money } from "@/lib/money";
import { possibleDuplicates, type ExpenseInput } from "@/modules/purchases/expenses";

const duplicateKey = (e: ExpenseInput) => `${e.vendorId ?? ""}|${e.expenseDate.toISOString().slice(0, 10)}|${money(e.amount).toFixed(2)}`;

/**
 * Other expenses with the same vendor, date and amount, to show before saving, and the key the
 * user sends back to save anyway. Null when there are none or the user already confirmed.
 */
export async function duplicateWarning(input: ExpenseInput, formData: FormData, excludeId: string | null): Promise<{ lines: string[]; confirmKey: string } | null> {
  const key = duplicateKey(input);
  if (formData.get("confirmDuplicate") === key) return null;
  const matches = await possibleDuplicates(prisma, { vendorId: input.vendorId, expenseDate: input.expenseDate, amount: money(input.amount) }, excludeId);
  if (matches.length === 0) return null;
  return { lines: matches.map((m) => `${formatDate(m.expenseDate)} - ${m.description} - ${formatUSD(m.amount)} (${m.status})`), confirmKey: key };
}
