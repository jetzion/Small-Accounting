# Small Business Accounting System

## Product Requirements Document (PRD) and Claude Code Development Specification

**Status:** Implementation-ready specification\
**Business scope:** One business\
**Accounting method:** Cash basis (pure cash Balance Sheet)\
**Currency:** USD\
**Sales tax:** None (labor services only)\
**Fiscal year:** Calendar year (January 1--December 31)\
**Initial users:** One administrator\
**Bank transactions:** Manual entry and CSV import\
**Platform:** Responsive web application

------------------------------------------------------------------------

# 1. Project objective

Develop a simple, secure, web-based accounting application for one small
business. The application will manage customers, invoices, vendors,
vendor bills, expenses, receipts, payments, bank transactions, and
financial reporting.

The interface should be straightforward for a business owner who is not
an accounting professional. The underlying accounting engine must
nevertheless use sound accounting principles and maintain a balanced,
auditable ledger.

## 1.1 Confirmed business requirements

  Setting                  Decision
  ------------------------ --------------------------------------------
  Business scope           One business
  Accounting method        Cash basis
  Balance Sheet            Pure cash; AR/AP shown as separate schedules
  Sales tax                None; all revenue is labor
  Currency                 USD
  Fiscal year              January 1--December 31
  Initial users            One administrator
  Bank transactions        Manual entry and CSV import
  Expense categories       Imported from a user-provided file
  Receipt categorization   AI-assisted via OpenRouter, user-approved
  Hosting                  Vercel
  Existing open items      Unpaid invoices and bills loaded at go-live
  Language                 English
  Reporting periods        Annual, quarterly, monthly, and custom

## 1.2 Accounting policy

The primary Profit & Loss reporting method is cash basis:

-   Revenue is recognized when customer payment is received.
-   Expenses are recognized when business expenses are paid.
-   Issuing an invoice does not, by itself, create cash-basis revenue.
-   Entering an unpaid vendor bill does not, by itself, create a
    cash-basis expense.
-   Partial payments recognize only the amount actually received or
    paid.
-   Transfers between the business's own accounts are neither income nor
    expenses.
-   Loan proceeds are liabilities, not revenue.
-   Loan principal repayments reduce liabilities and are not operating
    expenses.
-   Owner contributions and distributions are equity transactions, not
    income or operating expenses.

**Balance Sheet presentation (decided): pure cash.** The Balance Sheet
contains only accounts affected by cash movements: bank and cash
accounts, credit cards, loans, other assets, equity, and retained
earnings. Accounts receivable and accounts payable are never posted to
the ledger; unpaid invoices and bills live only in their subledgers and
are reported as separate schedules. The report is labeled "Cash Basis".

**Credit cards:** A credit card charge is a cash-basis expense on the
charge date (Expense / Credit Card Payable). Paying the card reduces the
liability and is not a second expense.

**Equipment:** Equipment purchases are expensed when paid (Equipment
Expense). No fixed assets or depreciation are tracked.

**Sales tax:** The business sells labor only and does not charge sales
tax. Invoices have no tax fields.

Use a balanced double-entry ledger internally, with cash-basis reporting
logic layered on top. All posted journal entries must balance.

------------------------------------------------------------------------

# 2. Application modules and navigation

The main navigation should include:

1.  Dashboard
2.  Customers
3.  Invoices
4.  Vendors
5.  Vendor Bills
6.  Expenses
7.  Receipts
8.  Bank Accounts
9.  Transactions
10. Expense Categories
11. Chart of Accounts
12. Financial Reports
13. Documents
14. Settings

Keep navigation simple and consistent. Provide quick actions for New
Invoice, Add Expense, Upload Receipt, Add Payment, and Import Bank
Transactions.

------------------------------------------------------------------------

# 3. Functional requirements

## 3.1 Dashboard

The dashboard is the default page after login.

Display:

-   Total income for the selected period.
-   Total expenses for the selected period.
-   Net income.
-   Outstanding customer invoices.
-   Outstanding vendor bills.
-   Cash and bank balances.
-   Monthly income versus expenses.
-   Expenses by category.
-   Income by customer.
-   Recent transactions.
-   Recent invoices.
-   Overdue invoice alerts.

Requirements:

-   Default period: current calendar year.
-   Allow previous years and custom date ranges.
-   All dashboard figures must use the same accounting logic as the
    financial reports.
-   Provide links from dashboard metrics to the underlying records.

## 3.2 Customer management

Customer fields:

-   Customer ID (UUID or generated identifier).
-   Customer type: individual or company.
-   Company/customer name.
-   Contact name.
-   Email.
-   Phone.
-   Billing address.
-   Tax ID (optional).
-   Payment terms.
-   Notes.
-   Status: active or archived.
-   Created and updated timestamps.

Functions:

-   Create, view, edit, search, and archive customers.
-   View customer invoices and payment history.
-   View outstanding balances.
-   View customer revenue history.
-   Do not permanently delete customers with financial records.

## 3.3 Invoicing

Invoice fields:

