import { z } from "zod";
import type { Vendor, PrismaClient } from "@/generated/prisma/client";
import { audit } from "@/lib/audit";
import { optional, optionalTermsDays, optionalText } from "@/lib/form";

/** Vendor form input. Empty terms mean "use the business default". */
export const vendorSchema = z.object({
  name: z.string().trim().min(1, "Name is required.").max(200),
  contactName: optionalText(200),
  email: optional(z.email("Enter a valid email address.")),
  phone: optionalText(50),
  address: optionalText(500),
  taxId: optionalText(50),
  termsDays: optionalTermsDays,
  notes: optionalText(2000),
});

export type VendorInput = z.output<typeof vendorSchema>;

/** Active vendors by name; archived ones only when asked. `q` matches name, contact, email, or phone. */
export function listVendors(db: PrismaClient, opts: { includeArchived?: boolean; q?: string } = {}): Promise<Vendor[]> {
  const has = (text: string) => ({ contains: text, mode: "insensitive" as const });
  return db.vendor.findMany({
    where: {
      ...(opts.includeArchived ? {} : { archivedAt: null }),
      ...(opts.q ? { OR: [{ name: has(opts.q) }, { contactName: has(opts.q) }, { email: has(opts.q) }, { phone: has(opts.q) }] } : {}),
    },
    orderBy: { name: "asc" },
  });
}

export async function createVendor(db: PrismaClient, input: VendorInput, userId: string): Promise<Vendor> {
  return db.$transaction(async (tx) => {
    const vendor = await tx.vendor.create({ data: input });
    await audit(tx, { userId, action: "create", recordType: "vendor", recordId: vendor.id, after: vendor });
    return vendor;
  });
}

export async function updateVendor(db: PrismaClient, id: string, input: VendorInput, userId: string): Promise<Vendor> {
  return db.$transaction(async (tx) => {
    const before = await tx.vendor.findUniqueOrThrow({ where: { id } });
    const after = await tx.vendor.update({ where: { id }, data: input });
    await audit(tx, { userId, action: "update", recordType: "vendor", recordId: id, before, after });
    return after;
  });
}

/** Archive (archived = true) or restore a vendor. Vendors are never deleted. */
export async function setVendorArchived(db: PrismaClient, id: string, archived: boolean, userId: string): Promise<Vendor> {
  return db.$transaction(async (tx) => {
    const before = await tx.vendor.findUniqueOrThrow({ where: { id } });
    const after = await tx.vendor.update({ where: { id }, data: { archivedAt: archived ? new Date() : null } });
    await audit(tx, { userId, action: "update", recordType: "vendor", recordId: id, before, after });
    return after;
  });
}
