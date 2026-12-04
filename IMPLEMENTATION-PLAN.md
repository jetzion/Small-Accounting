# Implementation Plan

Phases from `PRD.md` section 13. Each phase is built in small steps, each
verified before the next. A phase ends with the completion report in PRD
section 15.3 and waits for approval.

Status: **Phase 4 complete (4.7: security review, backup and restore test, Vercel deploy, `DEPLOYMENT.md`). Phase 5 complete (receipts: upload, AI reading, review and approval, duplicate warnings; live in production). Phase 6 skipped for now. Phase 7 complete: report exports, expense and income reports, and invoice email through Gmail (live in production since 2026-12-03), and the user guide (`USER-GUIDE.md`).**

## Phase 1: Foundation

| Step | Work | Verified by |
| ---- | ---- | ----------- |
| 1.1 ✓ | `git init`, Next.js app (TypeScript strict, Tailwind, ESLint), shadcn/ui, Vitest | App runs; `pnpm test` runs one sample test |
| 1.2 ✓ | Local PostgreSQL (Docker), Prisma with `prisma.config.ts` and pg adapter, `src/lib/db.ts` | Client connects (integration test); migrate CLI reaches DB. First migration is in 1.3 |
| 1.3 ✓ | Ledger schema: `ledger_accounts`, `journal_entries`, `journal_entry_lines` + raw SQL checks and balance trigger | Integration test: unbalanced insert fails at commit |
| 1.4 ✓ | Seed default chart of accounts | Seed is idempotent; accounts listed by test |
| 1.5 ✓ | `money.ts` (Decimal helpers, cents rounding, pro rata split) | Unit tests incl. rounding remainder |
| 1.6 ✓ | Engine: `post()`, `reverse()`, closed-period check, double-post guard; minimal `business_settings` (closing date only) | Integration tests |
| 1.7 ✓ | `bank_accounts` + opening balance posting | Test: Balance Sheet equation holds |
| 1.8 ✓ | `manual_transactions` posting rules (transfer, loan, owner, card payment, other income) | Tests per PRD 12.1 rows |
| 1.9 ✓ | Minimal reporting functions: trial balance, P&L, Balance Sheet (no UI) | Tests: P&L and BS on a scripted scenario |
| 1.10 ✓ | Better Auth (email/password), first-run sign-up page that locks after the first user, login page, `proxy.ts` route protection | First sign-up works, second is rejected; unauthenticated requests redirected |
| 1.11 ✓ | App shell (sidebar, top bar), business settings page, `audit_logs` + `audit.ts`, `journal_entries.created_by` | Settings save and are audited |
| 1.12 ✓ | Docs: `README.md`, `TESTING.md`, `.env.example` updated | Review; fresh-clone setup check |
| 1.13 ✓ | Document posting rules (customer payment and refund, expense, vendor refund, bill payment) as pure functions | Unit tests + acceptance scenario through the engine |

**Acceptance:** engine demo test suite passes for: partial payments,
refunds, transfers, owner contributions/distributions, loan received and
paid (with interest), credit card purchase and payment, opening balances,
closed period rejection, unbalanced entry rejection. Customer payment and
refund rules are tested at the rule level here and end-to-end in Phase 2.

## Phase 2: Customers, vendors, invoices, bills

1. Customers CRUD + archive.
2. Invoices: drafts, items, discount, numbering (`INV-YYYY-0001`), send,
   void; derived status and balance.
3. Customer payments and refunds (posting).
4. Invoice PDF (`@react-pdf/renderer`) with footer and payment instructions;
   logo added with file storage in Phase 5.
5. Vendors CRUD + archive.
6. Expense category import (CSV/XLSX preview, mapping, validation) —
   needed before bills can be categorized.
7. Vendor bills, bill payments (pro rata posting), vendor refunds.
8. Import of existing open invoices and bills (`prior_paid`).

**Acceptance:** invoice -> partial payment -> full payment shows correct
revenue and balance; bill -> partial payment shows correct expense and
balance; numbering is unique under concurrent creation.

## Phase 3: Expenses and manual transactions UI

1. Expenses: draft, post, void, duplicate, search/filter,
   duplicate-warning (vendor + date + amount).
2. Bank account management UI with balances and history. (A minimal list and
   create page was pulled forward into step 2.3 so payments have a deposit
   account.)
3. Manual transaction forms (transfer, loan, owner, card payment, other
   income).
4. Categories management (add, edit, deactivate).

**Acceptance:** every MVP money movement can be entered from the UI and
appears correctly in the ledger.