-   Invoice ID.
-   Invoice number.
-   Customer.
-   Invoice date.
-   Due date.
-   Description.
-   Line items.
-   Quantity.
-   Unit price.
-   Line-item total.
-   Discount, if applicable.
-   Invoice total.
-   Amount paid.
-   Outstanding balance.
-   Status.
-   Notes.
-   Attached documents.

Functions:

-   Create and save draft invoices.
-   Edit draft invoices.
-   Duplicate invoices.
-   Generate and download professional PDF invoices.
-   Email invoices to customers (post-MVP).
-   Record full and partial payments.
-   Import existing unpaid invoices at go-live (see 3.13).
-   Track overdue invoices.
-   Void invoices with an audit trail.
-   Search and filter invoices.
-   View invoice and payment history.

Suggested invoice number format: `INV-YYYY-0001`. The sequence must be
unique and protected by a database constraint and transactional
generation.

Statuses:

-   Draft
-   Sent
-   Partially Paid
-   Paid
-   Overdue
-   Void

"Overdue" is derived from the due date and outstanding balance; it is
not stored.

A payment must be a separate record, not merely a status change on an
invoice. Support multiple payments against one invoice, payment date,
amount, payment method, deposit account, reference number, and notes.
A payment may not exceed the invoice's outstanding balance (no
overpayments or customer credits in the MVP).

**Cash-basis rule:** Recognize revenue when the payment is received, not
when the invoice is issued. All invoice payments post to Business
Revenue; no per-line income allocation is needed.

## 3.4 Vendor management

Vendor fields:

-   Vendor ID.
-   Vendor/company name.
-   Contact person.
-   Email.
-   Phone.
-   Address.
-   Tax ID (optional).
-   Payment terms.
-   Notes.
-   Status: active or archived.

Functions:

-   Create, view, edit, search, and archive vendors.
-   View vendor bills, expenses, and payment history.
-   View outstanding balances.
-   Do not permanently delete vendors with financial records.

## 3.5 Vendor bills and accounts payable

Allow the user to enter a vendor bill before it is paid.

Fields:

-   Bill ID and bill number.
-   Vendor.
-   Bill date.
-   Due date.
-   Description.
-   Line items.
-   Expense category and account mapping.
-   Total amount.
-   Amount paid.
-   Outstanding balance.
-   Status.
-   Attached bill document.
-   Notes.

Functions:

-   Create and edit draft bills.
-   Track unpaid and partially paid bills.
-   Record one or more payments against a bill.
-   View vendor balances and payment history.
-   Identify overdue bills.
-   Void bills with an audit trail.
-   Import existing unpaid bills at go-live (see 3.13).

**Cash-basis rule:** Creating an unpaid bill does not recognize a
cash-basis expense. Recognize the expense when payment is made,
including partial payments only for the amount paid. When a bill has
lines in several categories, a partial payment is allocated across them
in proportion to each line's share of the bill total.

## 3.6 Expense management

Expense fields:

-   Expense ID.
-   Expense/payment date.
-   Vendor (optional).
-   Description.
-   Category (required).
-   Subcategory (optional).
-   Amount paid.
-   Tax amount (optional).
-   Payment method.
-   Payment account.
-   Reference/transaction number.
-   Receipt attachment.
-   Notes.
-   Status: draft, posted, or void.

Functions:

-   Add expenses manually.
-   Edit draft expenses.
-   Assign categories from the imported category list.
-   Link expenses to vendors.
-   Upload and attach receipts.
-   Search and filter by date, vendor, category, and account.
-   View expense history.
-   Duplicate expenses.
-   Support recurring expenses as a future enhancement.
-   Identify potential duplicates.
-   Void posted expenses through a reversal or adjustment, retaining
    audit history.

For cash-basis reporting, use the actual payment date. Do not assume
that the date a bill was received is the date it was paid.

## 3.7 Expense categories

The business owner will provide the category list separately.

Import formats:

-   CSV
-   XLSX

Category fields:

-   Category ID.
-   Category name.
-   Parent category.
-   Description.
-   Mapped chart-of-accounts expense account.
-   Active/inactive status.

Import requirements:

-   Preview the source file.
-   Map source columns.
-   Validate missing names and duplicates.
-   Support parent and child categories.
-   Display import errors.
-   Allow authorized users to add, edit, and deactivate categories.
-   Preserve historical category assignments.
-   Do not hardcode the business's category list.
-   AI receipt categorization may only suggest categories that exist in
    the imported list.

## 3.8 Receipt management and AI categorization

Supported formats:

-   PDF
-   JPG
-   JPEG
-   PNG
-   HEIC, if supported by the processing pipeline

Receipt workflow:

1.  Upload receipt from desktop or mobile.
2.  Store the original file securely.
3.  Send the file to the AI vision model (OpenRouter).
4.  Use AI to identify vendor, date, subtotal, tax, total, payment
    method, and available line items.
