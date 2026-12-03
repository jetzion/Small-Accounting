import { describe, expect, it } from "vitest";
import {
  billPaymentLines,
  billRefundLines,
  customerPaymentLines,
  customerRefundLines,
  expenseLines,
  vendorRefundLines,
} from "@/modules/accounting/document-rules";
import { validateLines, type PostingLine } from "@/modules/accounting/engine";
import { money } from "@/lib/money";

/** Lines as "account Dr|Cr amount", after checking they would post. */
function show(lines: PostingLine[]) {
  validateLines(lines);
  return lines.map((l) => (l.debit ? `${l.accountId} Dr ${l.debit.toFixed(2)}` : `${l.accountId} Cr ${l.credit!.toFixed(2)}`));
}

describe("customer payments and refunds", () => {
  it("recognizes only the amount received on a partial payment", () => {
    // Invoice of 1,000.00; customer pays 400.00 now.
    expect(show(customerPaymentLines({ amount: money("400"), depositAccountId: "checking", revenueAccountId: "revenue" }))).toEqual([
      "checking Dr 400.00",
      "revenue Cr 400.00",
    ]);
  });

  it("reverses revenue on a refund", () => {
    expect(show(customerRefundLines({ amount: money("150"), paidFromAccountId: "checking", revenueAccountId: "revenue" }))).toEqual([
      "revenue Dr 150.00",
      "checking Cr 150.00",
    ]);
  });
});

describe("expenses and vendor refunds", () => {
  it("credits the bank for an expense paid from checking", () => {
    expect(show(expenseLines({ amount: money("89.99"), expenseAccountId: "supplies", paidFromAccountId: "checking" }))).toEqual([
      "supplies Dr 89.99",
      "checking Cr 89.99",
    ]);
  });

  it("credits the card for a credit card purchase", () => {
    expect(show(expenseLines({ amount: money("240"), expenseAccountId: "supplies", paidFromAccountId: "visa" }))).toEqual([
      "supplies Dr 240.00",
      "visa Cr 240.00",
    ]);
  });

  it("reduces the expense on a vendor refund", () => {
    expect(show(vendorRefundLines({ amount: money("40"), expenseAccountId: "supplies", depositAccountId: "visa" }))).toEqual([
      "visa Dr 40.00",
      "supplies Cr 40.00",
    ]);
  });
});

describe("billPaymentLines", () => {
  const items = [
    { expenseAccountId: "supplies", amount: money("200") },
    { expenseAccountId: "equipment", amount: money("100") },
  ];

  it("splits a partial payment across the bill's lines (ACCOUNTING-RULES example)", () => {
    expect(show(billPaymentLines({ amount: money("100"), paidBefore: money("0"), paidFromAccountId: "checking", items }))).toEqual([
      "supplies Dr 66.67",
      "equipment Dr 33.33",
      "checking Cr 100.00",
    ]);
  });

  it("posts the full bill to each line's account", () => {
    expect(show(billPaymentLines({ amount: money("300"), paidBefore: money("0"), paidFromAccountId: "checking", items }))).toEqual([
      "supplies Dr 200.00",
      "equipment Dr 100.00",
      "checking Cr 300.00",
    ]);
  });

  it("combines lines that share an expense account", () => {
    const shared = [...items, { expenseAccountId: "supplies", amount: money("100") }];
    expect(show(billPaymentLines({ amount: money("400"), paidBefore: money("0"), paidFromAccountId: "checking", items: shared }))).toEqual([
      "supplies Dr 300.00",
      "equipment Dr 100.00",
      "checking Cr 400.00",
    ]);
  });

  it("drops parts that round to zero on a tiny payment", () => {
    const three = ["a", "b", "c"].map((id) => ({ expenseAccountId: id, amount: money("10") }));
    expect(show(billPaymentLines({ amount: money("0.01"), paidBefore: money("0"), paidFromAccountId: "checking", items: three }))).toEqual([
      "a Dr 0.01",
      "checking Cr 0.01",
    ]);
  });
});

describe("bill payments over time", () => {
  const items = [
    { expenseAccountId: "supplies", amount: money("200") },
    { expenseAccountId: "equipment", amount: money("100") },
  ];
  const pay = (amount: string, paidBefore: string) =>
    billPaymentLines({ amount: money(amount), paidBefore: money(paidBefore), paidFromAccountId: "checking", items });

  it("three equal payments add up to exactly the bill's lines", () => {
    expect([...show(pay("100", "0")), ...show(pay("100", "100")), ...show(pay("100", "200"))]).toEqual([
      "supplies Dr 66.67", "equipment Dr 33.33", "checking Cr 100.00",
      "supplies Dr 66.66", "equipment Dr 33.34", "checking Cr 100.00",
      "supplies Dr 66.67", "equipment Dr 33.33", "checking Cr 100.00",
    ]);
  });

  it("a refund credits back the shares of the last amount paid", () => {
    expect(show(billRefundLines({ amount: money("100"), paidBefore: money("300"), depositAccountId: "checking", items }))).toEqual([
      "checking Dr 100.00",
      "supplies Cr 66.67",
      "equipment Cr 33.33",
    ]);
  });

  it("any sequence of payments and refunds that ends fully paid posts exactly each line's total", () => {
    let seed = 7;
    const random = (n: number) => ((seed = (seed * 48271) % 2147483647), seed % n);
    for (let run = 0; run < 300; run++) {
      const bill = Array.from({ length: 1 + random(5) }, () => ({
        expenseAccountId: `acct${random(3)}`,
        amount: money(((1 + random(50000)) / 100).toFixed(2)),
      }));
      const total = bill.reduce((s, i) => s.plus(i.amount), money("0"));
      const net = new Map<string, ReturnType<typeof money>>();
      const book = (lines: PostingLine[]) => {
        validateLines(lines);
        for (const l of lines) net.set(l.accountId, (net.get(l.accountId) ?? money("0")).plus(l.debit ?? 0).minus(l.credit ?? 0));
      };
      let paid = money("0");
      while (paid.lessThan(total)) {
        const left = total.minus(paid).times(100).toNumber();
        const amount = money(((1 + random(left)) / 100).toFixed(2));
        book(billPaymentLines({ amount, paidBefore: paid, paidFromAccountId: "bank", items: bill }));
        paid = paid.plus(amount);
        if (random(4) === 0) {
          const back = money(((1 + random(amount.times(100).toNumber())) / 100).toFixed(2));
          book(billRefundLines({ amount: back, paidBefore: paid, depositAccountId: "bank", items: bill }));
          paid = paid.minus(back);
        }
      }
      for (const account of new Set(bill.map((i) => i.expenseAccountId))) {
        const expected = bill.filter((i) => i.expenseAccountId === account).reduce((s, i) => s.plus(i.amount), money("0"));
        expect(net.get(account)?.toFixed(2) ?? "0.00", `run ${run}`).toBe(expected.toFixed(2));
      }
      expect(net.get("bank")!.toFixed(2)).toBe(total.negated().toFixed(2));
    }
  });
});
