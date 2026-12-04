/** The "Paid from" choice for an expense the owner paid personally; stored as no bank account. */
export const PAID_BY_OWNER = "owner";

export const PAID_BY_OWNER_LABEL = "Paid by owner";

/** The paying account's name, or "Paid by owner" when there is none. */
export function paidFromName(bankAccount: { name: string } | null): string {
  return bankAccount?.name ?? PAID_BY_OWNER_LABEL;
}