5.  Match the vendor to an existing vendor record.
6.  Suggest an expense category from the imported category list.
7.  Calculate and display confidence and warnings.
8.  Present extracted information in an editable review screen.
9.  Require user approval before creating/posting an expense.
10. Associate the original receipt with the resulting expense.

AI rules:

-   Consider vendor, receipt description, line items, category
    definitions, historical vendor categorization, and previous user
    corrections.
-   Never invent missing information.
-   Return null for information that cannot be extracted.
-   Allow manual corrections.
-   Record the final approved category.
-   Low-confidence results must require manual review.
-   Do not post an expense solely because AI processing succeeded.
-   Keep provider credentials server-side.
-   Send only the information required to the AI provider.
-   AI must be optional for manual expense entry.

Duplicate detection should consider file hash, vendor, date, total, and
transaction description. Flag likely duplicates for review; do not
silently delete them.

## 3.9 Payment management

Maintain separate customer receipt and vendor payment records.

Customer payment fields:

-   Payment ID.
-   Customer.
-   Invoice.
-   Payment date.
-   Amount.
-   Payment method.
-   Deposit account.
-   Reference number.
-   Notes.

Vendor payment fields:

-   Payment ID.
-   Vendor.
-   Bill.
-   Payment date.
-   Amount.
-   Payment method.
-   Payment account.
-   Reference number.
-   Notes.

Vendor payments apply only to bills. An expense record is itself the
payment and needs no separate vendor payment.

Support partial payments, refunds, reversals, and payment history.
Prevent the same payment from being counted more than once.

## 3.10 Bank and credit card accounts

Account fields:

-   Account ID.
-   Account name.
-   Account type.
-   Financial institution.
-   Description.
-   Opening balance.
-   Opening balance date.
-   Active/inactive status.

Supported account types:

-   Checking
-   Savings
-   Credit card
-   Cash
-   Other financial account

Functions:

-   Add and manage accounts.
-   Enter transactions manually.
-   Import CSV files.
-   Preview imported transactions.
-   Map source columns.
-   Validate dates and amounts.
-   Detect possible duplicate imports.
-   Match imported transactions to existing payments and expenses.
-   Identify unmatched transactions.
-   Record transfers between accounts.
-   View account balances and transaction history.

CSV fields:

  Field                    Required
  ------------------------ ----------
  Transaction date         Yes
  Description              Yes
  Amount                   Yes
  Debit/credit indicator   Optional
  Transaction ID           Optional
  Balance                  Optional
  Reference                Optional

Support signed amounts and separate debit/credit columns.

Duplicate matching should use bank transaction ID when available,
account, date, amount, and description. A suspected duplicate should be
flagged for review.

**Critical rules:**

-   Transfers between the business's own accounts are not income or
    expenses.
-   A credit card purchase is the expense transaction.
-   Paying the credit card balance is a liability payment, not a second
    expense.
-   Matching an imported transaction to an existing payment or expense
    must not create another accounting entry.
-   An imported transaction that matches nothing stays "unposted" until
    the user categorizes it (expense, other income, transfer, loan,
    owner contribution/distribution, or credit card payment). Only then
    is a journal entry created.

## 3.11 Bank reconciliation

Functions:

-   Select bank or credit card account.
-   Select statement period.
-   Enter statement ending balance.
-   Display recorded and imported transactions.
-   Match transactions.
-   Mark transactions as cleared.
-   Identify missing and duplicate transactions.
-   Calculate reconciliation difference.
-   Complete and lock reconciliation.
-   Preserve reconciliation history.

Do not automatically create duplicate expenses or payments during
reconciliation.

## 3.13 Go-live opening data

-   Opening balances for bank, credit card, loan, and other asset or
    liability accounts post against Opening Balance Equity as of the
    go-live date.
-   Existing unpaid invoices and bills are entered (or imported from
    CSV) with their original dates, totals, and amounts already paid.
    They create no journal entries; later payments against them are
    recognized as revenue or expense when received or paid.

## 3.12 Financial reporting

### A. Cash-basis Profit & Loss

Include:

-   Customer payments received (Business Revenue).
-   Other business income.
-   Expenses by category.
-   Total income.
-   Total expenses.
-   Net income.

Formula:

`Net Income = Total Income - Total Expenses`

Support current year, prior years, monthly, quarterly, and custom date
ranges.

### B. Balance Sheet

Show financial position as of a selected date, including:

-   Cash and bank balances.
-   Other assets.
-   Credit card balances.
-   Loans and other liabilities.
-   Owner's equity, contributions, and distributions.
-   Opening Balance Equity.
-   Retained earnings and current-year net income.

Formula:

`Assets = Liabilities + Equity`

The report is labeled "Balance Sheet (Cash Basis)". Accounts receivable
and payable are not included; they are reported in the separate
schedules below.

### C. Expense reports

-   Expenses by category.
-   Expenses by vendor.
-   Expenses by month.
-   Expenses by payment account.
-   Year-over-year comparisons.

### D. Income reports

-   Income by customer.
-   Income by month.
-   Income by invoice.
-   Income by payment method.

### E. Accounts receivable

