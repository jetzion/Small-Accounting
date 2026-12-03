import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

/** Create a Prisma client for the given PostgreSQL connection string. */
export function createPrismaClient(connectionString: string): PrismaClient {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
}

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

/** Shared Prisma client, reused across hot reloads in development. */
export const prisma =
  globalForPrisma.prisma ?? createPrismaClient(process.env.DATABASE_URL!);

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
