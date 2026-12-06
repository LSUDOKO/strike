import { describe, expect, it } from "vitest";
import { hexToBytes } from "../src/bytes.js";
import { FEEDS } from "../src/constants.js";
import { marketIdFor } from "../src/marketId.js";

describe("marketIdFor", () => {
  it("matches the Rust vector in programs/strike/src/oracle.rs", () => {
    expect(marketIdFor(hexToBytes(FEEDS.SOL), 1_796_576_400)).toBe(14_271_921_044_816_522_471n);
  });

  it("differs per hour and per salt", () => {
    const sol = hexToBytes(FEEDS.SOL);
    expect(marketIdFor(sol, 1_796_576_400)).not.toBe(marketIdFor(sol, 1_796_580_000));
    expect(marketIdFor(sol, 1_796_576_400, 1n)).not.toBe(marketIdFor(sol, 1_796_576_400, 0n));
    expect(marketIdFor(sol, 1_796_576_400, 0n)).toBe(marketIdFor(sol, 1_796_576_400));
  });
});
