import { prisma } from "@/lib/db";
import { seedChartOfAccounts } from "@/modules/accounting/chart";

/** Seed data required in every environment. */
async function main() {
  await seedChartOfAccounts(prisma);
  console.log(`Chart of accounts: ${await prisma.ledgerAccount.count()} accounts`);
}

main().finally(() => prisma.$disconnect());
