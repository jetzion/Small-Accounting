import { z } from "zod";
import { formatUSD, money, sum } from "@/lib/money";

/** Receipt reading: what the model must return, and checks on what it returned. */

const amount = z
  .string()
  .regex(/^-?\d+(\.\d{1,2})?$/)
  .nullable()
  .describe('Decimal string without currency symbol or thousands separators, e.g. "1234.50"; null if not printed');

export const receiptExtractionSchema = z.strictObject({
  vendorName: z.string().nullable().describe("The business that issued the receipt; null if not printed"),
  transactionDate: z.iso.date().nullable().describe("Date of the purchase, YYYY-MM-DD; null if not printed"),
  subtotal: amount,
  taxAmount: amount,
  totalAmount: amount,
  paymentMethod: z.string().nullable().describe('How it was paid, as printed, e.g. "Visa", "Cash"; null if not printed'),
  lastFourDigits: z
    .string()
    .regex(/^\d{4}$/)
    .nullable()
    .describe("Last four digits of the card, only if printed"),
  description: z.string().nullable().describe("Short summary of what was bought"),
  lineItems: z.array(
    z.strictObject({
      description: z.string(),
      quantity: z.number().nullable(),
      amount,
    }),
  ),
  confidence: z.number().min(0).max(1).describe("Overall confidence, 0 to 1, that the fields above are correct"),
  warnings: z.array(z.string()).describe("Problems reading the receipt, e.g. blurry, cut off, several receipts in one file"),
});

export type ReceiptExtractionResult = z.output<typeof receiptExtractionSchema>;

/** JSON schema sent to the model; the same Zod schema validates the reply. */
export const receiptJsonSchema = z.toJSONSchema(receiptExtractionSchema, { target: "draft-2020-12" });

export const SYSTEM_PROMPT = `You read receipts for a small business's bookkeeping.
Extract only what is printed on the receipt. Never guess or fill in missing values: use null for anything not shown or not readable.
Amounts are decimal strings with up to two decimals, without currency symbols or thousands separators.
Give your overall confidence from 0 to 1, and list any problems reading the receipt as warnings.`;

/** Below this confidence every field needs checking. */
export const LOW_CONFIDENCE = 0.7;

/** Problems a person should look at: missing fields, totals that do not add up, low confidence. */
export function checkExtraction(e: ReceiptExtractionResult, today: Date): string[] {
  const warnings: string[] = [];
  if (e.totalAmount === null) warnings.push("No total found on the receipt.");
  if (e.transactionDate === null) warnings.push("No date found on the receipt.");
  else if (new Date(e.transactionDate) > today) warnings.push("The receipt date is in the future.");

  if (e.subtotal !== null && e.taxAmount !== null && e.totalAmount !== null) {
    const expected = money(e.subtotal).plus(money(e.taxAmount));
    if (!expected.equals(money(e.totalAmount))) {
      warnings.push(`Subtotal ${formatUSD(e.subtotal)} plus tax ${formatUSD(e.taxAmount)} is ${formatUSD(expected)}, not the total ${formatUSD(e.totalAmount)}. Check for tips, fees or discounts.`);
    }
  }
  const itemAmounts = e.lineItems.map((i) => i.amount);
  const target = e.subtotal ?? (e.taxAmount === null ? e.totalAmount : null);
  if (target !== null && itemAmounts.length > 0 && itemAmounts.every((a) => a !== null)) {
    const items = sum(itemAmounts.map((a) => money(a!)));
    if (!items.equals(money(target))) warnings.push(`Line items add up to ${formatUSD(items)}, not ${formatUSD(target)}.`);
  }
  if (e.confidence < LOW_CONFIDENCE) warnings.push("Low confidence: check every field.");
  return warnings;
}
