import type { PrismaClient } from "@/generated/prisma/client";
import { formatDate } from "@/lib/dates";
import { formatUSD } from "@/lib/money";
import { getSettings } from "@/modules/settings/settings";
import { amountPaid } from "@/modules/accounting/paid";
import { invoiceStatus, type InvoiceDisplayStatus } from "../invoice-math";

/** Everything the invoice PDF shows, already formatted. */
export interface InvoicePdfData {
  title: string;
  status: InvoiceDisplayStatus;
  business: { name: string; lines: string[] };
  billTo: { name: string; lines: string[] };
  invoiceDate: string;
  dueDate: string;
  description: string | null;
  items: { description: string; quantity: string; unitPrice: string; amount: string }[];
  subtotal: string;
  discount: string | null;
  total: string;
  paid: string;
  balance: string;
  notes: string | null;
  paymentInstructions: string | null;
  footer: string | null;
}

const lines = (...values: (string | null | undefined)[]) =>
  values.flatMap((v) => (v ? v.split("\n").map((l) => l.trim()).filter(Boolean) : []));

/** Gather and format the invoice, customer, business settings, and amount paid. */
export async function invoicePdfData(db: PrismaClient, id: string, today: Date): Promise<InvoicePdfData> {
  const invoice = await db.invoice.findUniqueOrThrow({
    where: { id },
    include: { customer: true, items: { orderBy: { position: "asc" } }, payments: { include: { refunds: true } } },
  });
  const settings = await getSettings(db);
  const paid = amountPaid(invoice);
  const { customer } = invoice;

  return {
    title: invoice.number ?? "DRAFT",
    status: invoiceStatus(invoice, paid, today),
    business: {
      name: settings.legalName,
      lines: lines(settings.dbaName && `DBA ${settings.dbaName}`, settings.address, settings.phone, settings.email, settings.website),
    },
    billTo: { name: customer.name, lines: lines(customer.contactName, customer.billingAddress, customer.email) },
    invoiceDate: formatDate(invoice.invoiceDate),
    dueDate: formatDate(invoice.dueDate),
    description: invoice.description,
    items: invoice.items.map((i) => ({
      description: i.description,
      quantity: i.unit ? `${i.quantity} ${i.unit}` : i.quantity.toString(),
      unitPrice: formatUSD(i.unitPrice),
      amount: formatUSD(i.amount),
    })),
    subtotal: formatUSD(invoice.total.plus(invoice.discount)),
    discount: invoice.discount.isZero() ? null : `-${formatUSD(invoice.discount)}`,
    total: formatUSD(invoice.total),
    paid: formatUSD(paid),
    balance: invoice.status === "void" ? formatUSD("0") : formatUSD(invoice.total.minus(paid)),
    notes: invoice.notes,
    paymentInstructions: settings.paymentInstructions,
    footer: settings.invoiceFooter,
  };
}
