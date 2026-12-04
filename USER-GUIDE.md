# User Guide

How to keep the books in Small Accounting. Setup and hosting are in
`README.md` and `DEPLOYMENT.md`.

## How the books work

- **Cash basis.** Income counts when a customer pays, not when you send
  the invoice. An expense counts when you pay it, not when the bill
  arrives. A part payment counts only the part paid.
- **Unpaid invoices and bills** are not income or expenses yet. They show
  on the Accounts Receivable and Accounts Payable reports.
- **Not income or expenses:** transfers between your own accounts, loans
  received and loan principal repaid, owner contributions and owner draws.
- **Credit cards:** a card purchase is an expense on the charge date.
  Paying the card bill is a transfer, not a second expense.
- **Nothing posted is ever deleted.** Mistakes are fixed by voiding, which
  records an exact reversal and keeps both. Only drafts can be edited or
  deleted.

## Getting started

1. **Sign up.** The first visit creates the administrator account. After
   that, sign-up is closed.
2. **Settings.** Enter the business name, address, email (replies to
   invoice emails go here), invoice number prefix, default payment terms,
   payment instructions, and the default deposit account.
3. **Bank accounts.** Add each checking, savings, cash, credit card, and
   loan account with its opening balance and date. For cards and loans
   the opening balance is the amount owed.
4. **Categories.** Import your expense categories from a CSV file
   (Categories > Import) or add them one at a time. Each category belongs
   to an expense account; a category can have a parent.
5. **Customers and vendors.** Add the ones with open invoices or bills.
6. **Open items.** Load invoices customers still owe you (Invoices >
   Import) and bills you still owe (Bills > Import) from a CSV file, with
   any amount already paid. Each row's customer or vendor must already
   exist; the import lists any row it cannot use.

## Customers and invoices

1. Add the customer, then **Invoices > New**. Enter the items (quantity
   and unit price) and an optional discount for the whole invoice.
   To pick from the things you sell, first add them under **Items**
   (product or service, description, unit price, and units: hr or qty).
   Choosing one on a line fills in its description, price and units; you can
   change any of them on the invoice. Changing an item later never alters invoices already
   written.
2. **Save draft.** A draft can be edited or deleted.
3. **Mark as sent** gives it its number: INV-1001, then INV-1002, and so on
   (the prefix is set in Settings). An administrator can overwrite a sent
   invoice's number with **Change number** on its page, e.g. to match a
   paper copy; the number must not be in use. A sent invoice can no longer be
   edited; use **Duplicate** to start a new one from it.
4. **PDF** opens the invoice to print or save. **Email invoice** sends it to the
   customer with the PDF attached; each send is listed on the invoice.
5. **Record payment** on the invoice page when money arrives: date,
   amount, method, the account it was deposited to, and a reference such
   as the check number. Partial payments are fine. One payment pays one
   invoice; a check covering two invoices is entered as two payments with
   the same reference.

Status follows the payments: Draft, Sent, Partially Paid, Paid, Overdue,
or Void. To void an invoice, first void its payments; voiding asks for a
reason.

## Vendors and bills

Use a bill when you get an invoice from a vendor and pay it later.

1. **Bills > New**: vendor, bill date, due date, and one or more items,
   each with a category and amount. **Save draft**.
2. **Mark as open** when the bill is final. It now appears on Accounts
   Payable.
3. **Record payment** when you pay it, choosing the account paid from (a
   credit card works too). The expense counts on the payment date.
   Paid with your own money? Choose **Paid by owner**, as for expenses.

## Expenses

Use an expense for something paid on the spot.

1. **Expenses > New**: date paid, amount, category, account paid from,
   method, and optionally the vendor and a reference.
2. **Save and post** records it; **Save draft** keeps it for later.
3. If an expense with the same vendor, date, and amount already exists,
   the form shows it. Check, then save anyway only if it is really a
   second purchase.
4. A posted expense can be refunded (money coming back) or voided.
5. **Edit** on a posted expense corrects it (wrong amount, date, category,
   or account): **Save correction** changes it and its ledger entry in
   place. Not allowed once it has refunds or its date is in closed books.
