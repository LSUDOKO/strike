import { describe, expect, it } from "vitest";
import { health } from "../lib/health";
import type { Board, RoundView } from "../lib/types";

const T0 = 1_796_576_400;
const round = (symbol: string, t0: number, secs = 3600) => ({ symbol, t0, endTs: t0 + secs }) as RoundView;
const board = (rounds: RoundView[], sol = 1.5): Board => ({
  roundSecs: 3600,
  collateralMint: "",
  treasury: { address: "", sol, usdc: 800 },
  assets: [
    { symbol: "SOL", feedId: "", active: true },
    { symbol: "BTC", feedId: "", active: true },
    { symbol: "ETH", feedId: "", active: false },
  ],
  rounds,
});

describe("health", () => {
  it("does not count a volatility round as the hour's round", () => {
    const h = health(board([round("SOL", T0), { ...round("BTC", T0), vol: true }]), T0 + 200);
    expect(h.problems).toEqual(["no round this hour for BTC"]);
  });

  it("does not count a 15-minute round as the hour's round", () => {
    const h = health(board([round("SOL", T0), round("BTC", T0, 900)]), T0 + 200);
    expect(h.problems).toEqual(["no round this hour for BTC"]);
  });

  it("is healthy when every active asset has this hour's round", () => {
    expect(health(board([round("SOL", T0), round("BTC", T0)]), T0 + 600)).toMatchObject({ ok: true, liveRounds: 2, runwayHours: 20 });
  });

  it("names the assets with no round, but only after the open window", () => {
    expect(health(board([round("SOL", T0)]), T0 + 60).ok).toBe(true);
    expect(health(board([round("SOL", T0)]), T0 + 600).problems).toEqual(["no round this hour for BTC"]);
  });

  it("flags a treasury with under three hours left", () => {
    expect(health(board([round("SOL", T0), round("BTC", T0)], 0.15), T0 + 600).problems).toEqual(["treasury pays for 2 more hours"]);
  });
});
