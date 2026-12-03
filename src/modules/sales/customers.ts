import { z } from "zod";
import type { Customer, PrismaClient } from "@/generated/prisma/client";
import { audit } from "@/lib/audit";
import { optional, optionalTermsDays, optionalText } from "@/lib/form";

/** Customer form input. Empty terms mean "use the business default". */
export const customerSchema = z.object({
  type: z.enum(["individual", "company"]),
  name: z.string().trim().min(1, "Name is required.").max(200),
  contactName: optionalText(200),
  email: optional(z.email("Enter a valid email address.")),
  phone: optionalText(50),
  billingAddress: optionalText(500),
  taxId: optionalText(50),
  termsDays: optionalTermsDays,
  notes: optionalText(2000),
});

export type CustomerInput = z.output<typeof customerSchema>;

/** Active customers by name; archived ones only when asked. `q` matches name, contact, email, or phone. */
export function listCustomers(db: PrismaClient, opts: { includeArchived?: boolean; q?: string } = {}): Promise<Customer[]> {
  const has = (text: string) => ({ contains: text, mode: "insensitive" as const });
  return db.customer.findMany({
    where: {
      ...(opts.includeArchived ? {} : { archivedAt: null }),
      ...(opts.q ? { OR: [{ name: has(opts.q) }, { contactName: has(opts.q) }, { email: has(opts.q) }, { phone: has(opts.q) }] } : {}),
    },
    orderBy: { name: "asc" },
  });
}

export async function createCustomer(db: PrismaClient, input: CustomerInput, userId: string): Promise<Customer> {
  return db.$transaction(async (tx) => {
    const customer = await tx.customer.create({ data: input });
    await audit(tx, { userId, action: "create", recordType: "customer", recordId: customer.id, after: customer });
    return customer;
  });
}

export async function updateCustomer(db: PrismaClient, id: string, input: CustomerInput, userId: string): Promise<Customer> {
  return db.$transaction(async (tx) => {
    const before = await tx.customer.findUniqueOrThrow({ where: { id } });
    const after = await tx.customer.update({ where: { id }, data: input });
    await audit(tx, { userId, action: "update", recordType: "customer", recordId: id, before, after });
    return after;
  });
}

/** Archive (archived = true) or restore a customer. Customers are never deleted. */
export async function setCustomerArchived(db: PrismaClient, id: string, archived: boolean, userId: string): Promise<Customer> {
  return db.$transaction(async (tx) => {
    const before = await tx.customer.findUniqueOrThrow({ where: { id } });
    const after = await tx.customer.update({ where: { id }, data: { archivedAt: archived ? new Date() : null } });
    await audit(tx, { userId, action: "update", recordType: "customer", recordId: id, before, after });
    return after;
  });
}
