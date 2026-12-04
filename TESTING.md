# Testing

Accounting correctness comes first. Business rules are covered by unit and
integration tests; end-to-end browser tests (Playwright) are
reserved for the high-risk workflows in `PRD.md` section 12.3.

## Running

```bash
pnpm db:up        # the test database lives in the same Docker container
pnpm test         # all tests, once
pnpm test:watch   # re-run on change
pnpm e2e          # browser workflows (builds the app; needs pnpm db:up)
pnpm exec vitest run tests/integration/engine.test.ts   # one file
```

Each run first empties the test database (`TEST_DATABASE_URL`, which must
contain `_test`) and applies all migrations, so leftover data can never
affect a run. Test files run one at a time because they share that database.

## Layout

| Folder | What it tests | Database |
| ------ | ------------- | -------- |
| `tests/unit/` | Pure functions: money math, posting rules, form schemas | No |
| `tests/integration/` | Services, the posting engine, database constraints, reports, auth | Yes |
| `e2e/` | Browser workflows (Playwright Test, not Vitest) | Own throwaway database |

`pnpm e2e` recreates `small_accounting_e2e`, builds the app, serves it on
port 3100, runs `e2e/owner.setup.ts` (sign up, a checking account, a loan, a
category) and then the numbered specs in order, and drops the database. It
never touches the dev server or dev database. Other UI changes are checked
with ad hoc Playwright scripts against a production build on port 3100 and a throwaway database,
never the dev server or dev database. With Cache Components, visited pages
stay in the DOM hidden (React Activity): use `.filter({ visible: true })`
locators, and wait for something that only appears once an action has
saved (e.g. the new payment line), not for text the page already had.
A request context made with `playwright.request.newContext()` inherits
the signed-in storageState; pass `storageState: { cookies: [], origins: [] }`
for an anonymous one. Receipt uploads in E2E go to the dev Blob store
(`BLOB_READ_WRITE_TOKEN` from `.env.local`). Unit and integration tests
never use Blob: they pass the in-memory store from `tests/memory-store.ts`.

Helpers in `tests/test-db.ts`: `testDb` (client for the test database),
`resetDb()` (empty all tables), `createTestUser()` (a user to attribute
changes to).

## What Phase 1 covers

