import Link from "next/link";
import type { PaymentMethod } from "@/generated/prisma/client";
import { formatDate, toISODate } from "@/lib/dates";
import { METHOD_LABELS } from "@/lib/payment-methods";
import { formatUSD, type Decimal } from "@/lib/money";
import { refundable } from "@/modules/accounting/paid";
import { PAID_BY_OWNER, PAID_BY_OWNER_LABEL, paidFromName } from "@/modules/purchases/paid-by-owner";
import { PaymentForm, PaymentRowActions, RefundRowActions, type AccountOption, type MoneyAction, type PaymentValues } from "./payment-forms";

interface Voidable {
  id: string;
  amount: Decimal;
  voidedAt: Date | null;
  voidReason: string | null;
}

export interface PaymentRecord extends Voidable {
  paymentDate: Date;
  method: PaymentMethod;
  reference: string | null;
  notes: string | null;
  /** Null: a bill payment the owner paid personally. */
  bankAccountId: string | null;
  bankAccount: { name: string } | null;
  refunds: (Voidable & { refundDate: Date; reason: string; bankAccount: { name: string } })[];
}

/** Bound server actions for one document's payments. */
export interface PaymentActions {
  record: MoneyAction;
  /** Correct a payment in place; offered only on payments without refunds that are not void. */
  edit?: (paymentId: string) => MoneyAction;
  refund: (paymentId: string) => MoneyAction;
  voidPayment: (paymentId: string) => MoneyAction;
  voidRefund: (refundId: string) => MoneyAction;
}

/**
 * Payment history with refunds and row actions, plus the record-payment form
 * when `canPay`. `direction` is "in" for invoices (money received) and "out"
 * for bills (money paid). `ownerCanPay` adds "Paid by owner" to the payment
 * form's accounts (bills only); refunds still go to a money account.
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
  ownerCanPay?: boolean;
}) {
  const { payments, actions, accounts, today, defaultAccountId } = props;
  const paymentAccounts = props.ownerCanPay ? [...accounts, { id: PAID_BY_OWNER, name: PAID_BY_OWNER_LABEL }] : accounts;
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
                {p.reference && ` ${p.reference}`} - {incoming ? "to" : "from"} {paidFromName(p.bankAccount)}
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
                edit={
                  actions.edit && p.refunds.every((r) => r.voidedAt)
                    ? { action: actions.edit(p.id), values: paymentValues(p, defaultAccountId), accountLabel: labels.paymentAccount }
                    : undefined
                }
                refundAction={actions.refund(p.id)}
                voidAction={actions.voidPayment(p.id)}
                refundable={refundable(p).toFixed(2)}
                canRefund={refundable(p).greaterThan(0) && accounts.length > 0}
                today={today}
                accounts={accounts}
                defaultAccountId={p.bankAccountId ?? defaultAccountId}
                refundAccountLabel={labels.refundAccount}
              />
            )}
          </li>
        ))}
      </ul>
      {props.canPay &&
        (paymentAccounts.length === 0 ? (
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
            <PaymentForm
              action={actions.record}
              values={{ paymentDate: today, amount: props.balance.toFixed(2), method: "check", bankAccountId: defaultAccountId, reference: "", notes: "" }}
              accounts={paymentAccounts}
              accountLabel={labels.paymentAccount}
              submitLabel="Record payment"
            />
          </div>
        ))}
    </section>
  );
}

/** A recorded payment as edit-form values. */
function paymentValues(p: PaymentRecord, defaultAccountId: string): PaymentValues {
  return {
    paymentDate: toISODate(p.paymentDate),
    amount: p.amount.toFixed(2),
    method: p.method,
    bankAccountId: p.bankAccountId ?? defaultAccountId,
    reference: p.reference ?? "",
    notes: p.notes ?? "",
  };
}
