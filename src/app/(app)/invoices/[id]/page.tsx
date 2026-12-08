import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { InvoiceActions } from "@/components/invoices/invoice-actions";
import { EmailInvoiceProvider, InvoiceEmailForm } from "@/components/invoices/invoice-email-form";
import { InvoiceNumberForm } from "@/components/invoices/invoice-number-form";
import { StatusBadge } from "@/components/status-badge";
import { PaymentsSection } from "@/components/payments/payments-section";
import { formatDate, formatTimestamp, today, todayISO } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { formatUSD } from "@/lib/money";
import { requireSession } from "@/lib/session";
import { DEPOSIT_KINDS } from "@/modules/banking/kinds";
import { amountPaid } from "@/modules/accounting/paid";
import { invoiceStatus } from "@/modules/sales/invoice-math";
import { defaultInvoiceEmail, invoiceEmailSender, invoiceEmails } from "@/modules/sales/invoice-email";
import { invoicePdfData } from "@/modules/sales/pdf/invoice-data";
import { getSettings } from "@/modules/settings/settings";
import { correctPaymentAction, recordPaymentAction, recordRefundAction, voidPaymentAction, voidRefundAction } from "../payment-actions";

async function InvoiceDetail({ params }: { params: PageProps<"/invoices/[id]">["params"] }) {
  const { user } = await requireSession();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const invoice = await prisma.invoice.findUnique({
    where: { id },
    include: {
      customer: true,
      items: { orderBy: { position: "asc" } },
      payments: {
        include: { bankAccount: true, refunds: { include: { bankAccount: true }, orderBy: { refundDate: "asc" } } },
        orderBy: [{ paymentDate: "asc" }, { createdAt: "asc" }],
      },
    },
  });
  if (!invoice) notFound();
  const paid = amountPaid(invoice);
  const [accounts, settings] = await Promise.all([
    prisma.bankAccount.findMany({
      where: { isActive: true, kind: { in: DEPOSIT_KINDS } },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    getSettings(prisma),
  ]);
  const defaultAccountId = accounts.find((a) => a.id === settings.defaultBankAccountId)?.id ?? accounts[0]?.id ?? "";
  const subtotal = invoice.total.plus(invoice.discount);

  return (
    <EmailInvoiceProvider>
      <div className="flex max-w-4xl flex-col gap-6">
        <div className="flex items-start justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h1 className="flex items-center gap-3 text-2xl font-semibold">
              {invoice.number ?? "Draft invoice"}
              <StatusBadge status={invoiceStatus(invoice, paid, today())} />
            </h1>
            <Link href={`/customers/${invoice.customerId}`} className="link">
              {invoice.customer.name}
            </Link>
          </div>
          <div className="flex flex-col items-end gap-2">
            <InvoiceActions id={invoice.id} status={invoice.status} />
            {user.role === "admin" && invoice.number && <InvoiceNumberForm id={invoice.id} number={invoice.number} />}
          </div>
        </div>

        <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
          <div>
            <dt className="text-muted-foreground">Invoice date</dt>
            <dd>{formatDate(invoice.invoiceDate)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Due date</dt>
            <dd>{formatDate(invoice.dueDate)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Paid</dt>
            <dd className="tabular-nums">{formatUSD(paid)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Balance</dt>
            <dd className="font-medium tabular-nums">{invoice.status === "void" ? "-" : formatUSD(invoice.total.minus(paid))}</dd>
          </div>
        </dl>
        {invoice.description && <p>{invoice.description}</p>}

        <table className="w-full text-sm">
          <thead className="border-b text-left text-muted-foreground">
            <tr>
              <th className="py-2 font-medium">Item</th>
              <th className="py-2 text-right font-medium">Quantity</th>
              <th className="py-2 text-right font-medium">Unit price</th>
              <th className="py-2 text-right font-medium">Amount</th>
            </tr>
          </thead>
          <tbody>
            {invoice.items.map((item) => (
              <tr key={item.id} className="border-b">
                <td className="py-2">{item.description}</td>
                <td className="py-2 text-right tabular-nums">{item.quantity.toString()}{item.unit && ` ${item.unit}`}</td>
                <td className="py-2 text-right tabular-nums">{formatUSD(item.unitPrice)}</td>
                <td className="py-2 text-right tabular-nums">{formatUSD(item.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <dl className="ml-auto grid w-72 grid-cols-2 gap-2 text-sm">
          <dt className="text-muted-foreground">Subtotal</dt>
          <dd className="text-right tabular-nums">{formatUSD(subtotal)}</dd>
          {!invoice.discount.isZero() && (
            <>
              <dt className="text-muted-foreground">Discount</dt>
              <dd className="text-right tabular-nums">-{formatUSD(invoice.discount)}</dd>
            </>
          )}
          <dt className="font-medium">Total</dt>
          <dd className="text-right font-medium tabular-nums">{formatUSD(invoice.total)}</dd>
        </dl>

        {invoice.status === "sent" && <EmailSection id={invoice.id} to={invoice.customer.email ?? ""} greeting={invoice.customer.contactName || invoice.customer.name} myEmail={user.email} />}

        {invoice.status !== "draft" && (
          <PaymentsSection
            direction="in"
            canPay={invoice.status === "sent" && invoice.total.minus(paid).greaterThan(0)}
            actions={{
              record: recordPaymentAction.bind(null, id),
              edit: (paymentId) => correctPaymentAction.bind(null, id, paymentId),
              refund: (paymentId) => recordRefundAction.bind(null, id, paymentId),
              voidPayment: (paymentId) => voidPaymentAction.bind(null, id, paymentId),
              voidRefund: (refundId) => voidRefundAction.bind(null, id, refundId),
            }}
            balance={invoice.total.minus(paid)}
            priorPaid={invoice.priorPaid}
            payments={invoice.payments}
            accounts={accounts}
            defaultAccountId={defaultAccountId}
            today={todayISO()}
          />
        )}

        {invoice.notes && <p className="whitespace-pre-line text-sm text-muted-foreground">{invoice.notes}</p>}
        {invoice.voidReason && <p className="text-sm text-destructive">Voided: {invoice.voidReason}</p>}
      </div>
    </EmailInvoiceProvider>
  );
}

/** The email form, filled in for the customer, and when the invoice was emailed before. */
async function EmailSection({ id, to, greeting, myEmail }: { id: string; to: string; greeting: string; myEmail: string }) {
  const [pdf, emails, settings] = await Promise.all([invoicePdfData(prisma, id, today()), invoiceEmails(prisma, id), getSettings(prisma)]);
  const { fromName, replyTo } = invoiceEmailSender(settings);
  const sender = { from: process.env.GMAIL_USER ? `${fromName} <${process.env.GMAIL_USER}>` : fromName, replyTo: replyTo ?? "", myEmail };
  return (
    <section className="flex flex-col gap-2">
      <InvoiceEmailForm id={id} sender={sender} pdfName={`${pdf.title}.pdf`} defaults={{ to, ...defaultInvoiceEmail(pdf, greeting) }} />
      {emails.map((e) => (
        <p key={e.at.toISOString()} className="text-sm text-muted-foreground">
          Emailed to {e.to.join(", ")}{e.cc.length > 0 && ` (cc ${e.cc.join(", ")})`} on {formatTimestamp(e.at)}
        </p>
      ))}
    </section>
  );
}

export default function InvoicePage({ params }: PageProps<"/invoices/[id]">) {
  return (
    <Suspense>
      <InvoiceDetail params={params} />
    </Suspense>
  );
}