-   Outstanding invoices.
-   Overdue invoices.
-   Customer balances.
-   Aging report.

### F. Accounts payable

-   Outstanding bills.
-   Overdue bills.
-   Vendor balances.
-   Aging report.

Export reports to PDF, XLSX, and CSV. Reports must reconcile to the
underlying ledger and use consistent date and accounting rules.

------------------------------------------------------------------------

# 4. Accounting engine and financial rules

This is the most important technical component. Build a centralized
accounting engine. Every posted financial event must be recorded
consistently, and reports must use the same underlying accounting data.

## 4.1 Chart of accounts

Create a configurable default chart of accounts.

  Account                Type
  ---------------------- -----------
  Cash                   Asset
  Checking               Asset
  Savings                Asset
  Credit Card Payable    Liability
  Loan Payable           Liability
  Owner's Equity         Equity
  Owner Contributions    Equity
  Owner Distributions    Equity
  Opening Balance Equity Equity
  Retained Earnings      Equity
  Business Revenue       Income
  Other Income           Income
  Operating Expenses     Expense
  Bank Fees              Expense
  Interest Expense       Expense
  Equipment Expense      Expense
  Taxes and Licenses     Expense

There are no Accounts Receivable or Accounts Payable ledger accounts
under the pure cash presentation.

Each bank, cash, and credit card account in `bank_accounts` has its own
ledger account (one-to-one), so balances per account come from the
ledger.

Expense categories must map to compatible expense accounts. Do not allow
a category to map to an incompatible account type.

## 4.2 Double-entry accounting

Every posted journal entry must contain debit and credit lines that
balance.

Illustrative entries:

  Transaction              Debit                 Credit
  ------------------------ --------------------- --------------
  Customer cash payment    Bank                  Business Revenue
  Customer refund          Business Revenue      Bank
  Cash expense             Expense               Bank
  Vendor bill payment      Expense (per line)    Bank
  Vendor refund            Bank                  Expense
  Credit card purchase     Expense               Credit Card Payable
  Credit card payment      Credit Card Payable   Bank
  Owner contribution       Bank                  Owner Contributions
  Owner withdrawal         Owner Distributions   Bank
  Loan received            Bank                  Loan Payable
  Loan payment             Loan Payable +        Bank
                           Interest Expense
  Bank transfer            Destination Bank      Source Bank
  Opening balance (asset)  Bank / Asset          Opening Balance Equity
  Opening balance (liab.)  Opening Balance Eq.   Credit Card / Loan

Invoices and unpaid vendor bills must be tracked in their respective
subledgers. Do not recognize them as cash-basis revenue or expense until
payment.

Payment allocation, invoice balance, bill balance, and journal posting
must be handled atomically in database transactions.

## 4.3 Mandatory accounting rules

1.  Invoice creation alone does not create recognized revenue.
2.  Customer payment creates revenue for the amount received.
3.  Vendor bill creation alone does not create a cash-basis expense.
4.  Vendor bill payment creates an expense for the amount paid.
5.  Partial payments recognize only the paid portion.
6.  Refunds reverse the corresponding income or expense appropriately.
7.  Transfers between accounts do not affect profit.
8.  Loan proceeds are liabilities, not revenue.
9.  Loan principal payments are not operating expenses.
10. Owner contributions and withdrawals are not operating income or
    expenses.
11. Every posted journal entry must balance.
12. Posted financial records must be reversed or adjusted, not silently
    deleted.

## 4.4 Period management

-   Calendar-year reporting.
-   Monthly and quarterly reporting.
-   Opening balances.
-   Year-end retained earnings calculation.
-   Prior-year report access.
-   Period closing and reopening.
-   Audit trail for closing adjustments.
-   Closed periods cannot be modified without administrator
    authorization.

------------------------------------------------------------------------

# 5. Database design

Use PostgreSQL and Prisma. The following logical entities are required;
implementation may refine names and relationships without losing
required behavior.

  Table                    Purpose
  ------------------------ --------------------------------------
  users                    Administrator authentication
  business_settings        Business profile and preferences
  customers                Customer profiles
  vendors                  Vendor profiles
  invoices                 Invoice headers
  invoice_items            Invoice line items
  customer_payments        Payments received
  vendor_bills             Vendor bill records
  vendor_bill_items        Bill line items
  vendor_payments          Payments made
  expenses                 Expense records
  expense_categories       Imported categories
  accounts                 Chart of accounts
  bank_accounts            Bank and credit card accounts
  bank_transactions        Manual/imported transactions
  bank_imports             Import history
  receipts                 Uploaded receipt metadata
  receipt_extractions      AI extraction results
  documents                Document metadata
  journal_entries          Journal headers
  journal_entry_lines      Debit and credit lines
  reconciliations          Reconciliation headers
  reconciliation_items     Matched/cleared transactions
  audit_logs               Financial change history

Tables for post-MVP features (receipts, bank imports, reconciliation)
are added in the phase that builds them, not up front.

Relationships:

