import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

/** Create a Prisma client for the given PostgreSQL connection string. */
export function createPrismaClient(connectionString: string): PrismaClient {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
}

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

/**
 * A client kept from before the last `prisma generate` was made by the old
 * generated class, so it lacks new models. Drop it and close its connections.
 */
function currentClient(): PrismaClient | undefined {
  // Typed loosely: a stale client is an instance of the previous generated class.
  const cached: { $disconnect(): Promise<void> } | undefined = globalForPrisma.prisma;
  if (cached instanceof PrismaClient) return cached;
  void cached?.$disconnect();
  return undefined;
}

/** Shared Prisma client, reused across hot reloads in development until the client is regenerated. */
export const prisma = currentClient() ?? createPrismaClient(process.env.DATABASE_URL!);

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
