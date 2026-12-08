import { describe, expect, it } from "vitest";
import { summarize, tradesOf, type TxLike } from "../lib/stats";
import type { RoundView } from "../lib/types";

const PM = "pmamm";
const TREASURY = "treasury";
const T_USDC = "treasuryUsdc";
const USDC = "usdc";
const round = (market: string, outcome: "up" | "down" | null) =>
  ({ market, yesMint: `${market}-yes`, noMint: `${market}-no`, outcome, symbol: "SOL", level: null }) as unknown as RoundView;
const markets = new Map([
  ["m1", round("m1", "up")],
  ["m2", round("m2", null)],
]);
const ctx = { pmAmm: PM, treasury: TREASURY, treasuryUsdc: T_USDC, usdcMint: USDC, markets };

function swapTx(user: string, market: string, usdc: number, yes: number, no: number, fee: number): TxLike {
  const accounts = [user, market, USDC, "y", "n", "v", "a", "b", "c", "dao", T_USDC, "token"];
  const r = markets.get(market)!;
  return {
    signature: `${user}-${market}-${usdc}`,
    blockTime: 100,
    accountKeys: accounts,
    instructions: [{ programId: PM, accounts }],
    pre: [
      { owner: user, mint: USDC, amount: "1000000000" },
      { owner: user, mint: r.yesMint, amount: "0" },
      { owner: user, mint: r.noMint, amount: "0" },
      { owner: TREASURY, mint: USDC, amount: "0" },
    ],
    post: [
      { owner: user, mint: USDC, amount: String(1_000_000_000 + usdc) },
      { owner: user, mint: r.yesMint, amount: String(yes) },
      { owner: user, mint: r.noMint, amount: String(no) },
      { owner: TREASURY, mint: USDC, amount: String(fee) },
    ],
  };
}

describe("stats", () => {
  it("finds Strike swaps and ignores other pm-AMM calls", () => {
    const claim: TxLike = { ...swapTx("alice", "m1", 0, 0, 0, 0), instructions: [{ programId: PM, accounts: ["alice", "m1", USDC, "y", "n", "v", "a", "b", "c", "token"] }] };
    expect(tradesOf(claim, ctx)).toEqual([]);
    const [t] = tradesOf(swapTx("alice", "m1", -10_000_000, 18_000_000, 0, 100_000), ctx);
    expect(t).toMatchObject({ user: "alice", market: "m1", usdc: -10_000_000, yes: 18_000_000, fee: 100_000 });
  });

  it("scores profit and calibration on settled rounds only, leaving out team and parlay trades", () => {
    const trades = [
      // Alice buys Up at 0.5 in a round that closed Up: +10, a perfect-ish call.
      ...tradesOf(swapTx("alice", "m1", -10_000_000, 20_000_000, 0, 100_000), ctx),
      // Bob buys Down at 0.8 in the same round and loses 8.
      ...tradesOf(swapTx("bob", "m1", -8_000_000, 0, 10_000_000, 80_000), ctx),
      // Alice in an open round: volume, no profit yet.
      ...tradesOf(swapTx("alice", "m2", -5_000_000, 9_000_000, 0, 50_000), ctx),
      ...tradesOf(swapTx("team", "m1", -1_000_000, 2_000_000, 0, 10_000), ctx),
      ...tradesOf(swapTx("parlayPda", "m1", -1_000_000, 2_000_000, 0, 10_000), ctx),
    ];
    const s = summarize(trades, markets, new Set(["team"]), (a) => a !== "parlayPda", 9);
    expect(s).toMatchObject({ traders: 2, trades: 3, volume: 23, fees: 0.25, parlayTrades: 1, teamTrades: 1, scanned: 9 });
    expect(s.leaders.map((l) => [l.wallet, l.pnl])).toEqual([
      ["alice", 10],
      ["bob", -8],
    ]);
    expect(s.leaders[0].brier).toBeCloseTo(0.25); // bought Up at 0.5 and won
    expect(s.leaders[1].brier).toBeCloseTo(0.64); // bought Down at 0.8 and lost
    expect(s.recent[0]).toMatchObject({ wallet: "alice", side: "up" });
  });
});