-   One customer has many invoices.
-   One invoice has many line items and may have many payments.
-   One vendor has many bills and expenses.
-   One vendor bill has many line items and payments.
-   One expense belongs to one primary category.
-   One category has many expenses.
-   One receipt may be associated with an expense.
-   One journal entry has multiple journal lines.
-   One bank account has many transactions.
-   One bank import contains many imported transactions.
-   A bank transaction may be matched to an existing accounting
    transaction.

Database requirements:

-   UUID primary keys.
-   `DECIMAL(19,4)` or equivalent for monetary values (USD only; no
    currency column).
-   Proper date and timestamp types.
-   Foreign keys and database constraints.
-   Indexes for common searches and reports.
-   Database transactions for financial operations.
-   Unique invoice-number constraint.
-   Prevention of duplicate payment allocations.
-   Prevention of unbalanced journal posting.
-   Soft deletion or archival where appropriate.
-   Traceability from financial records to source documents and
    transactions.

------------------------------------------------------------------------

# 6. Technology stack and architecture

Recommended stack:

  Layer            Technology
  ---------------- --------------------------------
  Frontend         Next.js App Router
  Language         TypeScript, strict mode
  UI styling       Tailwind CSS
  UI components    shadcn/ui
  Database         PostgreSQL (Neon via Vercel Marketplace)
  ORM              Prisma
  Authentication   Better Auth
  Validation       Zod
  Forms            React Hook Form
  Charts           Recharts
  Receipt AI       Vision model via OpenRouter (single step)
  PDF generation   Server-side PDF library
  Excel exports    ExcelJS
  File storage     Vercel Blob (private)
  Hosting          Vercel
  Testing          Vitest and Playwright

Use modular architecture:

1.  Presentation layer: pages and components.
2.  Application layer: business workflows.
3.  Domain layer: accounting rules and calculations.
4.  Data access layer: database operations.
5.  Integration layer: AI, email, PDF, imports, and exports.

Accounting logic must never exist only in React components or UI event
handlers. All financial calculations must be performed by validated
server-side services.

Suggested project structure:

``` text
src/
  app/
    dashboard/
    customers/
    invoices/
    vendors/
    vendor-bills/
    expenses/
    receipts/
    bank-accounts/
    transactions/
    categories/
    reports/
    settings/
    api/
  components/
    layout/
    dashboard/
    customers/
    invoices/
    expenses/
    receipts/
    reports/
    shared/
  modules/
    accounting/
    customers/
    invoices/
    payments/
    vendors/
    expenses/
    receipts/
    banking/
    reconciliation/
    reporting/
  lib/
    auth/
    database/
    validation/
    storage/
    imports/
    exports/
  types/
prisma/
  schema.prisma
  migrations/
  seed.ts
tests/
  unit/
  integration/
  e2e/
```

------------------------------------------------------------------------

# 7. User interface requirements

## 7.1 General design

Create a clean, modern business-accounting interface.

Principles:

-   Simple and uncluttered.
-   Professional appearance.
-   Easy navigation.
-   Minimal clicks for common activities.
-   Consistent forms and tables.
-   Clear financial status indicators.
-   Responsive desktop and mobile layouts.
-   Accessible keyboard navigation.
-   Consistent date and currency formatting.

Main layout:

-   Left-side navigation.
-   Top navigation with business name.
-   Main content area.
-   Search.
-   Notifications.
-   User/account menu.

Major tables should support search, sorting, pagination, filters, date
ranges, export, record details, and edit/archive actions.

Forms should include required-field validation, clear error messages,
save/cancel actions, confirmation for destructive operations, and
automatic calculations where appropriate.

## 7.2 Invoice PDF

Include:

-   Business logo and contact information.
-   Invoice number.
-   Invoice and due dates.
-   Customer billing information.
-   Line-item descriptions, quantities, and prices.
-   Discounts and tax.
-   Total due.
-   Payment instructions.
-   Notes and payment status.

Allow the administrator to upload a logo and configure footer text.

## 7.3 Receipt review screen

Display the uploaded receipt alongside editable extracted fields:

-   Vendor.
-   Transaction date.
-   Subtotal.
-   Tax.
-   Total.
-   Payment method, if available.
-   Suggested category.
-   Confidence indicator.
-   Warnings.

The user must be able to correct all extracted values and approve or
reject the draft expense.

------------------------------------------------------------------------

# 8. Receipt AI integration

Build receipt processing as an independent service. The AI provider is
OpenRouter: the receipt image or PDF is sent to a vision-capable model
that returns structured JSON directly, so no separate OCR service is
used. The model is configurable through OpenRouter.

Workflow:

``` text
Upload receipt
  -> Secure file storage
  -> AI structured extraction (OpenRouter vision model)
  -> Vendor matching
  -> Category suggestion
  -> Confidence and validation
  -> User review
  -> Approval
  -> Create expense
  -> Create accounting entry
```

Example TypeScript interface:

``` typescript
interface ReceiptExtraction {
  vendorName: string | null;
  transactionDate: string | null;
  subtotal: number | null;
  taxAmount: number | null;
  totalAmount: number | null;
  paymentMethod: string | null;
  lastFourDigits: string | null;
  description: string | null;
  lineItems: Array<{
    description: string;
    quantity: number | null;
    amount: number | null;
  }>;
  suggestedCategoryId: string | null;
  confidence: number;
  warnings: string[];
}
```

Implementation requirements:

-   Validate extracted totals.
-   Check subtotal, tax, and other charges against total.
-   Do not invent missing information.
-   Use null for unavailable fields.
-   Store the raw model response and structured results.
-   Allow manual correction.
-   Record approved values and category.
-   Keep provider credentials server-side.
-   Support a configurable initial provider and future provider changes.
-   Keep manual expense entry functional if AI is unavailable.

Use decimal-safe types or validated decimal strings for monetary values
in production interfaces; do not rely on JavaScript floating-point
arithmetic for accounting calculations.

------------------------------------------------------------------------

# 9. CSV import requirements

Support different bank and credit card CSV formats.

Import workflow:

1.  Select account.
2.  Upload CSV.
3.  Preview records.
4.  Map source columns.
5.  Validate dates and amounts.
6.  Identify possible duplicates.
7.  Confirm import.
8.  Display import results and errors.

Support signed amounts and separate debit/credit columns. Preserve the
original import file and import history where appropriate.

Matching should suggest links to existing customer payments, vendor
payments, expenses, and transfers. A match must not generate another
accounting entry.

------------------------------------------------------------------------

# 10. Security, privacy, and backup

## Authentication

-   Secure administrator login.
-   Strong password hashing.
-   Session expiration.
-   Password reset workflow.
-   Optional MFA.
-   Login attempt protection.

## Authorization

Start with one administrator role. Implement role-based access control
so additional roles can be introduced later.

## Data security

-   HTTPS.
-   Secure database credentials.
-   Encrypted file storage.
-   Server-side authorization checks.
-   Input validation.
-   Protection against SQL injection and XSS.
-   Secure uploaded-file handling.
-   File type and size restrictions.
-   No API keys in frontend code.

## Audit logging

Record:

-   User.
-   Action.
-   Record type and ID.
-   Timestamp.
-   Previous values where appropriate.
-   New values where appropriate.
-   Reason for corrections, voids, and reversals.

## Backup and recovery

-   Automated database backups.
-   Document backup.
-   Defined retention policy.
-   Tested restore procedure.
-   Backup integrity checks.
-   Administrator-accessible data export.

Recovery must be tested before production launch.

------------------------------------------------------------------------

# 11. Business settings

## Business profile

-   Legal business name.
-   DBA name.
-   Address.
-   Phone.
-   Email.
-   Website.
-   Tax ID (optional).
-   Logo.

## Accounting settings

-   Currency: USD.
-   Fiscal year: calendar year.
-   Accounting method: cash.
-   Default reporting period.
-   Default bank account.
-   Expense categories.
-   Chart of accounts.
-   Opening balances.
-   Date format.

## Invoice settings

-   Invoice numbering format.
-   Starting invoice number.
-   Default payment terms.
-   Logo.
-   Footer.
-   Payment instructions.

## Integrations

-   AI provider (OpenRouter) and model.
-   Email service (post-MVP).
-   File storage.
-   API credentials.
-   Integration status.

------------------------------------------------------------------------

# 12. Testing requirements

Prioritize accounting correctness. Use unit and integration tests for
business rules, with E2E tests for high-risk workflows. Do not create
E2E tests for every button or simple form field.

## 12.1 Critical accounting tests

  Test                      Expected result
  ------------------------- --------------------------------------------
  Create invoice            No cash-basis revenue recorded
  Receive full payment      Full payment recognized as income
  Receive partial payment   Only amount received recognized
  Create vendor bill        No cash-basis expense recorded
  Pay vendor bill           Paid amount recognized as expense
  Record refund             Appropriate reversal recorded
  Transfer funds            No income or expense created
  Credit card purchase      Expense and card liability recorded
  Pay credit card           Liability decreases, no second expense
  Enter opening balances    Balance Sheet balances via Opening Bal. Eq.
  Pay imported open bill    Paid amount recognized as expense
  Receive loan              Liability increases, not income
  Pay loan principal        Liability decreases, not operating expense
  Owner contribution        Equity increases, not income
  Owner withdrawal          Equity decreases, not operating expense
  Post journal entry        Debits equal credits
  Close period              Unauthorized changes blocked

## 12.2 Critical workflow tests

-   Customer creation and invoice generation.
-   Invoice payment and balance calculation.
-   Vendor creation and bill payment.
-   Manual expense entry.
-   Receipt upload and AI extraction.
-   Category suggestion and correction.
-   CSV import and duplicate detection.
-   Bank transaction matching.
-   Bank reconciliation.
-   Annual report generation.
-   PDF and Excel exports.

## 12.3 High-risk E2E tests

1.  Create invoice, record payment, and verify P&L.
2.  Upload receipt, approve category, and verify expense report.
3.  Import bank transactions, match them, and verify no duplicate
    posting.
