# Database

PostgreSQL via Prisma. All tables use UUID primary keys, `created_at` and
`updated_at` timestamps, and `Decimal(19,4)` for money. Dates of
financial events use `date` (no time). Schema changes go through Prisma
migrations only.

The chart of accounts table is named `ledger_accounts` to avoid a clash
with Better Auth's `account` table.

## Entity relationships (MVP)

```mermaid
erDiagram
  ledger_accounts ||--o{ journal_entry_lines : "posted to"
  journal_entries ||--|{ journal_entry_lines : has
  journal_entries |o--o| journal_entries : reverses
  ledger_accounts ||--o| bank_accounts : "1:1"
  ledger_accounts ||--o{ expense_categories : "mapped to"
  expense_categories |o--o{ expense_categories : parent

  customers ||--o{ invoices : has
  invoices ||--|{ invoice_items : has
  invoices ||--o{ customer_payments : "paid by"
  customer_payments ||--o{ customer_refunds : "refunded by"

  vendors ||--o{ vendor_bills : has
  vendors |o--o{ expenses : has
  vendor_bills ||--|{ vendor_bill_items : has
  expense_categories ||--o{ vendor_bill_items : categorizes
  expense_categories ||--o{ expenses : categorizes
  vendor_bills ||--o{ vendor_payments : "paid by"
  vendor_payments |o--o{ vendor_refunds : "refunded by"
  expenses |o--o{ vendor_refunds : "refunded by"

  bank_accounts ||--o{ customer_payments : "deposit to"
  bank_accounts ||--o{ vendor_payments : "paid from"
  bank_accounts ||--o{ expenses : "paid from"
  bank_accounts ||--o{ manual_transactions : "from / to"
```

Every cash record (payment, refund, expense, manual transaction, bank
account opening balance) has exactly one journal entry, linked by
`journal_entries.source_type` + `source_id`.

## Tables (MVP)

### Auth and settings

| Table               | Key columns |
| ------------------- | ----------- |
| `user`, `session`, `account`, `verification` | Generated from Better Auth's Prisma schema. `user.role` added (`admin`). |
| `business_settings` | Single row. Legal name, DBA, address, phone, email, website, tax_id, logo_url, invoice_prefix, default_terms_days, invoice_footer, payment_instructions, default_bank_account_id, `books_closed_through` (date, null). |
| `audit_logs`        | user_id, action, record_type, record_id, before (jsonb), after (jsonb), reason, created_at. |

### Ledger

| Table                 | Key columns |
| --------------------- | ----------- |
| `ledger_accounts`     | code (unique), name, type (`ASSET`, `LIABILITY`, `EQUITY`, `INCOME`, `EXPENSE`), system_key (unique, null; e.g. `business_revenue`), is_active. |
| `journal_entries`     | date, memo, source_type, source_id, reverses_id (unique, null), created_by (added with the user table in step 1.10). |
| `journal_entry_lines` | journal_entry_id, ledger_account_id, debit, credit. |

`system_key` lets the engine find fixed accounts (Business Revenue,
Opening Balance Equity, Interest Expense, ...) without hardcoding ids.

### Money accounts

| Table           | Key columns |
| --------------- | ----------- |
| `bank_accounts` | ledger_account_id (unique), name, kind (`checking`, `savings`, `cash`, `credit_card`, `loan`, `other`), institution, description, opening_balance, opening_balance_date, is_active. |

Loans live here too, so loan payments and credit card payments use the
same "from / to account" pattern. Asset kinds map to `ASSET` ledger
accounts; `credit_card` and `loan` map to `LIABILITY`.

### Categories

| Table                | Key columns |
| -------------------- | ----------- |
| `expense_categories` | name, parent_id (null), description, ledger_account_id (must be `EXPENSE`), is_active. Unique (parent_id, name). |

### Sales side