| Area | File |
| ---- | ---- |
| Database rejects unbalanced entries, bad lines, double posting | `ledger-constraints.test.ts` |
| Engine: validation, closed periods, reversals | `engine.test.ts` |
| Money: exact sums, rounding, pro rata split | `money.test.ts` |
| Chart of accounts seed | `chart.test.ts` |
| Bank, card, and loan opening balances | `bank-accounts.test.ts` |
| Transfers, loans, owner, card payments, other income (PRD 12.1) | `manual-rules.test.ts`, `manual-transactions.test.ts` |
| Customer payments and refunds, expenses, card purchase, bill payment split | `document-rules.test.ts`, `document-posting.test.ts` |
| P&L, Balance Sheet, trial balance on a two-year scenario | `reports.test.ts` |
| First-run sign-up, sign-in | `auth.test.ts` |
| Settings validation, saving, audit, concurrent first read | `settings-schema.test.ts`, `settings.test.ts` |
| Customers and vendors: validation, create, edit, archive, audit | `customers.test.ts`, `vendors.test.ts` |
| Expense categories: rules, two levels, duplicates, import from CSV/XLSX (all or nothing, concurrent) | `categories.test.ts`, `category-import.test.ts`, `import-table.test.ts` |
| Vendor bills: validation, drafts, unique vendor bill number, open once, status; bill payment allocation (cumulative pro rata, randomized) | `bills.test.ts`, `bill-math.test.ts`, `document-rules.test.ts` |
| Bill payments and vendor refunds: pro rata expense, exact when paid, card payments, limits, voids, concurrent overpayment, closed period | `bill-payments.test.ts` |
| Expenses: draft, post (cash or card), edit and delete drafts, void by reversal, duplicate, possible duplicates, filters, concurrent posting, closed period, audit | `expenses.test.ts` |
| Refunds on expenses: reduce the expense, limits, concurrent refunds, void order, one source per refund (database check) | `expense-refunds.test.ts` |
| Money accounts: balances as of a date, history with running balance and record links, edit, deactivate (not the default), settings default must be an active bank or cash account; customer and vendor search | `bank-history.test.ts`, `settings.test.ts` |
| Manual transactions for the forms: form parsing, interest limit, plain-language refusals, inactive accounts, concurrent void, list filters, history links | `manual-transactions.test.ts` |
| Category deactivation: an inactive parent hides its subcategories from expenses, bills, and go-live import; a subcategory cannot be reactivated before its parent | `categories.test.ts` |
| Expense category on ledger lines: expenses, vendor refunds, voids, and bill payments split by category within one account | `ledger-categories.test.ts` |
| P&L by category and drill-down: categories per expense account net of refunds, Uncategorized, entries with record links; report periods (year, quarter, month, custom) | `ledger-categories.test.ts`, `periods.test.ts` |
| Balance Sheet groups: cash and bank, other assets, credit cards, loans and other liabilities; rows linked to their money account | `reports.test.ts`, `bank-history.test.ts` |
| Receivables and payables: only sent invoices and open bills with a balance (net of voids, refunds, prior paid), days past due, aging buckets at their boundaries, totals per party | `aging.test.ts` (unit and integration) |
| Dashboard figures: income by customer net of refunds and voids adding up to total income, monthly totals clipped to the range, expense categories largest first, recent entries with links | `dashboard.test.ts` |
| Closing and reopening periods: blocks then allows postings, audit entries with reasons, admin only, no future date, a posting racing a close is refused | `period-close.test.ts` |
| Auth: only one of several simultaneous first sign-ups succeeds; sign-in attempts are limited and counted in the database | `auth.test.ts`, `auth-rate-limit.test.ts` |
| Invoices: totals, status, due date, drafts, numbering under concurrency, void, duplicate | `invoice-math.test.ts`, `invoices.test.ts` |
| Customer payments and refunds: revenue, balance, limits, voids, concurrent overpayment, closed period | `customer-payments.test.ts` |
| Invoice PDF: data and rendered text | `invoice-pdf.test.ts` |
| Go-live import of open invoices and bills: file reading (CSV/XLSX dates), row checks, amount already paid with no entries, later payments post, numbering moved past imported numbers, all or nothing, concurrent double import | `import-table.test.ts`, `open-items-import.test.ts`, `open-items.test.ts` |
| Expense and income reports: each line's vendor, category and account paid from, or customer, invoice and payment method (refunds and voids keep the original's); totals equal the P&L's; groups beside last year; unknown views fall back to the first grouping | `expense-lines.test.ts`, `income-lines.test.ts`, `breakdown.test.ts`, `exports.test.ts` |
| Invoice email: recipients split and checked (at most 5), the PDF attached with replies to the business email, drafts and void invoices refused, nothing recorded when Gmail refuses, default wording for unpaid, part paid, and paid invoices | `invoice-email.test.ts` |

## Conventions

- Assert exact money strings (`"1900.00"`), never floats.
- Work out expected figures by hand before running, and note them in the test.
- When a new test passes on the first run, break the code briefly to confirm
  the test can fail.

## End-to-end workflows (PRD 12.3)

| Workflow | File |
| -------- | ---- |
| 1. Create an invoice, record its payment, see the income in the P&L | `e2e/1-invoice-payment.spec.ts` |
| 4. Bill with a partial payment: $250 left in payables, only the $150 paid is expense | `e2e/2-bill-partial-payment.spec.ts` |
| 6. Balance Sheet balances; its cash agrees with the bank account; the loan is a liability | `e2e/3-balance-sheet.spec.ts` |
| Receipts (PRD 3.8): upload, preview (the app may frame the file), attach to an expense, same-file warning, unsupported file refused, file refused without a session | `e2e/4-receipts.spec.ts` |
| Receipt review (PRD 3.8 steps 8 to 10): a failed reading must be confirmed as checked; approve into a posted expense with the receipt attached; the same file's review warns it is already an expense; reject with a reason | `e2e/5-receipt-review.spec.ts` |
| Opening balance correction: no-change refused; the corrected balance and its correction entry show on the account; the correction cannot be voided | `e2e/6-opening-balance.spec.ts` |
| Report exports (PRD 3.12): Balance Sheet, P&L and payables CSVs, the P&L Excel workbook, and the Balance Sheet PDF download with the page's totals; no cookie is redirected, a forged one refused | `e2e/7-exports.spec.ts` |
| Expense report (PRD 3.12 C): every view (category, vendor, month, paid from, every line) totals the P&L's expenses; lines link to their records; the period picker keeps the view; CSV of every line | `e2e/8-expense-report.spec.ts` |
| Income report (PRD 3.12 D): every view (customer, month, invoice, payment method, every line) totals the P&L's income; the paid invoice shows its customer and method; lines link to their records; CSV of every line | `e2e/9-income-report.spec.ts` |
| Invoice email (PRD 3.3): the form starts with the invoice's subject and message; a bad address is refused; with sending off (`EMAIL_DISABLED`) it says email is not set up and records nothing | `e2e/10-invoice-email.spec.ts` |
