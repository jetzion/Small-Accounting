-- CreateEnum
CREATE TYPE "ItemUnit" AS ENUM ('hr', 'qty');

-- AlterTable
ALTER TABLE "invoice_items" ADD COLUMN "unit" "ItemUnit";

-- AlterTable
ALTER TABLE "sales_items" ADD COLUMN "unit" "ItemUnit" NOT NULL DEFAULT 'hr';
