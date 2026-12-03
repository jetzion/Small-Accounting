import { describe, expect, it } from "vitest";
import { money } from "@/lib/money";
import { dueDateFor, formatInvoiceNumber, invoiceStatus, invoiceTotals, itemAmount } from "@/modules/sales/invoice-math";

const d = (iso: string) => new Date(iso);

describe("amounts", () => {
  it("rounds each line to cents, half up", () => {
    expect(itemAmount(money("3"), money("33.335")).toFixed(2)).toBe("100.01"); // 100.005
    expect(itemAmount(money("1.5"), money("80")).toFixed(2)).toBe("120.00");
  });

  it("totals the rounded lines, then subtracts the discount", () => {
    const items = [
      { quantity: money("10"), unitPrice: money("95") }, // 950.00
      { quantity: money("2.5"), unitPrice: money("40.10") }, // 100.25
    ];
    const { subtotal, total } = invoiceTotals(items, money("50.25"));
    expect([subtotal.toFixed(2), total.toFixed(2)]).toEqual(["1050.25", "1000.00"]);
  });
});

describe("dueDateFor", () => {
  it("adds terms in calendar days, across month and year ends", () => {
    expect(dueDateFor(d("2026-01-31"), 30).toISOString().slice(0, 10)).toBe("2026-03-02");
    expect(dueDateFor(d("2026-12-15"), 30).toISOString().slice(0, 10)).toBe("2027-01-14");
    expect(dueDateFor(d("2026-05-01"), 0).toISOString().slice(0, 10)).toBe("2026-05-01");
  });
});

describe("formatInvoiceNumber", () => {
  it("pads to four digits and grows past 9999", () => {
    expect(formatInvoiceNumber("INV", 2026, 1)).toBe("INV-2026-0001");
    expect(formatInvoiceNumber("ACM", 2027, 12345)).toBe("ACM-2027-12345");
  });
});

describe("invoiceStatus", () => {
  const sent = { status: "sent" as const, total: money("1000"), dueDate: d("2026-03-31") };
  const today = d("2026-03-15");

  it("passes draft and void through", () => {
    expect(invoiceStatus({ ...sent, status: "draft" }, money("0"), today)).toBe("draft");
    expect(invoiceStatus({ ...sent, status: "void" }, money("0"), today)).toBe("void");
  });

  it("derives sent, partially paid, and paid from the amount received", () => {
    expect(invoiceStatus(sent, money("0"), today)).toBe("sent");
    expect(invoiceStatus(sent, money("400"), today)).toBe("partially_paid");
    expect(invoiceStatus(sent, money("1000"), today)).toBe("paid");
  });

  it("is overdue only after the due date with a balance left", () => {
    expect(invoiceStatus(sent, money("0"), d("2026-03-31"))).toBe("sent");
    expect(invoiceStatus(sent, money("400"), d("2026-04-01"))).toBe("overdue");
    expect(invoiceStatus(sent, money("1000"), d("2026-04-01"))).toBe("paid");
  });
});
