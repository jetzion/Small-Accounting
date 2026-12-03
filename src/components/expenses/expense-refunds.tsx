import { recordExpenseRefundAction, voidExpenseRefundAction } from "@/app/(app)/expenses/actions";
import { RefundForm, RefundRowActions, type AccountOption } from "@/components/payments/payment-forms";
import { formatDate } from "@/lib/dates";
import { formatUSD, type Decimal } from "@/lib/money";

interface Refund {
  id: string;
  refundDate: Date;
  amount: Decimal;
  reason: string;
  voidedAt: Date | null;
  voidReason: string | null;
  bankAccount: { name: string };
}

/** Refunds a vendor made on a posted expense, with void buttons and the form to record one. */
export function ExpenseRefunds(props: {
  expenseId: string;
  canRefund: boolean;
  refundable: Decimal;
  refunds: Refund[];
  accounts: AccountOption[];
  defaultAccountId: string;
  today: string;
}) {
  const { expenseId, refunds, today } = props;
  if (!refunds.length && !props.canRefund) return null;
  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-lg font-semibold">Refunds</h2>
      {refunds.length > 0 && (
        <ul className="flex flex-col divide-y border-y">
          {refunds.map((r) => (
            <li key={r.id} className="flex flex-col gap-2 py-3">
              <div className={r.voidedAt ? "flex justify-between text-sm text-muted-foreground line-through" : "flex justify-between text-sm"}>
                <span>
                  {formatDate(r.refundDate)} - Refund to {r.bankAccount.name}: {r.reason}
                </span>
                <span className="tabular-nums">-{formatUSD(r.amount)}</span>
              </div>
              {r.voidedAt ? (
                <p className="text-sm text-destructive">Voided: {r.voidReason}</p>
              ) : (
                <RefundRowActions voidAction={voidExpenseRefundAction.bind(null, expenseId, r.id)} today={today} />
              )}
            </li>
          ))}
        </ul>
      )}
      {props.canRefund && (
        <details className="rounded-lg border p-4">
          <summary className="cursor-pointer font-medium">Record a refund</summary>
          <div className="pt-4">
            <RefundForm
              action={recordExpenseRefundAction.bind(null, expenseId)}
              refundable={props.refundable.toFixed(2)}
              today={today}
              accounts={props.accounts}
              defaultAccountId={props.defaultAccountId}
              label="Deposited to"
            />
          </div>
        </details>
      )}
    </section>
  );
}
