import { describe, expect, it } from "vitest";
import { APP_NAME } from "@/lib/app";

describe("test setup", () => {
  it("resolves the @/ alias", () => {
    expect(APP_NAME).toBe("Small Accounting");
  });
});
