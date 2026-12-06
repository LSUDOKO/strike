import { describe, expect, it } from "vitest";
import { liveRounds } from "../src/rounds.js";

describe("liveRounds", () => {
  const round = { symbol: "SOL", t0: 3600, endTs: 7200, status: "open", outcome: null, strike: 60, settle: null, pUp: 0.5 };

  it("lists only rounds trading now, with pool and model odds", () => {
    const board = { rounds: [round, { ...round, symbol: "BTC", status: "recycled" }, { ...round, symbol: "ETH", t0: 0, endTs: 3600 }] };
    const out = liveRounds(board, { SOL: { price: 60.36 } }, { SOL: 0.006 }, 3600);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ symbol: "SOL", secsLeft: 3600, poolUp: 0.5 });
    expect(out[0].modelUp).toBeCloseTo(0.8408, 2); // one sigma above the strike
  });

  it("prices a volatility round as a move past the band either way", () => {
    const out = liveRounds({ rounds: [{ ...round, vol: true }] }, { SOL: { price: 60 } }, { SOL: 0.006 }, 3600);
    expect(out[0].question).toContain("more than 0.4% away");
    expect(out[0].modelUp).toBeCloseTo(0.506, 2); // 2 * (1 - Phi(0.4 / 0.6))
  });

  it("leaves the model empty without a price or volatility", () => {
    expect(liveRounds({ rounds: [round] }, {}, {}, 4000)[0].modelUp).toBeNull();
  });
});
