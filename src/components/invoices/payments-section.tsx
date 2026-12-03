import Link from "next/link";
import type { BankAccount, CustomerPayment, CustomerRefund } from "@/generated/prisma/client";
import { PaymentRowActions, RecordPaymentForm, RefundRowActions, type AccountOption } from "@/components/invoices/payment-forms";
import { formatDate } from "@/lib/dates";
import { formatUSD, type Decimal } from "@/lib/money";
import { refundable } from "@/modules/sales/invoice-math";

type Payment = CustomerPayment & { bankAccount: BankAccount; refunds: (CustomerRefund & { bankAccount: BankAccount })[] };

const METHOD_LABELS: Record<CustomerPayment["method"], string> = {
  check: "Check",
  ach: "ACH",
  wire: "Wire",
  card: "Card",
  cash: "Cash",
  other: "Other",
};

/** Payment history with refunds, row actions, and the record-payment form while a balance is due. */
export function PaymentsSection(props: {
  invoiceId: string;
  invoiceStatus: "draft" | "sent" | "void";
  balance: Decimal;
  priorPaid: Decimal;
  payments: Payment[];
  accounts: AccountOption[];
  defaultAccountId: string;
  today: string;
}) {
  const { invoiceId, payments, accounts, today, defaultAccountId } = props;
  if (props.invoiceStatus === "draft") return null;
  const canPay = props.invoiceStatus === "sent" && props.balance.greaterThan(0);

  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-lg font-semibold">Payments</h2>
      {!props.priorPaid.isZero() && (
        <p className="text-sm text-muted-foreground">Paid before go-live: {formatUSD(props.priorPaid)}</p>
      )}
      {payments.length === 0 && props.priorPaid.isZero() && <p className="text-sm text-muted-foreground">No payments yet.</p>}
      <ul className="flex flex-col divide-y border-y">
        {payments.map((p) => (
          <li key={p.id} className="flex flex-col gap-3 py-3">
            <div className={p.voidedAt ? "flex justify-between text-sm text-muted-foreground line-through" : "flex justify-between text-sm"}>
              <span>
                {formatDate(p.paymentDate)} - {METHOD_LABELS[p.method]}
                {p.reference && ` ${p.reference}`} - to {p.bankAccount.name}
              </span>
              <span className="tabular-nums">{formatUSD(p.amount)}</span>
            </div>
            {p.voidedAt && <p className="text-sm text-destructive">Voided: {p.voidReason}</p>}
            {p.refunds.map((r) => (
              <div key={r.id} className="ml-6 flex flex-col gap-2">
                <div className={r.voidedAt ? "flex justify-between text-sm text-muted-foreground line-through" : "flex justify-between text-sm"}>
                  <span>
                    {formatDate(r.refundDate)} - Refund from {r.bankAccount.name}: {r.reason}
                  </span>
                  <span className="tabular-nums">-{formatUSD(r.amount)}</span>
                </div>
                {r.voidedAt && <p className="text-sm text-destructive">Voided: {r.voidReason}</p>}
                {!r.voidedAt && !p.voidedAt && <RefundRowActions invoiceId={invoiceId} refundId={r.id} today={today} />}
              </div>
            ))}
            {!p.voidedAt && (
              <PaymentRowActions
                invoiceId={invoiceId}
                paymentId={p.id}
                refundable={refundable(p).toFixed(2)}
                canRefund={refundable(p).greaterThan(0) && accounts.length > 0}
                today={today}
                accounts={accounts}
                defaultAccountId={p.bankAccountId}
              />
            )}
          </li>
        ))}
      </ul>
      {canPay &&
        (accounts.length === 0 ? (
          <p className="text-sm">
            To record a payment, first{" "}
            <Link href="/bank-accounts/new" className="underline">
              add a bank account
            </Link>
            .
          </p>
        ) : (
          <div className="flex flex-col gap-2">
            <h3 className="font-medium">Record a payment</h3>
            <RecordPaymentForm
              invoiceId={invoiceId}
              balance={props.balance.toFixed(2)}
              today={today}
              accounts={accounts}
              defaultAccountId={defaultAccountId}
            />
          </div>
        ))}
    </section>
  );
}