## Phase 4: Reporting and MVP release

1. P&L (year, quarter, month, custom) with category drill-down.
2. Balance Sheet (Cash Basis) as of date.
3. AR and AP schedules with aging.
4. Dashboard (same reporting functions, links to records).
5. Period close/reopen in settings.
6. Playwright E2E: PRD 12.3 items 1, 4, 6.
7. Security review, backup/restore test on Neon, Vercel production
   deploy, `DEPLOYMENT.md`.

**Acceptance:** PRD section 16 items that are in MVP scope all verified.

## Phase 5: Receipts and AI

Receipts only; attachments on bills and invoices come later. Files go to
a private Vercel Blob store (one for development, one for production).

1. ✓ `receipts` table (file name, type, size, SHA-256 hash, uploader,
   optional expense) and a storage module tests can replace; a
   signed-in-only route serves each file.
2. ✓ Receipts page: upload (PDF, JPG, PNG, HEIC; 4 MB max), list, preview,
   attach to an expense, show on the expense page.
3. ✓ OpenRouter extraction (model from `OPENROUTER_MODEL`):
   `receipt_extractions` keeps the raw response and the parsed result;
   structured JSON checked with Zod, nulls for missing values, totals
   checked, mismatches become warnings.
4. ✓ Vendor matching and category suggestion, limited to active
   categories and informed by the vendor's past categories; low
   confidence requires manual review.
5. ✓ Review screen: receipt beside a pre-filled expense form; approve
   creates the expense and links the receipt, reject marks the receipt.
6. ✓ Duplicate warnings: same file hash (with the expense it became), or
   an expense of the same total within 3 days, any vendor; approving still
   asks to confirm an exact vendor, date and total match. Nothing is deleted.
7. ✓ Production: Blob store, OpenRouter variables, deploy, live check.

**Acceptance:** PRD section 16 receipt items: receipts uploaded and
securely stored, AI extracts the information, users review and approve
extractions, duplicate receipts are identified.

## Post-MVP

- **Phase 6 Banking automation:** CSV import, matching, categorizing
  unmatched lines, reconciliation.
- **Phase 7 Exports and email:** PDF/XLSX/CSV report exports, detailed
  income/expense reports, emailing invoices.

## Phase 7: Exports and email

Each report becomes one flat table (`src/modules/exports`); every format
writes that table, so exports show the same figures as the pages.

1. ✓ CSV export of the P&L, Balance Sheet, and AR and AP schedules.
2. ✓ XLSX export (ExcelJS): amounts as numbers in a money format, bold sections and totals.
3. ✓ PDF export: letter size, landscape for wide tables, headings repeated on each page, page numbers.
4. Income and expense detail reports (PRD 3.12 C and D):
   a. ✓ Expense report: by category, vendor, month, or account paid from,
      beside the same period last year; or every line. Built from ledger
      lines, so its total is the P&L's total expenses.
   b. ✓ Income report: by customer, month, invoice, or payment method,
      beside the same period last year; or every line. Shares the expense
      report's grouping and page; its total is the P&L's total income.
5. ✓ Emailing invoices: Gmail signed in with OAuth (Nodemailer); the PDF
   attached, replies to the business email, each send in the audit log and
   on the invoice page. See `DEPLOYMENT.md` for setup.
6. ✓ User documentation: `USER-GUIDE.md`, linked from `README.md`.

## Assumptions

- One customer payment applies to one invoice. Paying two invoices with
  one check is entered as two payments with the same reference.
- One expense has one category. Multi-category purchases use a bill.
- Refunds return money from a specific earlier payment or expense.
- Bills are entered with a single total per line; no quantities.
- pnpm as the Node package manager (the `uv` rule in CLAUDE.md applies
  to Python only).
- Local development uses PostgreSQL in Docker.

## Risks

| Risk | Mitigation |
| ---- | ---------- |
| Ledger bugs produce wrong statements | Pure posting rules, DB balance trigger, scenario tests per rule |
| Opening balances entered wrong at go-live | Opening Balance Equity should net to the owner's equity; accountant review before relying on reports |
| Decimal values leaking into floats in the UI | Money crosses to the client as strings only; lint rule / review |
| Prisma, Next.js, Better Auth API changes | Check current docs before each integration step |
| Serverless DB connections on Vercel | Use Neon pooled connection string in production |

## Decisions (2026-12-03)

1. Local development uses PostgreSQL in Docker.
2. Invoice discount is a single amount for the whole invoice.
3. Administrator is created through a first-run sign-up page that locks
   after the first user.