4.  Record vendor bill and partial payment; verify outstanding balance
    and cash-basis expense.
5.  Reconcile account and verify ending balance.
6.  Verify Balance Sheet balances.

------------------------------------------------------------------------

# 13. Development phases

Develop incrementally. Do not implement everything in one large
code-generation operation.

## Phase 1: Project foundation

-   Initialize Next.js and TypeScript.
-   Configure PostgreSQL and Prisma.
-   Implement authentication.
-   Implement business settings.
-   Create chart of accounts.
-   Create accounting engine.
-   Create database migrations and development seed data.

**Deliverable:** Running application with a working accounting
foundation.

## Phase 2: Customers, vendors, and invoicing

-   Customer profiles.
-   Vendor profiles.
-   Invoice creation.
-   Invoice PDF generation.
-   Payment tracking.
-   Vendor bills and payments.
-   Import of existing unpaid invoices and bills.

**Deliverable:** Complete basic billing and payment workflows.

## Phase 3: Expenses and manual transactions

-   Bank, cash, and credit card accounts with opening balances.
-   Manual expense entry.
-   Category import and mapping.
-   Manual transactions: transfers, loans, owner contributions and
    distributions, credit card payments.

**Deliverable:** Every MVP money movement can be recorded by hand.

## Phase 4: Reporting and MVP release

-   Dashboard.
-   Cash-basis P&L.
-   Cash-basis Balance Sheet.
-   Receivables and payables schedules.
-   Security review, backup and restore test.
-   Production deployment on Vercel.

**Deliverable:** MVP in production use.

## Phase 5: Receipts and AI (post-MVP)

-   Receipt upload to Vercel Blob.
-   OpenRouter extraction and category suggestion.
-   Review and approval screen.
-   Document management.

## Phase 6: Banking automation (post-MVP)

-   Bank CSV import and duplicate detection.
-   Transaction matching and categorization of unmatched lines.
-   Bank reconciliation.

## Phase 7: Exports and email (post-MVP)

-   Income and expense detail reports.
-   PDF, XLSX, and CSV report exports.
-   Emailing invoices.
-   User documentation.

Do not proceed to the next phase until the current phase meets its
acceptance criteria. Report phase results and wait for administrator
approval before continuing.

------------------------------------------------------------------------

# 14. MVP scope and future enhancements

  Feature                             Priority
  ----------------------------------- ----------
  Customer and vendor management      MVP
  Invoicing, invoice PDF, payments    MVP
  Vendor bills                        MVP
  Expense management                  MVP
  Category import                     MVP
  Manual transactions and transfers   MVP
  Dashboard                           MVP
  Cash-basis Profit & Loss            MVP
  Cash-basis Balance Sheet            MVP
  AR/AP schedules                     MVP
  Receipt AI categorization           Post-MVP
  Bank CSV import                     Post-MVP
  Bank reconciliation                 Post-MVP
  Report exports (PDF/XLSX/CSV)       Post-MVP
  Email invoices                      Post-MVP
  Recurring invoices                  Future
  Recurring expenses                  Future
  Direct bank API integration         Future
  Multi-user support                  Future
  Multi-company support               Future
  Mobile application                  Future
  Inventory management                Future
  Payroll                             Future
  Automatic tax filing                Future

------------------------------------------------------------------------

# 15. Mandatory Claude Code development instructions

1.  Read and understand the complete PRD before writing code.
2.  Inspect the existing repository before making changes.
3.  Create an implementation plan before development.
4.  Build according to the defined phases.
5.  Use reusable components and modular services.
6.  Keep accounting calculations in centralized server-side services.
7.  Never hardcode expense categories.
8.  Never use floating-point arithmetic for financial calculations.
9.  Never generate financial reports using frontend calculations.
10. Do not create fake financial transactions in production.
11. Use realistic seed data only in development and testing
    environments.
12. Use database migrations for every schema change.
13. Validate financial operations before committing them.
14. Maintain audit history for financial changes.
15. Avoid unnecessary dependencies and over-engineering.
16. Prioritize unit and integration testing; reserve E2E tests for
    high-risk workflows.
17. Do not proceed to the next phase until acceptance criteria pass and
    approval is received.
18. Update documentation as implementation progresses.
19. Do not claim functionality is complete if it is only a visual
    prototype without working backend functionality.
20. Never overwrite existing project files without understanding their
    purpose.

## 15.1 Before development

Claude Code must first inspect the repository and produce:

-   Technical architecture proposal.
-   Database schema and entity relationship design.
-   Accounting engine design.
-   Phased implementation plan.
-   Technical dependencies and environment variables.
-   Risks, assumptions, and unresolved decisions.

Do not begin full implementation until the plan is reviewed.

## 15.2 Required project documentation

