import { Prisma } from "@/generated/prisma/client";

export const Decimal = Prisma.Decimal;
export type Decimal = Prisma.Decimal;

/** Parse an exact money value. Numbers are not accepted, to keep floats out. */
export function money(value: string | Decimal): Decimal {
  return new Decimal(value);
}

/** Round to whole cents, half away from zero. */
export function toCents(value: Decimal): Decimal {
  return value.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

/** Sum money values exactly. */
export function sum(values: Decimal[]): Decimal {
  return values.reduce((total, v) => total.plus(v), new Decimal(0));
}

/**
 * Split `total` across parts in proportion to `weights`, rounded to cents.
 * The rounding remainder goes to the part with the largest weight, so the
 * parts always add up to exactly `total`.
 */
export function splitProRata(total: Decimal, weights: Decimal[]): Decimal[] {
  const totalCents = toCents(total);
  const weightSum = sum(weights);
  const parts = weights.map((w) => toCents(totalCents.times(w).dividedBy(weightSum)));
  const largest = weights.reduce((best, w, i) => (w.greaterThan(weights[best]) ? i : best), 0);
  parts[largest] = parts[largest].plus(totalCents.minus(sum(parts)));
  return parts;
}

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

/** Format for display, e.g. "$1,234.50". Formats the exact decimal string. */
export function formatUSD(value: Decimal | string): string {
  return usd.format(toCents(money(value)).toFixed(2) as Intl.StringNumericLiteral);
}
