import { describe, expect, it } from "vitest";
import { countdown, dateHourUtc, formatPct, formatPrice, formatUsdc, hourUtc, timeUtc } from "../lib/format";

describe("format", () => {
  it("shows more decimals for cheaper assets", () => {
    expect(formatPrice(44577.3)).toBe("$44,577.30");
    expect(formatPrice(59.3743188)).toBe("$59.374");
    expect(formatPrice(0.5)).toBe("$0.5000");
  });

  it("formats token amounts to cents", () => {
    expect(formatUsdc(9.437129)).toBe("9.44");
    expect(formatUsdc(1234.5)).toBe("1,234.50");
  });

  it("signs percentages and keeps two decimals under 1%", () => {
    expect(formatPct(0.0079, true)).toBe("+0.79%");
    expect(formatPct(-0.0125, true)).toBe("-1.3%");
    expect(formatPct(0.5)).toBe("50.0%");
  });

  it("renders times in UTC whatever the machine's zone", () => {
    expect(hourUtc(1796551200)).toBe("10:00 UTC");
    expect(timeUtc(1796551209)).toBe("10:00:09");
    expect(dateHourUtc(1796551200)).toBe("6 Dec, 10:00 UTC");
  });

  it("counts down in minutes and seconds", () => {
    expect(countdown(3375)).toBe("56 min 15 s");
    expect(countdown(42)).toBe("42 s");
    expect(countdown(-3)).toBe("0 s");
  });
});
