import { describe, expect, it } from "vitest";
import { expectedOutcome, fairUpProbability, hourlyVol } from "../src/fair.js";

describe("fairUpProbability", () => {
  it("is 50% at the strike and moves toward the side the price is on", () => {
    expect(fairUpProbability(60, 60, 0.006, 3600)).toBeCloseTo(0.5, 6);
    expect(fairUpProbability(60.36, 60, 0.006, 3600)).toBeCloseTo(0.8408, 3); // one sigma above
    expect(fairUpProbability(59.64, 60, 0.006, 3600)!).toBeLessThan(0.17);
  });

  it("grows more certain as the hour runs out", () => {
    const early = fairUpProbability(60.2, 60, 0.006, 3000)!;
    const late = fairUpProbability(60.2, 60, 0.006, 120)!;
    expect(late).toBeGreaterThan(early);
    expect(fairUpProbability(60.2, 60, 0.006, 0)).toBe(1);
    expect(fairUpProbability(60, 60, 0.006, 0)).toBe(0); // a tie is Down
  });

  it("returns null without usable inputs", () => {
    expect(fairUpProbability(60, 60, 0, 600)).toBeNull();
    expect(fairUpProbability(0, 60, 0.006, 600)).toBeNull();
  });
});

describe("expectedOutcome (mirrors the program's settlement rule)", () => {
  it("pays Up only strictly above the strike; a tie is Down", () => {
    expect(expectedOutcome(60, 60.01)).toBe("up");
    expect(expectedOutcome(60, 60)).toBe("down");
    expect(expectedOutcome(60, 59.99)).toBe("down");
  });

  it("pays Moves only strictly beyond the 0.40% band, either way", () => {
    expect(expectedOutcome(100, 100.41, "volatility")).toBe("moves");
    expect(expectedOutcome(100, 99.59, "volatility")).toBe("moves");
    expect(expectedOutcome(100, 100.4, "volatility")).toBe("stays"); // exactly on the band
    expect(expectedOutcome(0, 1)).toBeNull();
  });
});

describe("hourlyVol", () => {
  it("is the sample standard deviation of log returns", () => {
    const v = hourlyVol([100, 101, 100, 101, 100])!;
    expect(v).toBeCloseTo(0.01149, 4);
  });

  it("needs at least three returns", () => {
    expect(hourlyVol([100, 101, 102])).toBeNull();
  });
});