| Table               | Key columns |
| ------------------- | ----------- |
| `customers`         | type (`individual`, `company`), name, contact_name, email, phone, billing_address, tax_id, terms_days, notes, archived_at. |
| `invoices`          | number (unique), customer_id, invoice_date, due_date, description, discount, total, prior_paid (default 0), status (`draft`, `sent`, `void`), sent_at, void_reason, notes. |
| `invoice_items`     | invoice_id, position, description, quantity, unit_price, amount. |
| `invoice_sequences` | year (PK), next_number. Locked with `SELECT ... FOR UPDATE` when issuing a number. |
| `customer_payments` | invoice_id, payment_date, amount, method, bank_account_id, reference, notes, voided_at. |
| `customer_refunds`  | customer_payment_id, refund_date, amount, bank_account_id, reason, voided_at. |

### Purchase side

| Table               | Key columns |
| ------------------- | ----------- |
| `vendors`           | name, contact_name, email, phone, address, tax_id, terms_days, notes, archived_at. |
| `vendor_bills`      | vendor_id, bill_number, bill_date, due_date, description, total, prior_paid (default 0), status (`draft`, `open`, `void`), void_reason, notes. Unique (vendor_id, bill_number). |
| `vendor_bill_items` | bill_id, position, description, category_id, amount. |
| `vendor_payments`   | bill_id, payment_date, amount, method, bank_account_id, reference, notes, voided_at. |
| `expenses`          | expense_date, vendor_id (null), description, category_id, amount, method, bank_account_id, reference, notes, status (`draft`, `posted`, `void`). |
| `vendor_refunds`    | vendor_payment_id (null) or expense_id (null), exactly one set; refund_date, amount, bank_account_id, reason, voided_at. |

### Other cash movements

| Table                 | Key columns |
| --------------------- | ----------- |
| `manual_transactions` | type (`transfer`, `card_payment`, `loan_received`, `loan_payment`, `owner_contribution`, `owner_distribution`, `other_income`), txn_date, amount, interest_amount (loan_payment only), from_bank_account_id (null), to_bank_account_id (null), memo, voided_at. |

`method` enum everywhere: `cash`, `check`, `ach`, `wire`, `card`, `other`.

## Constraints added in raw SQL migrations

Prisma does not model these, so they are added to migration SQL by hand:

- `journal_entry_lines`: `CHECK (debit >= 0 AND credit >= 0 AND (debit = 0) <> (credit = 0))`.
- Balance trigger: a `DEFERRABLE INITIALLY DEFERRED` constraint trigger
  on `journal_entry_lines` that raises if the entry's debits and credits
  differ at commit.
- `journal_entries`: unique (source_type, source_id) `WHERE reverses_id IS NULL`
  (one original posting per source record).
- Positive amounts: `CHECK (amount > 0)` on payments, refunds, expenses,
  manual transactions.
- `vendor_refunds`: `CHECK (num_nonnulls(vendor_payment_id, expense_id) = 1)`.

## Indexes

- `journal_entries (date)`, `journal_entry_lines (ledger_account_id)`,
  `journal_entry_lines (journal_entry_id)`.
- `invoices (customer_id)`, `invoices (due_date)`,
  `customer_payments (invoice_id)`.
- `vendor_bills (vendor_id)`, `vendor_bills (due_date)`,
  `vendor_payments (bill_id)`.
- `expenses (expense_date)`, `expenses (category_id)`, `expenses (vendor_id)`.

## Deletion policy

Customers, vendors, categories, ledger and bank accounts are archived or
deactivated, never deleted once referenced. Draft invoices, bills, and
expenses may be deleted. Posted records are voided via reversal.

## Post-MVP tables

Added in the phase that needs them:

- Phase 5: `receipts`, `receipt_extractions`, `documents`.
- Phase 6: `bank_imports`, `bank_transactions` (with matched source
  reference), `reconciliations`, `reconciliation_items`.

## Seed data

- All environments: default chart of accounts with `system_key`s.
- Dev/test only: sample customers, vendors, categories, invoices and
  payments. Production gets no sample transactions.
