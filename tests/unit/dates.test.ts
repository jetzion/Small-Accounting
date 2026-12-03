import { afterEach, describe, expect, it, vi } from "vitest";
import { formatDate, todayISO } from "@/lib/dates";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("dates", () => {
  it("uses the business time zone for today, not the server's UTC date", () => {
    vi.useFakeTimers({ now: new Date("2026-03-02T03:00:00Z"), toFake: ["Date"] }); // 9 pm Mar 1 in Chicago
    vi.stubEnv("APP_TIME_ZONE", "America/Chicago");
    expect(todayISO()).toBe("2026-03-01");
    vi.stubEnv("APP_TIME_ZONE", "");
    expect(todayISO()).toBe("2026-03-02");
  });

  it("formats a date column without shifting the day", () => {
    expect(formatDate(new Date("2026-03-01"))).toBe("Mar 1, 2026");
  });
});
