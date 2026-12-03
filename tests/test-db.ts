import "dotenv/config";
import { createPrismaClient } from "@/lib/db";

/** Prisma client connected to the test database. */
export const testDb = createPrismaClient(process.env.TEST_DATABASE_URL!);

/** Remove all users, sessions, and auth records. */
export async function resetUsers() {
  await testDb.$executeRaw`TRUNCATE "user", session, account, verification`;
}

/** Remove all ledger and settings rows so each test starts clean. */
export async function resetLedger() {
  await testDb.$executeRaw`TRUNCATE journal_entry_lines, journal_entries, manual_transactions, bank_accounts, ledger_accounts, business_settings`;
}
