# Accounting Rules

How every financial event is posted. Cash basis, pure cash Balance Sheet,
USD only, calendar fiscal year. See `PRD.md` section 1.2 and 4.

## Principles

1. Only cash movements post to the ledger. Invoices and bills are
   subledger documents and never post.
2. Every journal entry balances: sum of debits = sum of credits.
3. Posted entries are never edited or deleted. Corrections are reversal
   entries that point to the original.
4. Each bank, cash, credit card, and loan account has its own ledger
   account. "Bank" below means the ledger account of the selected bank
   account; "Card" means a credit card's ledger account.
5. An expense paid by credit card credits the card instead of a bank.
   The same rule covers every "paid from" account.

## Engine API

Located in `src/modules/accounting/`. All functions take a Prisma
transaction client so posting is atomic with the source record.

```ts
post(tx, {
  date: Date,                // the cash date
  memo: string,
  sourceType: SourceType,    // e.g. "customer_payment"
  sourceId: string,
  lines: { accountId: string; debit: Decimal; credit: Decimal }[],
}): Promise<JournalEntry>

reverse(tx, entryId: string, date: Date, reason: string): Promise<JournalEntry>
```

`post` rejects, before writing, when:

- fewer than two lines, or a line has both or neither of debit/credit
  greater than zero, or any amount is negative;
- debits do not equal credits;
- `date` is on or before `books_closed_through`;
- an un-reversed entry already exists for the same `sourceType` +
  `sourceId` (prevents double posting).

The database also enforces balance with a deferred constraint trigger
(see `DATABASE.md`), so a bug in the engine cannot commit an unbalanced
entry.

Posting rules are pure functions (`rules.ts` for manual transactions,
`document-rules.ts` for payments, refunds, expenses, and bills), e.g.
`rules.customerPayment(payment, accounts) -> lines`. Services call the
rule, then `post`.

## Posting rules

| Event                     | Debit                          | Credit                  |
| ------------------------- | ------------------------------ | ----------------------- |
| Customer payment          | Bank                           | Business Revenue        |
| Customer refund           | Business Revenue               | Bank                    |
| Expense                   | Category's expense account     | Bank or Card            |
| Bill payment              | Each line's expense account (pro rata) | Bank or Card    |
| Vendor refund             | Bank or Card                   | Expense account         |
| Other income              | Bank                           | Other Income            |
| Transfer                  | Destination Bank               | Source Bank             |
| Credit card payment       | Card                           | Bank                    |
| Loan received             | Bank                           | Loan                    |
| Loan payment              | Loan (principal), Interest Expense (interest) | Bank     |
| Owner contribution        | Bank                           | Owner Contributions     |
| Owner distribution        | Owner Distributions            | Bank                    |
| Opening balance, asset    | Bank                           | Opening Balance Equity  |
| Opening balance, liability| Opening Balance Equity         | Card or Loan            |
| Void / correction         | Mirror of the original entry   |                         |

Invoices, bills, and their line items: no entry.

## Bill payment allocation

A partial payment is split across the bill's lines by each line's share
of the bill total, rounded to cents. The rounding remainder goes to the
largest line so the entry balances exactly.

Example: bill $300 = $200 Supplies + $100 Equipment. Payment $100 posts
$66.67 Supplies, $33.33 Equipment.

## Document rules

- **Invoice/bill balance** = total - prior_paid - payments + refunds.
  Computed, not stored.
- **Payment limit**: a customer payment may not exceed the invoice's
  balance; a bill payment may not exceed the bill's balance. Payments,
  refunds, and their voids lock the document row (`SELECT ... FOR UPDATE`)
  first, so concurrent requests cannot overpay.
- **Refund**: recorded against a specific customer payment (or bill
  payment) and may not exceed it. It restores that document's balance.
- **Invoice status**: Draft, Sent, Partially Paid, Paid, Void are derived
  from the record and its payments. Overdue = Sent or Partially Paid with
  due date before today.
- **Void invoice/bill**: allowed only when its net payments are zero.
  Records the reason in the audit log.
- **Void expense or payment**: `reverse()` the entry, mark the record
  void, keep both.
- **Imported open items**: unpaid invoices and bills that predate the
  system are entered with original dates and any amount already paid
  (`prior_paid`). No entry is posted for prior payments; later payments
  post normally.

## Periods and retained earnings

- `business_settings.books_closed_through` (date, nullable). Posting or
  reversing with a date on or before it is rejected.
- Changing it (close or reopen) requires the administrator and a reason,
  recorded in the audit log.
- No year-end closing entries. Retained Earnings on the Balance Sheet is
  computed: net income of all prior fiscal years. Current-year net income
  is shown as its own line.

## Reports

All reports sum `journal_entry_lines` joined to `accounts` by type.

- **P&L** (date range): Income credits - debits; Expense debits - credits;
  Net Income = Income - Expenses.
- **Balance Sheet** (as of date): Assets, Liabilities, Equity balances
  through the date, plus Retained Earnings and current-year Net Income.
  Assets = Liabilities + Equity holds by construction; a report test
  asserts it.
- **AR / AP schedules**: from invoices and bills (subledger), not the
  ledger. Aging buckets: current, 1-30, 31-60, 61-90, 90+ days past due.
- **Dashboard**: calls the same functions.

## Required tests

Each rule above has a unit test on its pure posting rule and an
integration test through the service against a real database, covering
the table in `PRD.md` section 12.1.
