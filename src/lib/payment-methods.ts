import type { PaymentMethod } from "@/generated/prisma/client";

/** How each payment method is shown. */
export const METHOD_LABELS: Record<PaymentMethod, string> = { check: "Check", ach: "ACH", wire: "Wire", card: "Card", cash: "Cash", other: "Other" };
