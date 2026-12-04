import type { Prisma } from "@/generated/prisma/client";

export type AuditAction = "create" | "update" | "delete" | "void" | "close_period" | "reopen_period" | "email";

export interface AuditEntry {
  userId: string;
  action: AuditAction;
  recordType: string;
  recordId: string;
  before?: object;
  after?: object;
  reason?: string;
}

/** Plain JSON copy: Decimals become strings, Dates ISO strings. */
const toJson = (value?: object) => (value ? (JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue) : undefined);

/** Record a change in the audit log, inside the caller's transaction. */
export async function audit(tx: Prisma.TransactionClient, entry: AuditEntry): Promise<void> {
  await tx.auditLog.create({ data: { ...entry, before: toJson(entry.before), after: toJson(entry.after) } });
}
