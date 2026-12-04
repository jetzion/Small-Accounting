-- CreateTable
CREATE TABLE "sales_items" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "unit_price" DECIMAL(19,4) NOT NULL,
    "units" DECIMAL(19,4) NOT NULL DEFAULT 1,
    "archived_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sales_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "sales_items_name_key" ON "sales_items"("name");

-- Raw SQL: a price is never negative and units are more than 0.
ALTER TABLE "sales_items" ADD CONSTRAINT "sales_items_unit_price_check" CHECK ("unit_price" >= 0);
ALTER TABLE "sales_items" ADD CONSTRAINT "sales_items_units_check" CHECK ("units" > 0);
