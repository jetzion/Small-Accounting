import { describe, expect, it } from "vitest";
import type { EnteredTransactionType } from "@/modules/banking/labels";
import { manualTransactionLines, type RuleAccount } from "@/modules/accounting/rules";
import type { PostingLine } from "@/modules/accounting/engine";
import { money } from "@/lib/money";

const checking: RuleAccount = { ledgerAccountId: "checking", kind: "checking" };
const savings: RuleAccount = { ledgerAccountId: "savings", kind: "savings" };
const card: RuleAccount = { ledgerAccountId: "card", kind: "credit_card" };
const loan: RuleAccount = { ledgerAccountId: "loan", kind: "loan" };
const system = {
  ownerContributions: "contributions",
  ownerDistributions: "distributions",
  otherIncome: "other_income",
  interestExpense: "interest",
};

function lines(type: EnteredTransactionType, from?: RuleAccount, to?: RuleAccount, amount = "100", interest = "0") {
  return manualTransactionLines({ type, amount: money(amount), interestAmount: money(interest), from, to }, system);
}

/** Lines as "account Dr|Cr amount" for readable assertions. */
const show = (result: PostingLine[]) =>
  result.map((l) => (l.debit ? `${l.accountId} Dr ${l.debit.toFixed(2)}` : `${l.accountId} Cr ${l.credit!.toFixed(2)}`));

describe("manualTransactionLines", () => {
  it.each([
    ["transfer", checking, savings, ["savings Dr 100.00", "checking Cr 100.00"]],
    ["card_payment", checking, card, ["card Dr 100.00", "checking Cr 100.00"]],
    ["loan_received", loan, checking, ["checking Dr 100.00", "loan Cr 100.00"]],
    ["owner_contribution", undefined, checking, ["checking Dr 100.00", "contributions Cr 100.00"]],
    ["owner_distribution", checking, undefined, ["distributions Dr 100.00", "checking Cr 100.00"]],
    ["other_income", undefined, checking, ["checking Dr 100.00", "other_income Cr 100.00"]],
  ] as const)("posts a %s", (type, from, to, expected) => {
    expect(show(lines(type, from, to))).toEqual(expected);
  });

  it("splits a loan payment into principal and interest", () => {
    expect(show(lines("loan_payment", checking, loan, "500", "75.25"))).toEqual([
      "loan Dr 424.75",
      "interest Dr 75.25",
      "checking Cr 500.00",
    ]);
  });

  it("omits the zero side of a loan payment", () => {
    expect(show(lines("loan_payment", checking, loan, "500"))).toEqual(["loan Dr 500.00", "checking Cr 500.00"]);
    expect(show(lines("loan_payment", checking, loan, "30", "30"))).toEqual(["interest Dr 30.00", "checking Cr 30.00"]);
  });

  it.each([
    ["transfer to a credit card", () => lines("transfer", checking, card), /needs a bank or cash account as its "to"/],
    ["card payment to a loan", () => lines("card_payment", checking, loan), /needs a credit card/],
    ["loan received from checking", () => lines("loan_received", savings, checking), /needs a loan/],
    ["contribution with a from account", () => lines("owner_contribution", savings, checking), /needs no account as its "from"/],
    ["transfer to the same account", () => lines("transfer", checking, checking), /must be different/],
    ["interest on a transfer", () => lines("transfer", checking, savings, "100", "5"), /Only a loan payment/],
  ])("rejects a %s", (_label, attempt, message) => {
    expect(attempt).toThrow(message);
  });
});
