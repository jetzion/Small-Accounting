import Link from "next/link";
import type { PaymentMethod } from "@/generated/prisma/client";
import { formatDate } from "@/lib/dates";
import { formatUSD, type Decimal } from "@/lib/money";
import { refundable } from "@/modules/accounting/paid";
import { PaymentRowActions, RecordPaymentForm, RefundRowActions, type AccountOption, type MoneyAction } from "./payment-forms";

interface Voidable {
  id: string;
  amount: Decimal;
  voidedAt: Date | null;
  voidReason: string | null;
  bankAccount: { name: string };
}

export interface PaymentRecord extends Voidable {
  paymentDate: Date;
  method: PaymentMethod;
  reference: string | null;
  bankAccountId: string;
  refunds: (Voidable & { refundDate: Date; reason: string })[];
}

const METHOD_LABELS: Record<PaymentMethod, string> = { check: "Check", ach: "ACH", wire: "Wire", card: "Card", cash: "Cash", other: "Other" };

/** Bound server actions for one document's payments. */
export interface PaymentActions {
  record: MoneyAction;
  refund: (paymentId: string) => MoneyAction;
  voidPayment: (paymentId: string) => MoneyAction;
  voidRefund: (refundId: string) => MoneyAction;
}

/**
 * Payment history with refunds and row actions, plus the record-payment form
 * when `canPay`. `direction` is "in" for invoices (money received) and "out"
 * for bills (money paid).
 */
export function PaymentsSection(props: {
  direction: "in" | "out";
  canPay: boolean;
  balance: Decimal;
  priorPaid: Decimal;
  payments: PaymentRecord[];
  actions: PaymentActions;
  accounts: AccountOption[];
  defaultAccountId: string;
  today: string;
}) {
  const { payments, actions, accounts, today, defaultAccountId } = props;
  const incoming = props.direction === "in";
  const labels = { paymentAccount: incoming ? "Deposit to" : "Paid from", refundAccount: incoming ? "Paid from" : "Deposited to" };
  const struck = (voided: Date | null) => (voided ? "flex justify-between text-sm text-muted-foreground line-through" : "flex justify-between text-sm");

  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-lg font-semibold">Payments</h2>
      {!props.priorPaid.isZero() && <p className="text-sm text-muted-foreground">Paid before go-live: {formatUSD(props.priorPaid)}</p>}
      {payments.length === 0 && props.priorPaid.isZero() && <p className="text-sm text-muted-foreground">No payments yet.</p>}
      <ul className="flex flex-col divide-y border-y">
        {payments.map((p) => (
          <li key={p.id} className="flex flex-col gap-3 py-3">
            <div className={struck(p.voidedAt)}>
              <span>
                {formatDate(p.paymentDate)} - {METHOD_LABELS[p.method]}
                {p.reference && ` ${p.reference}`} - {incoming ? "to" : "from"} {p.bankAccount.name}
              </span>
              <span className="tabular-nums">{formatUSD(p.amount)}</span>
            </div>
            {p.voidedAt && <p className="text-sm text-destructive">Voided: {p.voidReason}</p>}
            {p.refunds.map((r) => (
              <div key={r.id} className="ml-6 flex flex-col gap-2">
                <div className={struck(r.voidedAt)}>
                  <span>
                    {formatDate(r.refundDate)} - Refund {incoming ? "from" : "to"} {r.bankAccount.name}: {r.reason}
                  </span>
                  <span className="tabular-nums">-{formatUSD(r.amount)}</span>
                </div>
                {r.voidedAt && <p className="text-sm text-destructive">Voided: {r.voidReason}</p>}
                {!r.voidedAt && !p.voidedAt && <RefundRowActions voidAction={actions.voidRefund(r.id)} today={today} />}
              </div>
            ))}
            {!p.voidedAt && (
              <PaymentRowActions
                refundAction={actions.refund(p.id)}
                voidAction={actions.voidPayment(p.id)}
                refundable={refundable(p).toFixed(2)}
                canRefund={refundable(p).greaterThan(0) && accounts.length > 0}
                today={today}
                accounts={accounts}
                defaultAccountId={p.bankAccountId}
                refundAccountLabel={labels.refundAccount}
              />
            )}
          </li>
        ))}
      </ul>
      {props.canPay &&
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
              action={actions.record}
              balance={props.balance.toFixed(2)}
              today={today}
              accounts={accounts}
              defaultAccountId={defaultAccountId}
              labels={labels}
            />
          </div>
        ))}
    </section>
  );
}
