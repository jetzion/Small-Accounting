-- AlterTable
ALTER TABLE "journal_entry_lines" ADD COLUMN     "category_id" UUID;

-- CreateIndex
CREATE INDEX "journal_entry_lines_category_id_idx" ON "journal_entry_lines"("category_id");

-- AddForeignKey
ALTER TABLE "journal_entry_lines" ADD CONSTRAINT "journal_entry_lines_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "expense_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