Maintain these files:

  File                       Purpose
  -------------------------- ---------------------------------------
  `README.md`                Installation and application overview
  `PRD.md`                   Product requirements
  `ARCHITECTURE.md`          Technical architecture
  `DATABASE.md`              Database structure and relationships
  `ACCOUNTING-RULES.md`      Accounting logic and posting rules
  `IMPLEMENTATION-PLAN.md`   Development phases and progress
  `TESTING.md`               Test strategy and execution
  `DEPLOYMENT.md`            Deployment instructions
  `.env.example`             Required environment variables

## 15.3 Phase completion report

At the end of each phase, report:

1.  Features implemented.
2.  Database changes.
3.  Tests executed.
4.  Tests passed and failed.
5.  Known issues.
6.  Security considerations.
7.  Remaining work.
8.  Whether acceptance criteria were met.

Do not claim a feature is complete if it has not been implemented and
verified.

------------------------------------------------------------------------

# 16. Production acceptance checklist

The application is ready for production only when all applicable items
are verified:

-   [ ] Administrator can securely log in and manage settings.
-   [ ] Customer profiles can be created, edited, searched, and
    archived.
-   [ ] Vendor profiles can be created, edited, searched, and archived.
-   [ ] Invoices can be generated and downloaded as PDFs.
-   [ ] Invoices support partial and full payments.
-   [ ] Customer payments are correctly recognized under cash
    accounting.
-   [ ] Vendor bills and outstanding balances can be tracked.
-   [ ] Expenses can be manually entered and categorized.
-   [ ] Categories can be imported from Excel or CSV.
-   [ ] Receipts can be uploaded and securely stored.
-   [ ] AI extracts receipt information.
-   [ ] AI suggests categories from the imported category list.
-   [ ] Users can review and approve receipt extractions.
-   [ ] Duplicate receipts and transactions can be identified.
-   [ ] Bank and credit card transactions can be imported from CSV.
-   [ ] Manual transactions and transfers are supported.
-   [ ] Transactions can be matched and reconciled.
-   [ ] The accounting ledger maintains balanced journal entries.
-   [ ] Annual cash-basis Profit & Loss is accurate.
-   [ ] Balance Sheet follows the configured accounting policy and
    balances.
-   [ ] Outstanding invoices and bills are available in separate
    schedules.
-   [ ] Reports export to Excel and PDF.
-   [ ] Posted transactions have an audit trail.
-   [ ] Database backup and restoration have been tested.
-   [ ] Critical accounting workflows pass automated tests.

------------------------------------------------------------------------

# 17. Inputs required from the business owner

The following information will be provided separately and should be
configurable without code changes:

1.  Expense category Excel/CSV file.
2.  Business legal name, DBA, address, contact information, and logo.
3.  Opening balances for bank accounts, credit cards, loans, and other
    assets/liabilities.
4.  Invoice preferences, including logo, numbering format, payment
    terms, and footer.
5.  OpenRouter API key.
6.  Vercel project, Neon database, and Vercel Blob configuration.
7.  List of existing unpaid invoices and bills at go-live.

Do not block initial development while waiting for these inputs. Build
import and settings workflows so they can be supplied later.

------------------------------------------------------------------------

# 18. Initial prompt to start Claude Code

After saving this document as `PRD.md` in the project root, provide
Claude Code with the following instruction:

> Read `PRD.md` in its entirety before starting development. This
> document is the authoritative product and technical specification for
> the application.
>
> Your first task is to inspect the existing repository and produce:
>
> 1.  A technical architecture proposal.
> 2.  A database schema and entity relationship design.
> 3.  An accounting engine design, including cash-basis and double-entry
>     posting rules.
> 4.  A phased implementation plan.
> 5.  A list of technical dependencies and environment variables.
> 6.  A list of risks, assumptions, and unresolved decisions.
>
> Do not start implementing all modules immediately.
>
> Begin with Phase 1: Project Foundation. Implement the database,
> authentication, business settings, chart of accounts, and accounting
> engine.
>
> Before proceeding to Phase 2, demonstrate that the accounting engine
> correctly handles the transactions defined in this specification,
> including partial payments, refunds, transfers, owner contributions,
> and loan transactions.
>
> Follow these principles throughout development:
>
> -   Financial accuracy takes priority over development speed.
> -   Keep the user interface simple and intuitive.
> -   Use modular, maintainable TypeScript code.
> -   Use server-side financial calculations.
> -   Maintain strict database integrity.
> -   Do not hardcode business categories.
> -   Do not introduce unnecessary complexity.
> -   Write targeted unit and integration tests.
> -   Reserve E2E tests for high-risk business workflows.
> -   Never mark incomplete functionality as finished.
>
> After each phase, report implementation results and wait for approval
> before proceeding.
>
> The objective is a fully functional, reliable accounting application,
> not just a collection of attractive screens or a prototype.

------------------------------------------------------------------------

## Final implementation recommendation

Pay particular attention to the accounting engine in Phase 1. Customer
payments, vendor payments, credit card purchases, refunds, bank
transfers, opening balances, and retained earnings must be handled
correctly from the beginning.

Have a qualified accountant review the opening-balance treatment and
financial statement presentation before relying on the application for
tax filings or official financial reporting.
