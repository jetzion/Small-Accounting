import { describe, expect, it } from "vitest";
import { z } from "zod";
import { settingsSchema } from "@/modules/settings/settings";

const valid = {
  legalName: "  Acme Services LLC ",
  dbaName: "",
  address: "1 Main St\nSpringfield",
  phone: "",
  email: "",
  website: "",
  taxId: "",
  invoicePrefix: "INV",
  defaultTermsDays: "30",
  invoiceFooter: "",
  paymentInstructions: "Pay by ACH.",
  defaultBankAccountId: "",
};

const fieldErrors = (input: object) => {
  const result = settingsSchema.safeParse(input);
  return result.success ? {} : z.flattenError(result.error).fieldErrors;
};

describe("settingsSchema", () => {
  it("trims text, stores empty optional fields as null, and converts terms to a number", () => {
    const parsed = settingsSchema.parse(valid);
    expect(parsed).toMatchObject({
      legalName: "Acme Services LLC",
      dbaName: null,
      email: null,
      website: null,
      defaultBankAccountId: null,
      defaultTermsDays: 30,
      paymentInstructions: "Pay by ACH.",
    });
  });

  it("requires a legal name", () => {
    expect(fieldErrors({ ...valid, legalName: "   " }).legalName).toEqual(["Legal name is required."]);
  });

  it.each([
    ["email", "not-an-email", "Enter a valid email address."],
    ["website", "example.com", "Enter a full URL, e.g. https://example.com."],
    ["invoicePrefix", "INV 2026!", "Use 1-10 letters, digits, or dashes."],
    ["defaultTermsDays", "400", "At most 365 days."],
    ["defaultTermsDays", "7.5", "Enter whole days."],
  ])("rejects an invalid %s", (field, value, message) => {
    expect(fieldErrors({ ...valid, [field]: value })[field as keyof typeof valid]).toContain(message);
  });

  it("accepts valid optional values", () => {
    const parsed = settingsSchema.parse({ ...valid, email: "billing@acme.test", website: "https://acme.test" });
    expect([parsed.email, parsed.website]).toEqual(["billing@acme.test", "https://acme.test"]);
  });
});
