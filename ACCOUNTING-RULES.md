# Accounting Rules

How every financial event is posted. Cash basis, pure cash Balance Sheet,
USD only, calendar fiscal year. See `PRD.md` section 1.2 and 4.

## Principles

1. Only cash movements post to the ledger. Invoices and bills are
   subledger documents and never post.
2. Every journal entry balances: sum of debits = sum of credits.
3. Posted entries are never edited or deleted. Corrections are reversal
   entries that point to the original. Exceptions: an administrator may
   delete a bank account created by mistake if it was never used (only its
   opening balance and corrections are in the ledger, no draft expenses,
   not the default deposit account, opening date not in closed books). Its
   opening entries and ledger account go with it; the audit log keeps a copy.
   Expenses are also exceptions: a posted expense may be corrected in place
   (its entry is replaced with one for the new values), and an administrator
   may delete a posted or voided expense with its entries. Both are refused
   with refunds (correcting: refunds not void) or entries in closed books;
   the audit log keeps the old record and entries. A customer payment may
   also be corrected in place, refused when void, with refunds not void, or
   with its old or new date in closed books.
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
| Expense or bill payment paid by owner | Category's expense account (bill: pro rata by line) | Owner Contributions |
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
| Opening balance correction| As an opening balance, for the difference, dated on the opening date |  |
| Void / correction         | Mirror of the original entry   |                         |

Invoices, bills, and their line items: no entry.

A wrong opening balance is corrected from the account's edit page: the
difference is posted as an `opening_balance_correction` manual transaction
on the opening date, and the account keeps the corrected figure. It cannot be
voided (that would leave the stored figure wrong); correct it again instead.
Refused when the opening date is in closed books.

Expense-account lines from expenses, bill payments, and vendor refunds also
record the expense category (`category_id`), so reports can show expenses by
category while still summing the ledger. A bill payment's pro rata split is
per account and category. Reversals copy the category. Lines with no category
(e.g. loan interest) report as "Uncategorized".

## Bill payment allocation

A payment is split across the bill's lines by each line's share of the
bill total, rounded to cents, with the remainder on the largest line.
The split is cumulative: a payment posts split(net paid after) minus
split(net paid before), where net paid includes `prior_paid` and is net of
refunds. So once a bill is fully paid, each expense account has exactly
its lines' total, however many payments it took. A refund posts the
mirror: split(net paid) minus split(net paid - refund).

Example: bill $300 = $200 Supplies + $100 Equipment. Three $100 payments
post $66.67 + $66.66 + $66.67 to Supplies and $33.33 + $33.34 + $33.33 to
Equipment: $200 and $100 exactly. (Splitting each payment on its own would
give $200.01 and $99.99.) A one-cent rounding shift can make a share
negative; it then posts on the opposite side.

Voiding a payment reverses its entry exactly, which can leave a cent of
difference between accounts on that bill; the total is always exact.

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
  void, keep both. A payment or expense with refunds that are not void
  cannot be voided; void the refunds first.
- **Imported open items**: unpaid invoices and bills that predate the
  system are entered with original dates and any amount already paid
  (`prior_paid`). No entry is posted for prior payments; later payments
  post normally. Each is imported as one line for its whole total:
  invoices are `sent` and keep their original number; bills are `open`
  with one category. Only items with a balance are imported
  (0 <= prior_paid < total). An imported number in this app's own format
  (`INV-1007`) moves the next invoice number past it.

## Periods and retained earnings

- `business_settings.books_closed_through` (date, nullable). Posting or
  reversing with a date on or before it is rejected.
- Changing it (close or reopen) requires the administrator and a reason,
  recorded in the audit log (`close_period` or `reopen_period`). The
  closing date cannot be in the future. Postings read the settings row
  `FOR SHARE` and a close locks it `FOR UPDATE`, so a posting that races a
  close either commits first or sees the new date.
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
- **Expense and income reports**: every expense-account (or income-account)
  line in the period, grouped by category, vendor, month, or account paid
  from (expenses) or by customer, month, invoice, or payment method
  (income), beside the same period a year earlier. Refunds and voids keep
  the original record's vendor, customer, and method. Built from the same
  lines as the P&L, so their totals equal its total expenses and income.
- **Exports**: each report is turned into one table that the page, CSV,
  Excel, and PDF all show, so downloads carry the page's figures.

## Required tests

Each rule above has a unit test on its pure posting rule and an
integration test through the service against a real database, covering
the table in `PRD.md` section 12.1.