6. Entered by mistake? An administrator can **Delete** a posted or voided
   expense: it and its ledger entries are removed, as if never entered.
   Its receipts stay, unattached. Not allowed with refunds or in closed
   books.

**Paid with your own money?** Choose **Paid by owner** under "Paid from".
The expense counts as usual, and the amount is added to your owner
contributions; no bank balance changes. Filter the Expenses list by "Paid
by owner" to see them all.

**Sorting the list:** click the Date, Vendor, Category, Paid from, or
Status heading to sort by it; click again to reverse. Filters are kept.

## Receipts

1. **Receipts**: upload a photo or PDF of the receipt, or attach one from
   an expense's or a transaction's page (e.g. a deposit slip or loan
   statement). Click a receipt's small preview there to see
   it larger. You can also drag the file onto the upload box.
2. **Read with AI** fills in the vendor, date, amount, and a suggested
   category. If the reading fails, enter the details yourself.
3. **Review**: correct anything that differs from the receipt, then
   **Approve and post** (or approve as a draft). This creates the expense
   with the receipt attached.
4. **Reject** a receipt that is personal or not a receipt.

The same file uploaded twice, or an expense that looks like one already
entered, is flagged before you approve. Uploaded one by mistake, e.g. twice?
**Delete receipt** on its page removes it. A receipt attached to an expense
or transaction must be detached first (choose **Not attached**).

## Bank accounts and transactions

Each account's page lists its transactions and running balance.

**Transactions > New** records money moving outside invoices, bills, and
expenses:

| Type | Use it for |
| ---- | ---------- |
| Transfer between accounts | Moving money between your own accounts |
| Credit card payment | Paying a card bill from a bank account |
| Loan received | Loan money deposited |
| Loan payment | A loan payment; enter the interest part to expense it |
| Owner contribution | Money you put into the business |
| Owner draw | Money you take out of the business |
| Other income | Income not from an invoice, such as bank interest |

A wrong opening balance is corrected from the account's edit page.
Accounts you no longer use can be deactivated; their history stays. An
account created by mistake can be deleted from its page if nothing has been
recorded in it yet (its opening balance is removed with it).

## Payments, refunds, and voids

- **Edit payment** on an invoice payment corrects it (date, amount, method,
  deposit account, reference, notes): the payment and its ledger entry are
  changed in place. Not offered on a payment with refunds; void those first.
- **Refund** a payment (money returned to a customer) or an expense
  (money returned to you) from its row. Refunds can be partial.
- **Void** a payment, refund, or expense to cancel it. Choose the void
  date: the reversal is recorded on that date. Void refunds before voiding
  the payment or expense they came from.

## Reports

Pick a year, quarter, month, or custom range at the top of each report.

| Report | Shows |
| ------ | ----- |
| Profit & Loss | Income and expenses by category; click a line to see its entries |
| Income report | Income by customer, month, invoice, or payment method, beside last year |
| Expense report | Expenses by category, vendor, month, or account, beside last year |
| Balance Sheet | Cash, cards, loans, and owner's equity on a date |
| Accounts Receivable | Unpaid invoices by customer and how overdue |
| Accounts Payable | Unpaid bills by vendor and how overdue |

Every report has **Download CSV**, **Download Excel**, and **Download PDF** links, with the same
figures as the page. The Dashboard summarizes the period, cash balances,
overdue invoices, and recent activity.

## Closing a period

When a month or year is final (for example, after the accountant has
reviewed it), set **Settings > Closed periods > Books closed through** to
its last day. Nothing can then be dated on or before that day. Clear the
date or pick an earlier one to reopen; a reason is kept each time.

## Help

- **Forgot password:** the administrator resets it with
  `pnpm reset-password <email>` (see `DEPLOYMENT.md`).
- **Invoice email not working:** the Gmail connection needs its one-time
  setup (`DEPLOYMENT.md`, "Invoice email").
